import { describe, expect, it } from 'vitest';
import { reagentContents } from '../../src/chem/container';
import { settleContainerReaction } from '../../src/chem/reaction';
import {
  buildTeachingReport,
  formatConcentration,
  formatEquilibriumK,
  formatGibbsKJ,
  formatMoles,
  formatNumber,
  formatPH,
  formatPressureBar,
  formatReactionQuotient,
  prettyFormula,
  prettyReactionEquation,
  type TeachingReport,
} from '../../src/chem/teaching';
import { createContainerState, type ContainerState, type ContentEntry } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';

function solution(id: string, concentrationMolPerL: number, volumeMl: number): ContentEntry[] {
  return reagentContents({ substanceId: id, amountMl: volumeMl, concentrationMolPerL });
}

function pureWater(volumeMl: number): ContentEntry[] {
  return [{ substanceId: 'water', moles: liquidMolesForVolume('water', volumeMl), phase: 'liquid' }];
}

function containerWith(capacityMl: number, contents: ContentEntry[], sealed = false): ContainerState {
  return createContainerState({
    capacityMl,
    volumeMl: capacityMl,
    contents,
    tempK: 298.15,
    sealed,
  });
}

function molesOf(container: ContainerState, substanceId: string): number {
  return container.contents
    .filter((entry) => entry.substanceId === substanceId)
    .reduce((sum, entry) => sum + entry.moles, 0);
}

