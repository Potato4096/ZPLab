import { createCircuitState, Scene } from '../../src/core/scene';
import type { CircuitSolution } from '../../src/electricity/circuit';
import { formatAmpere, formatLedCurrent, formatMeterReading, formatVolt, formatWatt } from '../../src/electricity/format';
import { describeCircuitRuntime } from '../../src/electricity/spec';
import { summarizeCircuit } from '../../src/electricity/summary';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';

function makeSolution(partial: Partial<CircuitSolution>): CircuitSolution {
  return {
    ok: true,
    nodeCount: 0,
    nodeVoltages: [],
    branches: [],
    wireCurrents: {},
    ...partial,
  };
}

describe('电学读数格式', () => {
  it('电流、电压、功率按量级与单位格式化，并消除负零', () => {
    expect(formatAmpere(0)).toBe('0.00 A');
    expect(formatAmpere(-0)).toBe('0.00 A');
    expect(formatAmpere(0.15)).toBe('0.15 A');
    expect(formatAmpere(-0.152)).toBe('-0.15 A');
    expect(formatAmpere(0.005)).toBe('5.0 mA');
    expect(formatLedCurrent(0)).toBe('0.0 mA');
    expect(formatLedCurrent(0.0101)).toBe('10.1 mA');
    expect(formatLedCurrent(0.02)).toBe('20.0 mA');
    expect(formatLedCurrent(1.5)).toBe('1.50 A');
    expect(formatVolt(1.5)).toBe('1.50 V');
    expect(formatVolt(-0)).toBe('0.00 V');
    expect(formatWatt(0.18)).toBe('0.18 W');
    expect(formatWatt(0.004)).toBe('4.0 mW');
  });

  it('电表读数在超量程时附加提示', () => {
    expect(formatMeterReading('ammeter', 0.152)).toBe('0.15 A');
    expect(formatMeterReading('ammeter', -0.15)).toBe('-0.15 A');
    expect(formatMeterReading('ammeter', 0.65, true)).toBe('0.65 A · 超量程');
    expect(formatMeterReading('voltmeter', 1.456)).toBe('1.46 V');
    expect(formatMeterReading('voltmeter', 3.2, true)).toBe('3.20 V · 超量程');
  });
});

describe('电路状态摘要', () => {
  it('没有电源时为未接电源', () => {
    const summary = summarizeCircuit(makeSolution({ branches: [] }));
    expect(summary.status).toBe('idle');
    expect(summary.label).toBe('未接电源');
    expect(summary.maxCurrentA).toBe(0);
    expect(summary.sourcePowerW).toBe(0);
  });

  it('有电源但回路无电流时为断路', () => {
    const summary = summarizeCircuit(
      makeSolution({
        branches: [
          {
            itemId: 'b',
            kind: 'battery',
            voltageV: -1.5,
            currentA: 0,
            powerW: -0,
          },
        ],
      }),
    );
    expect(summary.status).toBe('off');
    expect(summary.label).toBe('断路');
    expect(summary.sourcePowerW).toBe(0);
  });

  it('通路时给出最大电流与电源净输出功率', () => {
    const summary = summarizeCircuit(
      makeSolution({
        branches: [
          { itemId: 'b', kind: 'battery', voltageV: -1.48, currentA: 0.15, powerW: -0.222 },
          { itemId: 'r', kind: 'resistor', voltageV: 1.48, currentA: 0.15, powerW: 0.222 },
          { itemId: 'v', kind: 'voltmeter', voltageV: 1.48, currentA: 0.000148, powerW: 0.000219 },
        ],
      }),
    );
    expect(summary.status).toBe('on');
    expect(summary.label).toBe('通路');
    expect(summary.maxCurrentA).toBeCloseTo(0.15, 9);
    expect(summary.sourcePowerW).toBeCloseTo(0.222, 9);
    expect(summary.hint).toContain('正极');
  });

  it('多电源时功率为各电源输出之和，求解失败显示错误提示', () => {
    const summary = summarizeCircuit(
      makeSolution({
        branches: [
          { itemId: 'b1', kind: 'battery', voltageV: -1.5, currentA: 0.2, powerW: -0.2 },
          { itemId: 'b2', kind: 'battery', voltageV: 1.6, currentA: -0.05, powerW: 0.08 },
          { itemId: 'r', kind: 'resistor', voltageV: 2.0, currentA: 0.06, powerW: 0.12 },
        ],
      }),
    );
    // 电源净输出 = b1 输出 0.2 W − b2 吸收 0.08 W = 0.12 W，等于电阻消耗
    expect(summary.sourcePowerW).toBeCloseTo(0.12, 9);
    expect(summary.status).toBe('on');
    expect(summary.maxCurrentA).toBeCloseTo(0.2, 9);
  });

  it('求解失败返回电路冲突状态与错误原因', () => {
    const summary = summarizeCircuit(
      makeSolution({ ok: false, error: '理想电压源与短路回路冲突', branches: [] }),
    );
    expect(summary.status).toBe('error');
    expect(summary.label).toBe('电路冲突');
    expect(summary.hint).toBe('理想电压源与短路回路冲突');
    expect(summary.sourcePowerW).toBe(0);
  });
});

