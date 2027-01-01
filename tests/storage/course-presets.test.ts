import { Scene, type ContainerState, type Item } from '../../src/core/scene';
import { INITIAL_VIEW } from '../../src/data/bench';
import type { ItemDef } from '../../src/data/items';
import { ITEM_DEFS } from '../../src/data/items';
import { liquidVolumeMl } from '../../src/chem/container';
import { pourLiquid } from '../../src/chem/pour';
import { settleContainerReaction } from '../../src/chem/reaction';
import { solveSceneCircuit, type CircuitBranchResult, type CircuitSolution } from '../../src/electricity/circuit';
import { getTerminals, terminalWorldPosition } from '../../src/electricity/spec';
import { buildMechanicsBindings, worldToTrackM } from '../../src/mechanics/binding';
import { FRICTION_CART } from '../../src/mechanics/presets';
import { MechanicsSimulation } from '../../src/mechanics/simulation';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';
import { INCLINE_ANGLE_RAD, MECHANICS_DEFS } from '../../src/modules/mechanics/items';
import { CLOUD_SAVES, listCloudSaves, type CloudSave } from '../../src/storage/cloud-saves';
import { parseSavedScene, restoreScene, type SavedScene } from '../../src/storage/scene-snapshot';

const MODULE_DEFS: Record<string, Readonly<Record<string, ItemDef>>> = {
  electricity: ELECTRICITY_DEFS,
  mechanics: MECHANICS_DEFS,
  inorganic: ITEM_DEFS,
};

const VOLTMETER_OHM = 10000;
const AMMETER_OHM = 0.05;
const BULB_2_5_OHM = (2.5 * 2.5) / 0.75;
const BULB_3_8_OHM = (3.8 * 3.8) / 1.14;
const BULB_6_OHM = (6 * 6) / 3;

function presetById(id: string): CloudSave {
  const preset = CLOUD_SAVES.find((entry) => entry.id === id);
  if (!preset) throw new Error(`缺少教材同步实验：${id}`);
  return preset;
}

/** 模拟「写入存档再读出」的 JSON 往返，并按板块物品定义还原到新场景。 */
function restore(preset: CloudSave): { scene: Scene; saved: SavedScene; added: number; skipped: number } {
  const defs = MODULE_DEFS[preset.moduleId];
  if (!defs) throw new Error(`未知板块：${preset.moduleId}`);
  const saved = parseSavedScene(JSON.parse(JSON.stringify(preset.scene)));
  if (!saved) throw new Error(`实验 ${preset.id} 未通过快照校验`);
  const scene = new Scene();
  const result = restoreScene(scene, saved, defs);
  return { scene, saved, added: result.added, skipped: result.skipped };
}

function itemById(scene: Scene, id: string): Item {
  const item = scene.getItem(id);
  if (!item) throw new Error(`场景缺少物品：${id}`);
  return item;
}

function containerOf(scene: Scene, id: string): ContainerState {
  const item = itemById(scene, id);
  if (item.state.kind !== 'container') throw new Error(`${id} 不是容器`);
  return item.state.container;
}

function molesIn(container: ContainerState, substanceId: string): number {
  return container.contents
    .filter((entry) => entry.substanceId === substanceId)
    .reduce((sum, entry) => sum + entry.moles, 0);
}

/** 把试剂瓶里的溶液全部倒入目标容器并推进反应（与实验台倾倒混合相同的两步）。 */
function pourAndSettle(bottleId: string, targetId: string, scene: Scene): ReturnType<typeof settleContainerReaction> {
  const bottle = containerOf(scene, bottleId);
  const target = containerOf(scene, targetId);
  const poured = pourLiquid(bottle, target, 10000, { keepSource: true });
  expect(poured.movedMl).toBeGreaterThan(0);
  return settleContainerReaction(target);
}

function branch(solution: CircuitSolution, itemId: string): CircuitBranchResult | undefined {
  return solution.branches.find((entry) => entry.itemId === itemId);
}

function currentOf(solution: CircuitSolution, itemId: string): number {
  const value = branch(solution, itemId)?.currentA;
  if (value === undefined) throw new Error(`${itemId} 没有电流结果`);
  return Math.abs(value);
}

function readingOf(solution: CircuitSolution, itemId: string): number {
  const value = branch(solution, itemId)?.meterReading;
  if (value === undefined) throw new Error(`${itemId} 没有电表读数`);
  return value;
}

function advance(sim: MechanicsSimulation, seconds: number, dt = 1 / 60): void {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) sim.update(dt);
}

function closeSwitch(scene: Scene, itemId: string): void {
  const item = itemById(scene, itemId);
  if (item.state.kind !== 'circuit') throw new Error(`${itemId} 不是电路元件`);
  item.state.circuit.closed = true;
}

function setCircuitParams(scene: Scene, itemId: string, params: Record<string, number>): void {
  const item = itemById(scene, itemId);
  if (item.state.kind !== 'circuit') throw new Error(`${itemId} 不是电路元件`);
  item.state.circuit.params = { ...params };
}

