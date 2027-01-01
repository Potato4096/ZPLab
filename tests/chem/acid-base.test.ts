import { describe, expect, it } from 'vitest';
import {
  computeSolutionAcidBase,
  describeAcidity,
  WATER_ION_PRODUCT,
  type SolutionAcidBase,
} from '../../src/chem/acid-base';
import { ALL_SUBSTANCES } from '../../src/data/substances';
import { ION_SYSTEMS, SPECTATOR_IONS, SUBSTANCE_IONIZATION } from '../../src/data/ions';

/** 在 1 L 纯水中加入指定物质的量（mol）后求酸碱状态。 */
function stateOf(amounts: Record<string, number>, volumeL = 1): SolutionAcidBase {
  const state = computeSolutionAcidBase({ water: volumeL, ...amounts }, volumeL);
  if (!state) throw new Error('应得到酸碱状态');
  return state;
}

/** 1 L 溶液中某物质（浓度 mol/L）的酸碱状态。 */
function solutionOf(substanceId: string, concentrationMolPerL: number): SolutionAcidBase {
  return stateOf({ [substanceId]: concentrationMolPerL });
}

function ionConcentration(state: SolutionAcidBase, label: string): number {
  return state.ions.find((ion) => ion.label === label)?.concentrationMolPerL ?? 0;
}

describe('溶液电离数据完整性', () => {
  it('各质子化体系的形态与 pKa 个数匹配，电荷逐级减 1', () => {
    for (const [id, system] of Object.entries(ION_SYSTEMS)) {
      expect(system.forms.length, id).toBeGreaterThanOrEqual(2);
      expect(system.pKa.length, id).toBe(system.forms.length - 1);
      for (let index = 0; index < system.pKa.length; index += 1) {
        const pKa = system.pKa[index] as number;
        expect(Number.isFinite(pKa), `${id} pKa[${index}]`).toBe(true);
        expect(pKa, `${id} pKa[${index}]`).toBeGreaterThan(0);
        const from = system.forms[index]?.charge as number;
        const to = system.forms[index + 1]?.charge as number;
        expect(to, `${id} forms[${index}]`).toBe(from - 1);
      }
    }
  });

  it('电离组成引用的体系与离子均已定义，且没有扬声器离子与质子化体系混用', () => {
    for (const [substanceId, ionization] of Object.entries(SUBSTANCE_IONIZATION)) {
      for (const [systemId, count] of Object.entries(ionization.systems ?? {})) {
        expect(ION_SYSTEMS[systemId], `${substanceId} → ${systemId}`).toBeDefined();
        expect(count, `${substanceId} → ${systemId}`).toBeGreaterThan(0);
      }
      for (const [ionId, count] of Object.entries(ionization.ions ?? {})) {
        expect(SPECTATOR_IONS[ionId], `${substanceId} → ${ionId}`).toBeDefined();
        expect(count, `${substanceId} → ${ionId}`).toBeGreaterThan(0);
      }
      expect(
        Object.keys(ionization.systems ?? {}).length + Object.keys(ionization.ions ?? {}).length,
        substanceId,
      ).toBeGreaterThan(0);
    }
  });

  it('物质库中全部水溶液物质都有电离组成，电离组成也不含库外物质', () => {
    const byId = new Map(ALL_SUBSTANCES.map((substance) => [substance.id, substance]));
    for (const substance of ALL_SUBSTANCES) {
      if (substance.phase !== 'aqueous') continue;
      expect(SUBSTANCE_IONIZATION[substance.id], `${substance.id}（${substance.name}）`).toBeDefined();
    }
    for (const id of Object.keys(SUBSTANCE_IONIZATION)) {
      expect(byId.has(id), id).toBe(true);
    }
  });
});

