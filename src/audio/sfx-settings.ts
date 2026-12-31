/** 音效设置的纯逻辑：本地设置中 `sound` 字段的解析与默认值，与主题共用同一个带 schemaVersion 的设置对象。 */

export const DEFAULT_SOUND_ENABLED = true;

/** 从已解析的本地设置对象读取音效开关；缺失或类型不符（含旧版本数据）时使用默认开启。 */
export function parseSoundEnabled(settings: unknown): boolean {
  if (typeof settings !== 'object' || settings === null) return DEFAULT_SOUND_ENABLED;
  const value = (settings as { sound?: unknown }).sound;
  return typeof value === 'boolean' ? value : DEFAULT_SOUND_ENABLED;
}
