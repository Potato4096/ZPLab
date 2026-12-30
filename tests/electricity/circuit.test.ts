import { createCircuitState, Scene, type Item } from '../../src/core/scene';
import { solveSceneCircuit, type CircuitBranchResult, type CircuitSolution } from '../../src/electricity/circuit';
import type { TerminalId } from '../../src/electricity/types';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';

const DEFS = ELECTRICITY_DEFS;
const R_BULB = 2.5 / 0.3;
const R_AMMETER = 0.05;
const R_BATTERY = 0.2;

function addComponent(scene: Scene, defId: string, options: { closed?: boolean } = {}): Item {
  return scene.addItem({
    defId,
    x: 0,
    y: 0,
    state: {
      kind: 'circuit',
      circuit: createCircuitState(options.closed === undefined ? {} : { closed: options.closed }),
    },
  });
}

function addWire(scene: Scene, left: [string, TerminalId], right: [string, TerminalId]): Item {
  return scene.addItem({
    defId: 'wire',
    x: 20,
    y: 20,
    state: {
      kind: 'circuit',
      circuit: createCircuitState({
        left: { itemId: left[0], terminal: left[1] },
        right: { itemId: right[0], terminal: right[1] },
      }),
    },
  });
}

function branch(solution: CircuitSolution, itemId: string): CircuitBranchResult | undefined {
  return solution.branches.find((entry) => entry.itemId === itemId);
}

/** 串联回路：电池正极 → 开关 → 灯泡 → 电流表“+” → 电流表“−” → 电池负极。 */
function buildSeriesCircuit(closed: boolean) {
  const scene = new Scene();
  const battery = addComponent(scene, 'battery');
  const sw = addComponent(scene, 'switch', { closed });
  const bulb = addComponent(scene, 'bulb');
  const ammeter = addComponent(scene, 'ammeter');
  addWire(scene, [battery.id, 'right'], [sw.id, 'left']);
  addWire(scene, [sw.id, 'right'], [bulb.id, 'left']);
  addWire(scene, [bulb.id, 'right'], [ammeter.id, 'right']);
  addWire(scene, [ammeter.id, 'left'], [battery.id, 'left']);
  return { scene, battery, sw, bulb, ammeter };
}

