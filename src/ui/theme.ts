/** 主题管理：读取与保存本地主题设置，切换根元素主题并同步所有切换按钮。 */

import type { Theme } from '../core/theme';
import { ICON } from './icons';

/** 本地设置统一存放在同一个键下，带 schemaVersion 便于后续迁移。 */
export const SETTINGS_KEY = 'zplab:settings';
const SCHEMA_VERSION = 1;

let currentTheme: Theme = 'dark';
const listeners = new Set<(theme: Theme) => void>();

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light';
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

function readStoredTheme(): Theme | null {
  const settings = readRawSettings();
  if (settings.schemaVersion !== SCHEMA_VERSION) return null;
  return isTheme(settings.theme) ? settings.theme : null;
}

function writeStoredTheme(theme: Theme): void {
  try {
    const previous = readRawSettings();
    const kept = previous.schemaVersion === SCHEMA_VERSION ? previous : {};
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...kept, schemaVersion: SCHEMA_VERSION, theme }));
  } catch {
    // 本地存储不可用（隐私模式等）时只在本次会话生效。
  }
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

/** 初始化主题：优先使用本地保存的设置，否则跟随系统亮暗偏好。 */
export function initTheme(): Theme {
  const stored = readStoredTheme();
  const prefersLight =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches;
  applyTheme(stored ?? (prefersLight ? 'light' : 'dark'), false);
  return currentTheme;
}

export function getTheme(): Theme {
  return currentTheme;
}

export function toggleTheme(): Theme {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
  return currentTheme;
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