describe('属性栏电路实时读数', () => {
  it('开关状态、导线两端连接描述与读数行', () => {
    const scene = new Scene();
    const battery = scene.addItem({
      defId: 'battery',
      x: 0,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState({ voltageV: -1.48, currentA: 0.15, powerW: -0.222 }) },
    });
    const sw = scene.addItem({
      defId: 'switch',
      x: 10,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState({ closed: true }) },
    });
    const bulb = scene.addItem({
      defId: 'bulb',
      x: 20,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({ powerW: 0.21, brightness: 0.28, voltageV: 1.4, currentA: 0.15 }),
      },
    });
    const ammeter = scene.addItem({
      defId: 'ammeter',
      x: 30,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState({ reading: 0.65, overRange: true }) },
    });
    const wire = scene.addItem({
      defId: 'wire',
      x: 5,
      y: 5,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({ left: { itemId: battery.id, terminal: 'right' }, right: null }),
      },
    });

    const rows = (item: Parameters<typeof describeCircuitRuntime>[0]) =>
      describeCircuitRuntime(item, scene, ELECTRICITY_DEFS).map((row) => `${row.label}:${row.value}`);

    expect(rows(battery)).toEqual(['端电压:1.48 V', '电流:0.15 A', '输出功率:0.22 W']);
    expect(rows(sw)).toEqual(['状态:闭合']);
    expect(rows(bulb)).toEqual(['实际功率:0.21 W', '亮度:28%']);
    expect(rows(ammeter)).toEqual(['读数:0.65 A · 超量程']);
    expect(rows(wire)).toEqual(['左端:干电池 +', '右端:未连接']);
    if (wire.state.kind === 'circuit') {
      wire.state.circuit.waypoints = [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ];
    }
    expect(rows(wire)).toEqual(['左端:干电池 +', '右端:未连接', '弯折:2 处']);

    const glassRod = scene.addItem({ defId: 'glass-rod', x: 0, y: 10 });
    expect(describeCircuitRuntime(glassRod, scene, ELECTRICITY_DEFS)).toEqual([]);
  });

  it('电阻与电压表的实时读数行', () => {
    const scene = new Scene();
    const resistor = scene.addItem({
      defId: 'resistor',
      x: 0,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState({ voltageV: 1.48, currentA: 0.148, powerW: 0.219 }) },
    });
    const voltmeter = scene.addItem({
      defId: 'voltmeter',
      x: 10,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState({ reading: 1.48, overRange: false }) },
    });
    const rows = (item: Parameters<typeof describeCircuitRuntime>[0]) =>
      describeCircuitRuntime(item, scene, ELECTRICITY_DEFS).map((row) => `${row.label}:${row.value}`);
    expect(rows(resistor)).toEqual(['电流:0.15 A', '电压:1.48 V']);
    expect(rows(voltmeter)).toEqual(['读数:1.48 V']);
  });
});

describe('新增电学元件的实时读数', () => {
  const rowsOf = (item: Parameters<typeof describeCircuitRuntime>[0], scene: Scene) =>
    describeCircuitRuntime(item, scene, ELECTRICITY_DEFS).map((row) => `${row.label}:${row.value}`);

  it('发光二极管与电动机的读数行，反转时标注反转比例', () => {
    const scene = new Scene();
    const led = scene.addItem({
      defId: 'led',
      x: 0,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({ voltageV: 1.95, currentA: 0.006, powerW: 0.0117, brightness: 0.3 }),
      },
    });
    const motor = scene.addItem({
      defId: 'motor',
      x: 10,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({
          voltageV: 2.78,
          currentA: 0.556,
          powerW: 1.546,
          mechanicalPowerW: 0.927,
          speed: 0.927,
        }),
      },
    });
    const reversed = scene.addItem({
      defId: 'motor',
      x: 20,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({
          voltageV: -2.78,
          currentA: -0.556,
          powerW: 1.546,
          mechanicalPowerW: 0.927,
          speed: -0.5,
        }),
      },
    });
    expect(rowsOf(led, scene)).toEqual(['正向电流:6.0 mA', '亮度:30%']);
    expect(rowsOf(motor, scene)).toEqual(['电流:0.56 A', '电压:2.78 V', '机械功率:0.93 W', '转速:93%']);
    expect(rowsOf(reversed, scene)).toEqual(['电流:0.56 A', '电压:2.78 V', '机械功率:0.93 W', '转速:反转 50%']);
  });

  it('可调电阻显示当前接入阻值，未自定义时显示默认阻值', () => {
    const scene = new Scene();
    const rheostat = scene.addItem({
      defId: 'rheostat',
      x: 0,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({ voltageV: 1.82, currentA: 0.148, powerW: 0.269 }),
      },
    });
    if (rheostat.state.kind === 'circuit') rheostat.state.circuit.params = { resistanceOhm: 12.3 };
    const box = scene.addItem({
      defId: 'resistance-box',
      x: 10,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({ voltageV: 2.705, currentA: 0.001, powerW: 0.0027 }),
      },
    });
    if (box.state.kind === 'circuit') box.state.circuit.params = { resistanceOhm: 2705 };
    const defaultBox = scene.addItem({
      defId: 'resistance-box',
      x: 20,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    expect(rowsOf(rheostat, scene)).toEqual(['接入阻值:12.3 Ω', '电流:0.15 A']);
    expect(rowsOf(box, scene)).toEqual(['接入阻值:2705 Ω', '电流:1.0 mA']);
    expect(rowsOf(defaultBox, scene)).toEqual(['接入阻值:10 Ω']);
  });
});