/** 复现「电压表内阻并联在被测元件两端」后的等效电阻。 */
function parallelWithVoltmeter(resistanceOhm: number): number {
  return 1 / (1 / resistanceOhm + 1 / VOLTMETER_OHM);
}

describe('教材同步实验目录', () => {
  it('三个板块均有教材同步实验，id 唯一、标题说明与教材信息完整，快照可序列化并通过校验', () => {
    expect(listCloudSaves('electricity').length).toBeGreaterThanOrEqual(12);
    expect(listCloudSaves('mechanics').length).toBeGreaterThanOrEqual(3);
    expect(listCloudSaves('inorganic').length).toBeGreaterThanOrEqual(1);
    const ids = CLOUD_SAVES.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const preset of CLOUD_SAVES) {
      expect(preset.title.trim().length).toBeGreaterThan(0);
      expect(preset.description.trim().length).toBeGreaterThan(0);
      expect(preset.textbook.edition).toBe('人教版');
      expect(['初中', '高中']).toContain(preset.textbook.stage);
      expect(preset.textbook.volume.trim().length).toBeGreaterThan(0);
      expect(preset.textbook.chapter.trim().length).toBeGreaterThan(0);
      expect(preset.textbook.section.trim().length).toBeGreaterThan(0);
      const { scene, saved, added, skipped } = restore(preset);
      expect(saved.items.length).toBe(preset.scene.items.length);
      expect(added).toBe(preset.scene.items.length);
      expect(skipped).toBe(0);
      expect(scene.listItems()).toHaveLength(preset.scene.items.length);
      // 场景打开即完整可见：每件物品（含线缆）的包围盒都在初始视野内
      for (const item of scene.listItems()) {
        const def = MODULE_DEFS[preset.moduleId]?.[item.defId];
        if (!def) throw new Error(`缺少物品定义：${item.defId}`);
        if (def.circuit?.kind === 'wire') continue;
        const halfW = def.widthCm / 2;
        const halfH = def.heightCm / 2;
        expect(item.x - halfW).toBeGreaterThanOrEqual(INITIAL_VIEW.minX);
        expect(item.x + halfW).toBeLessThanOrEqual(INITIAL_VIEW.maxX);
        expect(item.y - halfH).toBeGreaterThanOrEqual(INITIAL_VIEW.minY);
        expect(item.y + halfH).toBeLessThanOrEqual(INITIAL_VIEW.maxY);
      }
    }
  });

  it('教材同步信息按教材顺序排列：电学从九年级到高中必修第三册，力学从八年级到选择性必修第一册', () => {
    expect(listCloudSaves('electricity').map((preset) => preset.textbook.stage)).toEqual([
      ...Array<string>(11).fill('初中'),
      '高中',
    ]);
    expect(new Set(listCloudSaves('electricity').slice(0, 11).map((preset) => preset.textbook.volume))).toEqual(
      new Set(['九年级全一册']),
    );
    expect(listCloudSaves('electricity').at(-1)?.textbook).toMatchObject({
      stage: '高中',
      volume: '必修第三册',
      chapter: '第十二章 电能 能量守恒定律',
      section: '第3节 实验：电池电动势和内阻的测量',
    });
    expect(listCloudSaves('mechanics').map((preset) => preset.textbook.volume)).toEqual([
      '八年级上册',
      '必修第一册',
      '选择性必修第一册',
    ]);
    expect(listCloudSaves('inorganic')[0]?.textbook).toMatchObject({
      stage: '初中',
      volume: '九年级上册',
      chapter: '第一单元 走进化学世界',
      section: '课题3 走进化学实验室',
    });
    expect(listCloudSaves('inorganic').map((preset) => preset.textbook.volume)).toEqual([
      '九年级上册',
      '九年级下册',
      '九年级下册',
      '九年级下册',
      '九年级下册',
    ]);
    expect(listCloudSaves('inorganic').slice(1).map((preset) => preset.textbook.section)).toEqual([
      '课题2 酸和碱的中和反应',
      '课题1 生活中常见的盐',
      '课题1 生活中常见的盐',
      '课题1 生活中常见的盐',
    ]);
  });

  it('电学实验的导线两端均指向存在的元件接线柱，长度与端点间距一致且不含求解器读数', () => {
    for (const preset of listCloudSaves('electricity')) {
      const { scene } = restore(preset);
      for (const item of scene.listItems()) {
        if (item.state.kind !== 'circuit') continue;
        const circuit = item.state.circuit;
        for (const key of ['brightness', 'reading', 'overRange', 'voltageV', 'currentA', 'powerW'] as const) {
          expect(circuit[key]).toBeUndefined();
        }
        const def = ELECTRICITY_DEFS[item.defId];
        if (!def || def.circuit?.kind !== 'wire') continue;
        expect(circuit.left).toBeDefined();
        expect(circuit.right).toBeDefined();
        const ends = (['left', 'right'] as const).map((side) => {
          const end = circuit[side];
          if (!end) throw new Error(`${item.id} 的 ${side} 端未连接`);
          const target = itemById(scene, end.itemId);
          const targetDef = ELECTRICITY_DEFS[target.defId];
          const terminal = targetDef ? getTerminals(targetDef).find((entry) => entry.id === end.terminal) : undefined;
          if (!targetDef || !terminal || targetDef.circuit?.kind === 'wire') {
            throw new Error(`${item.id} 的 ${side} 端指向无效接线柱`);
          }
          return terminalWorldPosition(target, terminal);
        });
        const distance = Math.hypot(ends[1]!.x - ends[0]!.x, ends[1]!.y - ends[0]!.y);
        expect(circuit.lengthCm).toBeCloseTo(distance, 2);
      }
    }
  });
});