describe('pH 求解：纯水、强酸强碱与稀释', () => {
  it('纯水 25 ℃ 呈中性，pH ≈ 7，[H⁺] = [OH⁻] = 1e-7 mol/L', () => {
    const state = stateOf({});
    expect(state.pH).toBeCloseTo(7, 6);
    expect(state.hydrogenIonMolPerL).toBeCloseTo(1e-7, 12);
    expect(state.hydroxideIonMolPerL).toBeCloseTo(1e-7, 12);
    expect(state.acidity).toBe('neutral');
    expect(state.hydrogenIonMolPerL * state.hydroxideIonMolPerL).toBeCloseTo(WATER_ION_PRODUCT, 20);
  });

  it('强酸与强碱完全电离：0.1 mol/L HCl pH 1.00，0.1 mol/L NaOH pH 13.00', () => {
    const acid = solutionOf('hcl-aq', 0.1);
    expect(acid.pH).toBeCloseTo(1, 3);
    expect(acid.acidity).toBe('acidic');
    expect(ionConcentration(acid, 'H⁺')).toBeCloseTo(0.1, 3);
    expect(ionConcentration(acid, 'Cl⁻')).toBeCloseTo(0.1, 3);

    const base = solutionOf('naoh-aq', 0.1);
    expect(base.pH).toBeCloseTo(13, 3);
    expect(base.acidity).toBe('basic');
    expect(ionConcentration(base, 'OH⁻')).toBeCloseTo(0.1, 3);
    expect(ionConcentration(base, 'Na⁺')).toBeCloseTo(0.1, 3);
  });

  it('硝酸、氢溴酸、氢碘酸与氢氧化钾给出同样的强电解质 pH', () => {
    expect(solutionOf('hno3-aq', 0.01).pH).toBeCloseTo(2, 3);
    expect(solutionOf('hbr-aq', 0.01).pH).toBeCloseTo(2, 3);
    expect(solutionOf('hi-aq', 0.01).pH).toBeCloseTo(2, 3);
    expect(solutionOf('koh-aq', 0.01).pH).toBeCloseTo(12, 3);
  });

  it('二元强碱 Ca(OH)₂ / Ba(OH)₂ 按每摩尔提供 2 摩尔 OH⁻ 计', () => {
    const state = solutionOf('caoh2-aq', 0.05);
    expect(ionConcentration(state, 'OH⁻')).toBeCloseTo(0.1, 2);
    expect(state.pH).toBeCloseTo(13, 2);
    expect(solutionOf('baoh2-aq', 0.05).pH).toBeCloseTo(13, 2);
  });

  it('硫酸第一级完全电离、第二级按 pKa 2 电离：0.1 mol/L 稀硫酸 pH ≈ 0.96', () => {
    const state = solutionOf('h2so4-aq', 0.1);
    expect(state.pH).toBeGreaterThan(0.85);
    expect(state.pH).toBeLessThan(1.1);
    expect(ionConcentration(state, 'HSO₄⁻')).toBeGreaterThan(0.05);
    expect(ionConcentration(state, 'SO₄²⁻')).toBeGreaterThan(0.005);
    expect(ionConcentration(state, 'H⁺')).toBeCloseTo(state.hydrogenIonMolPerL, 10);
  });

  it('弱酸按 pKa 部分电离：0.1 mol/L 醋酸 pH 2.88、氢氟酸 pH 2.10、次氯酸 pH 4.27', () => {
    const acetic = solutionOf('ch3cooh-aq', 0.1);
    expect(acetic.pH).toBeCloseTo(2.88, 2);
    expect(ionConcentration(acetic, 'CH₃COO⁻')).toBeGreaterThan(1e-3);
    expect(ionConcentration(acetic, 'CH₃COO⁻')).toBeLessThan(0.01);
    expect(solutionOf('hf-aq', 0.1).pH).toBeCloseTo(2.1, 1);
    expect(solutionOf('hclo', 0.1).pH).toBeCloseTo(4.27, 1);
  });

  it('多元弱酸分级电离：亚硫酸 pH 1.49、磷酸 pH 1.63、磷酸二氢钠 pH 4.70', () => {
    expect(solutionOf('h2so3', 0.1).pH).toBeCloseTo(1.49, 1);
    expect(solutionOf('h3po4-aq', 0.1).pH).toBeCloseTo(1.63, 1);
    const dihydrogen = solutionOf('nah2po4-aq', 0.1);
    expect(dihydrogen.pH).toBeCloseTo(4.7, 1);
    expect(ionConcentration(dihydrogen, 'HPO₄²⁻')).toBeGreaterThan(1e-4);
    expect(ionConcentration(dihydrogen, 'HPO₄²⁻')).toBeLessThan(1e-2);
  });

  it('浓度越稀越接近中性：HCl 从 0.1 mol/L 稀释到 1e-6 mol/L', () => {
    const strong = solutionOf('hcl-aq', 0.1);
    const dilute = solutionOf('hcl-aq', 1e-6);
    expect(dilute.pH).toBeGreaterThan(strong.pH);
    expect(dilute.pH).toBeLessThan(7);
    expect(dilute.acidity).toBe('acidic');
    expect(solutionOf('naoh-aq', 1e-6).pH).toBeLessThan(13);
    expect(solutionOf('naoh-aq', 1e-6).acidity).toBe('basic');
  });
});

