import { ALL_SUBSTANCES, SUBSTANCES, getSubstance, getSubstanceVisual, type Substance } from '../../src/data/substances';
import { parseFormula } from '../../src/chem/formula';

describe('化学物质库', () => {
  it('包含初高中常见物质，id 唯一且数量充足', () => {
    expect(ALL_SUBSTANCES.length).toBeGreaterThanOrEqual(300);
    expect(Object.keys(SUBSTANCES)).toHaveLength(ALL_SUBSTANCES.length);
    const ids = new Set(ALL_SUBSTANCES.map((item) => item.id));
    expect(ids.size).toBe(ALL_SUBSTANCES.length);
    const names = new Set(ALL_SUBSTANCES.map((item) => item.name));
    expect(names.size).toBe(ALL_SUBSTANCES.length);
  });

  it('每种物质的元素组成、摩尔质量与化学式自洽', () => {
    for (const substance of ALL_SUBSTANCES) {
      expect(substance.composition).toEqual(parseFormula(substance.formula));
      const mass = Object.values(substance.composition).reduce((sum, count) => sum + count, 0);
      expect(mass).toBeGreaterThan(0);
      expect(Number.isFinite(substance.molarMass)).toBe(true);
      expect(substance.molarMass).toBeGreaterThan(1);
      expect(['solid', 'liquid', 'gas', 'aqueous']).toContain(substance.phase);
      expect(substance.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(substance.densityGPerMl).toBeGreaterThan(0);
      expect(substance.appearance.length).toBeGreaterThan(2);
    }
  });

  it('热力学数据完整且数值有限', () => {
    for (const substance of ALL_SUBSTANCES) {
      expect(Number.isFinite(substance.deltaHfKJPerMol)).toBe(true);
      expect(Number.isFinite(substance.deltaGfKJPerMol)).toBe(true);
      // 含多个重原子的大分子盐（如 Ca3(PO4)2）生成焓绝对值可超过 3000 kJ/mol
      expect(Math.abs(substance.deltaHfKJPerMol)).toBeLessThan(5000);
      expect(Math.abs(substance.deltaGfKJPerMol)).toBeLessThan(5000);
      if (substance.pKa !== undefined) expect(Number.isFinite(substance.pKa)).toBe(true);
      if (substance.ksp !== undefined) {
        expect(substance.ksp).toBeGreaterThan(0);
        expect(substance.ksp).toBeLessThan(1);
      }
    }
  });

  it('稳定单质的标准生成焓与生成吉布斯自由能均为 0', () => {
    for (const id of [
      'h2', 'o2', 'n2', 'cl2', 'c', 's', 'na', 'mg', 'al', 'fe', 'cu', 'zn', 'ag',
      'f2', 'he', 'ne', 'ar', 'kr', 'li', 'rb', 'cs', 'sr', 'ti', 'b', 'pt', 'au', 'w', 'p4',
    ]) {
      const substance = getSubstance(id);
      expect(substance, id).toBeDefined();
      expect(substance?.deltaHfKJPerMol).toBe(0);
      expect(substance?.deltaGfKJPerMol).toBe(0);
    }
  });

  it('水保持既有展示数据，常见摩尔质量与密度正确', () => {
    const water = getSubstance('water');
    expect(water?.name).toBe('水');
    expect(water?.color).toBe('#4fa3e0');
    expect(water?.molarMass).toBeCloseTo(18.015, 6);
    expect(water?.densityGPerMl).toBe(0.997);
    expect(water?.deltaHfKJPerMol).toBeCloseTo(-285.83, 2);
    expect(water?.deltaGfKJPerMol).toBeCloseTo(-237.13, 2);
    expect(getSubstance('nacl')?.molarMass).toBeCloseTo(58.44, 2);
    expect(getSubstance('caco3')?.molarMass).toBeCloseTo(100.09, 1);
    expect(getSubstance('cuso4-5h2o')?.molarMass).toBeCloseTo(249.68, 1);
    expect(getSubstance('c2h5oh')?.densityGPerMl).toBeCloseTo(0.789, 3);
    expect(getSubstance('hcl-aq')?.phase).toBe('aqueous');
    expect(getSubstance('agcl')?.ksp).toBeCloseTo(1.8e-10, 12);
    expect(getSubstance('ch3cooh')?.pKa).toBeCloseTo(4.76, 2);
  });

  it('扩充后的常见单质、氧化物、酸碱盐与有机物齐全，摩尔质量、相态与溶度积正确', () => {
    const expectedMolarMass: Record<string, number> = {
      p: 30.97,
      hg: 200.59,
      ba: 137.33,
      pb: 207.2,
      sn: 118.71,
      ni: 58.69,
      cr: 52.0,
      p2o5: 141.94,
      na2o2: 77.98,
      cu2o: 143.09,
      feo: 71.84,
      zno: 81.38,
      ag2o: 231.74,
      hgo: 216.59,
      k2cr2o7: 294.18,
      kmno4: 158.03,
      na2s: 78.04,
      fes2: 119.97,
      baoh2: 171.34,
      h3po4: 97.99,
      'cuno32-aq': 187.55,
      'fe2so43-aq': 399.88,
      cu2oh2co3: 221.11,
      na2sio3: 122.06,
      ch3oh: 32.04,
      c6h6: 78.11,
      c12h22o11: 342.3,
      urea: 60.06,
    };
    for (const [id, molarMass] of Object.entries(expectedMolarMass)) {
      const substance = getSubstance(id === 'urea' ? 'co(nh2)2' : id);
      expect(substance, id).toBeDefined();
      expect(substance?.molarMass, id).toBeCloseTo(molarMass, 1);
    }
    for (const id of [
      'p', 'hg', 'ba', 'pb', 'sn', 'ni', 'cr', 'p2o5', 'n2o', 'n2o4', 'o3', 'clo2', 'zno', 'feo', 'cu2o',
      'ag2o', 'bao', 'k2o', 'na2o2', 'pbo', 'pbo2', 'cr2o3', 'hgo', 'hbr', 'hbr-aq', 'hi', 'hi-aq', 'hf',
      'hf-aq', 'h3po4', 'h3po4-aq', 'baoh2', 'baoh2-aq', 'k2co3', 'k2co3-aq', 'kbr', 'kbr-aq', 'ki', 'ki-aq',
      'kno3-aq', 'kmno4-aq', 'k2cr2o7', 'k2so4-aq', 'na2s', 'na2so3', 'nahso4', 'nahso4-aq', 'na2sio3',
      'cuno32-aq', 'feno33-aq', 'fe2so43-aq', 'zncl2', 'zncl2-aq', 'cus', 'zns', 'fes', 'fes2', 'pbs', 'mns',
      'cds', 'ag2s', 'agbr', 'agi', 'ag2co3', 'ag2so4', 'cu2oh2co3', 'pbso4', 'pbcl2', 'nh4cl-aq', 'nh42so4',
      'nh42so4-aq', 'nh4hco3', 'nh4no3-aq', 'mgso4', 'mgso4-aq', 'mgno32', 'mgno32-aq', 'cano32', 'cano32-aq',
      'bano32-aq', 'ch3oh', 'hcho', 'ch3cho', 'c2h4', 'c2h2', 'c6h6', 'ch3cooc2h5', 'c12h22o11', 'co(nh2)2',
    ]) {
      expect(getSubstance(id), id).toBeDefined();
    }
    expect(getSubstance('hg')?.phase).toBe('liquid');
    expect(getSubstance('hbr')?.phase).toBe('gas');
    expect(getSubstance('hbr-aq')?.phase).toBe('aqueous');
    expect(getSubstance('cus')?.phase).toBe('solid');
    expect(getSubstance('c12h22o11')?.phase).toBe('solid');
    // 常见难溶物溶度积
    for (const [id, ksp] of [
      ['cus', 6e-36],
      ['agbr', 5e-13],
      ['agi', 8.3e-17],
      ['ag2s', 6e-51],
      ['pbs', 3e-28],
      ['pbso4', 1.6e-8],
      ['ag2co3', 8.1e-12],
      ['fes', 6e-19],
      ['mns', 2.5e-13],
      ['cds', 8e-27],
      ['zns', 2e-25],
    ] as const) {
      expect(getSubstance(id)?.ksp, id).toBeCloseTo(ksp, ksp * 1e-10);
    }
  });

  it('第二批扩充的单质、氧化物、酸碱盐、溶液与有机物齐全，摩尔质量、相态与溶度积正确', () => {
    const expectedMolarMass: Record<string, number> = {
      f2: 38.0,
      p4: 123.9,
      diamond: 12.01,
      sno2: 150.71,
      tio2: 79.87,
      mn3o4: 228.81,
      v2o5: 181.88,
      pb3o4: 685.6,
      znoh2: 99.39,
      mnoh2: 88.95,
      caf2: 78.07,
      ca3po42: 310.17,
      znco3: 125.39,
      mnco3: 114.95,
      pbi2: 461.0,
      khso4: 136.16,
      kh2po4: 136.08,
      na3po4: 163.94,
      'caso4-2h2o': 172.16,
      'na2so4-10h2o': 322.19,
      'na2co3-10h2o': 286.14,
      'ca(hco3)2-aq': 162.11,
      'al2so43-aq': 342.15,
      'pbno32-aq': 331.21,
      ch3coch3: 58.08,
      c7h8: 92.14,
      c3h7oh: 60.1,
    };
    for (const [id, molarMass] of Object.entries(expectedMolarMass)) {
      const substance = getSubstance(id);
      expect(substance, id).toBeDefined();
      expect(substance?.molarMass, id).toBeCloseTo(molarMass, 1);
    }
    for (const id of [
      'f2', 'he', 'ne', 'ar', 'kr', 'li', 'rb', 'cs', 'sr', 'ti', 'b', 'pt', 'au', 'w', 'p4', 'diamond',
      'sno2', 'nio', 'coo', 'tio2', 'mn3o4', 'v2o5', 'b2o3', 'li2o', 'cdo', 'wo3', 'pb3o4', 'sro', 'znoh2',
      'mnoh2', 'lioh', 'hclo', 'h3bo3', 'khco3', 'khso4', 'kh2po4', 'na3po4', 'naclo3', 'kclo4', 'k2cro4',
      'ch3coona', 'caf2', 'ca3po42', 'znco3', 'mnco3', 'naf', 'nabr', 'nai', 'mnso4', 'pbi2', 'nano2',
      'licl', 'nh4br', 'caso4-2h2o', 'na2so4-10h2o', 'na2co3-10h2o', 'cucl',
      'khco3-aq', 'na3po4-aq', 'na2hpo4-aq', 'nah2po4-aq', 'kh2po4-aq', 'k2hpo4-aq', 'k2so3-aq', 'na2so3-aq',
      'naclo-aq', 'k2cro4-aq', 'k2cr2o7-aq', 'ca(hco3)2-aq', 'mghco32-aq', 'bahco32-aq', 'nh42co3-aq',
      'ch3coona-aq', 'ch3cook-aq', 'nh4ac-aq', 'pbac2-aq', 'khso4-aq', 'nh4hso4-aq', 'naf-aq', 'nabr-aq',
      'nai-aq', 'mncl2-aq', 'mnso4-aq', 'znno32-aq', 'mnno32-aq', 'feno32-aq', 'alno33-aq', 'al2so43-aq',
      'pbno32-aq', 'ca(h2po4)2-aq', 'nh4h2po4-aq', 'nh42hpo4-aq',
      'c6h5oh', 'c6h5cooh', 'ch3coch3', 'c2h6', 'c3h8', 'c3h6', 'c7h8', 'c3h7oh',
    ]) {
      expect(getSubstance(id), id).toBeDefined();
    }
    expect(getSubstance('f2')?.phase).toBe('gas');
    expect(getSubstance('p4')?.phase).toBe('solid');
    expect(getSubstance('pb3o4')?.phase).toBe('solid');
    expect(getSubstance('hclo')?.phase).toBe('aqueous');
    expect(getSubstance('hclo')?.pKa).toBeCloseTo(7.53, 2);
    expect(getSubstance('h3bo3')?.pKa).toBeCloseTo(9.24, 2);
    expect(getSubstance('caso4-2h2o')?.phase).toBe('solid');
    expect(getSubstance('c7h8')?.phase).toBe('liquid');
    // 新增难溶物的溶度积
    for (const [id, ksp] of [
      ['znoh2', 3e-17],
      ['mnoh2', 1.6e-13],
      ['caf2', 3.9e-11],
      ['ca3po42', 2.07e-33],
      ['znco3', 1.46e-10],
      ['mnco3', 2.24e-11],
      ['pbi2', 7.1e-9],
      ['cucl', 1.72e-7],
    ] as const) {
      expect(getSubstance(id)?.ksp, id).toBeCloseTo(ksp, ksp * 1e-10);
    }
  });

  it('第二批溶液条目的生成焓 / 生成自由能按对应离子标准值之和计算，数值自洽', () => {
    expect(getSubstance('na3po4-aq')?.deltaHfKJPerMol).toBeCloseTo(-1997.76, 2);
    expect(getSubstance('na3po4-aq')?.deltaGfKJPerMol).toBeCloseTo(-1804.4, 1);
    expect(getSubstance('al2so43-aq')?.deltaHfKJPerMol).toBeCloseTo(-3789.81, 2);
    expect(getSubstance('al2so43-aq')?.deltaGfKJPerMol).toBeCloseTo(-3203.59, 2);
    expect(getSubstance('naclo-aq')?.deltaGfKJPerMol).toBeCloseTo(-299.1, 1);
    expect(getSubstance('pbno32-aq')?.deltaGfKJPerMol).toBeCloseTo(-246.93, 2);
    expect(getSubstance('ch3cook-aq')?.deltaGfKJPerMol).toBeCloseTo(-678.92, 2);
    expect(getSubstance('pbac2-aq')?.deltaGfKJPerMol).toBeCloseTo(-817.35, 2);
    // 六水/十水合物与无水盐的生成焓差为水合放热，符号与量级合理
    const gypsum = getSubstance('caso4-2h2o');
    const anhydrite = getSubstance('caso4');
    expect((gypsum?.deltaHfKJPerMol ?? 0) - (anhydrite?.deltaHfKJPerMol ?? 0) + 2 * 285.83).toBeLessThan(0);
    expect((gypsum?.deltaHfKJPerMol ?? 0) - (anhydrite?.deltaHfKJPerMol ?? 0) + 2 * 285.83).toBeGreaterThan(-40);
  });

  it('数据校对：同化学式的溶液与纯物质生成焓 / 生成自由能差值在合理范围，气液物质熵项不越界', () => {
    const byFormula = new Map<string, Substance[]>();
    for (const substance of ALL_SUBSTANCES) {
      const list = byFormula.get(substance.formula) ?? [];
      list.push(substance);
      byFormula.set(substance.formula, list);
    }
    for (const [formula, list] of byFormula) {
      const pure = list.filter((item) => item.phase !== 'aqueous');
      for (const solution of list.filter((item) => item.phase === 'aqueous')) {
        for (const base of pure) {
          const enthalpyDiff = solution.deltaHfKJPerMol - base.deltaHfKJPerMol;
          const gibbsDiff = solution.deltaGfKJPerMol - base.deltaGfKJPerMol;
          expect(enthalpyDiff, `${solution.id} vs ${base.id} ΔH`).toBeGreaterThanOrEqual(-170);
          expect(enthalpyDiff, `${solution.id} vs ${base.id} ΔH`).toBeLessThanOrEqual(80);
          expect(gibbsDiff, `${solution.id} vs ${base.id} ΔG`).toBeGreaterThanOrEqual(-140);
          expect(gibbsDiff, `${solution.id} vs ${base.id} ΔG`).toBeLessThanOrEqual(50);
        }
      }
      for (const item of list) {
        if (item.phase === 'gas') {
          expect(Math.abs(item.deltaGfKJPerMol - item.deltaHfKJPerMol), `${item.id} 气相熵项`).toBeLessThanOrEqual(100);
        }
        if (item.phase === 'liquid') {
          expect(Math.abs(item.deltaGfKJPerMol - item.deltaHfKJPerMol), `${item.id} 液相熵项`).toBeLessThanOrEqual(180);
        }
      }
      expect(formula.length, formula).toBeGreaterThan(0);
    }
  });

  it('未知物质安全回落，getSubstance 返回 undefined', () => {
    expect(getSubstance('unobtainium')).toBeUndefined();
    const fallback = getSubstanceVisual('unobtainium');
    expect(fallback).toEqual({ id: 'unobtainium', name: 'unobtainium', color: '#8fa3b8', molarMass: 1, densityGPerMl: 1 });
    expect(getSubstanceVisual('cuso4-aq').name).toBe('硫酸铜溶液');
  });
});
