/**
 * 电路元件参数解析与校验（无 DOM）：把物品实例上的自定义参数合并到定义规格中，
 * 并对范围、类型做约束，供求解器、属性栏与存档还原共用。
 */

import type { CircuitParams, CircuitSpec } from './types';

/** 可保存到 CircuitParams 的字段（用于快照校验）。 */
export const CIRCUIT_PARAM_KEYS = ['voltageV', 'resistanceOhm', 'ratedVoltageV', 'ratedPowerW', 'range'] as const;
export type CircuitParamKey = (typeof CIRCUIT_PARAM_KEYS)[number];

/** 可调电阻接入阻值接近 0 时求解器内部使用的最小工作阻值（Ω），避免 0 Ω 电阻无意义。 */
export const MIN_OPERATING_RESISTANCE_OHM = 0.01;

const MAX_VOLTAGE_V = 1e5;
const MAX_RESISTANCE_OHM = 1e7;
const MAX_POWER_W = 1e6;
const MAX_RANGE = 1e6;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 可调电阻的阻值上下限；固定元件返回 null。 */
export function adjustableResistanceRange(spec: CircuitSpec): { min: number; max: number } | null {
  if (spec.kind !== 'rheostat' && spec.kind !== 'resistance-box') return null;
  const min = Math.max(0, spec.minResistanceOhm ?? 0);
  const max = Math.max(min, spec.maxResistanceOhm ?? spec.resistanceOhm ?? min);
  return { min, max };
}

/** 可调元件当前接入阻值占量程的比例 0–1（用于滑片位置与属性栏）。 */
export function adjustableResistanceFraction(spec: CircuitSpec, params?: CircuitParams | null): number {
  const range = adjustableResistanceRange(spec);
  if (!range || range.max <= range.min) return 0;
  const value = applyCircuitParams(spec, params).resistanceOhm ?? range.min;
  return Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)));
}

/** 把用户自定义参数合并到规格中，得到当前生效的电学规格（不修改原对象）。 */
export function applyCircuitParams(spec: CircuitSpec, params?: CircuitParams | null): CircuitSpec {
  const next: CircuitSpec = { ...spec };
  if (params) {
    switch (spec.kind) {
      case 'battery': {
        if (typeof params.voltageV === 'number' && Number.isFinite(params.voltageV) && params.voltageV > 0) {
          next.voltageV = params.voltageV;
        }
        if (
          typeof params.resistanceOhm === 'number' &&
          Number.isFinite(params.resistanceOhm) &&
          params.resistanceOhm >= 0
        ) {
          next.resistanceOhm = params.resistanceOhm;
        }
        break;
      }
      case 'bulb': {
        const ratedVoltageV =
          typeof params.ratedVoltageV === 'number' && Number.isFinite(params.ratedVoltageV) && params.ratedVoltageV > 0
            ? params.ratedVoltageV
            : spec.ratedVoltageV;
        const defaultPowerW =
          spec.ratedVoltageV !== undefined && spec.ratedCurrentA !== undefined
            ? spec.ratedVoltageV * spec.ratedCurrentA
            : undefined;
        const ratedPowerW =
          typeof params.ratedPowerW === 'number' && Number.isFinite(params.ratedPowerW) && params.ratedPowerW > 0
            ? params.ratedPowerW
            : defaultPowerW;
        if (ratedVoltageV !== undefined && ratedPowerW !== undefined) {
          next.ratedVoltageV = ratedVoltageV;
          next.ratedCurrentA = ratedPowerW / ratedVoltageV;
          next.resistanceOhm = (ratedVoltageV * ratedVoltageV) / ratedPowerW;
        }
        break;
      }
      case 'resistor': {
        if (
          typeof params.resistanceOhm === 'number' &&
          Number.isFinite(params.resistanceOhm) &&
          params.resistanceOhm > 0
        ) {
          next.resistanceOhm = params.resistanceOhm;
        }
        break;
      }
      case 'rheostat':
      case 'resistance-box': {
        const range = adjustableResistanceRange(spec);
        if (range) {
          const raw =
            typeof params.resistanceOhm === 'number' && Number.isFinite(params.resistanceOhm)
              ? params.resistanceOhm
              : (spec.resistanceOhm ?? range.min);
          next.minResistanceOhm = range.min;
          next.maxResistanceOhm = range.max;
          next.resistanceOhm = Math.min(range.max, Math.max(range.min, raw));
        }
        break;
      }
      case 'ammeter':
      case 'voltmeter': {
        if (typeof params.range === 'number' && Number.isFinite(params.range) && params.range > 0) {
          next.range = params.range;
        }
        break;
      }
      default:
        break;
    }
    return next;
  }
  if (spec.kind === 'rheostat' || spec.kind === 'resistance-box') {
    const range = adjustableResistanceRange(spec);
    if (range) {
      const raw = spec.resistanceOhm ?? range.min;
      next.minResistanceOhm = range.min;
      next.maxResistanceOhm = range.max;
      next.resistanceOhm = Math.min(range.max, Math.max(range.min, raw));
    }
  }
  return next;
}

