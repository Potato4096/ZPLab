import { ALL_SUBSTANCES, SUBSTANCES, getSubstance, getSubstanceVisual } from '../../src/data/substances';
import { parseFormula } from '../../src/chem/formula';

describe('化学物质库', () => {
  it('包含初高中常见物质，id 唯一且数量充足', () => {
    expect(ALL_SUBSTANCES.length).toBeGreaterThanOrEqual(80);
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
      expect(Math.abs(substance.deltaHfKJPerMol)).toBeLessThan(3000);
      expect(Math.abs(substance.deltaGfKJPerMol)).toBeLessThan(3000);
      if (substance.pKa !== undefined) expect(Number.isFinite(substance.pKa)).toBe(true);
      if (substance.ksp !== undefined) {
        expect(substance.ksp).toBeGreaterThan(0);
        expect(substance.ksp).toBeLessThan(1);
      }
    }
  });

  it('稳定单质的标准生成焓与生成吉布斯自由能均为 0', () => {
    for (const id of ['h2', 'o2', 'n2', 'cl2', 'c', 's', 'na', 'mg', 'al', 'fe', 'cu', 'zn', 'ag']) {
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

  it('未知物质安全回落，getSubstance 返回 undefined', () => {
    expect(getSubstance('unobtainium')).toBeUndefined();
    const fallback = getSubstanceVisual('unobtainium');
    expect(fallback).toEqual({ id: 'unobtainium', name: 'unobtainium', color: '#8fa3b8', molarMass: 1, densityGPerMl: 1 });
    expect(getSubstanceVisual('cuso4-aq').name).toBe('硫酸铜溶液');
  });
});
