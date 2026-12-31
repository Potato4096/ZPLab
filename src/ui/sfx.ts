/** 音效界面接入：维护全局音效播放器、读取与保存音效开关，并同步工具栏开关按钮。 */

import { SfxPlayer } from '../audio/sfx';
import { parseSoundEnabled, parseSoundVolume, volumeToPercent } from '../audio/sfx-settings';
import { ICON } from './icons';
import { readSettings, updateSettings } from './theme';

let player: SfxPlayer | null = null;

function createBrowserContext(): AudioContext | null {
  const scope = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Ctor) return null;
  return new Ctor();
}

/** 当前页面的音效播放器；首次调用时按本地设置（`zplab:settings` 的 `sound` 与 `volume` 字段）创建。 */
export function getSfx(): SfxPlayer {
  if (!player) {
    const settings = readSettings();
    player = new SfxPlayer({
      createContext: createBrowserContext,
      enabled: parseSoundEnabled(settings),
      gain: parseSoundVolume(settings),
    });
  }
  return player;
}

export function isSoundEnabled(): boolean {
  return getSfx().enabled;
}

/** 切换音效开关并写回本地设置，返回切换后的状态；开启时立即播放一声确认音。 */
export function toggleSound(): boolean {
  const sfx = getSfx();
  const next = !sfx.enabled;
  sfx.setEnabled(next);
  updateSettings({ sound: next });
  if (next) {
    sfx.unlock();
    sfx.play('switch');
  }
  return next;
}

/**
 * 设置音效音量（0–1，越界钳制）并写回本地设置（保留两位小数），返回钳制后的实际音量。
 * 记住的音量在关闭音效时保留，重新开启后沿用。
 */
export function setSoundVolume(volume: number): number {
  const sfx = getSfx();
  const clamped = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : sfx.volume;
  sfx.setVolume(clamped);
  updateSettings({ volume: Math.round(clamped * 100) / 100 });
  return clamped;
}

/** 同步音量滑杆的取值、禁用状态（关闭音效时禁用）与读屏文案；返回当前百分比。 */
export function syncSoundVolume(input: HTMLInputElement | null, enabled: boolean, volume: number): number {
  const percent = volumeToPercent(volume);
  if (!input) return percent;
  input.value = String(percent);
  input.disabled = !enabled;
  input.setAttribute('aria-valuetext', `${percent}%`);
  const wrap = input.closest<HTMLElement>('.tool-volume');
  if (wrap) wrap.title = enabled ? `音效音量 ${percent}%` : '音效已关闭';
  return percent;
}

/** 同步音效开关按钮的图标、按下状态与提示文案。 */
export function syncSoundToggle(button: HTMLElement | null, enabled: boolean): void {
  if (!button) return;
  button.innerHTML = enabled ? ICON.soundOn : ICON.soundOff;
  button.setAttribute('aria-pressed', String(enabled));
  const label = enabled ? '关闭音效' : '开启音效';
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
}

/**
 * 监听首次用户手势以唤醒音频上下文（浏览器自动播放策略要求用户交互后才能发声）；返回解绑函数。
 * 使用捕获阶段且不阻止默认行为，不影响任何既有交互。
 */
export function installSfxUnlock(target: Document = document): () => void {
  const unlock = (): void => getSfx().unlock();
  target.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  target.addEventListener('keydown', unlock, { capture: true, passive: true });
  return () => {
    target.removeEventListener('pointerdown', unlock, { capture: true });
    target.removeEventListener('keydown', unlock, { capture: true });
  };
}

/** 释放当前页面的音效播放器（离开实验台时调用）。 */
export function disposeSfx(): void {
  player?.dispose();
  player = null;
}