describe('教学面板数据：组成、温度、压强、Q/K', () => {
  it('空容器报告为空', () => {
    const report = buildTeachingReport(containerWith(500, []));
    expect(report.empty).toBe(true);
    expect(report.species).toEqual([]);
    expect(report.reactions).toEqual([]);
    expect(report.pressureBar).toBe(1);
  });

  it('纯水容器：温度、敞口压强与液相浓度', () => {
    const report = buildTeachingReport(containerWith(500, pureWater(100)));
    expect(report.empty).toBe(false);
    expect(report.sealed).toBe(false);
    expect(report.pressureBar).toBe(1);
    expect(report.headspaceMl).toBe(0);
    expect(report.liquidVolumeMl).toBeCloseTo(100, 6);
    expect(report.temperatureC).toBeCloseTo(25, 6);
    expect(report.species).toHaveLength(1);
    const water = report.species[0];
    expect(water?.substanceId).toBe('water');
    expect(water?.phase).toBe('liquid');
    expect(water?.concentrationMolPerL ?? 0).toBeGreaterThan(50);
    expect(report.reactions).toEqual([]);
  });

  it('硫酸铜与氢氧化钠混合后：记录方程式、各物质浓度与沉淀质量，并给出 Q / K / ΔrG', () => {
    const container = containerWith(500, [
      ...pureWater(30),
      ...solution('cuso4-aq', 0.5, 20),
      ...solution('naoh-aq', 1, 20),
    ]);
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);

    const report = buildTeachingReport(container);
    expect(report.empty).toBe(false);
    expect(report.temperatureC).toBeGreaterThan(25);
    expect(report.pressureBar).toBe(1);
    expect(report.sealed).toBe(false);

    // 物质条目：液相在前、沉淀其次，同相内按物质的量从大到小
    const phases = report.species.map((species) => species.phase);
    const firstSolid = phases.indexOf('solid');
    expect(firstSolid).toBeGreaterThan(0);
    expect(phases.slice(firstSolid).every((phase) => phase !== 'liquid')).toBe(true);

    const precipitate = report.species.find((species) => species.substanceId === 'cuoh2');
    expect(precipitate?.phase).toBe('solid');
    expect(precipitate?.moles ?? 0).toBeCloseTo(molesOf(container, 'cuoh2'), 10);
    expect(precipitate?.massG ?? 0).toBeCloseTo((precipitate?.moles ?? 0) * 97.56, 1);
    expect(precipitate?.concentrationMolPerL).toBeUndefined();

    const sulfate = report.species.find((species) => species.substanceId === 'na2so4-aq');
    expect(sulfate?.phase).toBe('liquid');
    expect(sulfate?.concentrationMolPerL ?? 0).toBeGreaterThan(0.1);

    expect(report.reactions).toHaveLength(1);
    const reaction = report.reactions[0];
    expect(reaction?.equation).toBe('CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4');
    expect(reaction?.prettyEquation).toBe('CuSO₄ + 2NaOH → Cu(OH)₂ + Na₂SO₄');
    expect(reaction?.deltaGKJPerMol).toBeCloseTo(-123.6, 0);
    expect(reaction?.deltaHKJPerMol).toBeLessThan(0);
    expect(reaction?.extentMol ?? 0).toBeGreaterThan(0.009);
    expect(reaction?.K ?? 0).toBeGreaterThan(1e10);
    expect(reaction?.gibbsKJPerMol).toBeLessThan(0);
    expect(reaction?.direction).toBe('forward');
    expect(reaction?.directionLabel).toBe('正向自发');
  });

  it('同一容器多次倾倒同一反应：反应历史按方程式合并并累加反应进度', () => {
    const container = containerWith(500, [...pureWater(20), ...solution('naoh-aq', 1, 20)]);
    const first = containerWith(500, [...solution('cuso4-aq', 0.5, 20)]);
    // 模拟两次各转移 20 mL 的硫酸铜溶液
    for (let i = 0; i < 2; i += 1) {
      const source = containerWith(100, solution('cuso4-aq', 0.5, 20));
      container.contents.push(...source.contents.map((entry) => ({ ...entry, moles: entry.moles / 2 })));
      settleContainerReaction(container);
    }
    expect(first.contents.length).toBeGreaterThan(0);
    expect(container.reactionHistory).toHaveLength(1);
    const record = container.reactionHistory?.[0];
    expect(record?.reactants.map((term) => term.substanceId)).toEqual(['cuso4-aq', 'naoh-aq']);
    expect(record?.products.map((term) => term.substanceId).sort()).toEqual(['cuoh2', 'na2so4-aq']);
    // 两次倾倒合计约 0.01 mol 铜盐全部沉淀
    expect(record?.extentMol ?? 0).toBeGreaterThan(0.009);
    expect(record?.extentMol ?? 0).toBeLessThan(0.011);
    expect(buildTeachingReport(container).reactions).toHaveLength(1);
  });

  it('密闭容器中生成气体：由理想气体状态方程给出总压与分压', () => {
    const container = containerWith(
      1000,
      [
        ...solution('na2co3-aq', 0.5, 20),
        ...solution('hcl-aq', 1, 20),
      ],
      true,
    );
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);
    expect(molesOf(container, 'co2')).toBeGreaterThan(0.009);

    const report = buildTeachingReport(container);
    expect(report.sealed).toBe(true);
    expect(report.headspaceMl).toBeGreaterThan(900);
    expect(report.pressureBar).toBeGreaterThan(0);
    const gas = report.species.find((species) => species.phase === 'gas');
    expect(gas?.substanceId).toBe('co2');
    expect(gas?.partialPressureBar ?? 0).toBeCloseTo(report.pressureBar, 3);
    expect(gas?.concentrationMolPerL).toBeUndefined();
    // p = nRT/V
    const expected = (molesOf(container, 'co2') * 0.08314462618 * container.tempK) / (report.headspaceMl / 1000);
    expect(report.pressureBar).toBeCloseTo(expected, 3);
  });

  it('反应历史缺失未知物质时跳过该条，不影响其他内容', () => {
    const container = containerWith(500, pureWater(100));
    container.reactionHistory = [
      {
        reactants: [{ substanceId: 'unknown-x', coefficient: 1 }],
        products: [{ substanceId: 'water', coefficient: 1 }],
        deltaGKJPerMol: -10,
        deltaHKJPerMol: -10,
        extentMol: 0.01,
      },
    ];
    const report = buildTeachingReport(container);
    expect(report.reactions).toEqual([]);
    expect(report.species).toHaveLength(1);
  });
});

