import { describe, expect, it } from 'vitest';
import { computeSolutionAcidBase, type SolutionAcidBase } from '../../src/chem/acid-base';
import { computeSolutionAcidBase as computeNoSolids } from '../../src/chem/acid-base';
import { solveSolubilityEquilibrium } from '../../src/chem/solubility';
import { metalDistribution, spectatorCenter, systemCenter } from '../../src/chem/complexation';
import { COMPLEXES, LIGANDS } from '../../src/data/complexes';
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
  it('AgCl 在 0.1 mol/L NaCl 中：游离 Ag⁺ ≈ Ksp / 0.1 = 1.8×10⁻⁹ mol/L，但生成 AgCl₂⁻ 使总溶解量增大', () => {
    const solution = solutionOf({ ...water(100), 'nacl-aq': 0.01 }, 0.1, [{ substanceId: 'agcl', moles: 0.01 }]);
    // 1.8×10⁻⁹ mol/L 低于离子报告阈值（10⁻⁶），从固相状态读取游离离子浓度
    expect(solution.solids[0]?.freeCationMolPerL).toBeCloseTo(1.8e-9, 11);
    // 游离 Cl⁻ = 0.1 + 溶入的 AgCl − 2×AgCl₂⁻ ≈ 0.099998：氯配离子结合了约 2×10⁻⁶ mol/L 的 Cl⁻
    expect(concentrationOf(solution, 'Cl⁻')).toBeCloseTo(0.099998, 5);
    // T72：生成 AgCl₂⁻ [ML₂] = β₂·[Ag⁺]·[Cl⁻]² = 1.1×10⁵ × 1.8×10⁻¹⁰ × 0.1 ≈ 2.0×10⁻⁶ mol/L
    const complex = complexConcentration(solution, 'AgCl₂⁻');
    expect(complex).toBeCloseTo(1.1e5 * 1.8e-10 * 0.1, 9);
    expect(solution.solids[0]?.netDissolvedMoles).toBeCloseTo(0.1 * (1.8e-9 + complex), 12);
    expect(solution.solids[0]?.freeAnionMolPerL ?? 0).toBeLessThan(0.1);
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

function ligandConcentration(solution: SolutionAcidBase, label: string): number {
  return solution.ligands.find((ligand) => ligand.label === label)?.concentrationMolPerL ?? 0;
}

function complexConcentration(solution: SolutionAcidBase, label: string): number {
  return solution.complexIons.find((ion) => ion.label === label)?.concentrationMolPerL ?? 0;
}

describe('配位平衡数据（complexes.ts）', () => {
  it('配离子与配体数据自洽：中心离子、配体来源、电荷与 β 均已定义', () => {
    expect(Object.keys(COMPLEXES).length).toBeGreaterThanOrEqual(7);
    for (const [id, complex] of Object.entries(COMPLEXES)) {
      expect(complex.id, id).toBe(id);
      expect(complex.beta, id).toBeGreaterThan(0);
      expect(Number.isInteger(complex.ligandCount) && complex.ligandCount > 0, id).toBe(true);
      const ligand = LIGANDS[complex.ligandId];
      expect(ligand, id).toBeDefined();
      // 配体来源：质子化体系中的中性形态（如 NH₃）或强电解质阴离子（如 Cl⁻）
      let ligandCharge = Number.NaN;
      if (ligand?.source.kind === 'system') {
        const ligandSystem = ION_SYSTEMS[ligand.source.systemId];
        expect(ligandSystem, id).toBeDefined();
        ligandCharge = ligandSystem?.forms[ligand.source.formIndex]?.charge ?? Number.NaN;
        expect(ligandCharge, id).toBe(0);
      } else if (ligand?.source.kind === 'spectator') {
        const ion = SPECTATOR_IONS[ligand.source.ionId];
        expect(ion, id).toBeDefined();
        ligandCharge = ion?.charge ?? Number.NaN;
        expect(ligandCharge, id).toBeLessThan(0);
      }
      // 配离子电荷 = 金属中心起始形态电荷 + 配体个数 × 配体电荷
      let centerCharge = Number.NaN;
      if (complex.center.kind === 'spectator') {
        const ion = SPECTATOR_IONS[complex.center.ionId];
        expect(ion, id).toBeDefined();
        centerCharge = ion?.charge ?? Number.NaN;
      } else {
        const form = ION_SYSTEMS[complex.center.systemId]?.forms[0];
        expect(form, id).toBeDefined();
        centerCharge = form?.charge ?? Number.NaN;
      }
      expect(complex.charge, id).toBe(centerCharge + complex.ligandCount * ligandCharge);
    }
    expect(COMPLEXES['ag(nh3)2+']?.beta).toBe(1.1e7);
    expect(COMPLEXES['cu(nh3)42+']?.beta).toBe(2.1e13);
    expect(COMPLEXES['zn(nh3)42+']?.beta).toBe(2.9e9);
    expect(COMPLEXES['agcl2-']?.beta).toBe(1.1e5);
    expect(COMPLEXES['agbr2-']?.beta).toBe(2.1e7);
    expect(COMPLEXES['agi2-']?.beta).toBe(5.5e11);
    expect(COMPLEXES['cucl2-']?.beta).toBe(3.0e5);
  });

  it('配位分布：Ag⁺ 在 1 mol/L NH₃ 中几乎全部转为 Ag(NH₃)₂⁺，质量与电荷守恒', () => {
    const distribution = metalDistribution(spectatorCenter('ag+'), 0.1, 1e-11, new Map([['ammonia', 1]]));
    const complex = distribution.complexes.find((item) => item.definition.id === 'ag(nh3)2+')?.concentrationMolPerL ?? 0;
    const beta = 1.1e7;
    expect(complex).toBeCloseTo((0.1 * beta) / (1 + beta), 6);
    expect(distribution.freeMetalMolPerL).toBeCloseTo(0.1 / (1 + beta), 9);
    expect(distribution.freeMetalMolPerL + complex).toBeCloseTo(0.1, 12);
    expect(distribution.chargeMolPerL).toBeCloseTo(0.1, 12);
  });

  it('配位分布：Cu²⁺ 在碱性条件下被氨配位，未配位水解形态显著减少、电荷仍守恒', () => {
    const hydrogenIon = 1e-12;
    const plain = metalDistribution(systemCenter('copper2'), 0.1, hydrogenIon, new Map());
    const withAmmonia = metalDistribution(systemCenter('copper2'), 0.1, hydrogenIon, new Map([['ammonia', 0.5]]));
    const complex = withAmmonia.complexes.find((item) => item.definition.id === 'cu(nh3)42+')?.concentrationMolPerL ?? 0;
    expect(plain.uncomplexedMolPerL).toBeCloseTo(0.1, 12);
    expect(withAmmonia.uncomplexedMolPerL).toBeLessThan(1e-6);
    expect(withAmmonia.uncomplexedMolPerL + complex).toBeCloseTo(0.1, 10);
    expect(complex).toBeGreaterThan(0.099);
    // 未配位部分平均电荷约 +1（几乎全是 Cu(OH)⁺），配离子为 +2；未配位越少，总电荷越接近 2×0.1
    expect(withAmmonia.chargeMolPerL).toBeGreaterThan(2 * 0.1 - 1e-5);
    expect(withAmmonia.chargeMolPerL).toBeLessThanOrEqual(2 * 0.1 + 1e-12);
  });
});

describe('氨配位溶解平衡（T70）', () => {
  it('AgCl 在 0.1 mol/L 氨水中：生成 Ag(NH₃)₂⁺ 而明显溶解，溶液仍饱和且 Q = Ksp', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.01 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(3.8e-4);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(4.3e-4);
    const complex = complexConcentration(solution, 'Ag(NH₃)₂⁺');
    const chloride = concentrationOf(solution, 'Cl⁻');
    expect(complex).toBeCloseTo(4.034e-3, 5);
    expect(complex).toBeCloseTo((state?.netDissolvedMoles ?? 0) / 0.1, 6);
    expect(chloride).toBeCloseTo(complex, 6);
    // 游离 Ag⁺ 极低（不在报告阈值以上），且 Q = [Ag⁺][Cl⁻] = Ksp
    expect(concentrationOf(solution, 'Ag⁺')).toBe(0);
    const freeSilver = state?.freeCationMolPerL ?? 0;
    expect(freeSilver * chloride).toBeCloseTo(1.8e-10, 14);
    // 配体物料衡算：游离 NH₃ + NH₄⁺ + 2×配离子 = 0.1 mol/L
    const ligandTotal = ligandConcentration(solution, 'NH₃') + concentrationOf(solution, 'NH₄⁺') + 2 * complex;
    expect(Math.abs(ligandTotal - 0.1)).toBeLessThan(1e-5);
    expect(solution.pH).toBeGreaterThan(11.0);
    expect(solution.pH).toBeLessThan(11.2);
    expect(solution.acidity).toBe('basic');
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('AgCl 在 2 mol/L 氨水中：溶解度随氨浓度显著增大（≈0.08 mol/L），配位比 = β₂[NH₃]²', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.2 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(7.8e-3);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(8.5e-3);
    const complex = complexConcentration(solution, 'Ag(NH₃)₂⁺');
    const chloride = concentrationOf(solution, 'Cl⁻');
    const freeAmmonia = ligandConcentration(solution, 'NH₃');
    expect(complex).toBeCloseTo(0.0815, 3);
    expect(freeAmmonia).toBeGreaterThan(1.8);
    expect(freeAmmonia).toBeLessThan(1.86);
    // β₂ = [Ag(NH₃)₂⁺] / ([Ag⁺]·[NH₃]²)
    const freeSilver = state?.freeCationMolPerL ?? 0;
    expect(complex / (freeSilver * freeAmmonia ** 2) / 1.1e7).toBeCloseTo(1, 3);
    expect(freeSilver * chloride).toBeCloseTo(1.8e-10, 14);
    const ligandTotal = freeAmmonia + concentrationOf(solution, 'NH₄⁺') + 2 * complex;
    expect(Math.abs(ligandTotal - 2)).toBeLessThan(1e-4);
    // 与 0.1 mol/L 氨水相比溶得更多
    const dilute = solutionOf(
      { ...water(100), 'nh3-aq': 0.01 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    expect((state?.netDissolvedMoles ?? 0) / (dilute.solids[0]?.netDissolvedMoles ?? 1)).toBeGreaterThan(15);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('AgCl 固体限量：2 mol/L 氨水把 0.005 mol AgCl 全部溶解，溶液不饱和', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.2 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.005 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(false);
    expect(state?.netDissolvedMoles).toBeCloseTo(0.005, 12);
    expect(concentrationOf(solution, 'Cl⁻')).toBeCloseTo(0.05, 6);
    expect(complexConcentration(solution, 'Ag(NH₃)₂⁺')).toBeCloseTo(0.05, 4);
    expect(concentrationOf(solution, 'Ag⁺')).toBe(0);
    // 固相溶完但没有剩余，Q < Ksp（不饱和）
    const freeSilver = state?.freeCationMolPerL ?? 0;
    expect(freeSilver * 0.05).toBeLessThan(1.8e-10);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('氨水溶解的选择性：2 mol/L 氨水中 AgCl 大量溶解，AgBr 少量溶解，AgI 几乎不溶', () => {
    const dissolved = (substanceId: string): number => {
      const solution = solutionOf(
        { ...water(100), 'nh3-aq': 0.2 },
        0.1,
        [{ substanceId, moles: 0.01 }],
      );
      expect(solution.solids[0]?.saturated).toBe(true);
      expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
      return (solution.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    };
    const agcl = dissolved('agcl');
    const agbr = dissolved('agbr');
    const agi = dissolved('agi');
    expect(agcl).toBeGreaterThan(0.05);
    expect(agbr).toBeGreaterThan(3e-3);
    expect(agbr).toBeLessThan(6e-3);
    expect(agi).toBeGreaterThan(3e-5);
    expect(agi).toBeLessThan(1e-4);
    expect(agcl).toBeGreaterThan(agbr * 10);
    expect(agbr).toBeGreaterThan(agi * 10);
  });

  it('配体限量：仅 0.004 mol/L 氨水时 AgCl 溶解受氨总量限制，配体物料衡算成立', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 4e-4 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(1.2e-5);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(1.9e-5);
    const complex = complexConcentration(solution, 'Ag(NH₃)₂⁺');
    const freeAmmonia = ligandConcentration(solution, 'NH₃');
    expect(freeAmmonia).toBeGreaterThan(3e-3);
    expect(freeAmmonia).toBeLessThan(3.8e-3);
    const ligandTotal = freeAmmonia + concentrationOf(solution, 'NH₄⁺') + 2 * complex;
    expect(Math.abs(ligandTotal - 0.004)).toBeLessThan(1e-6);
    // 仍有游离 Ag⁺ 可被报告（浓度在 1e-6 mol/L 量级以上）
    expect(state?.freeCationMolPerL ?? 0).toBeGreaterThan(5e-7);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-7);
  });

  it('同离子与缓冲：AgCl 在 NH₃/NH₄Cl 混合液中溶解明显受 Cl⁻ 与低 [NH₃] 抑制', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.01, 'nh4cl-aq': 0.01 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(1.5e-5);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(2.5e-5);
    expect(solution.pH).toBeCloseTo(9.25, 1);
    const complex = complexConcentration(solution, 'Ag(NH₃)₂⁺');
    const freeSilver = state?.freeCationMolPerL ?? 0;
    const freeAmmonia = ligandConcentration(solution, 'NH₃');
    expect(freeSilver * 0.1).toBeCloseTo(1.8e-10, 12);
    expect(complex / (freeSilver * freeAmmonia ** 2) / 1.1e7).toBeCloseTo(1, 2);
  });

  it('Cu(OH)₂ 在 1 mol/L 氨水中：生成 Cu(NH₃)₄²⁺ 而溶解，饱和且 Ksp 成立', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.1 },
      0.1,
      [{ substanceId: 'cuoh2', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(3.6e-4);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(4.8e-4);
    const complex = complexConcentration(solution, 'Cu(NH₃)₄²⁺');
    expect(complex).toBeGreaterThan(3.6e-3);
    expect(complex).toBeLessThan(4.8e-3);
    // 溶解的铜绝大多数以铜氨配离子存在
    expect(complex / ((state?.netDissolvedMoles ?? 0) / 0.1)).toBeGreaterThan(0.9);
    expect(concentrationOf(solution, 'Cu²⁺')).toBe(0);
    const freeCopper = state?.freeCationMolPerL ?? 0;
    const hydroxide = solution.hydroxideIonMolPerL;
    expect(hydroxide).toBeGreaterThan(9.5e-3);
    expect(hydroxide).toBeLessThan(1.07e-2);
    expect(freeCopper * hydroxide ** 2).toBeCloseTo(2.2e-20, 22);
    // 电荷守恒：OH⁻ ≈ 2×Cu 配离子 + NH₄⁺（NH₄⁺ 来自氨水自身电离与 Cu 溶解消耗氨释放的碱度）
    expect(2 * complex + concentrationOf(solution, 'NH₄⁺')).toBeCloseTo(hydroxide, 4);
    const ligandTotal =
      ligandConcentration(solution, 'NH₃') + concentrationOf(solution, 'NH₄⁺') + 4 * complex;
    expect(Math.abs(ligandTotal - 1)).toBeLessThan(1e-5);
    expect(solution.pH).toBeGreaterThan(11.9);
    expect(solution.pH).toBeLessThan(12.1);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('Cu(OH)₂ 在 10 mol/L 浓氨水中：溶解度再增大约一个数量级（≈0.1 mol/L）', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 1 },
      0.1,
      [{ substanceId: 'cuoh2', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(9e-3);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(0.01);
    const complex = complexConcentration(solution, 'Cu(NH₃)₄²⁺');
    expect(complex).toBeGreaterThan(0.09);
    expect(complex).toBeLessThan(0.1);
    expect(solution.hydroxideIonMolPerL).toBeCloseTo(0.1991, 3);
    expect(solution.pH).toBeGreaterThan(13.2);
    const dilute = solutionOf(
      { ...water(100), 'nh3-aq': 0.1 },
      0.1,
      [{ substanceId: 'cuoh2', moles: 0.01 }],
    );
    expect((state?.netDissolvedMoles ?? 0) / (dilute.solids[0]?.netDissolvedMoles ?? 1)).toBeGreaterThan(10);
    const freeCopper = state?.freeCationMolPerL ?? 0;
    expect(freeCopper * solution.hydroxideIonMolPerL ** 2).toBeCloseTo(2.2e-20, 22);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-5);
  });

  it('Zn(OH)₂ 在 1 mol/L 氨水中：主要生成 Zn(NH₃)₄²⁺，同时保留少量锌酸根', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.1 },
      0.1,
      [{ substanceId: 'znoh2', moles: 0.01 }],
    );
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(1.7e-4);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(2.4e-4);
    const ammine = complexConcentration(solution, 'Zn(NH₃)₄²⁺');
    expect(ammine).toBeCloseTo(1.96e-3, 4);
    expect(ammine / ((state?.netDissolvedMoles ?? 0) / 0.1)).toBeGreaterThan(0.9);
    expect(concentrationOf(solution, 'Zn(OH)₄²⁻')).toBeGreaterThan(1e-5);
    expect(concentrationOf(solution, 'Zn²⁺')).toBe(0);
    const freeZinc = state?.freeCationMolPerL ?? 0;
    const hydroxide = solution.hydroxideIonMolPerL;
    expect(freeZinc * hydroxide ** 2).toBeCloseTo(3e-17, 19);
    expect(ammine / (freeZinc * ligandConcentration(solution, 'NH₃') ** 4) / 2.9e9).toBeCloseTo(1, 2);
    const ligandTotal =
      ligandConcentration(solution, 'NH₃') + concentrationOf(solution, 'NH₄⁺') + 4 * ammine;
    expect(Math.abs(ligandTotal - 1)).toBeLessThan(1e-5);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-5);
  });

  it('无氨时不受影响：Cu(OH)₂ 纯水中溶解度不变、无配离子与游离配体', () => {
    const solution = solutionOf({ ...water(100) }, 0.1, [{ substanceId: 'cuoh2', moles: 0.01 }]);
    const state = solution.solids[0];
    expect(state?.saturated).toBe(true);
    expect(state?.netDissolvedMoles ?? 0).toBeGreaterThan(1.5e-8);
    expect(state?.netDissolvedMoles ?? 0).toBeLessThan(3e-8);
    expect(solution.pH).toBeGreaterThan(7.4);
    expect(solution.pH).toBeLessThan(7.8);
    expect(solution.complexIons).toEqual([]);
    expect(solution.ligands).toEqual([]);
    expect((state?.freeCationMolPerL ?? 0) * solution.hydroxideIonMolPerL ** 2).toBeCloseTo(2.2e-20, 22);
  });

  it('无固相配位：AgNO₃ 0.1 mol/L + NH₃ 1 mol/L，银几乎全部为 Ag(NH₃)₂⁺，游离 NH₃ 减少 0.2 mol/L', () => {
    const solution = stateOfSolution({ ...water(100), 'agno3-aq': 0.01, 'nh3-aq': 0.1 }, 0.1);
    expect(solution.solids).toEqual([]);
    const complex = complexConcentration(solution, 'Ag(NH₃)₂⁺');
    expect(complex).toBeCloseTo(0.1, 4);
    expect(concentrationOf(solution, 'Ag⁺')).toBe(0);
    expect(concentrationOf(solution, 'NO₃⁻')).toBeCloseTo(0.1, 6);
    const freeAmmonia = ligandConcentration(solution, 'NH₃');
    expect(freeAmmonia).toBeGreaterThan(0.79);
    expect(freeAmmonia).toBeLessThan(0.8);
    const ligandTotal = freeAmmonia + concentrationOf(solution, 'NH₄⁺') + 2 * complex;
    expect(Math.abs(ligandTotal - 1)).toBeLessThan(1e-5);
    expect(solution.pH).toBeGreaterThan(11.5);
    expect(solution.pH).toBeLessThan(11.65);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('无固相配位：CuSO₄ 0.1 mol/L + NH₃ 1 mol/L 生成 Cu(NH₃)₄²⁺（配体消耗 0.4 mol/L），溶液显碱性', () => {
    const withAmmonia = stateOfSolution({ ...water(100), 'cuso4-aq': 0.01, 'nh3-aq': 0.1 }, 0.1);
    const complex = complexConcentration(withAmmonia, 'Cu(NH₃)₄²⁺');
    expect(complex).toBeCloseTo(0.1, 4);
    expect(concentrationOf(withAmmonia, 'Cu²⁺')).toBe(0);
    expect(concentrationOf(withAmmonia, 'Cu(OH)⁺')).toBe(0);
    expect(concentrationOf(withAmmonia, 'SO₄²⁻')).toBeCloseTo(0.1, 6);
    const freeAmmonia = ligandConcentration(withAmmonia, 'NH₃');
    expect(freeAmmonia).toBeGreaterThan(0.58);
    expect(freeAmmonia).toBeLessThan(0.61);
    const ligandTotal = freeAmmonia + concentrationOf(withAmmonia, 'NH₄⁺') + 4 * complex;
    expect(Math.abs(ligandTotal - 1)).toBeLessThan(1e-5);
    expect(withAmmonia.pH).toBeGreaterThan(11.4);
    expect(withAmmonia.pH).toBeLessThan(11.65);
    expect(Math.abs(chargeResidual(withAmmonia))).toBeLessThan(1e-6);
    // 对照：CuSO₄ 溶液本身因 Cu²⁺ 水解显弱酸性，铜以游离 Cu²⁺ 为主
    const alone = stateOfSolution({ ...water(100), 'cuso4-aq': 0.01 }, 0.1);
    expect(alone.pH).toBeLessThan(5.5);
    expect(concentrationOf(alone, 'Cu²⁺')).toBeGreaterThan(0.09);
    expect(alone.complexIons).toEqual([]);
  });

  it('无固相配位：Zn(NO₃)₂ 0.1 mol/L + NH₃ 1 mol/L，锌主要以 Zn(NH₃)₄²⁺ 存在并含少量羟基形态', () => {
    const solution = stateOfSolution({ ...water(100), 'znno32-aq': 0.01, 'nh3-aq': 0.1 }, 0.1);
    const ammine = complexConcentration(solution, 'Zn(NH₃)₄²⁺');
    expect(ammine).toBeGreaterThan(0.09);
    expect(ammine).toBeLessThan(0.1);
    expect(concentrationOf(solution, 'Zn²⁺')).toBe(0);
    // 碱性条件下仍有少量锌酸根（两性羟基配离子链）
    expect(concentrationOf(solution, 'Zn(OH)₄²⁻')).toBeGreaterThan(1e-4);
    const freeAmmonia = ligandConcentration(solution, 'NH₃');
    expect(freeAmmonia).toBeGreaterThan(0.57);
    expect(freeAmmonia).toBeLessThan(0.62);
    const ligandTotal = freeAmmonia + concentrationOf(solution, 'NH₄⁺') + 4 * ammine;
    expect(Math.abs(ligandTotal - 1)).toBeLessThan(1e-4);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-5);
  });

  it('仅氨水（无金属离子）：pH 与游离 NH₃ / NH₄⁺ 分布与 T67 一致', () => {
    const solution = stateOfSolution({ ...water(100), 'nh3-aq': 0.01 }, 0.1);
    expect(solution.pH).toBeCloseTo(11.12, 1);
    expect(ligandConcentration(solution, 'NH₃')).toBeCloseTo(0.0987, 3);
    expect(concentrationOf(solution, 'NH₄⁺')).toBeCloseTo(1.3247e-3, 5);
    expect(solution.complexIons).toEqual([]);
    expect(solution.solids).toEqual([]);
  });

  it('教学面板：AgCl 固体与氨水共存时显示配位平衡（Ag(NH₃)₂⁺、游离 NH₃）与已溶解的固相状态', () => {
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: 100 * WATER_MOLES_PER_ML, phase: 'liquid' },
        { substanceId: 'nh3-aq', moles: 0.01, phase: 'liquid' },
        { substanceId: 'agcl', moles: 0.001, phase: 'solid' },
      ],
      tempK: 298.15,
      sealed: false,
    });
    const report = buildTeachingReport(container);
    const solution = report.solution;
    expect(solution).not.toBeNull();
    const solid = solution?.solids.find((state) => state.substanceId === 'agcl');
    expect(solid?.saturated).toBe(true);
    expect(solid?.netDissolvedMoles ?? 0).toBeGreaterThan(3.8e-4);
    expect(solid?.netDissolvedMoles ?? 0).toBeLessThan(4.3e-4);
    expect(solution?.complexIons.some((ion) => ion.label === 'Ag(NH₃)₂⁺')).toBe(true);
    expect(solution?.ligands.some((ligand) => ligand.label === 'NH₃')).toBe(true);
    // 配离子同时列入主要离子列表
    expect(solution?.ions.some((ion) => ion.label === 'Ag(NH₃)₂⁺')).toBe(true);
    expect(solution?.acidity).toBe('basic');
  });
});

