import {
  balanceReaction,
  balanceReactionOrNull,
  balanceSpecies,
  formatBalancedReaction,
  standardEnthalpyChangeKJPerMol,
  standardGibbsChangeKJPerMol,
  type BalancedReaction,
} from '../../src/chem/balance';

function expectBalanced(reactants: string[], products: string[], coefficients: number[]): BalancedReaction {
  const result = balanceReaction(reactants, products);
  expect(result.ok, JSON.stringify(result)).toBe(true);
  if (!result.ok) throw new Error('expected balanced');
  const actual = [
    ...result.reaction.reactants.map((term) => term.coefficient),
    ...result.reaction.products.map((term) => term.coefficient),
  ];
  expect(actual).toEqual(coefficients);
  return result.reaction;
}

describe('元素守恒自动配平', () => {
  it('基础化合与分解反应', () => {
    expectBalanced(['h2', 'o2'], ['water'], [2, 1, 2]);
    expectBalanced(['fe', 'o2'], ['fe3o4'], [3, 2, 1]);
    expectBalanced(['caco3'], ['cao', 'co2'], [1, 1, 1]);
    expectBalanced(['co2', 'c'], ['co'], [1, 1, 2]);
    expectBalanced(['h2o2'], ['water', 'o2'], [2, 2, 1]);
  });

  it('含多个元素与括号的物质（燃烧、复分解、氧化还原）', () => {
    expectBalanced(['c2h5oh', 'o2'], ['co2', 'water'], [1, 3, 2, 3]);
    expectBalanced(['c6h12o6', 'o2'], ['co2', 'water'], [1, 6, 6, 6]);
    expectBalanced(['caoh2', 'hcl'], ['cacl2', 'water'], [1, 2, 1, 2]);
    expectBalanced(['caoh2', 'hcl-aq'], ['cacl2-aq', 'water'], [1, 2, 1, 2]);
    expectBalanced(['na2co3', 'hcl-aq'], ['nacl-aq', 'water', 'co2'], [1, 2, 2, 1, 1]);
    expectBalanced(['fe', 'cuso4-aq'], ['feso4-aq', 'cu'], [1, 1, 1, 1]);
    expectBalanced(['agno3-aq', 'nacl-aq'], ['agcl', 'nano3-aq'], [1, 1, 1, 1]);
    expectBalanced(['bacl2-aq', 'na2so4-aq'], ['baso4', 'nacl-aq'], [1, 1, 1, 2]);
    expectBalanced(['naoh-aq', 'h2so4-aq'], ['na2so4-aq', 'water'], [2, 1, 1, 2]);
    expectBalanced(['fecl3-aq', 'naoh-aq'], ['feoh3', 'nacl-aq'], [1, 3, 1, 3]);
    expectBalanced(['cuo', 'h2so4'], ['cuso4', 'water'], [1, 1, 1, 1]);
  });

  it('经典氧化还原：高锰酸钾与浓盐酸', () => {
    const reaction = expectBalanced(
      ['kmno4', 'hcl'],
      ['kcl', 'mncl2', 'cl2', 'water'],
      [2, 16, 2, 2, 5, 8],
    );
    expect(formatBalancedReaction(reaction)).toBe('2KMnO4 + 16HCl → 2KCl + 2MnCl2 + 5Cl2 + 8H2O');
  });

  it('反过来写也能得到正确的反向方程式', () => {
    expectBalanced(['water'], ['h2', 'o2'], [2, 2, 1]);
    expectBalanced(['co2'], ['c', 'o2'], [1, 1, 1]);
  });

  it('格式化时省略系数 1', () => {
    const reaction = balanceReactionOrNull(['h2', 'o2'], ['water']);
    expect(reaction).not.toBeNull();
    expect(formatBalancedReaction(reaction as BalancedReaction)).toBe('2H2 + O2 → 2H2O');
    expect(formatBalancedReaction({ reactants: [{ id: 'c', coefficient: 1 }], products: [{ id: 'co2', coefficient: 1 }] })).toBe('C → CO2');
  });

  it('无法唯一配平或方向矛盾时给出原因', () => {
    expect(balanceReaction(['c', 'o2'], ['co', 'co2'])).toEqual({ ok: false, reason: 'non-unique' });
    expect(balanceReaction(['h2', 'o2'], ['water', 'co2'])).toEqual({ ok: false, reason: 'sign-conflict' });
    expect(balanceReaction(['h2'], ['o2'])).toEqual({ ok: false, reason: 'no-solution' });
    expect(balanceReaction([], ['water'])).toEqual({ ok: false, reason: 'empty' });
    expect(balanceReaction(['h2'], [])).toEqual({ ok: false, reason: 'empty' });
    expect(balanceReaction(['unknown'], ['water'])).toEqual({ ok: false, reason: 'unknown-substance' });
    expect(balanceReaction(['h2'], ['water', 'unknown'])).toEqual({ ok: false, reason: 'unknown-substance' });
    expect(balanceReactionOrNull(['unknown'], ['water'])).toBeNull();
  });

  it('按组成直接配平并校验非法组成', () => {
    const methane = { id: 'ch4', composition: { C: 1, H: 4 } };
    const oxygen = { id: 'o2', composition: { O: 2 } };
    const co2 = { id: 'co2', composition: { C: 1, O: 2 } };
    const water = { id: 'h2o', composition: { H: 2, O: 1 } };
    const result = balanceSpecies([methane, oxygen], [co2, water]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.reaction.reactants.map((term) => term.coefficient)).toEqual([1, 2]);
      expect(result.reaction.products.map((term) => term.coefficient)).toEqual([1, 2]);
    }
    expect(balanceSpecies([{ id: 'bad', composition: { C: 0 } }], [co2])).toEqual({ ok: false, reason: 'invalid' });
    expect(balanceSpecies([{ id: 'bad', composition: { C: 1.5 } }], [co2])).toEqual({ ok: false, reason: 'invalid' });
    expect(balanceSpecies([{ id: 'bad', composition: {} }], [co2])).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('由热力学数据表计算反应标准量', () => {
  it('ΔrG° 与 ΔrH° 与教材方向一致', () => {
    const combustion = balanceReactionOrNull(['h2', 'o2'], ['water']) as BalancedReaction;
    // 2H2 + O2 -> 2H2O(l)：ΔrG° = 2 × (−237.13) = −474.26 kJ/mol，ΔrH° = 2 × (−285.83) = −571.66
    expect(standardGibbsChangeKJPerMol(combustion)).toBeCloseTo(-474.26, 2);
    expect(standardEnthalpyChangeKJPerMol(combustion)).toBeCloseTo(-571.66, 2);

    // 吸热且 298 K 下非自发：N2 + O2 -> 2NO
    const no = balanceReactionOrNull(['n2', 'o2'], ['no']) as BalancedReaction;
    expect(standardGibbsChangeKJPerMol(no)).toBeCloseTo(173.1, 1);
    expect(standardEnthalpyChangeKJPerMol(no)).toBeCloseTo(180.5, 1);

    // 中和放热：NaOH(aq) + HCl(aq) -> NaCl(aq) + H2O
    const neutral = balanceReactionOrNull(['naoh-aq', 'hcl-aq'], ['nacl-aq', 'water']) as BalancedReaction;
    expect(standardGibbsChangeKJPerMol(neutral)).toBeLessThan(-70);
    expect(standardEnthalpyChangeKJPerMol(neutral)).toBeLessThan(-50);
  });

  it('缺失物质返回 null', () => {
    const fake: BalancedReaction = { reactants: [{ id: 'unknown', coefficient: 1 }], products: [{ id: 'water', coefficient: 1 }] };
    expect(standardGibbsChangeKJPerMol(fake)).toBeNull();
    expect(standardEnthalpyChangeKJPerMol(fake)).toBeNull();
  });
});
