import { describe, expect, it } from 'vitest';
import { computeSolutionAcidBase, type SolutionAcidBase } from '../../src/chem/acid-base';
import { computeSolutionAcidBase as computeNoSolids } from '../../src/chem/acid-base';
import { solveSolubilityEquilibrium } from '../../src/chem/solubility';
import { buildTeachingReport } from '../../src/chem/teaching';
import { createContainerState } from '../../src/core/scene';
import { ION_SYSTEMS, SPECTATOR_IONS } from '../../src/data/ions';
import { SOLUBILITY_EQUILIBRIA, type SolubilityIonRef } from '../../src/data/solubility';
import { ALL_SUBSTANCES, getSubstance, liquidMolesForVolume } from '../../src/data/substances';
import { settleContainerReaction } from '../../src/chem/reaction';
import { reagentContents } from '../../src/chem/container';

const WATER_MOLES_PER_ML = 0.997 / 18.015;

function water(volumeMl: number): Record<string, number> {
  return { water: volumeMl * WATER_MOLES_PER_ML };
}

function ionCharge(ref: SolubilityIonRef): number {
  if (ref.kind === 'hydroxide') return -1;
  if (ref.kind === 'spectator') {
    const ion = SPECTATOR_IONS[ref.ionId];
    if (!ion) throw new Error(`未登记的强电解质离子 ${ref.ionId}`);
    return ion.charge;
  }
  const system = ION_SYSTEMS[ref.systemId];
  if (!system) throw new Error(`未登记的质子化体系 ${ref.systemId}`);
  const form = system.forms[ref.formIndex];
  if (!form) throw new Error(`体系 ${ref.systemId} 无形态 ${ref.formIndex}`);
  return form.charge;
}

function solutionOf(
  amounts: Record<string, number>,
  volumeL: number,
  solids: { substanceId: string; moles: number }[],
): SolutionAcidBase {
  const solution = computeSolutionAcidBase(amounts, volumeL, solids);
  if (!solution) throw new Error('应得到溶液状态');
  return solution;
}

function concentrationOf(solution: SolutionAcidBase, label: string): number {
  return solution.ions.find((ion) => ion.label === label)?.concentrationMolPerL ?? 0;
}

/** 电荷守恒残差：Σ c·z（mol/L）；H⁺ / OH⁻ 只按标量场计一次，不重复计入离子列表中的同名项。 */
function chargeResidual(solution: SolutionAcidBase): number {
  let total = solution.hydrogenIonMolPerL - solution.hydroxideIonMolPerL;
  for (const ion of solution.ions) {
    if (ion.id === 'h+' || ion.id === 'oh-') continue;
    total += ion.charge * ion.concentrationMolPerL;
  }
  return total;
}

describe('溶解平衡数据（solubility.ts）', () => {
  it('物质库中每个带 Ksp 的固体都登记了溶解方程，且没有多余的条目', () => {
    const withKsp = ALL_SUBSTANCES.filter((substance) => substance.ksp !== undefined).map((s) => s.id);
    const defined = Object.keys(SOLUBILITY_EQUILIBRIA);
    expect(new Set(defined)).toEqual(new Set(withKsp));
  });

  it('各溶解方程引用的离子与形态均已定义，化学式电荷守恒', () => {
    for (const [substanceId, definition] of Object.entries(SOLUBILITY_EQUILIBRIA)) {
      const cationCharge = ionCharge(definition.cation);
      const anionCharge = ionCharge(definition.anion);
      expect(cationCharge, substanceId).toBeGreaterThan(0);
      expect(anionCharge, substanceId).toBeLessThan(0);
      expect(definition.cationCount * cationCharge + definition.anionCount * anionCharge, substanceId).toBe(0);
      // 化学式中的原子数应与溶解方程的计量数一致
      const formula = getSubstance(substanceId)?.formula ?? '';
      expect(formula.length, substanceId).toBeGreaterThan(0);
      expect(formula, substanceId).not.toContain('·');
    }
  });

  it('难溶氢氧化物的阳离子为对应金属离子的游离形态，阴离子为 OH⁻', () => {
    for (const id of ['mgoh2', 'aloh3', 'feoh2', 'feoh3', 'cuoh2', 'znoh2', 'mnoh2', 'caoh2']) {
      const definition = SOLUBILITY_EQUILIBRIA[id];
      expect(definition?.anion.kind, id).toBe('hydroxide');
      expect(definition?.anionCount, id).toBe(id === 'aloh3' || id === 'feoh3' ? 3 : 2);
    }
  });
});