describe('场景电路求解', () => {
  it('开关断开时回路无电流，灯泡不亮、电表读数为零', () => {
    const { scene, battery, sw, bulb, ammeter } = buildSeriesCircuit(false);
    const solution = solveSceneCircuit(scene, DEFS);
    expect(solution.ok).toBe(true);
    expect(solution.branches).toHaveLength(3);
    expect(branch(solution, sw.id)).toBeUndefined();
    expect(branch(solution, battery.id)?.currentA).toBeCloseTo(0, 9);
    expect(branch(solution, battery.id)?.powerW).toBeCloseTo(0, 9);
    expect(branch(solution, bulb.id)?.currentA).toBeCloseTo(0, 9);
    expect(branch(solution, bulb.id)?.brightness).toBe(0);
    expect(branch(solution, ammeter.id)?.meterReading).toBeCloseTo(0, 9);
    expect(branch(solution, ammeter.id)?.overRange).toBe(false);
  });

  it('开关闭合后形成串联回路：电流、亮度与电表读数符合全电路欧姆定律', () => {
    const { scene, battery, bulb, ammeter } = buildSeriesCircuit(true);
    const solution = solveSceneCircuit(scene, DEFS);
    expect(solution.ok).toBe(true);
    const expectedI = 1.5 / (R_BULB + R_AMMETER + R_BATTERY);

    const ammeterResult = branch(solution, ammeter.id);
    expect(ammeterResult?.meterReading).toBeCloseTo(expectedI, 9);
    expect(ammeterResult?.overRange).toBe(false);
    // 电流表“+”在右，电流从右流入时读数及电流方向均按约定
    expect(ammeterResult?.currentA).toBeCloseTo(-expectedI, 9);

    const bulbResult = branch(solution, bulb.id);
    expect(bulbResult?.currentA).toBeCloseTo(expectedI, 9);
    expect(bulbResult?.voltageV).toBeCloseTo(expectedI * R_BULB, 9);
    expect(bulbResult?.powerW).toBeCloseTo(expectedI * expectedI * R_BULB, 9);
    expect(bulbResult?.brightness).toBeCloseTo((expectedI * expectedI * R_BULB) / (2.5 * 0.3), 9);
    expect(bulbResult?.brightness ?? 1).toBeLessThan(1);

    const batteryResult = branch(solution, battery.id);
    expect(batteryResult?.currentA).toBeCloseTo(expectedI, 9);
    const terminalVoltage = 1.5 - expectedI * R_BATTERY;
    // 电池支路约定：左端（负极）电位减右端（正极）电位
    expect(batteryResult?.voltageV).toBeCloseTo(-terminalVoltage, 9);
    expect(batteryResult?.powerW).toBeCloseTo(-terminalVoltage * expectedI, 9);
    expect(batteryResult?.powerW ?? 0).toBeLessThan(0);
  });

  it('切换开关状态后重新求解得到对应结果', () => {
    const { scene, sw, bulb } = buildSeriesCircuit(false);
    expect(branch(solveSceneCircuit(scene, DEFS), bulb.id)?.brightness).toBe(0);
    if (sw.state.kind === 'circuit') sw.state.circuit.closed = true;
    const closed = solveSceneCircuit(scene, DEFS);
    expect(closed.ok).toBe(true);
    expect(branch(closed, bulb.id)?.brightness ?? 0).toBeGreaterThan(0.3);
    if (sw.state.kind === 'circuit') sw.state.circuit.closed = false;
    expect(branch(solveSceneCircuit(scene, DEFS), bulb.id)?.brightness).toBe(0);
  });

  it('电压表并联在灯泡两端：读数等于灯泡电压，分流极小', () => {
    const { scene, bulb, ammeter } = buildSeriesCircuit(true);
    const voltmeter = addComponent(scene, 'voltmeter');
    addWire(scene, [voltmeter.id, 'right'], [bulb.id, 'left']);
    addWire(scene, [voltmeter.id, 'left'], [bulb.id, 'right']);
    const solution = solveSceneCircuit(scene, DEFS);
    expect(solution.ok).toBe(true);

    const rParallel = 1 / (1 / R_BULB + 1 / 10000);
    const totalCurrent = 1.5 / (rParallel + R_AMMETER + R_BATTERY);
    const bulbVoltage = totalCurrent * rParallel;

    const voltmeterResult = branch(solution, voltmeter.id);
    expect(voltmeterResult?.meterReading).toBeCloseTo(bulbVoltage, 9);
    expect(voltmeterResult?.meterReading).toBeCloseTo(branch(solution, bulb.id)?.voltageV ?? 0, 9);
    expect(voltmeterResult?.overRange).toBe(false);
    expect(branch(solution, ammeter.id)?.meterReading).toBeCloseTo(totalCurrent, 9);
    expect(branch(solution, bulb.id)?.currentA).toBeCloseTo(bulbVoltage / R_BULB, 9);
    // 理想电压表几乎不分流，灯泡电压略低于串联时 1.456 V
    expect(bulbVoltage).toBeGreaterThan(1.4);
  });

  it('导线直接短接电池两端：电流受内阻限制，路端电压为零', () => {
    const scene = new Scene();
    const battery = addComponent(scene, 'battery');
    addWire(scene, [battery.id, 'right'], [battery.id, 'left']);
    const bulb = addComponent(scene, 'bulb');
    // 灯泡也并在电池两端，被短路导线旁路
    addWire(scene, [battery.id, 'right'], [bulb.id, 'left']);
    addWire(scene, [bulb.id, 'right'], [battery.id, 'left']);
    const solution = solveSceneCircuit(scene, DEFS);
    expect(solution.ok).toBe(true);
    const batteryResult = branch(solution, battery.id);
    expect(batteryResult?.currentA).toBeCloseTo(1.5 / R_BATTERY, 9);
    expect(batteryResult?.voltageV).toBeCloseTo(0, 9);
    expect(branch(solution, bulb.id)?.currentA).toBeCloseTo(0, 9);
    expect(branch(solution, bulb.id)?.brightness).toBe(0);
  });

  it('两节电池串联：电动势相加，总内阻增大', () => {
    const scene = new Scene();
    const first = addComponent(scene, 'battery');
    const second = addComponent(scene, 'battery');
    const resistor = addComponent(scene, 'resistor');
    addWire(scene, [first.id, 'right'], [second.id, 'left']);
    addWire(scene, [second.id, 'right'], [resistor.id, 'left']);
    addWire(scene, [resistor.id, 'right'], [first.id, 'left']);
    const solution = solveSceneCircuit(scene, DEFS);
    const expectedI = 3 / (10 + 2 * R_BATTERY);
    expect(solution.ok).toBe(true);
    expect(branch(solution, resistor.id)?.currentA).toBeCloseTo(expectedI, 9);
    expect(branch(solution, resistor.id)?.voltageV).toBeCloseTo(expectedI * 10, 9);
    expect(branch(solution, resistor.id)?.powerW).toBeCloseTo(expectedI * expectedI * 10, 9);
    expect(branch(solution, first.id)?.currentA).toBeCloseTo(expectedI, 9);
    expect(branch(solution, second.id)?.currentA).toBeCloseTo(expectedI, 9);
  });

  it('两个电阻并联：各支路电流相等，总电流为支路之和', () => {
    const scene = new Scene();
    const battery = addComponent(scene, 'battery');
    const r1 = addComponent(scene, 'resistor');
    const r2 = addComponent(scene, 'resistor');
    for (const resistor of [r1, r2]) {
      addWire(scene, [battery.id, 'right'], [resistor.id, 'left']);
      addWire(scene, [resistor.id, 'right'], [battery.id, 'left']);
    }
    const solution = solveSceneCircuit(scene, DEFS);
    const totalCurrent = 1.5 / (R_BATTERY + 5);
    const branchCurrent = totalCurrent / 2;
    expect(solution.ok).toBe(true);
    expect(branch(solution, battery.id)?.currentA).toBeCloseTo(totalCurrent, 9);
    expect(branch(solution, r1.id)?.currentA).toBeCloseTo(branchCurrent, 9);
    expect(branch(solution, r2.id)?.currentA).toBeCloseTo(branchCurrent, 9);
    expect(branch(solution, r1.id)?.voltageV).toBeCloseTo(totalCurrent * 5, 9);
  });

  it('悬空导线与指向无效对象的连接被忽略', () => {
    const { scene, battery, bulb, ammeter } = buildSeriesCircuit(true);
    const before = solveSceneCircuit(scene, DEFS);
    const danglingBoth = addComponent(scene, 'wire');
    const danglingOne = addComponent(scene, 'wire');
    if (danglingOne.state.kind === 'circuit') {
      danglingOne.state.circuit.left = { itemId: battery.id, terminal: 'right' };
    }
    addWire(scene, ['missing-item', 'left'], [bulb.id, 'left']);
    addWire(scene, [danglingBoth.id, 'left'], [battery.id, 'right']);
    const after = solveSceneCircuit(scene, DEFS);
    expect(after.ok).toBe(true);
    expect(branch(after, ammeter.id)?.meterReading).toBeCloseTo(
      branch(before, ammeter.id)?.meterReading ?? 0,
      9,
    );
    expect(branch(after, bulb.id)?.brightness).toBeCloseTo(branch(before, bulb.id)?.brightness ?? 0, 9);
    expect(branch(after, battery.id)?.currentA).toBeCloseTo(branch(before, battery.id)?.currentA ?? 0, 9);
  });

  it('电流表反接时读数为负，串联回路电流正确', () => {
    const scene = new Scene();
    const battery = addComponent(scene, 'battery');
    const ammeter = addComponent(scene, 'ammeter');
    const resistor = addComponent(scene, 'resistor');
    addWire(scene, [battery.id, 'right'], [ammeter.id, 'left']);
    addWire(scene, [ammeter.id, 'right'], [resistor.id, 'left']);
    addWire(scene, [resistor.id, 'right'], [battery.id, 'left']);
    const solution = solveSceneCircuit(scene, DEFS);
    const expectedI = 1.5 / (10 + R_AMMETER + R_BATTERY);
    const reading = branch(solution, ammeter.id)?.meterReading ?? 0;
    expect(reading).toBeCloseTo(-expectedI, 9);
    expect(branch(solution, ammeter.id)?.overRange).toBe(false);
    expect(branch(solution, resistor.id)?.currentA).toBeCloseTo(expectedI, 9);
  });

  it('电流表与电压表超过量程时标记 overRange', () => {
    // 电流表直接接在电池两端：回路仅有电池内阻与电流表内阻，电流 6 A
    const shortScene = new Scene();
    const battery = addComponent(shortScene, 'battery');
    const ammeter = addComponent(shortScene, 'ammeter');
    addWire(shortScene, [battery.id, 'right'], [ammeter.id, 'right']);
    addWire(shortScene, [ammeter.id, 'left'], [battery.id, 'left']);
    const shortSolution = solveSceneCircuit(shortScene, DEFS);
    expect(branch(shortSolution, ammeter.id)?.meterReading).toBeCloseTo(1.5 / (R_BATTERY + R_AMMETER), 9);
    expect(branch(shortSolution, ammeter.id)?.overRange).toBe(true);

    // 三节电池串联给 10 Ω 电阻供电，电压表并联在电阻两端：约 4.2 V，超过 3 V 量程
    const scene = new Scene();
    const cells = [addComponent(scene, 'battery'), addComponent(scene, 'battery'), addComponent(scene, 'battery')];
    const resistor = addComponent(scene, 'resistor');
    const voltmeter = addComponent(scene, 'voltmeter');
    addWire(scene, [cells[0].id, 'right'], [cells[1].id, 'left']);
    addWire(scene, [cells[1].id, 'right'], [cells[2].id, 'left']);
    addWire(scene, [cells[2].id, 'right'], [resistor.id, 'left']);
    addWire(scene, [resistor.id, 'right'], [cells[0].id, 'left']);
    addWire(scene, [voltmeter.id, 'right'], [resistor.id, 'left']);
    addWire(scene, [voltmeter.id, 'left'], [resistor.id, 'right']);
    const solution = solveSceneCircuit(scene, DEFS);
    const rParallel = 1 / (1 / 10 + 1 / 10000);
    const expectedReading = (4.5 * rParallel) / (rParallel + 3 * R_BATTERY);
    const reading = branch(solution, voltmeter.id)?.meterReading ?? 0;
    expect(reading).toBeCloseTo(expectedReading, 9);
    expect(reading).toBeGreaterThan(3);
    expect(branch(solution, voltmeter.id)?.overRange).toBe(true);
  });

  it('无法求解的电路（理想电压源并联冲突）返回错误快照', () => {
    const scene = new Scene();
    const first = addComponent(scene, 'battery');
    const second = addComponent(scene, 'battery');
    addWire(scene, [first.id, 'right'], [second.id, 'right']);
    addWire(scene, [first.id, 'left'], [second.id, 'left']);
    const batteryDef = ELECTRICITY_DEFS.battery;
    const solution = solveSceneCircuit(scene, {
      battery: {
        ...batteryDef,
        circuit: { kind: 'battery', voltageV: 1.5, resistanceOhm: 0, terminalSpanCm: 6.8 },
      },
      wire: ELECTRICITY_DEFS.wire,
    });
    expect(solution.ok).toBe(false);
    expect(solution.error).toBeTruthy();
    expect(solution.branches).toEqual([]);
    expect(solution.nodeVoltages).toEqual([]);
  });


  it('串联回路中每根导线电流大小等于回路电流，方向与接线方向一致', () => {
    const scene = new Scene();
    const battery = addComponent(scene, 'battery');
    const sw = addComponent(scene, 'switch', { closed: true });
    const bulb = addComponent(scene, 'bulb');
    const ammeter = addComponent(scene, 'ammeter');
    const w1 = addWire(scene, [battery.id, 'right'], [sw.id, 'left']);
    const w2 = addWire(scene, [sw.id, 'right'], [bulb.id, 'left']);
    const w3 = addWire(scene, [bulb.id, 'right'], [ammeter.id, 'right']);
    const w4 = addWire(scene, [ammeter.id, 'left'], [battery.id, 'left']);
    const solution = solveSceneCircuit(scene, DEFS);
    const expectedI = 1.5 / (R_BULB + R_AMMETER + R_BATTERY);
    expect(solution.ok).toBe(true);
    for (const wire of [w1, w2, w3, w4]) {
      expect(solution.wireCurrents[wire.id]).toBeCloseTo(expectedI, 9);
    }

    // 开关断开后回路无电流，所有导线电流为 0
    if (sw.state.kind === 'circuit') sw.state.circuit.closed = false;
    const open = solveSceneCircuit(scene, DEFS);
    for (const wire of [w1, w2, w3, w4]) {
      expect(open.wireCurrents[wire.id]).toBeCloseTo(0, 12);
    }
  });

  it('并联电路中干路导线电流为支路之和，支路导线电流按各自支路分配', () => {
    const scene = new Scene();
    const battery = addComponent(scene, 'battery');
    const r1 = addComponent(scene, 'resistor');
    const r2 = addComponent(scene, 'resistor');
    const mainPositive = addWire(scene, [battery.id, 'right'], [r1.id, 'left']);
    const ret1 = addWire(scene, [r1.id, 'right'], [battery.id, 'left']);
    const branch2 = addWire(scene, [r1.id, 'left'], [r2.id, 'left']);
    const ret2 = addWire(scene, [r2.id, 'right'], [battery.id, 'left']);
    const solution = solveSceneCircuit(scene, DEFS);
    expect(solution.ok).toBe(true);
    const total = 1.5 / (R_BATTERY + 5);
    const each = total / 2;
    // 主路：电池正极 → r1 左端，电流等于总电流
    expect(solution.wireCurrents[mainPositive.id]).toBeCloseTo(total, 9);
    // 两条回线都从用电器右端（高电位）回到电池负极（低电位），与“左→右”接线方向一致
    expect(solution.wireCurrents[ret1.id]).toBeCloseTo(each, 9);
    expect(solution.wireCurrents[ret2.id]).toBeCloseTo(each, 9);
    // 分支导线：r1 左端流向 r2 左端，电流为一条支路电流
    expect(solution.wireCurrents[branch2.id]).toBeCloseTo(each, 9);
  });

  it('反接导线方向时电流符号随之取反，短接导线承载全部短路电流', () => {
    const scene = new Scene();
    const battery = addComponent(scene, 'battery');
    const resistor = addComponent(scene, 'resistor');
    const forward = addWire(scene, [battery.id, 'right'], [resistor.id, 'left']);
    // 反向接线：左端接电池负极，右端接电阻右端；实际电流从右流向左
    const backward = addWire(scene, [battery.id, 'left'], [resistor.id, 'right']);
    const solution = solveSceneCircuit(scene, DEFS);
    const expectedI = 1.5 / (10 + R_BATTERY);
    expect(solution.wireCurrents[forward.id]).toBeCloseTo(expectedI, 9);
    expect(solution.wireCurrents[backward.id]).toBeCloseTo(-expectedI, 9);

    const shortScene = new Scene();
    const cell = addComponent(shortScene, 'battery');
    const shortWire = addWire(shortScene, [cell.id, 'right'], [cell.id, 'left']);
    const shorted = solveSceneCircuit(shortScene, DEFS);
    expect(shorted.ok).toBe(true);
    expect(shorted.wireCurrents[shortWire.id]).toBeCloseTo(1.5 / R_BATTERY, 9);
  });

  it('求解失败快照包含空的导线电流表', () => {
    const scene = new Scene();
    const first = addComponent(scene, 'battery');
    const second = addComponent(scene, 'battery');
    addWire(scene, [first.id, 'right'], [second.id, 'right']);
    addWire(scene, [first.id, 'left'], [second.id, 'left']);
    const batteryDef = ELECTRICITY_DEFS.battery;
    const solution = solveSceneCircuit(scene, {
      battery: {
        ...batteryDef,
        circuit: { kind: 'battery', voltageV: 1.5, resistanceOhm: 0, terminalSpanCm: 6.8 },
      },
      wire: ELECTRICITY_DEFS.wire,
    });
    expect(solution.ok).toBe(false);
    expect(solution.wireCurrents).toEqual({});
  });

  it('空场景与非电学物品返回空结果', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'beaker', x: 0, y: 0 });
    const solution = solveSceneCircuit(scene, DEFS);
    expect(solution).toMatchObject({ ok: true, nodeCount: 0, branches: [] });
    expect(solution.error).toBeUndefined();
  });
});
