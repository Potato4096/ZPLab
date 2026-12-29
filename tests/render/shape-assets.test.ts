import { resolveColorVars } from '../../src/render/shape-assets';
import { getShapePalette } from '../../src/render/palette';

describe('resolveColorVars', () => {
  const palette = getShapePalette('dark');

  it('把素材中的主题配色变量替换为当前调色板颜色', () => {
    expect(resolveColorVars('stroke="var(--glass-stroke)"', palette)).toBe(`stroke="${palette.glassStroke}"`);
    expect(resolveColorVars('fill="var(--porcelain-light, #f4f7fa)"', palette)).toBe(
      `fill="${palette.porcelainLight}"`,
    );
  });

  it('无匹配变量时保持原样，含嵌套括号的 fallback 能被完整跳过', () => {
    const input = 'fill="var(--missing, rgba(1, 2, 3, 0.5))"';
    expect(resolveColorVars(input, palette)).toBe(input);
    expect(resolveColorVars('stroke-width="0.17"', palette)).toBe('stroke-width="0.17"');
  });
});
