import { fillToLevel } from '../../src/render/liquid-level';

describe('液面高度换算', () => {
  it('直筒容器液面高度与体积占比一致', () => {
    expect(fillToLevel('beaker', 0)).toBe(0);
    expect(fillToLevel('beaker', 0.25)).toBeCloseTo(0.25, 2);
    expect(fillToLevel('beaker', 0.5)).toBeCloseTo(0.5, 2);
    expect(fillToLevel('beaker', 1)).toBe(1);
    expect(fillToLevel('graduated-cylinder', 0.6)).toBeCloseTo(0.6, 2);
  });

  it('锥形瓶下宽上窄：半体积对应液面低于一半高度', () => {
    const half = fillToLevel('flask', 0.5);
    expect(half).toBeLessThan(0.5);
    expect(fillToLevel('flask', 0.25)).toBeLessThan(half);
    expect(fillToLevel('flask', 1)).toBe(1);
  });

  it('圆底烧瓶球形内腔：半体积位于半高处', () => {
    expect(fillToLevel('round-flask', 0.5)).toBeCloseTo(0.5, 2);
    expect(fillToLevel('round-flask', 0.15)).toBeLessThan(0.5);
  });

  it('蒸发皿浅碗：半体积液面高于一半高度', () => {
    expect(fillToLevel('evaporating-dish', 0.5)).toBeCloseTo(Math.SQRT1_2, 1);
    expect(fillToLevel('evaporating-dish', 1)).toBe(1);
  });

  it('广口瓶考虑肩部与瓶颈，液面随体积单调升高', () => {
    let last = 0;
    for (let i = 1; i <= 10; i += 1) {
      const level = fillToLevel('wide-mouth-bottle', i / 10);
      expect(level).toBeGreaterThan(last);
      last = level;
    }
    // 瓶身占大部分体积，装入 70% 体积时液面仍低于瓶身与肩部交界附近
    expect(fillToLevel('wide-mouth-bottle', 0.7)).toBeLessThan(0.95);
  });
});
