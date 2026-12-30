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

/** 发光二极管的正向电流：以 mA 为主，保留一位小数，便于观察毫安级变化。 */
export function formatLedCurrent(value: number): string {
  const v = normalizeZero(value);
  if (Math.abs(v) >= 1) return `${v.toFixed(2)} A`;
  return `${(v * 1000).toFixed(1)} mA`;
}

export function formatVolt(value: number): string {
  return `${normalizeZero(value).toFixed(2)} V`;
}

export function formatWatt(value: number): string {
  const v = normalizeZero(value);
  if (v !== 0 && Math.abs(v) < 0.01) return `${(v * 1000).toFixed(1)} mW`;
  return `${v.toFixed(2)} W`;
}

/** 电阻显示：0 视为理想导体，≥1000 Ω 改用 kΩ。 */
export function formatResistanceOhm(value: number): string {
  const v = normalizeZero(value);
  if (v === 0) return '≈ 0 Ω';
  if (v >= 1000) return `${Number((v / 1000).toFixed(2))} kΩ`;
  return `${Number(v.toFixed(2))} Ω`;
}

/** 可调电阻的读数：电阻箱显示整数欧姆，滑动变阻器保留一位小数。 */
export function formatAdjustableResistance(kind: 'rheostat' | 'resistance-box', value: number): string {
  const v = normalizeZero(value);
  if (kind === 'resistance-box') return `${Math.round(v)} Ω`;
  return `${Number(v.toFixed(1))} Ω`;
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