describe('pH 求解：盐类水解与弱碱', () => {
  it('强碱弱酸盐显碱性：醋酸钠 8.88、次氯酸钠 10.26、氟化钠 8.09', () => {
    const acetate = solutionOf('ch3coona-aq', 0.1);
    expect(acetate.pH).toBeCloseTo(8.88, 2);
    expect(acetate.acidity).toBe('basic');
    expect(solutionOf('ch3cook-aq', 0.1).pH).toBeCloseTo(8.88, 2);
    expect(solutionOf('naclo-aq', 0.1).pH).toBeCloseTo(10.26, 1);
    expect(solutionOf('naf-aq', 0.1).pH).toBeCloseTo(8.09, 1);
  });

  it('碳酸体系：碳酸钠 11.65、碳酸氢钠 8.34、碳酸铵 9.19', () => {
    const carbonate = solutionOf('na2co3-aq', 0.1);
    expect(carbonate.pH).toBeCloseTo(11.65, 1);
    expect(ionConcentration(carbonate, 'CO₃²⁻')).toBeGreaterThan(0.09);
    expect(ionConcentration(carbonate, 'HCO₃⁻')).toBeGreaterThan(0.003);
    expect(ionConcentration(carbonate, 'Na⁺')).toBeCloseTo(0.2, 3);
    expect(solutionOf('nahco3-aq', 0.1).pH).toBeCloseTo(8.34, 2);
    expect(solutionOf('k2co3-aq', 0.1).pH).toBeCloseTo(11.65, 1);
    expect(solutionOf('nh42co3-aq', 0.1).pH).toBeCloseTo(9.19, 1);
  });

  it('磷酸盐随去质子化程度升高碱性增强：磷酸二氢钠 4.70 < 磷酸氢二钠 9.72 < 磷酸钠 12.56', () => {
    const mono = solutionOf('nah2po4-aq', 0.1);
    const di = solutionOf('na2hpo4-aq', 0.1);
    const tri = solutionOf('na3po4-aq', 0.1);
    expect(mono.pH).toBeCloseTo(4.7, 1);
    expect(di.pH).toBeCloseTo(9.72, 1);
    expect(tri.pH).toBeCloseTo(12.56, 1);
    expect(mono.pH).toBeLessThan(di.pH);
    expect(di.pH).toBeLessThan(tri.pH);
  });

  it('氨水显弱碱性（11.12），铵盐显酸性（NH₄Cl / NH₄NO₃ 5.12）', () => {
    const ammonia = solutionOf('nh3-aq', 0.1);
    expect(ammonia.pH).toBeCloseTo(11.12, 1);
    expect(ammonia.acidity).toBe('basic');
    expect(solutionOf('nh4cl-aq', 0.1).pH).toBeCloseTo(5.125, 2);
    expect(solutionOf('nh4no3-aq', 0.1).pH).toBeCloseTo(5.125, 2);
    expect(solutionOf('nh4cl-aq', 0.1).acidity).toBe('acidic');
  });

  it('弱酸弱碱盐与强酸强碱盐：醋酸铵接近中性，NaCl、CaCl₂ 为中性', () => {
    expect(solutionOf('nh4ac-aq', 0.1).pH).toBeCloseTo(7, 1);
    expect(solutionOf('nh4ac-aq', 0.1).acidity).toBe('neutral');
    expect(solutionOf('nacl-aq', 0.1).pH).toBeCloseTo(7, 6);
    expect(solutionOf('cacl2-aq', 0.1).pH).toBeCloseTo(7, 6);
    expect(solutionOf('kno3-aq', 0.1).acidity).toBe('neutral');
  });

  it('强酸弱碱盐显酸性：FeCl₃ 约 1.65、AlCl₃ 约 3.00、CuSO₄ 约 5.02、ZnCl₂ 约 5.00', () => {
    const iron = solutionOf('fecl3-aq', 0.1);
    expect(iron.acidity).toBe('acidic');
    expect(iron.pH).toBeGreaterThan(1.2);
    expect(iron.pH).toBeLessThan(2.3);
    expect(ionConcentration(iron, 'Cl⁻')).toBeCloseTo(0.3, 3);
    expect(ionConcentration(iron, 'Fe³⁺')).toBeGreaterThan(0.05);
    expect(ionConcentration(iron, 'Fe(OH)²⁺')).toBeGreaterThan(1e-3);

    expect(solutionOf('alno33-aq', 0.1).pH).toBeCloseTo(3.0, 1);
    expect(solutionOf('cuso4-aq', 0.1).pH).toBeCloseTo(5.02, 1);
    expect(solutionOf('zncl2-aq', 0.1).pH).toBeCloseTo(5.0, 1);
    expect(solutionOf('fecl2-aq', 0.1).pH).toBeCloseTo(5.25, 1);
  });

  it('硫酸钠只有很弱的碱式水解（pH 7.0–7.8），重铬酸钾 / 铬酸钾按强电解质处理为中性', () => {
    const sulfate = solutionOf('na2so4-aq', 0.1);
    expect(sulfate.pH).toBeGreaterThan(7);
    expect(sulfate.pH).toBeLessThan(7.8);
    expect(ionConcentration(sulfate, 'SO₄²⁻')).toBeGreaterThan(0.09);
    expect(solutionOf('k2cro4-aq', 0.1).pH).toBeCloseTo(7, 6);
    expect(solutionOf('k2cr2o7-aq', 0.1).pH).toBeCloseTo(7, 6);
  });
});

