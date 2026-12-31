import { Scene, type Item } from '../../src/core/scene';
import { INITIAL_VIEW } from '../../src/data/bench';
import type { ItemDef } from '../../src/data/items';
import { ITEM_DEFS } from '../../src/data/items';
import { liquidVolumeMl } from '../../src/chem/container';
import { pourLiquid } from '../../src/chem/pour';
import { solveSceneCircuit, type CircuitBranchResult, type CircuitSolution } from '../../src/electricity/circuit';
import { getTerminals, terminalWorldPosition } from '../../src/electricity/spec';
import { buildMechanicsBindings, worldToTrackM } from '../../src/mechanics/binding';
import { FRICTION_CART, FRICTION_WOOD } from '../../src/mechanics/presets';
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

function presetById(id: string): CloudSave {
  const preset = CLOUD_SAVES.find((entry) => entry.id === id);
  if (!preset) throw new Error(`缺少课程预设：${id}`);
  return preset;
}

/** 模拟「写入存档再读出」的 JSON 往返，并按板块物品定义还原到新场景。 */
function restore(preset: CloudSave): { scene: Scene; saved: SavedScene; added: number; skipped: number } {
  const defs = MODULE_DEFS[preset.moduleId];
  if (!defs) throw new Error(`未知板块：${preset.moduleId}`);
  const saved = parseSavedScene(JSON.parse(JSON.stringify(preset.scene)));
  if (!saved) throw new Error(`预设 ${preset.id} 未通过快照校验`);
  const scene = new Scene();
  const result = restoreScene(scene, saved, defs);
  return { scene, saved, added: result.added, skipped: result.skipped };
}

function itemById(scene: Scene, id: string): Item {
  const item = scene.getItem(id);
  if (!item) throw new Error(`场景缺少物品：${id}`);
  return item;
}

