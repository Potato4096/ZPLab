import {
  CircuitSolveError,
  DIODE_GMIN_SIEMENS,
  diodeForwardVoltage,
  diodeJunctionCurrent,
  solveMna,
} from '../../src/electricity/mna';

describe('MNA 节点法求解器', () => {
  it('单电源单电阻回路：电流由 EMF/(R+r) 决定，并体现内阻压降', () => {
    const solution = solveMna(2, [
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 10 },
      { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 1.5, internalResistanceOhm: 0.5 },
    ]);
    const current = 1.5 / 10.5;
    expect(solution.sourceCurrents[1]).toBeCloseTo(current, 9);
    expect(solution.nodeVoltages[0] - solution.nodeVoltages[1]).toBeCloseTo(1.5 - current * 0.5, 9);
    // 编号最小的节点作为参考地
    expect(solution.nodeVoltages[0]).toBeCloseTo(0, 12);
    expect(solution.nodeVoltages[1]).toBeCloseTo(-(1.5 - current * 0.5), 9);
    expect(solution.referenceNodes).toEqual([0]);
  });

  it('理想电压源内阻为 0 时路端电压等于电动势', () => {
    const solution = solveMna(2, [
      { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 3 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 6 },
    ]);
    expect(solution.nodeVoltages[0] - solution.nodeVoltages[1]).toBeCloseTo(3, 9);
    expect(solution.sourceCurrents[0]).toBeCloseTo(0.5, 9);
  });

  it('两电阻串联分压与阻值成正比', () => {
    const solution = solveMna(3, [
      { kind: 'voltage-source', positive: 0, negative: 2, voltageV: 3 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 10 },
      { kind: 'resistor', a: 1, b: 2, resistanceOhm: 20 },
    ]);
    expect(solution.sourceCurrents[0]).toBeCloseTo(0.1, 9);
    expect(solution.nodeVoltages[0] - solution.nodeVoltages[1]).toBeCloseTo(1, 9);
    expect(solution.nodeVoltages[1] - solution.nodeVoltages[2]).toBeCloseTo(2, 9);
  });

  it('并联电阻各支路电流与等效阻值', () => {
    const solution = solveMna(2, [
      { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 3 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 10 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 20 },
    ]);
    expect(solution.sourceCurrents[0]).toBeCloseTo(3 / 10 + 3 / 20, 9);
  });

  it('多个互不连通的回路各自选择参考地并独立求解', () => {
    const solution = solveMna(4, [
      { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 2 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 4 },
      { kind: 'voltage-source', positive: 2, negative: 3, voltageV: 6 },
      { kind: 'resistor', a: 2, b: 3, resistanceOhm: 2 },
    ]);
    expect(solution.referenceNodes).toEqual([0, 2]);
    expect(solution.sourceCurrents[0]).toBeCloseTo(0.5, 9);
    expect(solution.sourceCurrents[2]).toBeCloseTo(3, 9);
    expect(solution.nodeVoltages[1]).toBeCloseTo(-2, 9);
    expect(solution.nodeVoltages[3]).toBeCloseTo(-6, 9);
  });

  it('孤立电阻与空网表返回零解', () => {
    const isolated = solveMna(2, [{ kind: 'resistor', a: 0, b: 1, resistanceOhm: 5 }]);
    expect(isolated.nodeVoltages).toEqual([0, 0]);
    expect(isolated.sourceCurrents).toEqual([0]);
    expect(solveMna(0, []).nodeVoltages).toEqual([]);
    expect(solveMna(0, []).sourceCurrents).toEqual([]);
    expect(solveMna(2, []).nodeVoltages).toEqual([0, 0]);
    expect(solveMna(2, []).referenceNodes).toEqual([0, 1]);
  });

  it('两节电池串联：电动势相加、内阻相加', () => {
    const solution = solveMna(3, [
      { kind: 'voltage-source', positive: 1, negative: 0, voltageV: 1.5, internalResistanceOhm: 0.2 },
      { kind: 'voltage-source', positive: 2, negative: 1, voltageV: 1.5, internalResistanceOhm: 0.2 },
      { kind: 'resistor', a: 2, b: 0, resistanceOhm: 9.6 },
    ]);
    expect(solution.sourceCurrents[0]).toBeCloseTo(0.3, 9);
    expect(solution.sourceCurrents[1]).toBeCloseTo(0.3, 9);
    expect(solution.nodeVoltages[2] - solution.nodeVoltages[0]).toBeCloseTo(2.88, 9);
  });

  it('电池被更高电压源充电时电流为负', () => {
    // 6 V 电源经 1.5 Ω 电阻给 1.5 V 电池（内阻 0.5 Ω）充电
    const current = (6 - 1.5) / (1.5 + 0.5);
    const solution = solveMna(3, [
      { kind: 'voltage-source', positive: 0, negative: 2, voltageV: 6 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 1.5 },
      { kind: 'voltage-source', positive: 1, negative: 2, voltageV: 1.5, internalResistanceOhm: 0.5 },
    ]);
    expect(solution.sourceCurrents[0]).toBeCloseTo(current, 9);
    expect(solution.sourceCurrents[2]).toBeCloseTo(-current, 9);
    expect(solution.nodeVoltages[0] - solution.nodeVoltages[2]).toBeCloseTo(6, 9);
    expect(solution.nodeVoltages[1] - solution.nodeVoltages[2]).toBeCloseTo(1.5 + current * 0.5, 9);
  });

  it('理想电压源短路或并联冲突时抛出求解错误', () => {
    expect(() =>
      solveMna(2, [{ kind: 'voltage-source', positive: 0, negative: 0, voltageV: 1.5 }]),
    ).toThrow(CircuitSolveError);
    expect(() =>
      solveMna(2, [
        { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 1.5 },
        { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 3 },
      ]),
    ).toThrow(CircuitSolveError);
  });

  it('二极管正向导通：与串联电阻分压，电流满足肖克利方程', () => {
    const saturationA = 2e-18;
    const emission = 1.9;
    const series = 8;
    const solution = solveMna(3, [
      { kind: 'voltage-source', positive: 0, negative: 2, voltageV: 3 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 100 },
      { kind: 'diode', anode: 1, cathode: 2, saturationA, emissionCoefficient: emission, seriesResistanceOhm: series },
    ]);
    const current = solution.diodeCurrents[2] ?? 0;
    expect(current).toBeGreaterThan(0.008);
    expect(current).toBeLessThan(0.015);
    // 电阻上的电流与二极管电流一致
    const resistorCurrent = ((solution.nodeVoltages[0] ?? 0) - (solution.nodeVoltages[1] ?? 0)) / 100;
    expect(resistorCurrent).toBeCloseTo(current, 9);
    // 二极管端电压 = 结电压 + 串联电阻压降
    const voltage = (solution.nodeVoltages[1] ?? 0) - (solution.nodeVoltages[2] ?? 0);
    expect(voltage).toBeCloseTo(diodeForwardVoltage(current, saturationA, emission, series), 6);
    // 非二极管位置的二极管电流为 0
    expect(solution.diodeCurrents[0]).toBe(0);
    expect(solution.diodeCurrents[1]).toBe(0);
  });

  it('二极管反向截止：电流仅为极小的反向漏电流，回路几乎无电流', () => {
    const solution = solveMna(3, [
      { kind: 'voltage-source', positive: 0, negative: 2, voltageV: 3 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 100 },
      { kind: 'diode', anode: 2, cathode: 1, saturationA: 2e-18, emissionCoefficient: 1.9, seriesResistanceOhm: 8 },
    ]);
    const current = solution.diodeCurrents[2] ?? 0;
    expect(current).toBeLessThan(0);
    expect(Math.abs(current)).toBeLessThan(1e-6);
    // 电阻几乎无压降，节点 1 电位接近参考地
    expect(Math.abs(solution.nodeVoltages[1] ?? 0)).toBeLessThan(1e-4);
  });

  it('二极管直接接在理想电压源两端时电流由肖克利方程决定', () => {
    const saturationA = 2e-18;
    const emission = 1.9;
    const voltage = 1.9;
    const solution = solveMna(2, [
      { kind: 'voltage-source', positive: 0, negative: 1, voltageV: voltage },
      { kind: 'diode', anode: 0, cathode: 1, saturationA, emissionCoefficient: emission },
    ]);
    const current = solution.diodeCurrents[1] ?? 0;
    expect(current).toBeGreaterThan(0.05);
    expect(solution.nodeVoltages[0]).toBeCloseTo(0, 9);
    expect(solution.nodeVoltages[1]).toBeCloseTo(-voltage, 9);
    const expected = diodeJunctionCurrent(voltage, saturationA, emission) + DIODE_GMIN_SIEMENS * voltage;
    expect(current).toBeCloseTo(expected, 6);
  });

  it('二极管串联 0 Ω、阳极与阴极短接、反向偏置等边界情形可正常求解', () => {
    // 串联电阻为 0：直接按结方程求解
    const noSeries = solveMna(3, [
      { kind: 'voltage-source', positive: 0, negative: 2, voltageV: 3 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 100 },
      { kind: 'diode', anode: 1, cathode: 2, saturationA: 2e-18, emissionCoefficient: 1.9 },
    ]);
    const current = noSeries.diodeCurrents[2] ?? 0;
    expect(current).toBeGreaterThan(0.01);
    const voltage = (noSeries.nodeVoltages[1] ?? 0) - (noSeries.nodeVoltages[2] ?? 0);
    expect(voltage).toBeCloseTo(diodeForwardVoltage(current, 2e-18, 1.9, 0), 6);

    // 阳极与阴极短接：二极管电流记 0，不影响其他支路
    const shorted = solveMna(2, [
      { kind: 'voltage-source', positive: 0, negative: 1, voltageV: 1.5 },
      { kind: 'diode', anode: 0, cathode: 0, saturationA: 2e-18, emissionCoefficient: 1.9 },
      { kind: 'resistor', a: 0, b: 1, resistanceOhm: 10 },
    ]);
    expect(shorted.diodeCurrents[1]).toBe(0);
    expect(shorted.sourceCurrents[0]).toBeCloseTo(0.15, 9);
  });

  it('二极管参数非法时抛出 RangeError', () => {
    expect(() =>
      solveMna(2, [{ kind: 'diode', anode: 0, cathode: 1, saturationA: 0, emissionCoefficient: 1.9 }]),
    ).toThrow(RangeError);
    expect(() =>
      solveMna(2, [{ kind: 'diode', anode: 0, cathode: 1, saturationA: 2e-18, emissionCoefficient: 0 }]),
    ).toThrow(RangeError);
    expect(() =>
      solveMna(2, [
        { kind: 'diode', anode: 0, cathode: 1, saturationA: 2e-18, emissionCoefficient: 1.9, seriesResistanceOhm: -1 },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      solveMna(2, [{ kind: 'diode', anode: 0, cathode: 2, saturationA: 2e-18, emissionCoefficient: 1.9 }]),
    ).toThrow(RangeError);
  });

  it('非法参数抛出 RangeError', () => {
    expect(() => solveMna(-1, [])).toThrow(RangeError);
    expect(() => solveMna(1.5, [])).toThrow(RangeError);
    expect(() => solveMna(2, [{ kind: 'resistor', a: 0, b: 1, resistanceOhm: 0 }])).toThrow(RangeError);
    expect(() => solveMna(2, [{ kind: 'resistor', a: 0, b: 2, resistanceOhm: 5 }])).toThrow(RangeError);
    expect(() =>
      solveMna(2, [{ kind: 'voltage-source', positive: 0, negative: 1, voltageV: Number.NaN }]),
    ).toThrow(RangeError);
    expect(() =>
      solveMna(2, [{ kind: 'voltage-source', positive: 0, negative: 1, voltageV: 1, internalResistanceOhm: -1 }]),
    ).toThrow(RangeError);
  });
});
