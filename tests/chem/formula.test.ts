import {
  ATOMIC_WEIGHTS,
  atomicWeightOf,
  formulaMolarMass,
  isElementSymbol,
  molarMassOf,
  parseFormula,
} from '../../src/chem/formula';

describe('化学式解析', () => {
  it('解析简单分子与多次出现的元素', () => {
    expect(parseFormula('H2O')).toEqual({ H: 2, O: 1 });
    expect(parseFormula('H2SO4')).toEqual({ H: 2, S: 1, O: 4 });
    expect(parseFormula('CH3COOH')).toEqual({ C: 2, H: 4, O: 2 });
    expect(parseFormula('Fe3O4')).toEqual({ Fe: 3, O: 4 });
    expect(parseFormula('C6H12O6')).toEqual({ C: 6, H: 12, O: 6 });
  });

  it('支持括号与下标倍数', () => {
    expect(parseFormula('Ca(OH)2')).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(parseFormula('Al2(SO4)3')).toEqual({ Al: 2, S: 3, O: 12 });
    expect(parseFormula('Fe(OH)3')).toEqual({ Fe: 1, O: 3, H: 3 });
    expect(parseFormula('(NH4)2SO4')).toEqual({ N: 2, H: 8, S: 1, O: 4 });
  });

  it('支持结晶水并忽略两端空白', () => {
    expect(parseFormula('CuSO4·5H2O')).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula('  Na2CO3·10H2O ')).toEqual({ Na: 2, C: 1, O: 13, H: 20 });
  });

  it('非法化学式抛出带说明的错误', () => {
    expect(() => parseFormula('')).toThrow('不能为空');
    expect(() => parseFormula('H2O)')).toThrow('多余');
    expect(() => parseFormula('Ca(OH2')).toThrow('缺少右括号');
    expect(() => parseFormula('Xx2O')).toThrow('未知元素');
    expect(() => parseFormula('H2O+CO2')).toThrow();
    expect(() => parseFormula('h2o')).toThrow();
    expect(() => parseFormula('H0O')).toThrow('正整数');
    expect(() => parseFormula('CuSO4·')).toThrow();
  });

  it('原子量与常见元素判断', () => {
    expect(atomicWeightOf('H')).toBeCloseTo(1.008, 6);
    expect(atomicWeightOf('Xx')).toBeUndefined();
    expect(isElementSymbol('Fe')).toBe(true);
    expect(isElementSymbol('FE')).toBe(false);
    expect(Object.keys(ATOMIC_WEIGHTS).length).toBeGreaterThan(50);
  });
});

describe('摩尔质量计算', () => {
  it('常见物质与教材值一致', () => {
    expect(formulaMolarMass('H2O')).toBeCloseTo(18.015, 6);
    expect(formulaMolarMass('H2SO4')).toBeCloseTo(98.076, 2);
    expect(formulaMolarMass('NaCl')).toBeCloseTo(58.44, 2);
    expect(formulaMolarMass('CaCO3')).toBeCloseTo(100.086, 2);
    expect(formulaMolarMass('KMnO4')).toBeCloseTo(158.032, 2);
    expect(formulaMolarMass('CuSO4·5H2O')).toBeCloseTo(249.677, 2);
    expect(formulaMolarMass('C2H5OH')).toBeCloseTo(46.069, 2);
  });

  it('由组成计算与由化学式计算一致，未知元素报错', () => {
    const composition = parseFormula('Ca(OH)2');
    expect(molarMassOf(composition)).toBeCloseTo(74.092, 3);
    expect(() => molarMassOf({ Xx: 1 })).toThrow('未知元素');
  });
});