describe('pH 求解：混合、缓冲体系与电离守恒', () => {
  it('等量强酸强碱混合后为中性，碱不足时按剩余强酸计 pH', () => {
    expect(stateOf({ 'hcl-aq': 0.1, 'naoh-aq': 0.1 }).pH).toBeCloseTo(7, 6);
    const excessAcid = stateOf({ 'hcl-aq': 0.1, 'naoh-aq': 0.04 });
    expect(excessAcid.pH).toBeCloseTo(1.22, 2);
    const excessBase = stateOf({ 'hcl-aq': 0.04, 'naoh-aq': 0.1 });
    expect(excessBase.pH).toBeCloseTo(12.78, 2);
  });

  it('醋酸与醋酸钠等浓度混合为缓冲溶液，pH 接近 pKa 4.76', () => {
    const buffer = stateOf({ 'ch3cooh-aq': 0.1, 'ch3coona-aq': 0.1 });
    expect(buffer.pH).toBeCloseTo(4.76, 1);
    expect(buffer.acidity).toBe('acidic');
    // 加入强碱（当量 5%）后 pH 变化很小
    const afterBase = stateOf({ 'ch3cooh-aq': 0.1, 'ch3coona-aq': 0.1, 'naoh-aq': 0.005 });
    expect(Math.abs(afterBase.pH - buffer.pH)).toBeLessThan(0.05);
  });

  it('醋酸被氢氧化钠部分中和：半中和时 pH ≈ pKa，完全中和后为醋酸钠溶液 (8.88)', () => {
    const half = stateOf({ 'ch3cooh-aq': 0.1, 'naoh-aq': 0.05 });
    expect(half.pH).toBeCloseTo(4.76, 1);
    const full = stateOf({ 'ch3cooh-aq': 0.1, 'naoh-aq': 0.1 });
    expect(full.pH).toBeCloseTo(8.88, 2);
    expect(full.acidity).toBe('basic');
  });

  it('碳酸钠与盐酸按 1:1 混合得到碳酸氢钠体系 (pH 8.34)', () => {
    const state = stateOf({ 'na2co3-aq': 0.1, 'hcl-aq': 0.1 });
    expect(state.pH).toBeCloseTo(8.34, 1);
    expect(ionConcentration(state, 'Na⁺')).toBeCloseTo(0.2, 3);
    expect(ionConcentration(state, 'Cl⁻')).toBeCloseTo(0.1, 3);
  });

  it('溶液始终满足电荷守恒且 [H⁺]·[OH⁻] = Kw', () => {
    const cases: Record<string, number>[] = [
      { 'cuso4-aq': 0.1, 'naoh-aq': 0.15 },
      { 'fecl3-aq': 0.05, 'na2so4-aq': 0.02 },
      { 'al2so43-aq': 0.03, 'h2so4-aq': 0.01 },
      { 'nahco3-aq': 0.05, 'na2co3-aq': 0.05, 'nh4cl-aq': 0.02 },
    ];
    for (const amounts of cases) {
      const state = stateOf(amounts);
      expect(state.hydrogenIonMolPerL * state.hydroxideIonMolPerL).toBeCloseTo(WATER_ION_PRODUCT, 22);
      let netCharge = state.hydrogenIonMolPerL - state.hydroxideIonMolPerL;
      for (const ion of state.ions) {
        if (ion.id === 'h+' || ion.id === 'oh-') continue;
        netCharge += ion.charge * ion.concentrationMolPerL;
      }
      expect(Math.abs(netCharge), JSON.stringify(amounts)).toBeLessThan(1e-4);
      expect(state.ions.length).toBeGreaterThan(2);
      for (let index = 1; index < state.ions.length; index += 1) {
        expect(state.ions[index]?.concentrationMolPerL).toBeLessThanOrEqual(
          state.ions[index - 1]?.concentrationMolPerL as number,
        );
      }
    }
  });

  it('体积变化只改变浓度：同样物质的量溶于 0.5 L 比 1 L 的 pH 更偏离 7', () => {
    const oneLiter = stateOf({ 'ch3cooh-aq': 0.01 }, 1);
    const halfLiter = stateOf({ 'ch3cooh-aq': 0.01 }, 0.5);
    expect(halfLiter.hydrogenIonMolPerL).toBeGreaterThan(oneLiter.hydrogenIonMolPerL);
    expect(halfLiter.pH).toBeLessThan(oneLiter.pH);
  });
});

