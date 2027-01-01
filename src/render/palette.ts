/** Canvas 渲染配色：深色与亮色两套调色板，保证画布与界面主题一致。 */

import type { ColorVisionMode, Theme } from '../core/theme';

export interface ShapePalette {
  glassStroke: string;
  glassFill: string;
  glassHighlight: string;
  glassRim: string;
  tickStroke: string;
  porcelainLight: string;
  porcelainDark: string;
  porcelainStroke: string;
  /** 力学器材：木料、金属与描边。 */
  woodLight: string;
  woodDark: string;
  woodStroke: string;
  metalLight: string;
  metalDark: string;
  metalStroke: string;
  /** 电学元件：胶木外壳、铜质接线柱、导线绝缘层、电池标签与灯泡玻璃灯丝。 */
  circuitBaseLight: string;
  circuitBaseDark: string;
  circuitBaseStroke: string;
  circuitCopper: string;
  circuitCopperDark: string;
  circuitAccent: string;
  circuitAccentDark: string;
  circuitRed: string;
  circuitBlack: string;
  lampGlass: string;
  lampFilament: string;
  /** 灯泡光晕（外圈与灯丝核心）与电流动画光点。 */
  lampGlow: string;
  lampGlowCore: string;
  /** 发光二极管光晕（外圈与灯芯）。 */
  ledGlow: string;
  ledGlowCore: string;
  currentDot: string;
}

export interface ScenePalette extends ShapePalette {
  benchSurface: readonly [string, string, string];
  gridMajor: string;
  gridMinor: string;
  shadowCore: string;
  shadowCoreDragging: string;
  shadowMid: string;
  shadowFade: string;
  pourFrame: string;
  pourFill: string;
  pourGlow: string;
  arrow: string;
  pourBadgeFill: string;
  pourBadgeFillLight: string;
  pourBadgeGlyph: string;
  pourBadgeHalo: string;
  pourBadgeRingTrack: string;
  pourBadgeRingFill: string;
  pourBadgeLabelBg: string;
  pourBadgeLabelBorder: string;
  pourBadgeLabelText: string;
  /** 力学叠加层：各力、速度箭头与弹簧连接线。 */
  forceGravity: string;
  forceNormal: string;
  forceFriction: string;
  forceSpring: string;
  forceApplied: string;
  forceNet: string;
  velocityArrow: string;
  springLink: string;
  overlayHalo: string;
}

const DARK: ScenePalette = {
  benchSurface: ['#1b2430', '#151d27', '#101720'],
  gridMajor: 'rgba(255, 255, 255, 0.055)',
  gridMinor: 'rgba(255, 255, 255, 0.028)',
  shadowCore: 'rgba(0, 0, 0, 0.4)',
  shadowCoreDragging: 'rgba(0, 0, 0, 0.5)',
  shadowMid: 'rgba(0, 0, 0, 0.16)',
  shadowFade: 'rgba(0, 0, 0, 0)',
  pourFrame: 'rgba(255, 208, 130, 0.98)',
  pourFill: 'rgba(242, 169, 59, 0.12)',
  pourGlow: 'rgba(242, 169, 59, 0.65)',
  arrow: 'rgba(255, 201, 120, 0.92)',
  pourBadgeFill: '#e8932a',
  pourBadgeFillLight: '#ffc46b',
  pourBadgeGlyph: '#201405',
  pourBadgeHalo: 'rgba(242, 169, 59, 0.65)',
  pourBadgeRingTrack: 'rgba(255, 236, 205, 0.28)',
  pourBadgeRingFill: '#ffc46b',
  pourBadgeLabelBg: 'rgba(14, 20, 28, 0.92)',
  pourBadgeLabelBorder: 'rgba(255, 208, 130, 0.55)',
  pourBadgeLabelText: '#ffe3b8',
  forceGravity: '#ff8f8f',
  forceNormal: '#7cc7ff',
  forceFriction: '#ffd166',
  forceSpring: '#7fe3b0',
  forceApplied: '#c9a0ff',
  forceNet: '#f5f8fc',
  velocityArrow: '#5fd9ef',
  springLink: 'rgba(170, 200, 230, 0.55)',
  overlayHalo: 'rgba(12, 18, 26, 0.85)',
  glassStroke: 'rgba(205, 224, 242, 0.82)',
  glassFill: 'rgba(158, 196, 228, 0.07)',
  glassHighlight: 'rgba(255, 255, 255, 0.42)',
  glassRim: 'rgba(235, 244, 252, 0.76)',
  tickStroke: 'rgba(214, 232, 248, 0.5)',
  porcelainLight: '#f4f7fa',
  porcelainDark: '#b9c5d1',
  porcelainStroke: '#e8eef4',
  woodLight: '#c9a06c',
  woodDark: '#8f6b43',
  woodStroke: '#e6c79d',
  metalLight: '#aebdcc',
  metalDark: '#5d6e80',
  metalStroke: '#dfe8f2',
  circuitBaseLight: '#46566b',
  circuitBaseDark: '#222c3a',
  circuitBaseStroke: '#93a8bf',
  circuitCopper: '#e2a45c',
  circuitCopperDark: '#9a6330',
  circuitAccent: '#f0b545',
  circuitAccentDark: '#b77a1d',
  circuitRed: '#e25b4d',
  circuitBlack: '#232c37',
  lampGlass: 'rgba(190, 225, 250, 0.2)',
  lampFilament: '#c2955f',
  lampGlow: 'rgba(255, 186, 76, 0.42)',
  lampGlowCore: 'rgba(255, 242, 196, 0.96)',
  ledGlow: 'rgba(255, 86, 72, 0.45)',
  ledGlowCore: 'rgba(255, 216, 200, 0.98)',
  currentDot: '#ffe28f',
};

