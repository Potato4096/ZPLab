import {
  EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL,
  GAS_CONSTANT_J_PER_MOL_K,
  GAS_CONSTANT_L_BAR_PER_MOL_K,
  STANDARD_TEMPERATURE_K,
  describeReactionDirection,
  equilibriumConstant,
  evaluateReaction,
  evaluateReactionWithLogQ,
  formatEquilibriumConstant,
  hasUnitActivity,
  logReactionQuotient,
  mixtureActivities,
  molarSolubilityFromKsp,
  reactionDirectionFromGibbs,
  reactionQuotient,
  reactionThermodynamics,
  signedTerms,
  solveReactionEquilibrium,
  speciesActivity,
  standardReactionGibbsKJPerMol,
  type ReactionDirection,
  type SolutionContext,
} from '../../src/chem/equilibrium';
import { balanceReactionOrNull, standardGibbsChangeKJPerMol, type BalancedReaction } from '../../src/chem/balance';
import { getSubstance } from '../../src/data/substances';

function mustBalance(reactants: string[], products: string[]): BalancedReaction {
  const reaction = balanceReactionOrNull(reactants, products);
  if (!reaction) throw new Error(`配平失败: ${reactants.join('+')} -> ${products.join('+')}`);
  return reaction;
}

const ROOM: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 298.15 };

describe('化学计量数与活度', () => {
  it('signedTerms 展开为有符号化学计量数，反应物为负、产物为正', () => {
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    expect(signedTerms(boudouard)).toEqual([
      { id: 'c', nu: -1 },
      { id: 'co2', nu: -1 },
      { id: 'co', nu: 2 },
    ]);
    // 同一物质出现在两侧时合并
    const merged = signedTerms({
      reactants: [{ id: 'a', coefficient: 3 }],
      products: [
        { id: 'a', coefficient: 1 },
        { id: 'b', coefficient: 2 },
      ],
    });
    expect(merged).toEqual([
      { id: 'a', nu: -2 },
      { id: 'b', nu: 2 },
    ]);
  });

  it('只有固体与纯液体具有单位活度', () => {
    expect(hasUnitActivity('water')).toBe(true);
    expect(hasUnitActivity('caco3')).toBe(true);
    expect(hasUnitActivity('hcl-aq')).toBe(false);
    expect(hasUnitActivity('co2')).toBe(false);
    expect(hasUnitActivity('unknown')).toBe(false);
  });

  it('speciesActivity 按相态取活度：水溶液为浓度、气体为分压、固体与纯液体为 1', () => {
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 298.15 };
    expect(speciesActivity('hcl-aq', 0.005, ctx)).toBeCloseTo(0.1, 12);
    expect(speciesActivity('hcl-aq', 0, ctx)).toBe(0);
    expect(speciesActivity('hcl-aq', 0.005, { ...ctx, volumeL: 0 })).toBe(0);
    // 纯液体与固体的活度不随摩尔数变化
    expect(speciesActivity('water', 999, ctx)).toBe(1);
    expect(speciesActivity('caco3', 0, ctx)).toBe(1);
    // 气体：p = nRT/V，再除以 1 bar
    const expected = (0.01 * GAS_CONSTANT_L_BAR_PER_MOL_K * 298.15) / 1;
    expect(speciesActivity('co2', 0.01, ctx)).toBeCloseTo(expected, 12);
    expect(expected).toBeGreaterThan(0.24);
    expect(expected).toBeLessThan(0.25);
    expect(speciesActivity('co2', 0.01, { ...ctx, headspaceL: 0 })).toBe(0);
    expect(speciesActivity('co2', 0.01, { ...ctx, temperatureK: 596.3 })).toBeCloseTo(expected * 2, 10);
    expect(speciesActivity('unknown', 1, ctx)).toBe(0);
  });

  it('mixtureActivities 为已列出的每个物质计算活度', () => {
    const acts = mixtureActivities({ 'hcl-aq': 0.005, water: 0.2, co2: 0.01 }, ROOM);
    expect(Object.keys(acts).sort()).toEqual(['co2', 'hcl-aq', 'water']);
    expect(acts['hcl-aq']).toBeCloseTo(0.1, 12);
    expect(acts.water).toBe(1);
    expect(acts.co2).toBeCloseTo((0.01 * GAS_CONSTANT_L_BAR_PER_MOL_K * 298.15) / 1, 12);
  });
});

