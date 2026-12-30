import { CircuitSolveError, solveMna } from '../../src/electricity/mna';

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
