import blockSource from '../../assets/shapes/mechanics/block.svg?raw';
import cartSource from '../../assets/shapes/mechanics/cart.svg?raw';
import hookWeightSource from '../../assets/shapes/mechanics/hook-weight.svg?raw';
import inclineSource from '../../assets/shapes/mechanics/incline.svg?raw';
import rulerSource from '../../assets/shapes/mechanics/ruler.svg?raw';
import springSource from '../../assets/shapes/mechanics/spring.svg?raw';
import {
  INCLINE_ANGLE_RAD,
  MECHANICS_DEFS,
  MECHANICS_PALETTE,
} from '../../src/modules/mechanics/items';

const SOURCES: Record<string, string> = {
  block: blockSource,
  cart: cartSource,
  'hook-weight': hookWeightSource,
  incline: inclineSource,
  ruler: rulerSource,
  spring: springSource,
};

describe('力学模块物品', () => {
  it('道具栏顺序与物品定义一一对应', () => {
    expect(new Set(MECHANICS_PALETTE).size).toBe(MECHANICS_PALETTE.length);
    expect([...MECHANICS_PALETTE].sort()).toEqual(Object.keys(MECHANICS_DEFS).sort());
    for (const id of MECHANICS_PALETTE) {
      const def = MECHANICS_DEFS[id];
      expect(def).toBeDefined();
      expect(def?.id).toBe(id);
      expect(def?.name.length).toBeGreaterThan(0);
      expect(def?.meta).toBeTruthy();
    }
  });

  it('每件器材都有分层 SVG 素材，且素材尺寸与物品定义一致', () => {
    for (const id of MECHANICS_PALETTE) {
      const def = MECHANICS_DEFS[id];
      expect(def).toBeDefined();
      if (!def) continue;
      const source = SOURCES[def.shape];
      expect(source, `缺少素材：${def.shape}`).toBeTruthy();
      expect(source).toContain('id="base"');
      expect(source).toContain('id="overlay"');
      expect(source).toContain('var(--');
      const match = /viewBox="([^"]+)"/.exec(source ?? '');
      expect(match, `${def.shape} 缺少 viewBox`).not.toBeNull();
      const [, , width, height] = (match?.[1] ?? '').trim().split(/\s+/).map(Number);
      expect(width).toBeCloseTo(def.widthCm, 5);
      expect(height).toBeCloseTo(def.heightCm, 5);
    }
  });

  it('斜面倾角与素材坡面高宽比一致', () => {
    expect(INCLINE_ANGLE_RAD).toBeCloseTo(Math.atan2(10, 18), 8);
    expect((INCLINE_ANGLE_RAD * 180) / Math.PI).toBeGreaterThan(28);
  });

  it('结构化的质量与劲度参数与规格文字一致', () => {
    for (const id of ['cart', 'block', 'hook-weight']) {
      const def = MECHANICS_DEFS[id];
      expect(def?.massKg).toBeGreaterThan(0);
      expect(def?.meta).toContain(`${def?.massKg?.toFixed(1)} kg`);
    }
    expect(MECHANICS_DEFS.cart?.massKg).toBe(1);
    expect(MECHANICS_DEFS.block?.massKg).toBe(2);
    expect(MECHANICS_DEFS['hook-weight']?.massKg).toBe(0.5);
    const spring = MECHANICS_DEFS.spring;
    expect(spring?.stiffnessNPerM).toBe(50);
    expect(spring?.naturalLengthM).toBeCloseTo(0.08, 6);
    expect(spring?.meta).toContain(`${spring?.stiffnessNPerM} N/m`);
  });
});