describe('电学教材同步实验', () => {
  it('串联电路：开关断开时无电流，闭合后两灯同时发光且电流相等', () => {
    const { scene } = restore(presetById('electricity-series-circuit'));
    const open = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(open.ok).toBe(true);
    expect(branch(open, 'series-l1')?.brightness ?? 0).toBeCloseTo(0, 9);
    expect(branch(open, 'series-l2')?.brightness ?? 0).toBeCloseTo(0, 9);

    closeSwitch(scene, 'series-switch');
    const closed = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(closed.ok).toBe(true);
    const current = 3 / (0.4 + BULB_2_5_OHM + BULB_3_8_OHM);
    expect(currentOf(closed, 'series-l1')).toBeCloseTo(current, 9);
    expect(currentOf(closed, 'series-l2')).toBeCloseTo(current, 9);
    expect(branch(closed, 'series-l1')?.brightness ?? 0).toBeGreaterThan(0.1);
    expect(branch(closed, 'series-l2')?.brightness ?? 0).toBeGreaterThan(0.1);
  });

  it('并联电路：两支路电压相等，电阻较小的灯泡电流较大，两支路电流之和等于干路电流', () => {
    const { scene } = restore(presetById('electricity-parallel-circuit'));
    const open = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(open.ok).toBe(true);
    expect(branch(open, 'parallel-l1')?.brightness ?? 0).toBeCloseTo(0, 9);

    closeSwitch(scene, 'parallel-switch');
    const solution = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(solution.ok).toBe(true);
    const rParallel = 1 / (1 / BULB_3_8_OHM + 1 / BULB_6_OHM);
    const total = 3 / (0.4 + rParallel);
    const voltage = total * rParallel;
    expect(currentOf(solution, 'parallel-l1')).toBeCloseTo(voltage / BULB_3_8_OHM, 9);
    expect(currentOf(solution, 'parallel-l2')).toBeCloseTo(voltage / BULB_6_OHM, 9);
    expect(Math.abs(branch(solution, 'parallel-l1')?.voltageV ?? Number.NaN)).toBeCloseTo(voltage, 9);
    expect(Math.abs(branch(solution, 'parallel-l2')?.voltageV ?? Number.NaN)).toBeCloseTo(voltage, 9);
    // 6 V 3 W 灯泡电阻 12 Ω 略小于 3.8 V 1.14 W 的 12.67 Ω，支路电流更大
    expect(currentOf(solution, 'parallel-l2')).toBeGreaterThan(currentOf(solution, 'parallel-l1'));
    expect(currentOf(solution, 'parallel-l1') + currentOf(solution, 'parallel-l2')).toBeCloseTo(total, 9);
    expect(branch(solution, 'parallel-l1')?.brightness ?? 0).toBeGreaterThan(0.2);
    expect(branch(solution, 'parallel-l2')?.brightness ?? 0).toBeGreaterThan(0.1);
  });

  it('探究串联电路中各处电流的关系：电流表与两灯电流相同且不超量程', () => {
    const { scene } = restore(presetById('electricity-series-current'));
    const solution = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(solution.ok).toBe(true);
    const current = 3 / (0.4 + AMMETER_OHM + BULB_2_5_OHM + BULB_3_8_OHM);
    expect(readingOf(solution, 'sc-ammeter')).toBeCloseTo(current, 9);
    expect(branch(solution, 'sc-ammeter')?.overRange).toBe(false);
    expect(currentOf(solution, 'sc-l1')).toBeCloseTo(current, 9);
    expect(currentOf(solution, 'sc-l2')).toBeCloseTo(current, 9);
  });

  it('探究并联电路中干路电流与支路电流的关系：干路电流等于两支路电流之和', () => {
    const { scene } = restore(presetById('electricity-parallel-current'));
    const solution = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(solution.ok).toBe(true);
    const rParallel = 1 / (1 / BULB_2_5_OHM + 1 / BULB_3_8_OHM);
    const total = 1.5 / (0.2 + AMMETER_OHM + rParallel);
    const voltage = total * rParallel;
    expect(readingOf(solution, 'pc-ammeter')).toBeCloseTo(total, 9);
    expect(branch(solution, 'pc-ammeter')?.overRange).toBe(false);
    expect(currentOf(solution, 'pc-l1')).toBeCloseTo(voltage / BULB_2_5_OHM, 9);
    expect(currentOf(solution, 'pc-l2')).toBeCloseTo(voltage / BULB_3_8_OHM, 9);
    expect(currentOf(solution, 'pc-l1')).toBeGreaterThan(currentOf(solution, 'pc-l2'));
    expect(currentOf(solution, 'pc-l1') + currentOf(solution, 'pc-l2')).toBeCloseTo(readingOf(solution, 'pc-ammeter'), 9);
  });

  it('探究串联电路中电压的规律：两灯电压之比等于电阻之比，且 U1 + U2 等于电源两端电压', () => {
    const { scene } = restore(presetById('electricity-series-voltage'));
    const solution = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(solution.ok).toBe(true);
    const l1WithMeter = parallelWithVoltmeter(BULB_2_5_OHM);
    const current = 3 / (0.4 + l1WithMeter + BULB_3_8_OHM);
    const u1 = current * l1WithMeter;
    const u2 = current * BULB_3_8_OHM;
    expect(readingOf(solution, 'sv-voltmeter')).toBeCloseTo(u1, 6);
    expect(branch(solution, 'sv-voltmeter')?.overRange).toBe(false);
    expect(Math.abs(branch(solution, 'sv-l1')?.voltageV ?? Number.NaN)).toBeCloseTo(u1, 6);
    expect(Math.abs(branch(solution, 'sv-l2')?.voltageV ?? Number.NaN)).toBeCloseTo(u2, 6);
    expect(u1 + u2).toBeCloseTo(3 - current * 0.4, 6);
    expect(u2).toBeGreaterThan(u1);
  });

  it('探究并联电路中电压的规律：电压表读数等于两支路电压且不超量程', () => {
    const { scene } = restore(presetById('electricity-parallel-voltage'));
    const solution = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(solution.ok).toBe(true);
    const l1WithMeter = parallelWithVoltmeter(BULB_3_8_OHM);
    const rParallel = 1 / (1 / l1WithMeter + 1 / BULB_6_OHM);
    const total = 3 / (0.4 + rParallel);
    const voltage = total * rParallel;
    expect(readingOf(solution, 'pv-voltmeter')).toBeCloseTo(voltage, 6);
    expect(branch(solution, 'pv-voltmeter')?.overRange).toBe(false);
    expect(Math.abs(branch(solution, 'pv-l1')?.voltageV ?? Number.NaN)).toBeCloseTo(voltage, 6);
    expect(Math.abs(branch(solution, 'pv-l2')?.voltageV ?? Number.NaN)).toBeCloseTo(voltage, 6);
    expect(currentOf(solution, 'pv-l2')).toBeGreaterThan(currentOf(solution, 'pv-l1'));
  });

  it('用滑动变阻器改变小灯泡的亮度：接入阻值从 10 Ω 调到 0 Ω 时电流与亮度增大', () => {
    const { scene } = restore(presetById('electricity-rheostat-bulb'));
    const initial = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(initial.ok).toBe(true);
    const low = 3 / (0.4 + AMMETER_OHM + 10 + BULB_2_5_OHM);
    expect(readingOf(initial, 'rb-ammeter')).toBeCloseTo(low, 9);
    expect(branch(initial, 'rb-ammeter')?.overRange).toBe(false);
    expect(branch(initial, 'rb-bulb')?.brightness ?? 0).toBeGreaterThan(0.15);

    setCircuitParams(scene, 'rb-rheostat', { resistanceOhm: 0 });
    const changed = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(changed.ok).toBe(true);
    const high = 3 / (0.4 + AMMETER_OHM + 0.01 + BULB_2_5_OHM);
    expect(readingOf(changed, 'rb-ammeter')).toBeCloseTo(high, 9);
    expect(readingOf(changed, 'rb-ammeter')).toBeGreaterThan(readingOf(initial, 'rb-ammeter'));
    expect(branch(changed, 'rb-bulb')?.brightness ?? 0).toBeGreaterThan(branch(initial, 'rb-bulb')?.brightness ?? 1);
    expect(branch(changed, 'rb-ammeter')?.overRange).toBe(false);
  });

  it('探究电流与电压的关系：5 Ω 定值电阻的电压随变阻器调小而增大，电流与电压之比保持为电阻', () => {
    const { scene } = restore(presetById('electricity-current-voltage'));
    const initial = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(initial.ok).toBe(true);
    const target = parallelWithVoltmeter(5);
    const low = 3 / (0.4 + AMMETER_OHM + 10 + target);
    expect(readingOf(initial, 'cv-ammeter')).toBeCloseTo(low, 9);
    expect(readingOf(initial, 'cv-voltmeter')).toBeCloseTo(low * target, 6);
    expect(branch(initial, 'cv-ammeter')?.overRange).toBe(false);
    expect(branch(initial, 'cv-voltmeter')?.overRange).toBe(false);

    setCircuitParams(scene, 'cv-rheostat', { resistanceOhm: 0 });
    const changed = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(changed.ok).toBe(true);
    const high = 3 / (0.4 + AMMETER_OHM + 0.01 + target);
    expect(readingOf(changed, 'cv-ammeter')).toBeCloseTo(high, 9);
    expect(readingOf(changed, 'cv-voltmeter')).toBeCloseTo(high * target, 6);
    expect(readingOf(changed, 'cv-ammeter')).toBeLessThan(0.6);
    expect(readingOf(changed, 'cv-voltmeter')).toBeLessThan(3);
    expect(branch(changed, 'cv-voltmeter')?.overRange).toBe(false);
    // 电流与电压之比始终等于定值电阻 5 Ω（电压表内阻并联后约 4.9975 Ω）
    expect(readingOf(changed, 'cv-voltmeter') / readingOf(changed, 'cv-ammeter')).toBeCloseTo(5, 2);
  });

  it('探究电流与电阻的关系：5 Ω 电阻旁另备 10 Ω、15 Ω 电阻，调节变阻器可使 5 Ω 两端电压保持 1.5 V', () => {
    const { scene } = restore(presetById('electricity-current-resistance'));
    const initial = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(initial.ok).toBe(true);
    expect(itemById(scene, 'cr-extra-10').state.kind).toBe('circuit');
    expect(itemById(scene, 'cr-extra-15').state.kind).toBe('circuit');
    // 备用电阻未接入电路，电流与电压为 0
    expect(currentOf(initial, 'cr-extra-10')).toBe(0);
    expect(currentOf(initial, 'cr-extra-15')).toBe(0);
    expect(branch(initial, 'cr-extra-10')?.voltageV).toBe(0);
    expect(branch(initial, 'cr-extra-15')?.voltageV).toBe(0);
    const target = parallelWithVoltmeter(5);
    const initialCurrent = 3 / (0.4 + AMMETER_OHM + 10 + target);
    expect(readingOf(initial, 'cr-ammeter')).toBeCloseTo(initialCurrent, 9);
    expect(readingOf(initial, 'cr-voltmeter')).toBeCloseTo(initialCurrent * target, 6);

    // 使 5 Ω 电阻两端电压保持 1.5 V 所需的变阻器阻值（计入电压表分流与电表内阻）
    const wantedCurrent = 1.5 / target;
    const rheostatOhm = 3 / wantedCurrent - 0.4 - AMMETER_OHM - target;
    setCircuitParams(scene, 'cr-rheostat', { resistanceOhm: Number(rheostatOhm.toFixed(3)) });
    const adjusted = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(adjusted.ok).toBe(true);
    expect(readingOf(adjusted, 'cr-ammeter')).toBeCloseTo(wantedCurrent, 2);
    expect(readingOf(adjusted, 'cr-voltmeter')).toBeCloseTo(1.5, 2);
    expect(branch(adjusted, 'cr-ammeter')?.overRange).toBe(false);
    expect(branch(adjusted, 'cr-voltmeter')?.overRange).toBe(false);
  });

  it('伏安法测电阻：10 Ω 待测电阻的电压与电流之比等于待测电阻，调节变阻器前后均不超量程', () => {
    const { scene } = restore(presetById('electricity-volt-ampere-resistance'));
    const initial = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(initial.ok).toBe(true);
    const target = parallelWithVoltmeter(10);
    const initialCurrent = 3 / (0.4 + AMMETER_OHM + 10 + target);
    expect(readingOf(initial, 'va-ammeter')).toBeCloseTo(initialCurrent, 9);
    expect(readingOf(initial, 'va-voltmeter')).toBeCloseTo(initialCurrent * target, 6);
    expect(readingOf(initial, 'va-voltmeter') / readingOf(initial, 'va-ammeter')).toBeCloseTo(target, 6);
    expect(branch(initial, 'va-ammeter')?.overRange).toBe(false);
    expect(branch(initial, 'va-voltmeter')?.overRange).toBe(false);

    setCircuitParams(scene, 'va-rheostat', { resistanceOhm: 0 });
    const changed = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(changed.ok).toBe(true);
    const changedCurrent = 3 / (0.4 + AMMETER_OHM + 0.01 + target);
    expect(readingOf(changed, 'va-ammeter')).toBeCloseTo(changedCurrent, 9);
    expect(readingOf(changed, 'va-voltmeter')).toBeCloseTo(changedCurrent * target, 6);
    expect(readingOf(changed, 'va-ammeter')).toBeLessThan(0.6);
    expect(readingOf(changed, 'va-voltmeter')).toBeLessThan(3);
    expect(branch(changed, 'va-voltmeter')?.overRange).toBe(false);
    expect(readingOf(changed, 'va-voltmeter') / readingOf(changed, 'va-ammeter')).toBeCloseTo(target, 6);
  });

  it('测量小灯泡的电功率：调节变阻器使电压表示数为 2.5 V 时电流约 0.3 A，实际功率达到额定功率', () => {
    const { scene } = restore(presetById('electricity-bulb-power'));
    const initial = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(initial.ok).toBe(true);
    expect(readingOf(initial, 'bp-voltmeter')).toBeLessThan(2.5);
    expect(branch(initial, 'bp-target')?.brightness ?? 0).toBeLessThan(1);

    // 使灯泡两端电压为 2.5 V 所需的变阻器阻值（计入电压表分流与电表内阻）
    const bulbWithMeter = parallelWithVoltmeter(BULB_2_5_OHM);
    const totalCurrent = 2.5 / bulbWithMeter;
    const rheostatOhm = 3 / totalCurrent - 0.4 - AMMETER_OHM - bulbWithMeter;
    expect(rheostatOhm).toBeGreaterThan(0);
    expect(rheostatOhm).toBeLessThan(20);
    setCircuitParams(scene, 'bp-rheostat', { resistanceOhm: Number(rheostatOhm.toFixed(3)) });
    const rated = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(rated.ok).toBe(true);
    expect(readingOf(rated, 'bp-voltmeter')).toBeCloseTo(2.5, 2);
    expect(readingOf(rated, 'bp-ammeter')).toBeCloseTo(0.3, 2);
    expect(branch(rated, 'bp-target')?.brightness ?? 0).toBeCloseTo(1, 2);
    expect(branch(rated, 'bp-ammeter')?.overRange).toBe(false);
    expect(branch(rated, 'bp-voltmeter')?.overRange).toBe(false);

    setCircuitParams(scene, 'bp-rheostat', { resistanceOhm: 0 });
    const above = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(above.ok).toBe(true);
    expect(readingOf(above, 'bp-voltmeter')).toBeGreaterThan(2.5);
    expect(readingOf(above, 'bp-voltmeter')).toBeLessThan(3);
    expect(branch(above, 'bp-voltmeter')?.overRange).toBe(false);
  });

  it('测量电池电动势和内阻：电压表并联在电池两端，U 随 I 增大而减小且 ΔU/ΔI 等于内阻约 1 Ω', () => {
    const { scene } = restore(presetById('electricity-emf-internal-resistance'));
    const battery = itemById(scene, 'emf-battery');
    if (battery.state.kind !== 'circuit') throw new Error('电池状态不正确');
    expect(battery.state.circuit.params?.resistanceOhm).toBe(1);

    const first = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(first.ok).toBe(true);
    // 电压表内阻与外部支路（20 Ω + 0.05 Ω）并联在电池两端
    const v1 = 3 / (1 + 1 / (20 + AMMETER_OHM) + 1 / VOLTMETER_OHM);
    expect(readingOf(first, 'emf-voltmeter')).toBeCloseTo(v1, 6);
    expect(readingOf(first, 'emf-ammeter')).toBeCloseTo(v1 / (20 + AMMETER_OHM), 9);
    expect(branch(first, 'emf-ammeter')?.overRange).toBe(false);
    expect(branch(first, 'emf-voltmeter')?.overRange).toBe(false);

    setCircuitParams(scene, 'emf-rheostat', { resistanceOhm: 5 });
    const second = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(second.ok).toBe(true);
    const v2 = 3 / (1 + 1 / (5 + AMMETER_OHM) + 1 / VOLTMETER_OHM);
    const i2 = v2 / (5 + AMMETER_OHM);
    expect(readingOf(second, 'emf-voltmeter')).toBeCloseTo(v2, 6);
    expect(readingOf(second, 'emf-ammeter')).toBeCloseTo(i2, 9);
    expect(readingOf(second, 'emf-ammeter')).toBeLessThan(0.6);
    expect(branch(second, 'emf-ammeter')?.overRange).toBe(false);
    expect(branch(second, 'emf-voltmeter')?.overRange).toBe(false);
    const slope = (readingOf(second, 'emf-voltmeter') - readingOf(first, 'emf-voltmeter')) /
      (readingOf(second, 'emf-ammeter') - readingOf(first, 'emf-ammeter'));
    expect(slope).toBeCloseTo(-1, 1);
  });
});

