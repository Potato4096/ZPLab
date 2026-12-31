/** 音效设置的纯逻辑：本地设置中 `sound` 字段的解析与默认值，与主题共用同一个带 schemaVersion 的设置对象。 */

import { DEFAULT_SFX_GAIN } from './sfx';

export const DEFAULT_SOUND_ENABLED = true;

/** 从已解析的本地设置对象读取音效开关；缺失或类型不符（含旧版本数据）时使用默认开启。 */
export function parseSoundEnabled(settings: unknown): boolean {
  if (typeof settings !== 'object' || settings === null) return DEFAULT_SOUND_ENABLED;
  const value = (settings as { sound?: unknown }).sound;
  return typeof value === 'boolean' ? value : DEFAULT_SOUND_ENABLED;
}

/** 默认音量（0–1），与 `SfxPlayer` 的默认主音量一致。 */
export const DEFAULT_SOUND_VOLUME = DEFAULT_SFX_GAIN;

/** 从已解析的本地设置对象读取音量（0–1）；缺失、非数字或非有限值时使用默认音量，越界钳制。 */
export function parseSoundVolume(settings: unknown): number {
  if (typeof settings !== 'object' || settings === null) return DEFAULT_SOUND_VOLUME;
  const value = (settings as { volume?: unknown }).volume;
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SOUND_VOLUME;
  return Math.min(1, Math.max(0, value));
}

/** 把 0–1 的音量换算为界面滑杆使用的整数百分比（0–100）。 */
export function volumeToPercent(volume: number): number {
  if (!Number.isFinite(volume)) return Math.round(DEFAULT_SOUND_VOLUME * 100);
  return Math.round(Math.min(1, Math.max(0, volume)) * 100);
}