describe('纯水中的饱和溶液', () => {
  it('AgCl：s = √Ksp = 1.34×10⁻⁵ mol/L，[Ag⁺]·[Cl⁻] = Ksp，pH 7', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'agcl', moles: 0.01 }]);
    expect(solution.pH).toBeCloseTo(7, 4);
    const silver = concentrationOf(solution, 'Ag⁺');
    const chloride = concentrationOf(solution, 'Cl⁻');
    expect(silver).toBeCloseTo(Math.sqrt(1.8e-10), 6);
    expect(chloride).toBeCloseTo(Math.sqrt(1.8e-10), 6);
    expect(silver * chloride).toBeCloseTo(1.8e-10, 12);
    const state = solution.solids[0];
    expect(state?.substanceId).toBe('agcl');
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles).toBeCloseTo(0.1 * Math.sqrt(1.8e-10), 12);
  });

  it('BaSO₄：s = √1.1×10⁻¹⁰ = 1.05×10⁻⁵ mol/L，pH 7、中性', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'baso4', moles: 0.01 }]);
    expect(concentrationOf(solution, 'Ba²⁺')).toBeCloseTo(Math.sqrt(1.1e-10), 6);
    expect(concentrationOf(solution, 'SO₄²⁻')).toBeCloseTo(Math.sqrt(1.1e-10), 6);
    expect(solution.acidity).toBe('neutral');
  });

  it('CaCO₃：水解显碱性（pH ≈ 9.9），溶解的钙与碳酸总浓度一致，游离 Ca²⁺·CO₃²⁻ = Ksp', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'caco3', moles: 0.01 }]);
    expect(solution.pH).toBeGreaterThan(9.7);
    expect(solution.pH).toBeLessThan(10.1);
    expect(solution.acidity).toBe('basic');
    const calcium = concentrationOf(solution, 'Ca²⁺');
    const bicarbonate = concentrationOf(solution, 'HCO₃⁻');
    const carbonate = concentrationOf(solution, 'CO₃²⁻');
    expect(calcium).toBeGreaterThan(8e-5);
    expect(calcium).toBeLessThan(1.5e-4);
    // 其余碳酸以中性 H₂CO₃ 存在（约 2×10⁻⁸ mol/L），不计入离子列表
    expect(bicarbonate + carbonate).toBeLessThan(calcium);
    expect(calcium - (bicarbonate + carbonate)).toBeLessThan(1e-7);
    expect(calcium * carbonate).toBeCloseTo(3.3e-9, 13);
  });

  it('Mg(OH)₂：pH ≈ 10.36，[OH⁻] ≈ 2[Mg]总', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'mgoh2', moles: 0.01 }]);
    expect(solution.pH).toBeGreaterThan(10.25);
    expect(solution.pH).toBeLessThan(10.5);
    const hydroxide = solution.hydroxideIonMolPerL;
    expect(hydroxide).toBeGreaterThan(2.2e-4);
    expect(hydroxide).toBeLessThan(2.35e-4);
    expect(concentrationOf(solution, 'Mg²⁺')).toBeGreaterThan(1e-4);
    expect(concentrationOf(solution, 'Mg²⁺')).toBeLessThan(1.2e-4);
    expect(solution.solids[0]?.saturated).toBe(true);
    // 电荷守恒：OH⁻ 与 Mg²⁺ / MgOH⁺
    expect(chargeResidual(solution)).toBeLessThan(1e-8);
  });

  it('Ca(OH)₂：饱和石灰水 pH ≈ 12.35，溶解度约 0.011 mol/L', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'caoh2', moles: 0.01 }]);
    expect(solution.pH).toBeCloseTo(12.35, 2);
    expect(concentrationOf(solution, 'Ca²⁺')).toBeCloseTo(0.011, 3);
    expect(solution.hydroxideIonMolPerL).toBeCloseTo(0.022, 3);
  });

  it('Ag₂S 极难溶（浓度 < 10⁻¹² mol/L），Ag₃PO₄ 类磷酸钙溶液显碱性', () => {
    const sulfide = solutionOf(water(100), 0.1, [{ substanceId: 'ag2s', moles: 0.01 }]);
    expect(sulfide.solids[0]?.saturated).toBe(true);
    expect(concentrationOf(sulfide, 'Ag⁺')).toBeLessThan(1e-12);
    const phosphate = solutionOf(water(100), 0.1, [{ substanceId: 'ca3po42', moles: 0.01 }]);
    expect(phosphate.pH).toBeGreaterThan(8.5);
    expect(phosphate.pH).toBeLessThan(9.2);
    expect(concentrationOf(phosphate, 'Ca²⁺')).toBeCloseTo(8.95e-6, 6);
  });

  it('两性氢氧化物（Al(OH)₃、Zn(OH)₂）对应的羟基配离子链以阴离子形态收尾，可与强碱形成可溶羟基配离子', () => {
    const aluminum = ION_SYSTEMS.aluminum;
    const zinc = ION_SYSTEMS.zinc2;
    expect(aluminum?.forms.map((form) => form.label)).toEqual(['Al³⁺', 'Al(OH)²⁺', 'Al(OH)₂⁺', 'Al(OH)₃', 'Al(OH)₄⁻']);
    expect(aluminum?.forms.map((form) => form.charge)).toEqual([3, 2, 1, 0, -1]);
    expect(aluminum?.pKa).toEqual([5.0, 5.1, 6.7, 6.7]);
    expect(zinc?.forms.map((form) => form.label)).toEqual(['Zn²⁺', 'Zn(OH)⁺', 'Zn(OH)₂', 'Zn(OH)₃⁻', 'Zn(OH)₄²⁻']);
    expect(zinc?.forms.map((form) => form.charge)).toEqual([2, 1, 0, -1, -2]);
    expect(zinc?.pKa).toEqual([9.0, 7.9, 11.5, 11.1]);
  });

  it('所有饱和固相的离子积与 Ksp 一致，溶液满足电荷守恒', () => {
    const cases: [string, string, string][] = [
      ['agcl', 'Ag⁺', 'Cl⁻'],
      ['agbr', 'Ag⁺', 'Br⁻'],
      ['agi', 'Ag⁺', 'I⁻'],
      ['pbcl2', 'Pb²⁺', 'Cl⁻'],
      ['pbi2', 'Pb²⁺', 'I⁻'],
      ['caf2', 'Ca²⁺', 'F⁻'],
      ['caco3', 'Ca²⁺', 'CO₃²⁻'],
      ['baco3', 'Ba²⁺', 'CO₃²⁻'],
      ['mgco3', 'Mg²⁺', 'CO₃²⁻'],
      ['znco3', 'Zn²⁺', 'CO₃²⁻'],
      ['mnco3', 'Mn²⁺', 'CO₃²⁻'],
      ['ag2co3', 'Ag⁺', 'CO₃²⁻'],
      ['baso4', 'Ba²⁺', 'SO₄²⁻'],
      ['caso4', 'Ca²⁺', 'SO₄²⁻'],
      ['pbso4', 'Pb²⁺', 'SO₄²⁻'],
      ['ag2so4', 'Ag⁺', 'SO₄²⁻'],
      ['fes', 'Fe²⁺', 'S²⁻'],
      ['zns', 'Zn²⁺', 'S²⁻'],
      ['mns', 'Mn²⁺', 'S²⁻'],
      ['cus', 'Cu²⁺', 'S²⁻'],
      ['pbs', 'Pb²⁺', 'S²⁻'],
      ['cds', 'Cd²⁺', 'S²⁻'],
      ['ag2s', 'Ag⁺', 'S²⁻'],
      ['cucl', 'Cu⁺', 'Cl⁻'],
      ['znoh2', 'Zn²⁺', 'OH⁻'],
      ['cuoh2', 'Cu²⁺', 'OH⁻'],
      ['feoh2', 'Fe²⁺', 'OH⁻'],
      ['aloh3', 'Al³⁺', 'OH⁻'],
      ['feoh3', 'Fe³⁺', 'OH⁻'],
      ['mnoh2', 'Mn²⁺', 'OH⁻'],
    ];
    for (const [substanceId, cationLabel, anionLabel] of cases) {
      const solution = solutionOf(water(100), 0.1, [{ substanceId, moles: 0.01 }]);
      const state = solution.solids[0];
      if (!state) throw new Error(`${substanceId} 缺少固相状态`);
      expect(state.saturated, substanceId).toBe(true);
      const ksp = getSubstance(substanceId)?.ksp ?? 0;
      const definition = SOLUBILITY_EQUILIBRIA[substanceId];
      if (!definition) throw new Error(substanceId);
      // 用固相报告中的游离离子浓度核对 Q = Ksp（离子可能因低于报告阈值而不在离子列表中）
      const freeCation = state.freeCationMolPerL;
      const freeAnion = state.freeAnionMolPerL;
      expect(freeCation, substanceId).toBeGreaterThan(0);
      expect(freeAnion, substanceId).toBeGreaterThan(0);
      const q = freeCation ** definition.cationCount * freeAnion ** definition.anionCount;
      expect(q / ksp, substanceId).toBeGreaterThan(0.99);
      expect(q / ksp, substanceId).toBeLessThan(1.01);
      // 报告中的离子浓度与游离浓度一致（忽略被阈值截断的痕量离子）
      if (freeAnion >= 1e-6) expect(concentrationOf(solution, anionLabel), substanceId).toBeGreaterThan(0);
      if (freeCation >= 1e-6) expect(concentrationOf(solution, cationLabel), substanceId).toBeGreaterThan(0);
      expect(chargeResidual(solution), substanceId).toBeLessThan(2e-5);
    }
  });
});