/** 读取可调元件当前接入阻值（不可调元件返回其规格阻值）。 */
export function effectiveResistanceOhm(spec: CircuitSpec, params?: CircuitParams | null): number | undefined {
  return applyCircuitParams(spec, params).resistanceOhm;
}

/** 把可调元件的目标阻值限制在量程内，返回新的参数对象。 */
export function withResistance(spec: CircuitSpec, params: CircuitParams | null | undefined, value: number): CircuitParams {
  const range = adjustableResistanceRange(spec);
  const clamped = range ? Math.min(range.max, Math.max(range.min, value)) : value;
  const next: CircuitParams = { ...(params ?? {}), resistanceOhm: clamped };
  return next;
}

/** 校验并规范化未知来源（存档、导入）的自定义参数；不合法或空对象返回 undefined。 */
export function sanitizeCircuitParams(spec: CircuitSpec, raw: unknown): CircuitParams | undefined {
  if (!isRecord(raw)) return undefined;
  const out: CircuitParams = {};
  switch (spec.kind) {
    case 'battery': {
      const voltageV = finite(raw.voltageV);
      if (voltageV !== null && voltageV > 0 && voltageV <= MAX_VOLTAGE_V) out.voltageV = voltageV;
      const resistanceOhm = finite(raw.resistanceOhm);
      if (resistanceOhm !== null && resistanceOhm >= 0 && resistanceOhm <= MAX_RESISTANCE_OHM) {
        out.resistanceOhm = resistanceOhm;
      }
      break;
    }
    case 'bulb': {
      const ratedVoltageV = finite(raw.ratedVoltageV);
      if (ratedVoltageV !== null && ratedVoltageV > 0 && ratedVoltageV <= MAX_VOLTAGE_V) out.ratedVoltageV = ratedVoltageV;
      const ratedPowerW = finite(raw.ratedPowerW);
      if (ratedPowerW !== null && ratedPowerW > 0 && ratedPowerW <= MAX_POWER_W) out.ratedPowerW = ratedPowerW;
      break;
    }
    case 'resistor': {
      const resistanceOhm = finite(raw.resistanceOhm);
      if (resistanceOhm !== null && resistanceOhm >= 1e-3 && resistanceOhm <= MAX_RESISTANCE_OHM) {
        out.resistanceOhm = resistanceOhm;
      }
      break;
    }
    case 'rheostat':
    case 'resistance-box': {
      const range = adjustableResistanceRange(spec);
      const resistanceOhm = finite(raw.resistanceOhm);
      if (range && resistanceOhm !== null) {
        out.resistanceOhm = Math.min(range.max, Math.max(range.min, resistanceOhm));
      }
      break;
    }
    case 'ammeter':
    case 'voltmeter': {
      const range = finite(raw.range);
      if (range !== null && range > 0 && range <= MAX_RANGE) out.range = range;
      break;
    }
    default:
      return undefined;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 比较两组自定义参数是否等价（字段与数值均相同）。 */
export function sameCircuitParams(a: CircuitParams | undefined, b: CircuitParams | undefined): boolean {
  const keysA = a ? CIRCUIT_PARAM_KEYS.filter((key) => a[key] !== undefined) : [];
  const keysB = b ? CIRCUIT_PARAM_KEYS.filter((key) => b[key] !== undefined) : [];
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => {
    const va = a?.[key];
    const vb = b?.[key];
    if (va === undefined || vb === undefined) return va === vb;
    return Math.abs(va - vb) <= 1e-9 * Math.max(1, Math.abs(va), Math.abs(vb));
  });
}
