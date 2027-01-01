import { afterEach, describe, expect, it } from 'vitest';
import { getPaletteMode, getScenePalette, getShapePalette, setPaletteMode } from '../../src/render/palette';

afterEach(() => {
  setPaletteMode('default');
});

const NEUTRAL_KEYS = [
  'glassStroke',
  'glassFill',
  'glassHighlight',
  'glassRim',
  'tickStroke',
  'porcelainLight',
  'porcelainDark',
  'porcelainStroke',
  'woodLight',
  'woodDark',
  'woodStroke',
  'metalLight',
  'metalDark',
  'metalStroke',
  'circuitBaseLight',
  'circuitBaseDark',
  'circuitBaseStroke',
  'circuitCopper',
  'circuitCopperDark',
  'circuitAccent',
  'circuitAccentDark',
  'circuitRed',
  'circuitBlack',
  'lampGlass',
  'lampFilament',
] as const;

describe('色弱友好配色', () => {
  it('默认使用标准调色板；切换到色弱友好后受力叠加层改用朱橙 / 天蓝 / 黄 / 青绿 / 紫且六种力互不相同', () => {
    expect(getPaletteMode()).toBe('default');
    const normalDark = getScenePalette('dark');

    setPaletteMode('colorblind');
    expect(getPaletteMode()).toBe('colorblind');
    const cbDark = getScenePalette('dark');
    expect(cbDark).not.toBe(normalDark);
    expect(cbDark.forceGravity).toBe('#ff8c66');
    expect(cbDark.forceNormal).toBe('#58b8ff');
    expect(cbDark.forceFriction).toBe('#f2e15c');
    expect(cbDark.forceSpring).toBe('#00d1a0');
    expect(cbDark.forceApplied).toBe('#d18cff');
    expect(cbDark.forceNet).toBe('#ffffff');
    const forceColors = [
      cbDark.forceGravity,
      cbDark.forceNormal,
      cbDark.forceFriction,
      cbDark.forceSpring,
      cbDark.forceApplied,
      cbDark.forceNet,
    ];
    expect(new Set(forceColors).size).toBe(forceColors.length);
    // 不再使用原来的红 / 绿力箭头颜色
    expect(forceColors).not.toContain(normalDark.forceGravity);
    expect(forceColors).not.toContain(normalDark.forceSpring);
  });

  it('色弱友好只替换语义色：器皿、木料、金属、电路红黑与台面等造型 / 结构配色保持不变', () => {
    const normalDark = getScenePalette('dark');
    const normalLight = getScenePalette('light');
    setPaletteMode('colorblind');
    const cbDark = getScenePalette('dark');
    const cbLight = getScenePalette('light');
    for (const key of NEUTRAL_KEYS) {
      expect(cbDark[key], `dark ${key}`).toBe(normalDark[key]);
      expect(cbLight[key], `light ${key}`).toBe(normalLight[key]);
    }
    expect(cbDark.benchSurface).toEqual(normalDark.benchSurface);
    expect(cbLight.benchSurface).toEqual(normalLight.benchSurface);
    expect(cbDark.pourBadgeFill).toBe(normalDark.pourBadgeFill);
    expect(cbLight.pourBadgeFill).toBe(normalLight.pourBadgeFill);
    expect(cbDark.springLink).toBe(normalDark.springLink);
    expect(cbDark.velocityArrow).toBe(normalDark.velocityArrow);
  });

  it('亮色主题的色弱友好配色更深，适合浅色台面，并且与深色版本不同', () => {
    setPaletteMode('colorblind');
    const cbDark = getScenePalette('dark');
    const cbLight = getScenePalette('light');
    expect(cbLight.forceGravity).toBe('#c05621');
    expect(cbLight.forceNormal).toBe('#1f6fb2');
    expect(cbLight.forceFriction).toBe('#8a6d00');
    expect(cbLight.forceSpring).toBe('#007f6d');
    expect(cbLight.forceApplied).toBe('#7a3fa8');
    expect(cbLight.forceNet).toBe('#16212d');
    expect(cbLight.forceSpring).not.toBe(cbDark.forceSpring);
    expect(cbLight.forceGravity).not.toBe(cbDark.forceGravity);
  });

  it('getShapePalette 与 getScenePalette 随模式一致切换；切回默认后恢复原调色板对象', () => {
    const normalDark = getScenePalette('dark');
    const normalShape = getShapePalette('dark');
    setPaletteMode('colorblind');
    const cbDark = getScenePalette('dark');
    expect(getShapePalette('dark')).toBe(cbDark);
    expect(getShapePalette('light')).toBe(getScenePalette('light'));
    expect(getShapePalette('dark')).not.toBe(normalShape);

    setPaletteMode('default');
    expect(getScenePalette('dark')).toBe(normalDark);
    expect(getShapePalette('dark')).toBe(normalShape);
    expect(getScenePalette('light').forceGravity).toBe('#c0392b');
  });
});