describe('反应商 Q', () => {
  it('按定义计算 Q = Π aᵢ^νᵢ，缺少的纯液体产物按 1 计', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    expect(signedTerms(waterFormation)).toEqual([
      { id: 'h2', nu: -2 },
      { id: 'o2', nu: -1 },
      { id: 'water', nu: 2 },
    ]);
    // Q = a(H2O)² / (a(H2)²·a(O2))，水为纯液体取 1
    expect(reactionQuotient(waterFormation, { h2: 0.5, o2: 0.25 })).toBeCloseTo(16, 12);
    expect(reactionQuotient(waterFormation, { h2: 1, o2: 1 })).toBeCloseTo(1, 12);
  });

  it('固体按单位活度处理，气体按分压计', () => {
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    expect(reactionQuotient(boudouard, { co: 0.5, co2: 0.25 })).toBeCloseTo(1, 12);
    expect(reactionQuotient(boudouard, { co: 1, co2: 0.5 })).toBeCloseTo(2, 12);
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    expect(reactionQuotient(decomposition, { co2: 0.5 })).toBeCloseTo(0.5, 12);
    expect(reactionQuotient(decomposition, { co2: 2 })).toBeCloseTo(2, 12);
  });

  it('反应物活度为 0 时 Q 为 Infinity，产物活度为 0 时 Q 为 0', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const noProduct = mustBalance(['n2', 'o2'], ['no']);
    expect(reactionQuotient(waterFormation, { h2: 0.5 })).toBe(Number.POSITIVE_INFINITY);
    expect(logReactionQuotient(waterFormation, { h2: 0.5 })).toBe(Number.POSITIVE_INFINITY);
    expect(reactionQuotient(noProduct, { n2: 1, o2: 1 })).toBe(0);
    expect(logReactionQuotient(noProduct, { n2: 1, o2: 1 })).toBe(Number.NEGATIVE_INFINITY);
    expect(reactionQuotient(noProduct, { n2: 1, o2: 1, no: 0.4 })).toBeCloseTo(0.16, 12);
  });
});