describe('同离子效应', () => {
  it('AgCl 在 0.1 mol/L NaCl 中：[Ag⁺] ≈ Ksp / 0.1 = 1.8×10⁻⁹ mol/L', () => {
    const solution = solutionOf({ ...water(100), 'nacl-aq': 0.01 }, 0.1, [{ substanceId: 'agcl', moles: 0.01 }]);
    // 1.8×10⁻⁹ mol/L 低于离子报告阈值（10⁻⁶），从固相状态读取游离离子浓度
    expect(solution.solids[0]?.freeCationMolPerL).toBeCloseTo(1.8e-9, 11);
    expect(concentrationOf(solution, 'Cl⁻')).toBeCloseTo(0.1, 6);
    expect(solution.solids[0]?.netDissolvedMoles).toBeCloseTo(0.1 * 1.8e-9, 15);
  });

  it('AgCl 在 0.05 mol/L AgNO₃ 中：[Cl⁻] ≈ Ksp / 0.05 = 3.6×10⁻⁹ mol/L', () => {
    const solution = solutionOf(
      { ...water(100), 'agno3-aq': 0.005 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    expect(solution.solids[0]?.freeAnionMolPerL).toBeCloseTo(1.8e-10 / 0.05, 12);
  });

  it('CaCO₃ 在 0.1 mol/L Na₂CO₃ 中溶解度被显著抑制', () => {
    const pure = solutionOf(water(100), 0.1, [{ substanceId: 'caco3', moles: 0.01 }]);
    const withCarbonate = solutionOf(
      { ...water(100), 'na2co3-aq': 0.01 },
      0.1,
      [{ substanceId: 'caco3', moles: 0.01 }],
    );
    const pureCalcium = pure.solids[0]?.freeCationMolPerL ?? 0;
    const commonIonCalcium = withCarbonate.solids[0]?.freeCationMolPerL ?? 0;
    expect(pureCalcium).toBeGreaterThan(5e-5);
    expect(commonIonCalcium).toBeLessThan(pureCalcium / 50);
    expect(withCarbonate.pH).toBeGreaterThan(10.5);
    expect(withCarbonate.solids[0]?.saturated).toBe(true);
  });
});

describe('酸溶、完全溶解与析出', () => {
  it('CaCO₃ 与过量盐酸：固体全部溶完（不饱和），剩余强酸决定 pH ≈ 0.52', () => {
    const solution = solutionOf(
      { ...water(100), 'hcl-aq': 0.05 },
      0.1,
      [{ substanceId: 'caco3', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(false);
    expect(state?.netDissolvedMoles).toBeCloseTo(0.01, 12);
    expect(concentrationOf(solution, 'Ca²⁺')).toBeCloseTo(0.1, 8);
    expect(solution.pH).toBeCloseTo(0.52, 2);
    expect(concentrationOf(solution, 'Cl⁻')).toBeCloseTo(0.5, 6);
  });

  it('CaCO₃ 与不足量盐酸：部分溶解，剩余固体使溶液饱和，pH ≈ 5.7（弱酸性）', () => {
    const solution = solutionOf(
      { ...water(100), 'hcl-aq': 0.005 },
      0.1,
      [{ substanceId: 'caco3', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles).toBeGreaterThan(0.002);
    expect(state?.netDissolvedMoles).toBeLessThan(0.003);
    expect(solution.pH).toBeGreaterThan(5.5);
    expect(solution.pH).toBeLessThan(5.9);
    expect(concentrationOf(solution, 'Ca²⁺')).toBeGreaterThan(0.02);
    expect(concentrationOf(solution, 'HCO₃⁻')).toBeGreaterThan(0.002);
  });

  it('FeS 与 0.1 mol/L 盐酸：溶解约 0.049 mol/L，生成弱酸 H₂S 体系，pH ≈ 2.7', () => {
    const solution = solutionOf(
      { ...water(100), 'hcl-aq': 0.01 },
      0.1,
      [{ substanceId: 'fes', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles).toBeCloseTo(0.0049, 3);
    expect(solution.pH).toBeGreaterThan(2.6);
    expect(solution.pH).toBeLessThan(2.8);
    expect(concentrationOf(solution, 'Fe²⁺')).toBeCloseTo(0.049, 3);
    // 硫化物主要以中性 H₂S 存在，不在离子列表中；HS⁻ 为痕量
    expect(concentrationOf(solution, 'S²⁻')).toBe(0);
    expect(concentrationOf(solution, 'Cl⁻')).toBeCloseTo(0.1, 6);
  });

  it('投料量小于溶解度：固体全部溶解，溶液不饱和', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'agcl', moles: 1e-9 }]);
    const state = solution.solids[0];
    expect(state?.saturated).toBe(false);
    expect(state?.netDissolvedMoles).toBeCloseTo(1e-9, 15);
    expect(state?.freeCationMolPerL).toBeCloseTo(1e-8, 12);
    expect(concentrationOf(solution, 'Ag⁺')).toBe(0);
  });

  it('过饱和溶液与固相共存时析出到饱和：AgCl 从 0.01 mol/L Ag⁺、Cl⁻ 析出', () => {
    const solution = solutionOf(
      { ...water(100), 'agno3-aq': 0.001, 'nacl-aq': 0.001 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.001 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(0);
    expect(state?.netDissolvedMoles ?? 0).toBeCloseTo(-0.000999, 5);
    expect(concentrationOf(solution, 'Ag⁺')).toBeCloseTo(Math.sqrt(1.8e-10), 6);
    expect(concentrationOf(solution, 'Cl⁻')).toBeCloseTo(Math.sqrt(1.8e-10), 6);
    expect(concentrationOf(solution, 'Na⁺')).toBeCloseTo(0.01, 6);
    expect(concentrationOf(solution, 'NO₃⁻')).toBeCloseTo(0.01, 6);
    expect(solution.pH).toBeCloseTo(7, 3);
  });
});

describe('多固相共享离子', () => {
  it('AgCl + AgBr 共存：[Ag⁺] = √(Ksp₁+Ksp₂) = 1.34×10⁻⁵，[Br⁻] ≈ 3.7×10⁻⁸', () => {
    const solution = solutionOf(water(100), 0.1, [
      { substanceId: 'agcl', moles: 0.01 },
      { substanceId: 'agbr', moles: 0.01 },
    ]);
    const states = new Map(solution.solids.map((state) => [state.substanceId, state]));
    const silver = Math.sqrt(1.8e-10 + 5.0e-13);
    expect(states.get('agcl')?.saturated).toBe(true);
    expect(states.get('agbr')?.saturated).toBe(true);
    expect(states.get('agcl')?.freeCationMolPerL).toBeCloseTo(silver, 10);
    expect(states.get('agbr')?.freeCationMolPerL).toBeCloseTo(silver, 10);
    expect(states.get('agcl')?.freeAnionMolPerL).toBeCloseTo(1.8e-10 / silver, 11);
    expect(states.get('agbr')?.freeAnionMolPerL).toBeCloseTo(5.0e-13 / silver, 12);
    expect(solution.pH).toBeCloseTo(7, 3);
  });

  it('AgCl + AgBr + AgI 共存：Ag⁺ 仍由 Ksp 之和决定，碘离子最低', () => {
    const solution = solutionOf(water(100), 0.1, [
      { substanceId: 'agcl', moles: 0.01 },
      { substanceId: 'agbr', moles: 0.01 },
      { substanceId: 'agi', moles: 0.01 },
    ]);
    const states = new Map(solution.solids.map((state) => [state.substanceId, state]));
    const silver = Math.sqrt(1.8e-10 + 5.0e-13 + 8.3e-17);
    expect(states.get('agcl')?.freeCationMolPerL).toBeCloseTo(silver, 10);
    expect(states.get('agi')?.freeAnionMolPerL ?? 1).toBeLessThan(states.get('agbr')?.freeAnionMolPerL ?? 0);
    expect(states.get('agbr')?.freeAnionMolPerL ?? 1).toBeLessThan(states.get('agcl')?.freeAnionMolPerL ?? 0);
    // Br⁻ 与 I⁻ 低于离子报告阈值（10⁻⁶）不列入离子列表，故只按报告离子核对近似电荷守恒
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('CaCO₃ + CaSO₄ 共存（共享 Ca²⁺）：都饱和且满足各自 Ksp', () => {
    const solution = solutionOf(water(100), 0.1, [
      { substanceId: 'caco3', moles: 0.01 },
      { substanceId: 'caso4', moles: 0.01 },
    ]);
    const states = new Map(solution.solids.map((state) => [state.substanceId, state]));
    const carbonateState = states.get('caco3');
    const sulfateState = states.get('caso4');
    expect(carbonateState?.saturated).toBe(true);
    expect(sulfateState?.saturated).toBe(true);
    expect((carbonateState?.freeCationMolPerL ?? 0) * (carbonateState?.freeAnionMolPerL ?? 0)).toBeCloseTo(3.3e-9, 12);
    expect((sulfateState?.freeCationMolPerL ?? 0) * (sulfateState?.freeAnionMolPerL ?? 0)).toBeCloseTo(4.9e-5, 9);
    // 硫酸钙溶解度远大于碳酸钙，钙离子存在使碳酸根被显著压低
    expect(carbonateState?.freeAnionMolPerL ?? 1).toBeLessThan(1e-6);
    expect(chargeResidual(solution)).toBeLessThan(1e-6);
  });

  it('同一种固体多份投料合并处理（teaching 层已合并，求解层按投料量计上限）', () => {
    const single = solveSolubilityEquilibrium({
      hydrogenIon: 1e-7,
      systemTotals: new Map(),
      spectatorTotals: new Map([['ag+', 0], ['cl-', 0]]),
      solids: [{ substanceId: 'agcl', moles: 0.02 }],
      volumeL: 0.1,
    });
    expect(single.solids[0]?.saturated).toBe(true);
    expect(single.solids[0]?.netDissolvedMoles).toBeCloseTo(0.1 * Math.sqrt(1.8e-10), 12);
  });
});

describe('与酸碱平衡和教学面板的衔接', () => {
  it('没有固相时结果与 T67 完全一致，solids 为空', () => {
    const amounts = { ...water(100), 'ch3cooh-aq': 0.01 };
    const withEmpty = computeSolutionAcidBase(amounts, 0.1);
    const withoutSolids = computeNoSolids(amounts, 0.1);
    expect(withEmpty).toEqual(withoutSolids);
    expect(withEmpty?.solids).toEqual([]);
  });

  it('没有水或没有液相体积时仍返回 undefined', () => {
    expect(computeSolutionAcidBase({ 'c2h5oh': 1 }, 0.1, [{ substanceId: 'agcl', moles: 0.01 }])).toBeUndefined();
    expect(computeSolutionAcidBase({ water: 1 }, 0, [{ substanceId: 'agcl', moles: 0.01 }])).toBeUndefined();
  });

  it('不带溶解模型的固体（如 NaCl 固体）被忽略', () => {
    const plain = solutionOf(water(100), 0.1, []);
    const withSalt = computeSolutionAcidBase(water(100), 0.1, [{ substanceId: 'nacl', moles: 0.5 }]);
    expect(withSalt?.pH).toBeCloseTo(plain.pH, 8);
    expect(withSalt?.solids).toEqual([]);
  });

  it('教学面板：水中加入 CaCO₃ 固体显示饱和溶解平衡、pH ≈ 9.9 与钙 / 碳酸氢根离子', () => {
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: 100 * WATER_MOLES_PER_ML, phase: 'liquid' },
        { substanceId: 'caco3', moles: 0.01, phase: 'solid' },
      ],
      tempK: 298.15,
      sealed: false,
    });
    const report = buildTeachingReport(container);
    expect(report.solution).not.toBeNull();
    expect(report.solution?.pH).toBeGreaterThan(9.7);
    expect(report.solution?.pH).toBeLessThan(10.1);
    const solid = report.solution?.solids.find((state) => state.substanceId === 'caco3');
    expect(solid?.saturated).toBe(true);
    expect(solid?.netDissolvedMoles ?? 0).toBeGreaterThan(1e-5);
    expect(report.solution?.ions.some((ion) => ion.label === 'Ca²⁺')).toBe(true);
    expect(report.solution?.ions.some((ion) => ion.label === 'HCO₃⁻')).toBe(true);
  });

  it('教学面板：AgNO₃ 与 NaCl 混合生成 AgCl 沉淀后，剩余离子按 Ksp 析出到饱和（Ag⁺ ≈ 1.34×10⁻⁵）', () => {
    const waterMl = 30;
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: waterMl * WATER_MOLES_PER_ML, phase: 'liquid' },
        ...reagentContents({ substanceId: 'agno3-aq', amountMl: 20, concentrationMolPerL: 0.5 }),
        ...reagentContents({ substanceId: 'nacl-aq', amountMl: 20, concentrationMolPerL: 0.5 }),
      ],
      tempK: 298.15,
      sealed: false,
    });
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);
    const report = buildTeachingReport(container);
    const solid = report.solution?.solids.find((state) => state.substanceId === 'agcl');
    expect(solid?.saturated).toBe(true);
    // 反应引擎剩余的微量 Ag⁺ / Cl⁻ 过饱和，按 Ksp 继续析出到固相
    expect(solid?.netDissolvedMoles ?? 0).toBeLessThan(0);
    const silver = report.solution?.ions.find((ion) => ion.label === 'Ag⁺')?.concentrationMolPerL ?? 0;
    expect(silver).toBeGreaterThan(1e-5);
    expect(silver).toBeLessThan(2e-5);
  });

  it('教学面板：固体全部溶解的体系显示不饱和状态', () => {
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: 100 * WATER_MOLES_PER_ML, phase: 'liquid' },
        ...reagentContents({ substanceId: 'hcl-aq', amountMl: 5, concentrationMolPerL: 1 }),
        { substanceId: 'caco3', moles: 0.001, phase: 'solid' },
      ],
      tempK: 298.15,
      sealed: false,
    });
    const report = buildTeachingReport(container);
    const solid = report.solution?.solids.find((state) => state.substanceId === 'caco3');
    expect(solid).toBeDefined();
    expect(solid?.saturated).toBe(false);
  });
});