describe('力学教材同步实验', () => {
  it('测量小车沿斜面下滑的平均速度：小车贴合坡面绑定到斜面，释放后沿坡面匀加速下滑', () => {
    const preset = presetById('mechanics-average-speed');
    const { scene } = restore(preset);
    const cart = itemById(scene, 'speed-cart');
    const bindings = buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
    expect(bindings).toHaveLength(1);
    const binding = bindings[0]!;
    expect(binding.kind).toBe('incline');
    expect(binding.angleRad).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
    expect(binding.friction).toEqual(FRICTION_CART);
    expect(binding.massKg).toBe(1);
    expect(cart.rotation).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
    expect(itemById(scene, 'speed-ruler')).toBeDefined();
    const startSM = worldToTrackM(binding, cart.x, cart.y);
    expect(startSM).toBeGreaterThan(0);

    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    const startX = cart.x;
    const startY = cart.y;
    sim.play();
    advance(sim, 0.2);
    const readout = sim.getReadout(cart.id);
    expect(readout).not.toBeNull();
    if (!readout) return;
    expect(readout.displacementM).toBeLessThan(0);
    expect(readout.velocityMps).toBeLessThan(0);
    expect(readout.accelerationMps2).toBeCloseTo(-9.8 * (Math.sin(INCLINE_ANGLE_RAD) - 0.05 * Math.cos(INCLINE_ANGLE_RAD)), 4);
    expect(cart.x).toBeGreaterThan(startX);
    expect(cart.y).toBeGreaterThan(startY);
  });

  it('探究弹簧弹力与形变量的关系：钩码挂在弹簧下端静止，弹力 4.9 N 与重力平衡、伸长量 9.8 cm', () => {
    const preset = presetById('mechanics-spring-force');
    const { scene } = restore(preset);
    const weight = itemById(scene, 'hook-weight');
    const bindings = buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
    // 刻度尺不是受力物体，不参与绑定
    expect(bindings).toHaveLength(1);
    const binding = bindings[0]!;
    expect(binding.kind).toBe('vertical-spring');
    expect(binding.angleRad).toBeCloseTo(Math.PI / 2, 12);
    expect(binding.massKg).toBe(0.5);
    expect(worldToTrackM(binding, weight.x, weight.y)).toBeCloseTo(-0.178, 9);

    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    const readout = sim.getReadout(weight.id);
    expect(readout?.springExtensionM).toBeCloseTo(0.098, 9);
    expect(readout?.forces.springForceN).toBeCloseTo(4.9, 9);
    expect(readout?.forces.netForceN ?? Number.NaN).toBeCloseTo(0, 9);
    expect(readout?.accelerationMps2 ?? Number.NaN).toBeCloseTo(0, 9);

    // 把钩码下移 1 cm：伸长量变为 10.8 cm，弹力按 50 N/m 增大到 5.4 N
    weight.y = 8.8;
    const moved = new MechanicsSimulation(scene, MECHANICS_DEFS);
    const movedReadout = moved.getReadout(weight.id);
    expect(movedReadout?.springExtensionM).toBeCloseTo(0.108, 9);
    expect(movedReadout?.forces.springForceN).toBeCloseTo(5.4, 9);
    expect(movedReadout?.forces.netForceN ?? Number.NaN).toBeCloseTo(5.4 - 0.5 * 9.8, 9);
  });

  it('弹簧振子：小车连接水平弹簧，初始伸长 8 cm 并受指向平衡位置的弹力与摩擦', () => {
    const preset = presetById('mechanics-spring-oscillator');
    const { scene } = restore(preset);
    const cart = itemById(scene, 'oscillator-cart');
    const bindings = buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
    expect(bindings).toHaveLength(1);
    const binding = bindings[0]!;
    expect(binding.kind).toBe('horizontal-spring');
    expect(binding.friction).toEqual(FRICTION_CART);
    expect(binding.spring).toMatchObject({ itemId: 'oscillator-spring', stiffnessNPerM: 50, naturalLengthM: 0.08 });
    expect(worldToTrackM(binding, cart.x, cart.y)).toBeCloseTo(0.16, 9);

    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    const readout = sim.getReadout(cart.id);
    expect(readout?.springExtensionM).toBeCloseTo(0.08, 9);
    expect(readout?.forces.springForceN).toBeCloseTo(-4, 9);
    // 动摩擦 0.05 × 1 kg × 9.8 = 0.49 N，方向与运动趋势相反（向右为正）
    expect(readout?.forces.netForceN).toBeCloseTo(-4 + 0.49, 9);
    sim.play();
    advance(sim, 0.1);
    expect(cart.x).toBeLessThan(2);
    expect(cart.y).toBeCloseTo(0, 9);
  });
});

