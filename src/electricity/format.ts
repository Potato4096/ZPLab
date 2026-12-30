/** 电学读数格式化：电表、电流、电压与功率的统一显示规则（无 DOM）。 */

import type { CircuitElementKind } from './types';

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
}

/** 电流显示：小于 0.01 A 时改用 mA，方便观察电压表分流等微小电流。 */
export function formatAmpere(value: number): string {
  const v = normalizeZero(value);
  if (v !== 0 && Math.abs(v) < 0.01) return `${(v * 1000).toFixed(1)} mA`;
  return `${v.toFixed(2)} A`;
}

export function formatVolt(value: number): string {
  return `${normalizeZero(value).toFixed(2)} V`;
}

export function formatWatt(value: number): string {
  const v = normalizeZero(value);
  if (v !== 0 && Math.abs(v) < 0.01) return `${(v * 1000).toFixed(1)} mW`;
  return `${v.toFixed(2)} W`;
}

/** 电表读数文本；超量程时追加提示。 */
export function formatMeterReading(
  kind: Extract<CircuitElementKind, 'ammeter' | 'voltmeter'>,
  reading: number,
  overRange = false,
): string {
  const text = kind === 'ammeter' ? formatAmpere(reading) : formatVolt(reading);
  return overRange ? `${text} · 超量程` : text;
}