describe('标准反应吉布斯自由能、平衡常数与方向判据', () => {
  it('298.15 K 下 ΔrG°(T) 与数据表求和一致，K = exp(−ΔrG°/RT)', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const deltaG298 = standardGibbsChangeKJPerMol(waterFormation) as number;
    expect(deltaG298).toBeCloseTo(-474.26, 2);
    expect(standardReactionGibbsKJPerMol(waterFormation)).toBeCloseTo(deltaG298, 9);
    expect(standardReactionGibbsKJPerMol(waterFormation, STANDARD_TEMPERATURE_K)).toBeCloseTo(deltaG298, 9);

    const K = equilibriumConstant(waterFormation) as number;
    const expectedK = Math.exp(-(deltaG298 * 1000) / (GAS_CONSTANT_J_PER_MOL_K * STANDARD_TEMPERATURE_K));
    expect(K / expectedK).toBeCloseTo(1, 9);
    expect(K).toBeGreaterThan(1e80);
  });

  it('温度修正：放热反应升温 K 减小，吸热反应升温 K 增大', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const exoK298 = equilibriumConstant(waterFormation, 298.15) as number;
    const exoK600 = equilibriumConstant(waterFormation, 600) as number;
    expect(exoK600).toBeLessThan(exoK298);

    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const thermo = reactionThermodynamics(decomposition);
    expect(thermo?.deltaH298KJPerMol).toBeCloseTo(178.3, 2);
    expect(thermo?.deltaG298KJPerMol).toBeCloseTo(130.41, 2);

    // 分解反应吸热，高温自发：约 1109 K 时 ΔrG° 过零
    const lowK = equilibriumConstant(decomposition, 298.15) as number;
    const midK = equilibriumConstant(decomposition, 1100) as number;
    const highK = equilibriumConstant(decomposition, 1200) as number;
    expect(lowK).toBeLessThan(1e-20);
    expect(midK).toBeCloseTo(0.838, 2);
    expect(highK).toBeCloseTo(4.255, 2);
    expect(lowK).toBeLessThan(midK);
    expect(midK).toBeLessThan(highK);
    expect(standardReactionGibbsKJPerMol(decomposition, 1100) as number).toBeGreaterThan(0);
    expect(standardReactionGibbsKJPerMol(decomposition, 1200) as number).toBeLessThan(0);
  });

  it('存在未知物质或温度非法时返回 null', () => {
    const broken: BalancedReaction = {
      reactants: [{ id: 'nope', coefficient: 1 }],
      products: [{ id: 'water', coefficient: 1 }],
    };
    expect(reactionThermodynamics(broken)).toBeNull();
    expect(standardReactionGibbsKJPerMol(broken)).toBeNull();
    expect(equilibriumConstant(broken)).toBeNull();
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    expect(standardReactionGibbsKJPerMol(waterFormation, 0)).toBeNull();
    expect(equilibriumConstant(waterFormation, -10)).toBeNull();
  });

  it('evaluateReaction 给出 Q、K、ΔrG 与方向：强放热、非自发与平衡', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const combustion = evaluateReaction(waterFormation, { h2: 1, o2: 1 });
    if (!combustion) throw new Error('expected state');
    expect(combustion.Q).toBeCloseTo(1, 12);
    expect(combustion.standardGibbsKJPerMol).toBeCloseTo(-474.26, 2);
    expect(combustion.gibbsKJPerMol).toBeCloseTo(-474.26, 2);
    expect(combustion.direction).toBe('forward');
    expect(combustion.K).toBeGreaterThan(1e80);
    expect(combustion.quotientRatio).toBeLessThan(1e-70);

    const noFormation = mustBalance(['n2', 'o2'], ['no']);
    const ambient = evaluateReaction(noFormation, { n2: 1, o2: 1, no: 1 });
    if (!ambient) throw new Error('expected state');
    expect(ambient.standardGibbsKJPerMol).toBeCloseTo(173.1, 2);
    expect(ambient.gibbsKJPerMol).toBeCloseTo(173.1, 2);
    expect(ambient.direction).toBe('reverse');
    expect(ambient.K).toBeLessThan(1e-30);
    expect(ambient.quotientRatio).toBeGreaterThan(1e30);

    // 1000 K 下的 Boudouard 反应：调 co 分压使 Q = K，状态判为平衡
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    const K = equilibriumConstant(boudouard, 1000) as number;
    expect(K).toBeCloseTo(1.505, 2);
    const coEquilibrium = Math.sqrt(K * 0.5);
    const balanced = evaluateReaction(boudouard, { co2: 0.5, co: coEquilibrium }, 1000);
    if (!balanced) throw new Error('expected state');
    expect(balanced.direction).toBe('equilibrium');
    expect(Math.abs(balanced.gibbsKJPerMol)).toBeLessThan(EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL);
    expect(balanced.Q / balanced.K).toBeCloseTo(1, 3);

    // co 分压偏高 → Q > K 逆向；偏低 → Q < K 正向
    const tooMuchProduct = evaluateReaction(boudouard, { co2: 0.5, co: coEquilibrium * 1.2 }, 1000);
    expect(tooMuchProduct?.direction).toBe('reverse');
    expect(tooMuchProduct?.gibbsKJPerMol as number).toBeGreaterThan(0);
    const tooLittleProduct = evaluateReaction(boudouard, { co2: 0.5, co: coEquilibrium * 0.8 }, 1000);
    expect(tooLittleProduct?.direction).toBe('forward');
    expect(tooLittleProduct?.gibbsKJPerMol as number).toBeLessThan(0);
  });

  it('evaluateReaction 在极端 Q 下返回 ±∞ 的 ΔrG 而不产生 NaN', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const noReactant = evaluateReaction(waterFormation, { o2: 1 });
    expect(noReactant?.Q).toBe(Number.POSITIVE_INFINITY);
    expect(noReactant?.gibbsKJPerMol).toBe(Number.POSITIVE_INFINITY);
    expect(noReactant?.direction).toBe('reverse');
    expect(noReactant?.quotientRatio).toBe(Number.POSITIVE_INFINITY);

    const noProduct = evaluateReaction(waterFormation, { h2: 1, o2: 1, water: 0 });
    // 水为纯液体，单位活度，即使给定 0 也按 1 计
    expect(noProduct?.Q).toBeCloseTo(1, 12);

    const noFormation = mustBalance(['n2', 'o2'], ['no']);
    const forwardOnly = evaluateReaction(noFormation, { n2: 1, o2: 1 });
    expect(forwardOnly?.Q).toBe(0);
    expect(forwardOnly?.gibbsKJPerMol).toBe(Number.NEGATIVE_INFINITY);
    expect(forwardOnly?.direction).toBe('forward');
    expect(forwardOnly?.quotientRatio).toBe(0);

    const manual = evaluateReactionWithLogQ(noFormation, -Infinity, 298.15);
    expect(manual?.Q).toBe(0);
    expect(manual?.direction).toBe('forward');
    expect(evaluateReactionWithLogQ(noFormation, 0, 298.15)?.Q).toBe(1);
  });

  it('方向阈值与中文文案', () => {
    const tol = EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL;
    expect(tol).toBeGreaterThan(0);
    const cases: Array<[number, ReactionDirection]> = [
      [-tol * 2, 'forward'],
      [-tol * 0.5, 'equilibrium'],
      [0, 'equilibrium'],
      [tol * 0.5, 'equilibrium'],
      [tol * 2, 'reverse'],
    ];
    for (const [gibbs, expected] of cases) {
      expect(reactionDirectionFromGibbs(gibbs)).toBe(expected);
    }
    expect(describeReactionDirection('forward')).toBe('正向自发');
    expect(describeReactionDirection('reverse')).toBe('逆向自发');
    expect(describeReactionDirection('equilibrium')).toBe('处于平衡');
  });

  it('formatEquilibriumConstant 按数量级切换小数与科学计数法', () => {
    expect(formatEquilibriumConstant(1.52)).toBe('1.52');
    expect(formatEquilibriumConstant(0.121)).toBe('0.121');
    expect(formatEquilibriumConstant(42600)).toBe('42600');
    expect(formatEquilibriumConstant(0.001)).toBe('0.001');
    expect(formatEquilibriumConstant(4.26e5)).toBe('4.3×10⁵');
    expect(formatEquilibriumConstant(4.6e-31)).toBe('4.6×10⁻³¹');
    expect(formatEquilibriumConstant(0.00099)).toBe('9.9×10⁻⁴');
    expect(formatEquilibriumConstant(1e5)).toBe('1.0×10⁵');
    expect(formatEquilibriumConstant(0)).toBe('0');
    expect(formatEquilibriumConstant(-3)).toBe('0');
    expect(formatEquilibriumConstant(Number.NaN)).toBe('0');
    expect(formatEquilibriumConstant(Number.POSITIVE_INFINITY)).toBe('极大');
  });
});

