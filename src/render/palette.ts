/** Canvas 渲染配色：深色与亮色两套调色板，保证画布与界面主题一致。 */

import type { Theme } from '../core/theme';

export interface ShapePalette {
  glassStroke: string;
  glassFill: string;
  glassHighlight: string;
  glassRim: string;
  tickStroke: string;
  porcelainLight: string;
  porcelainDark: string;
  porcelainStroke: string;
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
  glassStroke: 'rgba(205, 224, 242, 0.82)',
  glassFill: 'rgba(158, 196, 228, 0.07)',
  glassHighlight: 'rgba(255, 255, 255, 0.42)',
  glassRim: 'rgba(235, 244, 252, 0.76)',
  tickStroke: 'rgba(214, 232, 248, 0.5)',
  porcelainLight: '#f4f7fa',
  porcelainDark: '#b9c5d1',
  porcelainStroke: '#e8eef4',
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
  glassStroke: 'rgba(52, 82, 112, 0.78)',
  glassFill: 'rgba(120, 160, 200, 0.12)',
  glassHighlight: 'rgba(255, 255, 255, 0.85)',
  glassRim: 'rgba(44, 70, 96, 0.8)',
  tickStroke: 'rgba(52, 82, 112, 0.55)',
  porcelainLight: '#ffffff',
  porcelainDark: '#d8e0e8',
  porcelainStroke: '#7c8a99',
};

const PALETTES: Record<Theme, ScenePalette> = { dark: DARK, light: LIGHT };

export function getScenePalette(theme: Theme): ScenePalette {
  return PALETTES[theme];
}

export function getShapePalette(theme: Theme): ShapePalette {
  return PALETTES[theme];
}

export const DEFAULT_SHAPE_PALETTE: ShapePalette = DARK;
