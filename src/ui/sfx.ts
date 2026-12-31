/** 音效界面接入：维护全局音效播放器、读取与保存音效开关，并同步工具栏开关按钮。 */

import { SfxPlayer } from '../audio/sfx';
import { parseSoundEnabled } from '../audio/sfx-settings';
import { ICON } from './icons';
import { readSettings, updateSettings } from './theme';

let player: SfxPlayer | null = null;

function createBrowserContext(): AudioContext | null {
  const scope = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Ctor) return null;
  return new Ctor();
}

/** 当前页面的音效播放器；首次调用时按本地设置（`zplab:settings` 的 `sound` 字段）创建。 */
export function getSfx(): SfxPlayer {
  if (!player) {
    player = new SfxPlayer({ createContext: createBrowserContext, enabled: parseSoundEnabled(readSettings()) });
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