describe('solveReactionEquilibrium 平衡反应进度', () => {
  it('Boudouard 反应 1000 K：部分转化，平衡时 Q = K 且元素守恒', () => {
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 1000 };
    const initial = { c: 0.02, co2: 0.005 };
    const solution = solveReactionEquilibrium(boudouard, initial, ctx);
    if (!solution) throw new Error('expected solution');

    expect(solution.extent).toBeGreaterThan(0);
    expect(solution.extent).toBeLessThan(0.005);
    expect(solution.extent).toBeCloseTo(0.00301, 3);
    expect(solution.amounts.c).toBeCloseTo(0.02 - solution.extent, 12);
    expect(solution.amounts.co2).toBeCloseTo(0.005 - solution.extent, 12);
    expect(solution.amounts.co).toBeCloseTo(2 * solution.extent, 12);

    const state = solution.state;
    if (!state) throw new Error('expected state');
    expect(state.direction).toBe('equilibrium');
    expect(Math.abs(state.gibbsKJPerMol)).toBeLessThan(EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL);
    expect(state.Q).toBeCloseTo(state.K, 3);
    // 碳原子与氧原子守恒
    expect(solution.amounts.c + solution.amounts.co2 + solution.amounts.co).toBeCloseTo(0.025, 10);
    expect(2 * solution.amounts.co2 + solution.amounts.co).toBeCloseTo(0.01, 10);
  });

  it('从平衡态出发进度为 0（幂等）', () => {
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 1000 };
    const first = solveReactionEquilibrium(boudouard, { c: 0.02, co2: 0.005 }, ctx);
    if (!first) throw new Error('expected solution');
    const second = solveReactionEquilibrium(boudouard, first.amounts, ctx);
    if (!second) throw new Error('expected solution');
    expect(Math.abs(second.extent)).toBeLessThan(1e-10);
    expect(second.amounts.co2).toBeCloseTo(first.amounts.co2, 9);
    expect(second.amounts.co).toBeCloseTo(first.amounts.co, 9);
    expect(second.amounts.c).toBeCloseTo(first.amounts.c, 9);
  });

  it('碳酸钙分解 1200 K：有限顶空只部分分解，平衡时 CO₂ 分压等于 K', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const K = equilibriumConstant(decomposition, 1200) as number;
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 0.2, temperatureK: 1200 };
    const solution = solveReactionEquilibrium(decomposition, { caco3: 0.01 }, ctx);
    if (!solution) throw new Error('expected solution');
    const expected = (K * ctx.headspaceL) / (GAS_CONSTANT_L_BAR_PER_MOL_K * 1200);
    expect(expected).toBeCloseTo(0.008534, 5);
    expect(solution.extent).toBeCloseTo(expected, 5);
    expect(solution.amounts.caco3).toBeGreaterThan(0);
    expect(solution.amounts.cao).toBeCloseTo(solution.extent, 12);
    expect(solution.amounts.co2).toBeCloseTo(solution.extent, 12);
    const state = solution.state;
    expect(state?.direction).toBe('equilibrium');
    expect(state?.Q).toBeCloseTo(K, 4);
    // 顶空中的 CO₂ 分压超过 1 bar，若为开放体系则会逸出
    expect((solution.amounts.co2 * GAS_CONSTANT_L_BAR_PER_MOL_K * 1200) / ctx.headspaceL).toBeCloseTo(K, 3);
  });

  it('碳酸钙分解 1200 K：顶空足够大时固体完全分解', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 5, temperatureK: 1200 };
    const solution = solveReactionEquilibrium(decomposition, { caco3: 0.01 }, ctx);
    if (!solution) throw new Error('expected solution');
    expect(solution.extent).toBeCloseTo(0.01, 12);
    expect(solution.amounts.caco3).toBe(0);
    expect(solution.amounts.cao).toBeCloseTo(0.01, 12);
    expect(solution.amounts.co2).toBeCloseTo(0.01, 12);
  });

  it('常温下极小的 K 只产生可忽略的产物（进度归零）', () => {
    const noFormation = mustBalance(['n2', 'o2'], ['no']);
    const solution = solveReactionEquilibrium(noFormation, { n2: 0.01, o2: 0.01 }, ROOM);
    if (!solution) throw new Error('expected solution');
    expect(solution.extent).toBe(0);
    expect(solution.amounts.n2).toBe(0.01);
    expect(solution.amounts.o2).toBe(0.01);
    expect(solution.amounts.no).toBe(0);
  });

  it('逆向进行：初态产物过多时平衡进度为负，按限制反应物耗尽', () => {
    // 正反应 CaO + CO2 → CaCO3，1200 K 时 K ≈ 0.235；平衡时 p(CO2) = 1/K ≈ 4.25 bar
    const carbonation = mustBalance(['cao', 'co2'], ['caco3']);
    expect(equilibriumConstant(carbonation, 1200) as number).toBeCloseTo(0.235, 2);
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 1200 };
    // 初态 p(CO2) 仅 0.0998 bar，Q = 1/p ≈ 10 > K，碳酸钙反向分解；
    // 但生成的 CO2 远不足以把分压抬到 4.25 bar，因此全部 CaCO3 耗尽：进度 −0.01 mol
    const full = solveReactionEquilibrium(carbonation, { cao: 0.005, co2: 0.001, caco3: 0.01 }, ctx);
    if (!full) throw new Error('expected solution');
    expect(full.extent).toBeCloseTo(-0.01, 12);
    expect(full.amounts.caco3).toBe(0);
    expect(full.amounts.co2).toBeCloseTo(0.011, 12);
    expect(full.amounts.cao).toBeCloseTo(0.015, 12);

    // 碳酸钙足够多时能停在平衡：CO2 分压升至 1/K ≈ 4.255 bar 即停止分解
    const partial = solveReactionEquilibrium(carbonation, { cao: 0.05, co2: 0.001, caco3: 0.06 }, ctx);
    if (!partial) throw new Error('expected solution');
    const neededCO2 = 1 / ((equilibriumConstant(carbonation, 1200) as number) * 1200 * GAS_CONSTANT_L_BAR_PER_MOL_K * 1);
    const expectedExtent = -(neededCO2 - 0.001);
    expect(partial.extent).toBeCloseTo(expectedExtent, 5);
    expect(partial.extent).toBeLessThan(0);
    expect(partial.extent).toBeGreaterThan(-0.06);
    expect(partial.amounts.caco3).toBeCloseTo(0.06 + partial.extent, 12);
    expect(partial.amounts.co2).toBeCloseTo(0.001 - partial.extent, 12);
    const state = partial.state;
    expect(state?.direction).toBe('equilibrium');
    expect(state?.Q).toBeCloseTo(state?.K as number, 4);
  });

  it('强放热反应在限制反应物耗尽前几乎完全进行', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 298.15 };
    const solution = solveReactionEquilibrium(waterFormation, { h2: 0.02, o2: 0.01 }, ctx);
    if (!solution) throw new Error('expected solution');
    expect(solution.extent).toBeCloseTo(0.01, 10);
    expect(solution.amounts.water).toBeCloseTo(0.02, 10);
    expect(solution.amounts.o2).toBeLessThan(1e-12);
    expect(solution.amounts.h2).toBeLessThan(1e-12);
    // 逆向同分异构情况：只放产物水时几乎不分解
    const reverseStart = solveReactionEquilibrium(waterFormation, { water: 0.02 }, ctx);
    if (!reverseStart) throw new Error('expected solution');
    expect(Math.abs(reverseStart.extent)).toBeLessThan(1e-12);
    expect(reverseStart.amounts.water).toBeCloseTo(0.02, 10);
  });

  it('初态没有反应物时不能正向进行，初态没有产物时不能逆向进行', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const ctx: SolutionContext = { volumeL: 0.05, headspaceL: 0.5, temperatureK: 1200 };
    // 没有 CaCO3 时：即使 CO2 分压低于平衡分压（ΔG < 0），也因缺少反应物而不发生分解
    const noReactant = solveReactionEquilibrium(decomposition, { cao: 0.002, co2: 0.005 }, ctx);
    if (!noReactant) throw new Error('expected solution');
    expect(noReactant.extent).toBe(0);
    expect(noReactant.amounts.caco3).toBe(0);
    expect(noReactant.amounts.cao).toBe(0.002);
    // CO2 分压超过平衡分压（0.005 mol 装入 0.1 L 顶空 → 4.99 bar > K = 4.255 bar）→ 逆向生成 CaCO3，
    // 直到分压回落到 4.255 bar：所需 CO2 为 0.004265 mol，故逆向进度约 −0.000735 mol
    const highPressure: SolutionContext = { volumeL: 0.05, headspaceL: 0.1, temperatureK: 1200 };
    const reverseOnly = solveReactionEquilibrium(decomposition, { cao: 0.002, co2: 0.005 }, highPressure);
    if (!reverseOnly) throw new Error('expected solution');
    expect(reverseOnly.extent).toBeCloseTo(-0.000735, 5);
    expect(reverseOnly.amounts.cao).toBeCloseTo(0.002 + reverseOnly.extent, 12);
    expect(reverseOnly.amounts.co2).toBeCloseTo(0.005 + reverseOnly.extent, 12);
    expect(reverseOnly.amounts.caco3).toBeCloseTo(-reverseOnly.extent, 12);
    expect(reverseOnly.state?.direction).toBe('equilibrium');
    expect(reverseOnly.state?.Q).toBeCloseTo(reverseOnly.state?.K as number, 4);
    // 只有 CaCO3、没有 CO2 → 正向分解
    const forwardOnly = solveReactionEquilibrium(decomposition, { caco3: 0.01 }, ctx);
    if (!forwardOnly) throw new Error('expected solution');
    expect(forwardOnly.extent).toBeGreaterThan(0);
  });

  it('未知物质或空反应返回 null', () => {
    const broken: BalancedReaction = {
      reactants: [{ id: 'nope', coefficient: 1 }],
      products: [{ id: 'water', coefficient: 1 }],
    };
    expect(solveReactionEquilibrium(broken, {}, ROOM)).toBeNull();
    expect(solveReactionEquilibrium({ reactants: [], products: [] }, {}, ROOM)).toBeNull();
  });
});