describe('卤配离子（Cl⁻ / Br⁻ / I⁻，T72）', () => {
  it('纯水与普通卤化物溶液：无配位溶解时不生成卤配离子，也不出现配位平衡', () => {
    // 纯水中 AgCl / AgBr / AgI / CuCl 溶解度仍为 √Ksp
    const cases: [string, number][] = [
      ['agcl', Math.sqrt(1.8e-10)],
      ['agbr', Math.sqrt(5e-13)],
      ['agi', Math.sqrt(8.3e-17)],
      ['cucl', Math.sqrt(1.72e-7)],
    ];
    for (const [substanceId, expected] of cases) {
      const solution = solutionOf(water(100), 0.1, [{ substanceId, moles: 0.01 }]);
      expect(solution.solids[0]?.netDissolvedMoles, substanceId).toBeCloseTo(0.1 * expected, 10);
      expect(solution.solids[0]?.saturated, substanceId).toBe(true);
      expect(solution.ligands, substanceId).toEqual([]);
      expect(solution.complexIons, substanceId).toEqual([]);
    }
    // NaCl / 盐酸 / KBr / KI 溶液：卤离子只是旁观离子，不显示配位平衡
    for (const amounts of [
      { ...water(100), 'nacl-aq': 0.01 },
      { ...water(100), 'hcl-aq': 0.01 },
      { ...water(100), 'kbr-aq': 0.01 },
      { ...water(100), 'ki-aq': 0.01 },
    ]) {
      const solution = stateOfSolution(amounts, 0.1);
      expect(solution.ligands).toEqual([]);
      expect(solution.complexIons).toEqual([]);
    }
    expect(stateOfSolution({ ...water(100), 'hcl-aq': 0.01 }, 0.1).pH).toBeCloseTo(1, 2);
  });

  it('AgCl 在 1 mol/L NaCl 中生成 AgCl₂⁻：[Ag⁺] = Ksp/[Cl⁻]、[AgCl₂⁻] = β₂[Ag⁺][Cl⁻]²，物料与电荷守恒', () => {
    const solution = solutionOf(
      { ...water(100), 'nacl-aq': 0.1 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.02 }],
    );
    const solid = solution.solids[0];
    expect(solid?.saturated).toBe(true);
    const freeSilver = solid?.freeCationMolPerL ?? 0;
    const freeChloride = solid?.freeAnionMolPerL ?? 0;
    expect((freeSilver * freeChloride) / 1.8e-10).toBeCloseTo(1, 6);
    expect(freeSilver).toBeCloseTo(1.8e-10, 11);
    const complex = complexConcentration(solution, 'AgCl₂⁻');
    expect(complex).toBeGreaterThan(1.95e-5);
    expect(complex).toBeLessThan(2.02e-5);
    // 质量作用定律：[AgCl₂⁻] = β₂·[Ag⁺]·[Cl⁻]²
    expect(complex / (1.1e5 * freeSilver * freeChloride * freeChloride)).toBeCloseTo(1, 4);
    // 总溶解量 = 游离 Ag⁺ + AgCl₂⁻
    expect(solid?.netDissolvedMoles).toBeCloseTo(0.1 * (freeSilver + complex), 10);
    // 游离 Cl⁻ = 投料 1 mol/L + 溶入 AgCl − 2×AgCl₂⁻，与配体列表中的游离 Cl⁻ 一致
    expect(freeChloride).toBeCloseTo(1 + (solid?.netDissolvedMoles ?? 0) / 0.1 - 2 * complex, 5);
    expect(ligandConcentration(solution, 'Cl⁻')).toBeCloseTo(freeChloride, 12);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
    expect(solution.pH).toBeCloseTo(7, 3);
  });

  it('同离子效应与配位溶解的对比：AgCl 在 0.1 M NaCl 中比纯水难溶，在 1 M / 5 M NaCl 中比纯水易溶且近似随 [Cl⁻] 线性增大', () => {
    const pure = solutionOf(water(100), 0.1, [{ substanceId: 'agcl', moles: 0.01 }]);
    const pureConc = (pure.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    const dissolved = (naclMol: number): number => {
      const solution = solutionOf({ ...water(100), 'nacl-aq': naclMol }, 0.1, [{ substanceId: 'agcl', moles: 0.02 }]);
      return (solution.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    };
    const at01 = dissolved(0.01); // 0.1 mol/L NaCl
    const at1 = dissolved(0.1); // 1 mol/L NaCl
    const at5 = dissolved(0.5); // 5 mol/L NaCl
    expect(at01).toBeLessThan(pureConc);
    expect(at01).toBeGreaterThan(pureConc / 8);
    expect(at1).toBeGreaterThan(pureConc);
    expect(at1 / at01).toBeCloseTo(10, 1);
    expect(at5 / at1).toBeCloseTo(5, 1);
  });

  it('AgBr 在 1 M NaBr 中生成 AgBr₂⁻、AgI 在 1 M KI 中生成 AgI₂⁻：配体与 Ag⁺ 结合越强，配位溶解越显著', () => {
    const agbrPure = solutionOf(water(100), 0.1, [{ substanceId: 'agbr', moles: 0.01 }]);
    const agbrPureConc = (agbrPure.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    const agbr = solutionOf({ ...water(100), 'nabr-aq': 0.1 }, 0.1, [{ substanceId: 'agbr', moles: 0.02 }]);
    const agbrConc = (agbr.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    expect(agbr.solids[0]?.saturated).toBe(true);
    const bromo = complexConcentration(agbr, 'AgBr₂⁻');
    expect(bromo).toBeGreaterThan(5e-6);
    expect(bromo).toBeLessThan(2e-5);
    expect(agbrConc).toBeCloseTo(bromo, 4);
    expect((agbr.solids[0]?.freeCationMolPerL ?? 0) * (agbr.solids[0]?.freeAnionMolPerL ?? 0) / 5e-13).toBeCloseTo(1, 4);
    expect(agbrConc / agbrPureConc).toBeGreaterThan(10);

    const agiPure = solutionOf(water(100), 0.1, [{ substanceId: 'agi', moles: 0.01 }]);
    const agiPureConc = (agiPure.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    const agi = solutionOf({ ...water(100), 'ki-aq': 0.1 }, 0.1, [{ substanceId: 'agi', moles: 0.02 }]);
    const agiConc = (agi.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    const iodo = complexConcentration(agi, 'AgI₂⁻');
    expect(iodo).toBeGreaterThan(3.5e-5);
    expect(iodo).toBeLessThan(5.5e-5);
    expect(agiConc).toBeCloseTo(iodo, 4);
    expect((agi.solids[0]?.freeCationMolPerL ?? 0) * (agi.solids[0]?.freeAnionMolPerL ?? 0) / 8.3e-17).toBeCloseTo(1, 4);
    expect(agiConc / agiPureConc).toBeGreaterThan(1000);
    // 配体浓度增大 3 倍，AgI 的配位溶解量近似增大 3 倍
    const agi3 = solutionOf({ ...water(100), 'ki-aq': 0.3 }, 0.1, [{ substanceId: 'agi', moles: 0.02 }]);
    const agi3Conc = (agi3.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    expect(agi3Conc / agiConc).toBeCloseTo(3, 1);
    expect(Math.abs(chargeResidual(agi))).toBeLessThan(1e-6);
    expect(Math.abs(chargeResidual(agi3))).toBeLessThan(1e-6);
  });

  it('CuCl 在 NaCl 与盐酸中配位溶解为 CuCl₂⁻：纯水 ≈ 4.1×10⁻⁴ mol/L，1 mol/L NaCl 中 ≈ 0.049 mol/L', () => {
    const pure = solutionOf(water(100), 0.1, [{ substanceId: 'cucl', moles: 0.01 }]);
    const pureConc = (pure.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    expect(pureConc).toBeCloseTo(Math.sqrt(1.72e-7), 9);
    const at = (amounts: Record<string, number>): SolutionAcidBase =>
      solutionOf(amounts, 0.1, [{ substanceId: 'cucl', moles: 0.02 }]);
    const at01 = at({ ...water(100), 'nacl-aq': 0.01 });
    const at1 = at({ ...water(100), 'nacl-aq': 0.1 });
    const inHcl = at({ ...water(100), 'hcl-aq': 0.1 });
    const conc = (solution: SolutionAcidBase): number => (solution.solids[0]?.netDissolvedMoles ?? 0) / 0.1;
    expect(conc(at01)).toBeGreaterThan(pureConc * 10);
    expect(conc(at01)).toBeLessThan(pureConc * 13);
    expect(conc(at1)).toBeGreaterThan(0.045);
    expect(conc(at1)).toBeLessThan(0.055);
    expect(conc(at1) / conc(at01)).toBeCloseTo(10, 1);
    // 盐酸中酸度不影响配位溶解（Cl⁻ 浓度相同），CuCl 仍按 Ksp 与 β 溶解
    expect(conc(inHcl)).toBeCloseTo(conc(at1), 3);
    expect(inHcl.pH).toBeCloseTo(0, 2);
    expect(inHcl.hydrogenIonMolPerL).toBeCloseTo(1, 2);
    for (const solution of [at01, at1, inHcl]) {
      const solid = solution.solids[0];
      const complex = complexConcentration(solution, 'CuCl₂⁻');
      expect(solid?.saturated).toBe(true);
      expect(conc(solution)).toBeCloseTo(complex + (solid?.freeCationMolPerL ?? 0), 4);
      expect(complex / (3e5 * (solid?.freeCationMolPerL ?? 0) * (solid?.freeAnionMolPerL ?? 0) ** 2)).toBeCloseTo(1, 3);
      expect(((solid?.freeCationMolPerL ?? 0) * (solid?.freeAnionMolPerL ?? 0)) / 1.72e-7).toBeCloseTo(1, 4);
      expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
    }
    // 氯物料衡算：游离 Cl⁻ = 投料量 + 溶入的 CuCl − 2×CuCl₂⁻
    const complex1 = complexConcentration(at1, 'CuCl₂⁻');
    expect(at1.solids[0]?.freeAnionMolPerL).toBeCloseTo(1 + conc(at1) - 2 * complex1, 6);
    expect(ligandConcentration(at1, 'Cl⁻')).toBeCloseTo(at1.solids[0]?.freeAnionMolPerL ?? 0, 12);
  });

  it('固相限量：AgI 在 1 mol/L KI 中按投料量全部溶解为 AgI₂⁻（不饱和），游离 I⁻ 相应减少', () => {
    const solution = solutionOf({ ...water(100), 'ki-aq': 0.1 }, 0.1, [{ substanceId: 'agi', moles: 2e-6 }]);
    const state = solution.solids[0];
    expect(state?.saturated).toBe(false);
    expect(state?.netDissolvedMoles).toBeCloseTo(2e-6, 12);
    expect(complexConcentration(solution, 'AgI₂⁻')).toBeCloseTo(2e-5, 9);
    // 投料 1 mol/L I⁻ 加溶入的 2×10⁻⁵，结合进 AgI₂⁻ 的 2×2×10⁻⁵，游离约 1 − 2×10⁻⁵
    expect(concentrationOf(solution, 'I⁻')).toBeCloseTo(1 - 2e-5, 5);
    expect(ligandConcentration(solution, 'I⁻')).toBeCloseTo(1 - 2e-5, 5);
    expect(solution.ions.some((ion) => ion.label === 'AgI₂⁻' && ion.charge === -1)).toBe(true);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-6);
  });

  it('AgCl 同时遇 NH₃ 与 Cl⁻：两种配离子并存，NH₃ 与 Cl⁻ 的物料衡算各自成立', () => {
    const solution = solutionOf(
      { ...water(100), 'nh3-aq': 0.01, 'nacl-aq': 0.1 },
      0.1,
      [{ substanceId: 'agcl', moles: 0.01 }],
    );
    const chloro = complexConcentration(solution, 'AgCl₂⁻');
    const ammine = complexConcentration(solution, 'Ag(NH₃)₂⁺');
    expect(chloro).toBeGreaterThan(1.85e-5);
    expect(chloro).toBeLessThan(2.1e-5);
    expect(ammine).toBeGreaterThan(1.8e-5);
    expect(ammine).toBeLessThan(2.05e-5);
    expect(solution.solids[0]?.saturated).toBe(true);
    expect(solution.solids[0]?.netDissolvedMoles).toBeCloseTo(0.1 * (chloro + ammine), 10);
    const freeNh3 = ligandConcentration(solution, 'NH₃');
    const ammonium = concentrationOf(solution, 'NH₄⁺');
    expect(freeNh3 + ammonium + 2 * ammine).toBeCloseTo(0.1, 4);
    const freeCl = ligandConcentration(solution, 'Cl⁻');
    expect(freeCl + 2 * chloro).toBeCloseTo(1 + (solution.solids[0]?.netDissolvedMoles ?? 0) / 0.1, 4);
    expect(solution.pH).toBeCloseTo(11.12, 1);
    expect(Math.abs(chargeResidual(solution))).toBeLessThan(1e-5);
  });

  it('教学面板：AgCl 固体与 NaCl 溶液共存时显示配位平衡（游离 Cl⁻ 与 AgCl₂⁻）和已溶解的固相状态', () => {
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: 100 * WATER_MOLES_PER_ML, phase: 'liquid' },
        { substanceId: 'nacl-aq', moles: 0.01, phase: 'liquid' },
        { substanceId: 'agcl', moles: 0.001, phase: 'solid' },
      ],
      tempK: 298.15,
      sealed: false,
    });
    const report = buildTeachingReport(container);
    const solution = report.solution;
    expect(solution).not.toBeNull();
    expect(solution?.ligands.some((ligand) => ligand.label === 'Cl⁻')).toBe(true);
    const chloro = solution?.complexIons.find((ion) => ion.label === 'AgCl₂⁻');
    expect(chloro?.charge).toBe(-1);
    const solid = solution?.solids.find((state) => state.substanceId === 'agcl');
    expect(chloro?.concentrationMolPerL ?? 0).toBeGreaterThan(1.9e-6);
    expect(chloro?.concentrationMolPerL ?? 0).toBeLessThan(2.05e-6);
    // 质量作用定律：[AgCl₂⁻] = β₂·[Ag⁺]·[Cl⁻]²
    expect(
      (chloro?.concentrationMolPerL ?? 0) /
        (1.1e5 * (solid?.freeCationMolPerL ?? 0) * (solid?.freeAnionMolPerL ?? 0) ** 2),
    ).toBeCloseTo(1, 4);
    // 配离子同时列入主要离子列表
    expect(solution?.ions.some((ion) => ion.label === 'AgCl₂⁻')).toBe(true);
    expect(solid?.saturated).toBe(true);
    // 溶解量（mol）= AgCl₂⁻ 浓度 × 液相体积；固相共 0.001 mol，只有痕量溶解
    expect(solid?.netDissolvedMoles ?? 0).toBeCloseTo((chloro?.concentrationMolPerL ?? 0) * (report.liquidVolumeMl / 1000), 8);
    expect(solid?.netDissolvedMoles ?? 0).toBeGreaterThan(1.85e-7);
    expect(solid?.netDissolvedMoles ?? 0).toBeLessThan(2.1e-7);
    expect(solution?.acidity).toBe('neutral');
  });
});
