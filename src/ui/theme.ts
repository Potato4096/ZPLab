/** 主题管理：读取与保存本地主题与配色设置，切换根元素主题并同步所有切换按钮。 */

import type { ColorVisionMode, Theme } from '../core/theme';
import { setPaletteMode } from '../render/palette';
import { ICON } from './icons';

/** 本地设置统一存放在同一个键下，带 schemaVersion 便于后续迁移。 */
export const SETTINGS_KEY = 'zplab:settings';
const SCHEMA_VERSION = 1;

let currentTheme: Theme = 'dark';
let currentPaletteMode: ColorVisionMode = 'default';
/** 主题或配色模式任一变化时通知，便于 Canvas 与界面同步重绘。 */
const listeners = new Set<(theme: Theme) => void>();

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light';
}

function isColorVisionMode(value: unknown): value is ColorVisionMode {
  return value === 'default' || value === 'colorblind';
}

function readRawSettings(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 读取当前版本的本地设置；版本不符或数据损坏时返回空对象。 */
export function readSettings(): Record<string, unknown> {
  const settings = readRawSettings();
  return settings.schemaVersion === SCHEMA_VERSION ? settings : {};
}

/** 合并写入本地设置（保留其他字段，如音效开关），并统一带上 schemaVersion。 */
export function updateSettings(patch: Record<string, unknown>): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readSettings(), ...patch, schemaVersion: SCHEMA_VERSION }));
  } catch {
    // 本地存储不可用（隐私模式等）时只在本次会话生效。
  }
}

function readStoredTheme(): Theme | null {
  const theme = readSettings().theme;
  return isTheme(theme) ? theme : null;
}

function writeStoredTheme(theme: Theme): void {
  updateSettings({ theme });
}

function readStoredPaletteMode(): ColorVisionMode {
  const mode = readSettings().palette;
  return isColorVisionMode(mode) ? mode : 'default';
}

function applyPaletteMode(mode: ColorVisionMode, persist: boolean): void {
  currentPaletteMode = mode;
  setPaletteMode(mode);
  const root = document.documentElement;
  root.dataset.palette = mode;
  if (persist) updateSettings({ palette: mode });
  for (const listener of listeners) listener(currentTheme);
}

function applyTheme(theme: Theme, persist: boolean): void {
  currentTheme = theme;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f5f2ea' : '#0e1116');
  if (persist) writeStoredTheme(theme);
  for (const listener of listeners) listener(theme);
}

/** 初始化主题与配色：优先使用本地保存的设置，否则主题跟随系统亮暗偏好、配色为默认。 */
export function initTheme(): Theme {
  const stored = readStoredTheme();
  const prefersLight =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches;
  applyTheme(stored ?? (prefersLight ? 'light' : 'dark'), false);
  applyPaletteMode(readStoredPaletteMode(), false);
  return currentTheme;
}

export function getTheme(): Theme {
  return currentTheme;
}

export function toggleTheme(): Theme {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
  return currentTheme;
}

/** 当前配色模式（default 默认 / colorblind 色弱友好）。 */
export function getColorVisionMode(): ColorVisionMode {
  return currentPaletteMode;
}

/** 切换色弱友好配色并写入本地设置，返回切换后的模式。 */
export function toggleColorVisionMode(): ColorVisionMode {
  const next: ColorVisionMode = currentPaletteMode === 'colorblind' ? 'default' : 'colorblind';
  applyPaletteMode(next, true);
  return next;
}

export function onThemeChange(listener: (theme: Theme) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 同步页面上所有主题切换按钮的图标与无障碍文案（图标表示将要切换到的主题）。 */
export function syncThemeToggles(root: ParentNode = document): void {
  const light = currentTheme === 'light';
  const label = light ? '切换到暗色主题' : '切换到亮色主题';
  for (const button of root.querySelectorAll<HTMLElement>('[data-action="theme-toggle"]')) {
    button.innerHTML = light ? ICON.moon : ICON.sun;
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
  }
}

/** 同步色弱友好配色按钮的按下状态与无障碍文案。 */
export function syncPaletteToggles(root: ParentNode = document): void {
  const on = currentPaletteMode === 'colorblind';
  const label = on ? '关闭色弱友好配色' : '开启色弱友好配色';
  for (const button of root.querySelectorAll<HTMLElement>('[data-action="colorblind-toggle"]')) {
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
  }
}