describe('教学面板文本格式', () => {
  it('化学式与方程式下标排版', () => {
    expect(prettyFormula('CuSO4')).toBe('CuSO₄');
    expect(prettyFormula('Ca(OH)2')).toBe('Ca(OH)₂');
    expect(prettyFormula('Fe2(SO4)3')).toBe('Fe₂(SO₄)₃');
    expect(prettyFormula('CH3COOH')).toBe('CH₃COOH');
    expect(prettyFormula('CuSO4·5H2O')).toBe('CuSO₄·5H₂O');
    expect(
      prettyReactionEquation({
        reactants: [
          { substanceId: 'hcl-aq', coefficient: 2 },
          { substanceId: 'na2co3-aq', coefficient: 1 },
        ],
        products: [
          { substanceId: 'water', coefficient: 1 },
          { substanceId: 'co2', coefficient: 1 },
          { substanceId: 'nacl-aq', coefficient: 2 },
        ],
      }),
    ).toBe('2HCl + Na₂CO₃ → H₂O + CO₂ + 2NaCl');
  });

  it('数值格式化：科学计数法、符号与极限值', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(0.0523)).toBe('0.0523');
    expect(formatNumber(12.345)).toBe('12.35');
    expect(formatNumber(123.4)).toBe('123.4');
    expect(formatNumber(1.2e6)).toBe('1.2×10⁶');
    expect(formatNumber(3.4e-8)).toBe('3.4×10⁻⁸');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('∞');
    expect(formatNumber(Number.NEGATIVE_INFINITY)).toBe('−∞');

    expect(formatGibbsKJ(-123.6)).toBe('−123.6 kJ/mol');
    expect(formatGibbsKJ(12)).toBe('+12.00 kJ/mol');
    expect(formatGibbsKJ(Number.NEGATIVE_INFINITY)).toBe('−∞ kJ/mol');
    expect(formatGibbsKJ(Number.POSITIVE_INFINITY)).toBe('+∞ kJ/mol');

    expect(formatReactionQuotient(0)).toBe('0');
    expect(formatReactionQuotient(Number.POSITIVE_INFINITY)).toBe('∞');
    expect(formatReactionQuotient(0.25)).toBe('0.25');
    expect(formatEquilibriumK(Number.POSITIVE_INFINITY)).toBe('极大');
    expect(formatEquilibriumK(1.2e34)).toBe('1.2×10³⁴');
    expect(formatEquilibriumK(0.0046)).toBe('0.0046');
    expect(formatEquilibriumK(0.00046)).toBe('4.6×10⁻⁴');

    expect(formatConcentration(0.05)).toBe('0.05 mol/L');
    expect(formatPressureBar(1)).toBe('1.00 bar');
    expect(formatPressureBar(0.834)).toBe('0.83 bar');
    expect(formatMoles(0.01)).toBe('0.01 mol');
    expect(formatMoles(2.5e-6)).toBe('2.5×10⁻⁶ mol');
  });
});

function ionConcentrationOf(state: TeachingReport['solution'], label: string): number {
  return state?.ions.find((ion) => ion.label === label)?.concentrationMolPerL ?? 0;
}