function branch(solution: CircuitSolution, itemId: string): CircuitBranchResult | undefined {
  return solution.branches.find((entry) => entry.itemId === itemId);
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

describe('课程预设云存档目录', () => {
  it('三个板块均有预设，id 唯一、标题与说明非空，快照可序列化并通过校验', () => {
    expect(listCloudSaves('electricity').length).toBeGreaterThanOrEqual(3);
    expect(listCloudSaves('mechanics').length).toBeGreaterThanOrEqual(3);
    expect(listCloudSaves('inorganic').length).toBeGreaterThanOrEqual(1);
    const ids = CLOUD_SAVES.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const preset of CLOUD_SAVES) {
      expect(preset.title.trim().length).toBeGreaterThan(0);
      expect(preset.description.trim().length).toBeGreaterThan(0);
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

  it('电学预设的导线两端均指向存在的元件接线柱，长度与端点间距一致且不含求解器读数', () => {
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

  it('伏安法预设：开关断开时无电流，闭合后电流表、电压表与灯泡亮度符合全电路欧姆定律', () => {
    const { scene } = restore(presetById('electricity-series-bulb'));
    const open = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(open.ok).toBe(true);
    expect(branch(open, 'series-switch')).toBeUndefined();
    expect(branch(open, 'series-ammeter')?.meterReading).toBeCloseTo(0, 9);
    expect(branch(open, 'series-bulb')?.brightness).toBeCloseTo(0, 9);

    closeSwitch(scene, 'series-switch');
    const closed = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(closed.ok).toBe(true);
    const rBulb = 2.5 / 0.3;
    const rVoltmeter = 10000;
    const rParallel = 1 / (1 / rBulb + 1 / rVoltmeter);
    const current = 1.5 / (0.2 + 0.05 + rParallel);
    const bulbVoltage = current * rParallel;

    const ammeter = branch(closed, 'series-ammeter');
    expect(ammeter?.meterReading).toBeCloseTo(current, 9);
    expect(ammeter?.overRange).toBe(false);
    const voltmeter = branch(closed, 'series-voltmeter');
    expect(voltmeter?.meterReading).toBeCloseTo(bulbVoltage, 9);
    expect(voltmeter?.overRange).toBe(false);
    // 预设中电池正极朝左，电流由灯泡右端流入，支路电压按元件朝向取负，比较绝对值
    expect(Math.abs(branch(closed, 'series-bulb')?.voltageV ?? Number.NaN)).toBeCloseTo(bulbVoltage, 9);
    expect(branch(closed, 'series-bulb')?.brightness).toBeCloseTo((bulbVoltage * bulbVoltage) / rBulb / 0.75, 6);
    expect(bulbVoltage).toBeGreaterThan(1.4);
    expect(bulbVoltage).toBeLessThan(1.5);
  });

  it('并联电阻预设：两支路电压相等，10 Ω 支路电流是 20 Ω 支路的 2 倍', () => {
    const { scene } = restore(presetById('electricity-parallel-resistors'));
    const solution = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(solution.ok).toBe(true);
    const rParallel = 1 / (1 / 10 + 1 / 20);
    const total = 3 / (0.4 + rParallel);
    const r1 = branch(solution, 'parallel-r1');
    const r2 = branch(solution, 'parallel-r2');
    expect(r1?.currentA).toBeCloseTo((total * rParallel) / 10, 9);
    expect(r2?.currentA).toBeCloseTo((total * rParallel) / 20, 9);
    expect(r1?.currentA).toBeCloseTo((r2?.currentA ?? 0) * 2, 9);
    expect(r1?.voltageV).toBeCloseTo(r2?.voltageV ?? Number.NaN, 9);
    expect(branch(solution, 'parallel-battery')?.currentA).toBeCloseTo(total, 9);
  });

  it('滑动变阻器预设：接入阻值从 10 Ω 调到 0 Ω 时干路电流增大', () => {
    const { scene } = restore(presetById('electricity-rheostat-current'));
    const initial = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(initial.ok).toBe(true);
    const low = 3 / (0.4 + 10 + 10 + 0.05);
    const initialReading = branch(initial, 'rheostat-ammeter')?.meterReading ?? Number.NaN;
    expect(initialReading).toBeCloseTo(low, 9);
    expect(branch(initial, 'rheostat-ammeter')?.overRange).toBe(false);

    setCircuitParams(scene, 'rheostat-rheostat', { resistanceOhm: 0 });
    const changed = solveSceneCircuit(scene, ELECTRICITY_DEFS);
    expect(changed.ok).toBe(true);
    const high = 3 / (0.4 + 0.01 + 10 + 0.05);
    const changedReading = branch(changed, 'rheostat-ammeter')?.meterReading ?? Number.NaN;
    expect(changedReading).toBeCloseTo(high, 9);
    expect(changedReading).toBeGreaterThan(initialReading);
    expect(branch(changed, 'rheostat-ammeter')?.overRange).toBe(false);
  });
});

describe('力学预设云存档', () => {
  it('斜面预设：小车贴合坡面绑定到斜面，释放后沿坡面向下匀加速', () => {
    const preset = presetById('mechanics-incline-cart');
    const { scene } = restore(preset);
    const cart = itemById(scene, 'incline-cart');
    const bindings = buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
    expect(bindings).toHaveLength(1);
    const binding = bindings[0]!;
    expect(binding.kind).toBe('incline');
    expect(binding.angleRad).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
    expect(binding.friction).toEqual(FRICTION_CART);
    expect(binding.massKg).toBe(1);
    expect(cart.rotation).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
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

  it('水平弹簧预设：小车连接水平弹簧，初始伸长 8 cm 并受指向平衡位置的弹力与摩擦', () => {
    const preset = presetById('mechanics-horizontal-spring');
    const { scene } = restore(preset);
    const cart = itemById(scene, 'spring-h-cart');
    const bindings = buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
    expect(bindings).toHaveLength(1);
    const binding = bindings[0]!;
    expect(binding.kind).toBe('horizontal-spring');
    expect(binding.friction).toEqual(FRICTION_CART);
    expect(binding.spring).toMatchObject({ itemId: 'spring-h-spring', stiffnessNPerM: 50, naturalLengthM: 0.08 });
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

  it('竖直弹簧预设：钩码挂在弹簧正下方，弹力小于重力时释放后向下运动', () => {
    const preset = presetById('mechanics-vertical-spring');
    const { scene } = restore(preset);
    const weight = itemById(scene, 'spring-v-weight');
    const bindings = buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
    expect(bindings).toHaveLength(1);
    const binding = bindings[0]!;
    expect(binding.kind).toBe('vertical-spring');
    expect(binding.angleRad).toBeCloseTo(Math.PI / 2, 12);
    expect(binding.friction).toEqual(FRICTION_WOOD);
    expect(worldToTrackM(binding, weight.x, weight.y)).toBeCloseTo(-0.14, 9);

    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    const readout = sim.getReadout(weight.id);
    expect(readout?.springExtensionM).toBeCloseTo(0.06, 9);
    expect(readout?.forces.springForceN).toBeCloseTo(3, 9);
    expect(readout?.forces.netForceN).toBeCloseTo(3 - 0.5 * 9.8, 9);
    sim.play();
    advance(sim, 0.1);
    expect(weight.y).toBeGreaterThan(6);
    expect(weight.x).toBeCloseTo(0, 9);
  });
});

describe('无机化学预设云存档', () => {
  it('量取并转移预设：量筒盛有 40 mL 水，可全部倒入空烧杯', () => {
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
});
