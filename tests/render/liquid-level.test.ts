import { fillToLevel, tiltedLiquidLevel } from '../../src/render/liquid-level';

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

describe('倾斜时的水平液面', () => {
  const BEAKER = { xL: -3.86, xR: 3.86, top: -4.5, bottom: 4.88 };

  it('无倾斜时与 fillToLevel 结果一致，空液体返回 null', () => {
    expect(tiltedLiquidLevel('beaker', 0, 0, BEAKER)).toBeNull();
    expect(tiltedLiquidLevel('beaker', Number.NaN, 0, BEAKER)).toBeNull();

    for (const fill of [0.25, 0.5, 0.75]) {
      const result = tiltedLiquidLevel('beaker', fill, 0, BEAKER);
      expect(result).not.toBeNull();
      const expected = BEAKER.bottom - fillToLevel('beaker', fill) * (BEAKER.bottom - BEAKER.top);
      expect(Math.abs((result?.surfaceY ?? 0) - expected)).toBeLessThan(0.1);
      expect(Math.abs((result?.bottomY ?? 0) - BEAKER.bottom)).toBeLessThan(0.1);
    }
  });

  it('液面随体积增加单调下移，满液覆盖整个内腔', () => {
    const rotation = 0.9;
    let last = Number.POSITIVE_INFINITY;
    for (const fill of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const result = tiltedLiquidLevel('beaker', fill, rotation, BEAKER);
      expect(result).not.toBeNull();
      const surface = result?.surfaceY ?? Number.NaN;
      expect(surface).toBeLessThan(last);
      last = surface;
    }
    const full = tiltedLiquidLevel('beaker', 1, rotation, BEAKER);
    expect(full).not.toBeNull();
    expect(full?.surfaceY).toBeLessThan(
      tiltedLiquidLevel('beaker', 0.95, rotation, BEAKER)?.surfaceY ?? Number.NEGATIVE_INFINITY,
    );
  });

  it('倾斜后液面随器皿转动而变化，正反倾斜关于中心对称', () => {
    const upright = tiltedLiquidLevel('beaker', 0.25, 0, BEAKER);
    const tilted = tiltedLiquidLevel('beaker', 0.25, 1.0, BEAKER);
    expect(upright).not.toBeNull();
    expect(tilted).not.toBeNull();
    expect(Math.abs((tilted?.surfaceY ?? 0) - (upright?.surfaceY ?? 0))).toBeGreaterThan(0.15);

    // 对称直筒容器在正反倾斜时，液面高度关于容器中心对称
    const symmetric = { xL: -2, xR: 2, top: -5, bottom: 5 };
    const plus = tiltedLiquidLevel('graduated-cylinder', 0.5, 0.7, symmetric);
    const minus = tiltedLiquidLevel('graduated-cylinder', 0.5, -0.7, symmetric);
    expect(plus?.surfaceY ?? 0).toBeCloseTo(-(minus?.surfaceY ?? 0), 2);
  });

  it('试剂瓶（直筒瓶身 + 圆肩细颈）液面与倾斜液面均可计算', () => {
    const bounds = { xL: -2.02, xR: 2.02, top: -3.62, bottom: 4.28 };
    let last = 0;
    for (let i = 1; i <= 10; i += 1) {
      const level = fillToLevel('reagent-bottle', i / 10);
      expect(level).toBeGreaterThan(last);
      last = level;
    }
    // 瓶身占大部分体积：装 60% 时液面仍在瓶身内（低于肩部起点 0.704 高度）
    expect(fillToLevel('reagent-bottle', 0.6)).toBeLessThan(0.704);
    const tilted = tiltedLiquidLevel('reagent-bottle', 0.5, 0.9, bounds);
    expect(tilted).not.toBeNull();
    expect(Number.isFinite(tilted?.surfaceY ?? Number.NaN)).toBe(true);
    expect(tilted?.surfaceY ?? 0).toBeLessThan(tilted?.bottomY ?? 0);
  });

  it('非直筒形状（锥形瓶、圆底烧瓶、蒸发皿）在倾斜时同样给出有限结果', () => {
    const shapes = [
      { shape: 'flask' as const, bounds: { xL: -4.22, xR: 4.22, top: -2.42, bottom: 5.62 } },
      { shape: 'round-flask' as const, bounds: { xL: -4.5, xR: 4.5, top: -5.5, bottom: 5.5 } },
      { shape: 'evaporating-dish' as const, bounds: { xL: -4.66, xR: 4.66, top: 0.2, bottom: 1.8 } },
    ];
    for (const { shape, bounds } of shapes) {
      const result = tiltedLiquidLevel(shape, 0.5, 0.8, bounds);
      expect(result).not.toBeNull();
      expect(Number.isFinite(result?.surfaceY ?? Number.NaN)).toBe(true);
      expect(Number.isFinite(result?.bottomY ?? Number.NaN)).toBe(true);
      expect(result?.surfaceY ?? 0).toBeLessThan(result?.bottomY ?? 0);
    }
  });
});