describe('molarSolubilityFromKsp 难溶物溶解度', () => {
  it('AB 型 1:1 电解质：s = √Ksp（AgCl、BaSO₄）', () => {
    const agcl = getSubstance('agcl');
    const baso4 = getSubstance('baso4');
    if (!agcl?.ksp || !baso4?.ksp) throw new Error('missing ksp data');
    expect(molarSolubilityFromKsp(agcl.ksp)).toBeCloseTo(Math.sqrt(agcl.ksp), 12);
    expect(molarSolubilityFromKsp(agcl.ksp)).toBeCloseTo(1.3416e-5, 8);
    expect(molarSolubilityFromKsp(baso4.ksp)).toBeCloseTo(1.0488e-5, 8);
  });

  it('AB₂ 型：Ksp = 4s³（Ca(OH)₂、Mg(OH)₂、Cu(OH)₂）', () => {
    const cases: Array<[string, number]> = [
      ['caoh2', 0.01112],
      ['mgoh2', 1.119e-4],
      ['cuoh2', 1.765e-7],
    ];
    for (const [id, expected] of cases) {
      const ksp = getSubstance(id)?.ksp;
      if (!ksp) throw new Error(`missing ksp: ${id}`);
      const s = molarSolubilityFromKsp(ksp, 1, 2);
      expect(s).toBeCloseTo(expected, 5);
      expect(4 * s ** 3).toBeCloseTo(ksp, 12);
    }
  });

  it('离子个数对称、Ksp 非正返回 0、非法个数抛出中文错误', () => {
    expect(molarSolubilityFromKsp(4e-6, 1, 2)).toBeCloseTo(molarSolubilityFromKsp(4e-6, 2, 1), 12);
    expect(molarSolubilityFromKsp(0)).toBe(0);
    expect(molarSolubilityFromKsp(-1e-5)).toBe(0);
    expect(molarSolubilityFromKsp(Number.NaN)).toBe(0);
    expect(() => molarSolubilityFromKsp(1e-10, 0, 1)).toThrow('离子个数必须为正整数');
    expect(() => molarSolubilityFromKsp(1e-10, 1, 1.5)).toThrow('离子个数必须为正整数');
  });
});
