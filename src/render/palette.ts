/** Canvas 渲染配色：深色与亮色两套调色板，保证画布与界面主题一致。 */

import type { Theme } from '../core/theme';

export interface ShapePalette {
  glassStroke: string;
  glassFill: string;
  glassHighlight: string;
  glassRim: string;
  tickStroke: string;
}

export interface ScenePalette extends ShapePalette {
  backdrop: readonly [string, string, string];
  benchUnderlay: string;
  benchSurface: readonly [string, string, string];
  benchEdge: string;
  gridMajor: string;
  gridMinor: string;
  benchCorner: string;
  shadowCore: string;
  shadowCoreDragging: string;
  shadowMid: string;
  shadowFade: string;
  hoverFrame: string;
  selectFrame: string;
  selectFill: string;
  selectGlow: string;
  pourFrame: string;
  pourFill: string;
  pourGlow: string;
  labelNormal: string;
  labelHover: string;
  labelSelected: string;
  labelTarget: string;
  labelShadow: string;
  arrow: string;
}

const DARK: ScenePalette = {
  backdrop: ['#131b25', '#0c1117', '#070a0e'],
  benchUnderlay: 'rgba(0, 0, 0, 0.45)',
  benchSurface: ['#1b2430', '#151d27', '#101720'],
  benchEdge: 'rgba(140, 170, 200, 0.16)',
  gridMajor: 'rgba(255, 255, 255, 0.055)',
  gridMinor: 'rgba(255, 255, 255, 0.028)',
  benchCorner: 'rgba(242, 169, 59, 0.5)',
  shadowCore: 'rgba(0, 0, 0, 0.4)',
  shadowCoreDragging: 'rgba(0, 0, 0, 0.5)',
  shadowMid: 'rgba(0, 0, 0, 0.16)',
  shadowFade: 'rgba(0, 0, 0, 0)',
  hoverFrame: 'rgba(214, 230, 246, 0.3)',
  selectFrame: 'rgba(255, 196, 107, 0.95)',
  selectFill: 'rgba(242, 169, 59, 0.07)',
  selectGlow: 'rgba(242, 169, 59, 0.55)',
  pourFrame: 'rgba(255, 208, 130, 0.98)',
  pourFill: 'rgba(242, 169, 59, 0.12)',
  pourGlow: 'rgba(242, 169, 59, 0.65)',
  labelNormal: 'rgba(196, 211, 227, 0.7)',
  labelHover: '#eef4fb',
  labelSelected: '#ffc46b',
  labelTarget: '#ffd48c',
  labelShadow: 'rgba(0, 0, 0, 0.8)',
  arrow: 'rgba(255, 201, 120, 0.92)',
  glassStroke: 'rgba(205, 224, 242, 0.82)',
  glassFill: 'rgba(158, 196, 228, 0.07)',
  glassHighlight: 'rgba(255, 255, 255, 0.42)',
  glassRim: 'rgba(235, 244, 252, 0.76)',
  tickStroke: 'rgba(214, 232, 248, 0.5)',
};

const LIGHT: ScenePalette = {
  backdrop: ['#f8f6f1', '#eef0f3', '#e3e8ee'],
  benchUnderlay: 'rgba(40, 62, 88, 0.12)',
  benchSurface: ['#fdfcf9', '#f3f4f6', '#e9edf1'],
  benchEdge: 'rgba(40, 65, 95, 0.2)',
  gridMajor: 'rgba(30, 55, 85, 0.09)',
  gridMinor: 'rgba(30, 55, 85, 0.045)',
  benchCorner: 'rgba(180, 112, 18, 0.65)',
  shadowCore: 'rgba(32, 52, 78, 0.2)',
  shadowCoreDragging: 'rgba(32, 52, 78, 0.28)',
  shadowMid: 'rgba(32, 52, 78, 0.08)',
  shadowFade: 'rgba(32, 52, 78, 0)',
  hoverFrame: 'rgba(40, 70, 100, 0.32)',
  selectFrame: 'rgba(190, 118, 18, 0.95)',
  selectFill: 'rgba(201, 124, 18, 0.08)',
  selectGlow: 'rgba(201, 124, 18, 0.32)',
  pourFrame: 'rgba(176, 104, 10, 0.98)',
  pourFill: 'rgba(201, 124, 18, 0.12)',
  pourGlow: 'rgba(201, 124, 18, 0.38)',
  labelNormal: 'rgba(44, 64, 88, 0.85)',
  labelHover: '#14202d',
  labelSelected: '#a05c08',
  labelTarget: '#8f5006',
  labelShadow: 'rgba(255, 255, 255, 0.85)',
  arrow: '#b46a12',
  glassStroke: 'rgba(52, 82, 112, 0.78)',
  glassFill: 'rgba(120, 160, 200, 0.12)',
  glassHighlight: 'rgba(255, 255, 255, 0.85)',
  glassRim: 'rgba(44, 70, 96, 0.8)',
  tickStroke: 'rgba(52, 82, 112, 0.55)',
};

const PALETTES: Record<Theme, ScenePalette> = { dark: DARK, light: LIGHT };

export function getScenePalette(theme: Theme): ScenePalette {
  return PALETTES[theme];
}

export function getShapePalette(theme: Theme): ShapePalette {
  return PALETTES[theme];
}

export const DEFAULT_SHAPE_PALETTE: ShapePalette = DARK;