describe('酸碱状态边界与非水体系', () => {
  it('没有水或没有液相体积时没有酸碱状态', () => {
    expect(computeSolutionAcidBase({ 'ch3cooh': 0.1 }, 1)).toBeUndefined();
    expect(computeSolutionAcidBase({ water: 1, 'hcl-aq': 0.1 }, 0)).toBeUndefined();
    expect(computeSolutionAcidBase({}, 1)).toBeUndefined();
  });

  it('容器里只有非电解质（蔗糖、乙醇）时 pH 仍为 7', () => {
    const state = stateOf({ 'c12h22o11': 0.1, 'c2h5oh': 0.1 });
    expect(state.pH).toBeCloseTo(7, 6);
    expect(state.ions.map((ion) => ion.label)).toEqual(['H⁺', 'OH⁻']);
  });

  it('酸碱性文案：酸性 / 中性 / 碱性', () => {
    expect(describeAcidity('acidic')).toBe('酸性');
    expect(describeAcidity('neutral')).toBe('中性');
    expect(describeAcidity('basic')).toBe('碱性');
  });

  it('稀溶液里浓度低于报告阈值的离子被省略，主离子保留', () => {
    const state = solutionOf('nacl-aq', 0.1);
    expect(state.ions.map((ion) => ion.label)).toEqual(['Na⁺', 'Cl⁻']);
    const carbonate = solutionOf('na2hpo4-aq', 0.1);
    expect(carbonate.ions.length).toBeLessThanOrEqual(12);
    expect(carbonate.ions.some((ion) => ion.label === 'HPO₄²⁻')).toBe(true);
    expect(carbonate.ions.some((ion) => ion.label === 'PO₄³⁻')).toBe(true);
  });
});