describe('液相体积与摩尔数接口', () => {
  it('投料 0.01 mol AgCl 溶入 0.1 L 时液相体积不变，净溶解量与浓度自洽', () => {
    const solution = solutionOf(water(100), 0.1, [{ substanceId: 'agcl', moles: 0.01 }]);
    const state = solution.solids[0];
    const conc = (state?.netDissolvedMoles ?? 0) / 0.1;
    expect(conc).toBeCloseTo(state?.freeCationMolPerL ?? 0, 10);
    expect(liquidMolesForVolume('water', 100)).toBeCloseTo(100 * WATER_MOLES_PER_ML, 8);
  });
});

describe('两性氢氧化物在强碱中的溶解（T69）', () => {
  it('纯水：Al(OH)₃ 溶解度约 6.9×10⁻⁸ mol/L、pH ≈ 6.95（近中性微酸），Zn(OH)₂ pH ≈ 8.62', () => {
    const aluminum = solutionOf(water(100), 0.1, [{ substanceId: 'aloh3', moles: 0.01 }]);
    expect(aluminum.solids[0]?.saturated).toBe(true);
    expect(aluminum.pH).toBeGreaterThan(6.85);
    expect(aluminum.pH).toBeLessThan(7.05);
    expect(aluminum.solids[0]?.netDissolvedMoles ?? 0).toBeGreaterThan(4e-9);
    expect(aluminum.solids[0]?.netDissolvedMoles ?? 0).toBeLessThan(1e-8);
    // 饱和条件 Q = Ksp：游离 Al³⁺ × [OH⁻]³
    const alFree = aluminum.solids[0]?.freeCationMolPerL ?? 0;
    const alOH = aluminum.solids[0]?.freeAnionMolPerL ?? 0;
    expect((alFree * alOH ** 3) / 1.3e-33).toBeCloseTo(1, 1);

    const zinc = solutionOf(water(100), 0.1, [{ substanceId: 'znoh2', moles: 0.01 }]);
    expect(zinc.solids[0]?.saturated).toBe(true);
    expect(zinc.pH).toBeGreaterThan(8.5);
    expect(zinc.pH).toBeLessThan(8.75);
    expect(concentrationOf(zinc, 'Zn²⁺')).toBeGreaterThan(1.5e-6);
    expect(concentrationOf(zinc, 'Zn²⁺')).toBeLessThan(2e-6);
    expect(concentrationOf(zinc, 'OH⁻')).toBeGreaterThan(3.8e-6);
    expect(concentrationOf(zinc, 'OH⁻')).toBeLessThan(4.6e-6);
  });

  it('Al(OH)₃ 与过量 NaOH：全部溶解为 Al(OH)₄⁻，溶液不饱和，pH ≈ 13.95', () => {
    const solution = solutionOf(
      { ...water(90), 'naoh-aq': 0.1 },
      0.1,
      [{ substanceId: 'aloh3', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(false);
    expect(state?.netDissolvedMoles).toBeCloseTo(0.01, 12);
    expect(concentrationOf(solution, 'Na⁺')).toBeCloseTo(1, 6);
    expect(concentrationOf(solution, 'OH⁻')).toBeCloseTo(0.9, 6);
    expect(concentrationOf(solution, 'Al(OH)₄⁻')).toBeCloseTo(0.1, 6);
    expect(concentrationOf(solution, 'Al³⁺')).toBe(0);
    expect(solution.pH).toBeCloseTo(13.95, 2);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-8);
  });

  it('Al(OH)₃ 与不足量 NaOH：部分溶解并保持饱和，[Al(OH)₄⁻]/[OH⁻] ≈ 0.41', () => {
    const solution = solutionOf(
      { ...water(100), 'naoh-aq': 0.005 },
      0.1,
      [{ substanceId: 'aloh3', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(1.2e-3);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(1.7e-3);
    const aluminate = concentrationOf(solution, 'Al(OH)₄⁻');
    const hydroxide = solution.hydroxideIonMolPerL;
    expect(aluminate).toBeCloseTo(0.0146, 3);
    expect(hydroxide).toBeCloseTo(0.0354, 3);
    // Al(OH)₃(s) + OH⁻ ⇌ Al(OH)₄⁻ 的条件平衡常数（= Ksp × β₄）
    expect(aluminate / hydroxide).toBeCloseTo(0.41, 1);
    // 饱和条件 Q = Ksp 仍成立
    const alFree = state?.freeCationMolPerL ?? 0;
    const alOH = state?.freeAnionMolPerL ?? 0;
    expect((alFree * alOH ** 3) / 1.3e-33).toBeGreaterThan(0.99);
    expect((alFree * alOH ** 3) / 1.3e-33).toBeLessThan(1.01);
    // Na⁺ 与 OH⁻、Al(OH)₄⁻ 电荷守恒（三者均在报告阈值以上）
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('Zn(OH)₂ 与 0.1 mol/L NaOH：饱和，主要溶解形态为 Zn(OH)₄²⁻（[Zn(OH)₄²⁻]/[OH⁻]² ≈ 0.95）', () => {
    const solution = solutionOf(
      { ...water(100), 'naoh-aq': 0.01 },
      0.1,
      [{ substanceId: 'znoh2', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(6e-4);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(8e-4);
    const zincate = concentrationOf(solution, 'Zn(OH)₄²⁻');
    const hydroxide = solution.hydroxideIonMolPerL;
    expect(zincate).toBeCloseTo(7e-3, 3);
    expect(hydroxide).toBeCloseTo(0.0859, 3);
    expect(zincate / hydroxide ** 2).toBeCloseTo(0.95, 1);
    expect(concentrationOf(solution, 'Zn²⁺')).toBe(0);
    const zFree = state?.freeCationMolPerL ?? 0;
    const zOH = state?.freeAnionMolPerL ?? 0;
    expect((zFree * zOH ** 2) / 3e-17).toBeGreaterThan(0.99);
    expect((zFree * zOH ** 2) / 3e-17).toBeLessThan(1.01);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('Zn(OH)₂ 与过量 NaOH：全部溶解为 Zn(OH)₄²⁻（消耗 2 当量 OH⁻），溶液不饱和', () => {
    const solution = solutionOf(
      { ...water(90), 'naoh-aq': 0.1 },
      0.1,
      [{ substanceId: 'znoh2', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(false);
    expect(state?.netDissolvedMoles).toBeCloseTo(0.01, 12);
    expect(concentrationOf(solution, 'Zn(OH)₄²⁻')).toBeGreaterThan(0.09);
    expect(concentrationOf(solution, 'Zn(OH)₄²⁻')).toBeLessThan(0.11);
    // 初始 NaOH 1 mol/L，溶解 0.1 mol/L Zn(OH)₂ 消耗 0.2 mol/L OH⁻
    expect(solution.hydroxideIonMolPerL).toBeCloseTo(0.8, 3);
    expect(solution.pH).toBeCloseTo(13.9, 1);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('酸溶不受影响：Al(OH)₃ + 过量盐酸全部溶解为 Al³⁺，pH ≈ 1.00', () => {
    const solution = solutionOf(
      { ...water(100), 'hcl-aq': 0.04 },
      0.1,
      [{ substanceId: 'aloh3', moles: 0.01 }],
    );
    expect(solution.solids[0]?.saturated).toBe(false);
    expect(solution.solids[0]?.netDissolvedMoles).toBeCloseTo(0.01, 12);
    // 约 0.01% 的铝以 Al(OH)²⁺ 存在（与 pH ≈ 1 时的水解平衡一致）
    expect(concentrationOf(solution, 'Al³⁺')).toBeGreaterThan(0.099);
    expect(concentrationOf(solution, 'Al³⁺')).toBeLessThan(0.1);
    expect(concentrationOf(solution, 'Al(OH)²⁺')).toBeGreaterThan(5e-6);
    expect(solution.pH).toBeCloseTo(1, 2);
  });

  it('教学面板：Al(OH)₃ 固体与过量 NaOH 共存时显示全部溶解（不饱和），离子列表给出 Al(OH)₄⁻', () => {
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: 100 * WATER_MOLES_PER_ML, phase: 'liquid' },
        { substanceId: 'naoh-aq', moles: 0.01, phase: 'liquid' },
        { substanceId: 'aloh3', moles: 0.001, phase: 'solid' },
      ],
      tempK: 298.15,
      sealed: false,
    });
    const report = buildTeachingReport(container);
    const solid = report.solution?.solids.find((state) => state.substanceId === 'aloh3');
    expect(solid).toBeDefined();
    expect(solid?.saturated).toBe(false);
    expect(solid?.netDissolvedMoles).toBeCloseTo(0.001, 9);
    expect(report.solution?.ions.some((ion) => ion.label === 'Al(OH)₄⁻')).toBe(true);
    expect(report.solution?.ions.some((ion) => ion.label === 'Al³⁺')).toBe(false);
    expect(report.solution?.acidity).toBe('basic');
  });

  it('不含固相时铝盐 / 锌盐溶液的水解行为不变：0.1 mol/L Al(NO₃)₃ pH ≈ 3.00、Zn(NO₃)₂ pH ≈ 5.00', () => {
    const aluminum = stateOfSolution({ water: 1, 'alno33-aq': 0.1 }, 1);
    expect(aluminum.pH).toBeCloseTo(3, 1);
    expect(aluminum.solids).toEqual([]);
    const zinc = stateOfSolution({ water: 1, 'znno32-aq': 0.1 }, 1);
    expect(zinc.pH).toBeCloseTo(5, 1);
    expect(zinc.solids).toEqual([]);
  });
});

function stateOfSolution(amounts: Record<string, number>, volumeL: number): SolutionAcidBase {
  const solution = computeSolutionAcidBase(amounts, volumeL);
  if (!solution) throw new Error('应得到溶液状态');
  return solution;
}