describe('无机化学教材同步实验', () => {
  it('量取并转移 40 mL 水：量筒盛有 40 mL 水，可全部倒入空烧杯', () => {
    const { scene } = restore(presetById('inorganic-measure-transfer'));
    const cylinder = itemById(scene, 'transfer-cylinder');
    const beaker = itemById(scene, 'transfer-beaker');
    if (cylinder.state.kind !== 'container' || beaker.state.kind !== 'container') {
      throw new Error('预设容器状态不正确');
    }
    expect(liquidVolumeMl(cylinder.state.container)).toBeCloseTo(40, 6);
    expect(liquidVolumeMl(beaker.state.container)).toBe(0);

    const result = pourLiquid(cylinder.state.container, beaker.state.container, 1000);
    expect(result.movedMl).toBeCloseTo(40, 6);
    expect(liquidVolumeMl(cylinder.state.container)).toBeCloseTo(0, 6);
    expect(liquidVolumeMl(beaker.state.container)).toBeCloseTo(40, 6);
  });

  it('每个化学预设都带一份盛液容器与一瓶标准装量试剂，初始不含反应历史', () => {
    const ids = listCloudSaves('inorganic').filter((preset) => preset.id !== 'inorganic-measure-transfer');
    expect(ids).toHaveLength(4);
    for (const preset of ids) {
      const { scene } = restore(preset);
      const items = scene.listItems();
      const bottles = items.filter((item) => ITEM_DEFS[item.defId]?.reagent);
      const vessels = items.filter((item) => ITEM_DEFS[item.defId]?.capacityMl && !ITEM_DEFS[item.defId]?.reagent);
      expect(bottles, preset.id).toHaveLength(1);
      expect(vessels, preset.id).toHaveLength(1);
      const bottle = containerOf(scene, bottles[0]!.id);
      expect(liquidVolumeMl(bottle)).toBeCloseTo(80, 4);
      const vessel = containerOf(scene, vessels[0]!.id);
      expect(liquidVolumeMl(vessel)).toBeGreaterThan(10);
      expect(vessel.reactionHistory).toBeUndefined();
      expect(bottle.reactionHistory).toBeUndefined();
    }
  });

  it('氢氧化钠溶液与稀盐酸的中和反应：倒入后完全中和、生成氯化钠并明显放热升温', () => {
    const { scene } = restore(presetById('inorganic-neutralization'));
    const beaker = containerOf(scene, 'neutral-beaker');
    expect(molesIn(beaker, 'hcl-aq')).toBeCloseTo(0.04, 6);
    expect(liquidVolumeMl(beaker)).toBeCloseTo(40, 4);
    const startTemp = beaker.tempK;

    const outcome = pourAndSettle('neutral-naoh', 'neutral-beaker', scene);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions.map((record) => record.equation)).toEqual(['HCl + NaOH → H2O + NaCl']);
    expect(outcome.solidProducedMoles).toEqual({});
    expect(outcome.gasProducedMoles).toEqual({});
    expect(molesIn(beaker, 'hcl-aq')).toBeLessThan(1e-4);
    expect(molesIn(beaker, 'naoh-aq')).toBeGreaterThan(0.035);
    expect(molesIn(beaker, 'nacl-aq')).toBeGreaterThan(0.039);
    expect(outcome.deltaTemperatureK).toBeGreaterThan(3);
    expect(beaker.tempK).toBeGreaterThan(startTemp + 3);
    expect(beaker.reactionHistory?.map((record) => record.extentMol)[0]).toBeGreaterThan(0.039);
  });

  it('碳酸钠溶液与稀盐酸反应：产生二氧化碳气泡并从敞口容器逸出', () => {
    const { scene } = restore(presetById('inorganic-carbonate-acid'));
    const flask = containerOf(scene, 'carbonate-flask');
    expect(molesIn(flask, 'na2co3-aq')).toBeCloseTo(0.015, 6);

    const outcome = pourAndSettle('carbonate-hcl', 'carbonate-flask', scene);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions.map((record) => record.equation)).toEqual(['2HCl + Na2CO3 → H2O + CO2 + 2NaCl']);
    expect(outcome.gasProducedMoles.co2).toBeGreaterThan(0.014);
    expect(outcome.ventedMoles.co2).toBeGreaterThan(0.014);
    expect(molesIn(flask, 'na2co3-aq')).toBeLessThan(1e-4);
    expect(molesIn(flask, 'co2')).toBeLessThan(1e-6);
    expect(molesIn(flask, 'nacl-aq')).toBeGreaterThan(0.028);
    expect(molesIn(flask, 'hcl-aq')).toBeCloseTo(0.05, 2);
  });

  it('硫酸铜溶液与氢氧化钠溶液反应：生成蓝色氢氧化铜沉淀并放热', () => {
    const { scene } = restore(presetById('inorganic-copper-hydroxide'));
    const beaker = containerOf(scene, 'copper-beaker');
    expect(molesIn(beaker, 'cuso4-aq')).toBeCloseTo(0.01, 6);
    expect(liquidVolumeMl(beaker)).toBeCloseTo(20, 4);

    const outcome = pourAndSettle('copper-naoh', 'copper-beaker', scene);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions.map((record) => record.equation)).toEqual(['CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4']);
    expect(outcome.solidProducedMoles.cuoh2).toBeGreaterThan(0.009);
    expect(outcome.solidProducedMoles.cuoh2).toBeLessThan(0.011);
    expect(outcome.gasProducedMoles).toEqual({});
    expect(molesIn(beaker, 'cuoh2')).toBeCloseTo(0.01, 2);
    expect(molesIn(beaker, 'cuso4-aq')).toBeLessThan(0.0005);
    expect(molesIn(beaker, 'na2so4-aq')).toBeGreaterThan(0.009);
    expect(outcome.deltaTemperatureK).toBeGreaterThan(1);
  });

  it('稀硫酸与氯化钡溶液反应：生成白色硫酸钡沉淀', () => {
    const { scene } = restore(presetById('inorganic-barium-sulfate'));
    const beaker = containerOf(scene, 'barium-beaker');
    expect(molesIn(beaker, 'h2so4-aq')).toBeCloseTo(0.015, 6);

    const outcome = pourAndSettle('barium-bacl2', 'barium-beaker', scene);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions.map((record) => record.equation)).toEqual(['BaCl2 + H2SO4 → 2HCl + BaSO4']);
    expect(outcome.solidProducedMoles.baso4).toBeGreaterThan(0.014);
    expect(outcome.solidProducedMoles.baso4).toBeLessThan(0.016);
    expect(molesIn(beaker, 'baso4')).toBeCloseTo(0.015, 2);
    expect(molesIn(beaker, 'h2so4-aq')).toBeLessThan(0.0005);
  });
});