const LIGHT: ScenePalette = {
  benchSurface: ['#fdfcf9', '#f3f4f6', '#e9edf1'],
  gridMajor: 'rgba(30, 55, 85, 0.09)',
  gridMinor: 'rgba(30, 55, 85, 0.045)',
  shadowCore: 'rgba(32, 52, 78, 0.2)',
  shadowCoreDragging: 'rgba(32, 52, 78, 0.28)',
  shadowMid: 'rgba(32, 52, 78, 0.08)',
  shadowFade: 'rgba(32, 52, 78, 0)',
  pourFrame: 'rgba(176, 104, 10, 0.98)',
  pourFill: 'rgba(201, 124, 18, 0.12)',
  pourGlow: 'rgba(201, 124, 18, 0.38)',
  arrow: '#b46a12',
  pourBadgeFill: '#d98a1c',
  pourBadgeFillLight: '#f4ad46',
  pourBadgeGlyph: '#241505',
  pourBadgeHalo: 'rgba(201, 124, 18, 0.42)',
  pourBadgeRingTrack: 'rgba(40, 65, 95, 0.18)',
  pourBadgeRingFill: '#c97c12',
  pourBadgeLabelBg: 'rgba(255, 252, 246, 0.96)',
  pourBadgeLabelBorder: 'rgba(180, 112, 18, 0.45)',
  pourBadgeLabelText: '#6d4208',
  forceGravity: '#c0392b',
  forceNormal: '#1f6fb2',
  forceFriction: '#b26a00',
  forceSpring: '#1b7f5c',
  forceApplied: '#6d3fb5',
  forceNet: '#16212d',
  velocityArrow: '#0b7285',
  springLink: 'rgba(52, 82, 112, 0.55)',
  overlayHalo: 'rgba(255, 255, 255, 0.9)',
  glassStroke: 'rgba(52, 82, 112, 0.78)',
  glassFill: 'rgba(120, 160, 200, 0.12)',
  glassHighlight: 'rgba(255, 255, 255, 0.85)',
  glassRim: 'rgba(44, 70, 96, 0.8)',
  tickStroke: 'rgba(52, 82, 112, 0.55)',
  porcelainLight: '#ffffff',
  porcelainDark: '#d8e0e8',
  porcelainStroke: '#7c8a99',
  woodLight: '#e2bd8a',
  woodDark: '#a97b48',
  woodStroke: '#6f5231',
  metalLight: '#d7e0e9',
  metalDark: '#7d8ea0',
  metalStroke: '#46576a',
  circuitBaseLight: '#dbe4ee',
  circuitBaseDark: '#8ea0b4',
  circuitBaseStroke: '#4a5f76',
  circuitCopper: '#c98744',
  circuitCopperDark: '#8a5a2a',
  circuitAccent: '#e0a233',
  circuitAccentDark: '#a36f19',
  circuitRed: '#c8453a',
  circuitBlack: '#2f3a48',
  lampGlass: 'rgba(140, 185, 225, 0.22)',
  lampFilament: '#8a6a45',
  lampGlow: 'rgba(255, 170, 40, 0.36)',
  lampGlowCore: 'rgba(255, 250, 222, 0.96)',
  ledGlow: 'rgba(235, 70, 58, 0.36)',
  ledGlowCore: 'rgba(255, 238, 228, 0.98)',
  currentDot: '#fff6d4',
};

const PALETTES: Record<Theme, ScenePalette> = { dark: DARK, light: LIGHT };

/**
 * 色弱友好配色：仅覆盖受力 / 速度等叠加层中容易混淆的红绿语义色，
 * 改用「朱橙 · 天蓝 · 黄 · 青绿 · 紫」这套对红绿色弱更易区分的组合；
 * 器皿、金属、木料、电路红黑等中性或结构性配色保持不变（也避免 SVG 素材缓存错配）。
 */
const COLORBLIND_PALETTES: Record<Theme, ScenePalette> = {
  dark: {
    ...DARK,
    forceGravity: '#ff8c66',
    forceNormal: '#58b8ff',
    forceFriction: '#f2e15c',
    forceSpring: '#00d1a0',
    forceApplied: '#d18cff',
    forceNet: '#ffffff',
  },
  light: {
    ...LIGHT,
    forceGravity: '#c05621',
    forceNormal: '#1f6fb2',
    forceFriction: '#8a6d00',
    forceSpring: '#007f6d',
    forceApplied: '#7a3fa8',
    forceNet: '#16212d',
  },
};

let colorVisionMode: ColorVisionMode = 'default';

/** 切换配色模式（由主题管理模块调用）；影响之后所有 Canvas 取色。 */
export function setPaletteMode(mode: ColorVisionMode): void {
  colorVisionMode = mode;
}

export function getPaletteMode(): ColorVisionMode {
  return colorVisionMode;
}

function activePalettes(): Record<Theme, ScenePalette> {
  return colorVisionMode === 'colorblind' ? COLORBLIND_PALETTES : PALETTES;
}

export function getScenePalette(theme: Theme): ScenePalette {
  return activePalettes()[theme];
}

export function getShapePalette(theme: Theme): ShapePalette {
  return activePalettes()[theme];
}

export const DEFAULT_SHAPE_PALETTE: ShapePalette = DARK;