describe('溶液酸碱度与离子组成', () => {
  it('纯水：pH 7.00、中性，离子只有 H⁺ 与 OH⁻', () => {
    const report = buildTeachingReport(containerWith(500, pureWater(100)));
    expect(report.solution).not.toBeNull();
    const solutionState = report.solution;
    expect(solutionState?.pH).toBeCloseTo(7, 6);
    expect(solutionState?.acidity).toBe('neutral');
    expect(solutionState?.ions.map((ion) => ion.label)).toEqual(['H⁺', 'OH⁻']);
    expect(solutionState?.hydrogenIonMolPerL).toBeCloseTo(1e-7, 12);
  });

  it('0.1 mol/L 醋酸溶液：pH ≈ 2.88、酸性，主要离子含 CH₃COO⁻', () => {
    const report = buildTeachingReport(containerWith(500, solution('ch3cooh-aq', 0.1, 100)));
    const solutionState = report.solution;
    expect(solutionState).not.toBeNull();
    expect(solutionState?.pH).toBeCloseTo(2.88, 1);
    expect(solutionState?.acidity).toBe('acidic');
    const acetate = solutionState?.ions.find((ion) => ion.label === 'CH₃COO⁻');
    expect(acetate?.concentrationMolPerL ?? 0).toBeGreaterThan(1e-3);
    expect(acetate?.concentrationMolPerL ?? 0).toBeLessThan(0.01);
  });

  it('0.1 mol/L 氨水：pH ≈ 11.12、碱性，主要离子含 NH₄⁺ 与 OH⁻', () => {
    const report = buildTeachingReport(containerWith(500, solution('nh3-aq', 0.1, 100)));
    expect(report.solution?.pH).toBeCloseTo(11.12, 1);
    expect(report.solution?.acidity).toBe('basic');
    expect(report.solution?.ions.some((ion) => ion.label === 'NH₄⁺')).toBe(true);
    expect(report.solution?.ions.some((ion) => ion.label === 'OH⁻')).toBe(true);
  });

  it('盐酸与氢氧化钠恰好中和：pH ≈ 7，溶液离子为 Na⁺ 与 Cl⁻', () => {
    const container = containerWith(500, [
      ...pureWater(30),
      ...solution('hcl-aq', 1, 20),
      ...solution('naoh-aq', 1, 20),
    ]);
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);
    const report = buildTeachingReport(container);
    expect(report.solution?.pH).toBeCloseTo(7, 1);
    expect(report.solution?.acidity).toBe('neutral');
    const labels = report.solution?.ions.map((ion) => ion.label) ?? [];
    expect(labels).toHaveLength(2);
    expect(new Set(labels)).toEqual(new Set(['Na⁺', 'Cl⁻']));
  });

  it('硫酸铜与氢氧化钠反应后：Cu²⁺ 被 Cu(OH)₂ 沉淀与溶解平衡控制，溶液离子以 Na⁺ 与 SO₄²⁻ 为主且显弱碱性', () => {
    const container = containerWith(500, [
      ...pureWater(30),
      ...solution('cuso4-aq', 0.5, 20),
      ...solution('naoh-aq', 1, 20),
    ]);
    settleContainerReaction(container);
    const report = buildTeachingReport(container);
    const solutionState = report.solution;
    expect(solutionState).not.toBeNull();
    const labels = solutionState?.ions.map((ion) => ion.label) ?? [];
    expect(labels).toContain('Na⁺');
    expect(labels).toContain('SO₄²⁻');
    expect(labels).not.toContain('Cu²⁺');
    // 反应剩余微量 CuSO₄ / NaOH 继续析出到 Cu(OH)₂ 固相，溶液由 Cu(OH)₂ 的溶解平衡（Ksp 2.2×10⁻²⁰）缓冲
    expect(solutionState?.pH ?? 0).toBeGreaterThan(7.2);
    expect(solutionState?.pH ?? 0).toBeLessThan(8.2);
    expect(solutionState?.acidity).toBe('basic');
    expect(ionConcentrationOf(solutionState, 'Na⁺')).toBeGreaterThan(0.2);
    const copperHydroxide = solutionState?.solids.find((solid) => solid.substanceId === 'cuoh2');
    expect(copperHydroxide?.saturated).toBe(true);
    expect(copperHydroxide?.netDissolvedMoles ?? 0).toBeLessThan(0);
  });

  it('没有水的容器（纯乙醇）没有酸碱状态', () => {
    const container = containerWith(500, [
      { substanceId: 'c2h5oh', moles: liquidMolesForVolume('c2h5oh', 50), phase: 'liquid' },
    ]);
    const report = buildTeachingReport(container);
    expect(report.empty).toBe(false);
    expect(report.solution).toBeNull();
  });

  it('pH 文本保留两位小数', () => {
    expect(formatPH(7)).toBe('7.00');
    expect(formatPH(2.883)).toBe('2.88');
    expect(formatPH(Number.NaN)).toBe('—');
  });
});
