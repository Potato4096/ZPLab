/**
 * 电学元件左侧属性栏的参数编辑模型（无 DOM）：
 * 定义每类元件可自定义的数值字段与快捷预设，并提供读取/校验辅助。
 */

import type { ItemDef } from '../../data/items';
import { sanitizeCircuitParams } from '../../electricity/params';
import type { CircuitParams, CircuitSpec } from '../../electricity/types';

export type CircuitParamFieldKey = 'voltageV' | 'resistanceOhm' | 'ratedVoltageV' | 'ratedPowerW' | 'range';

export interface CircuitParamField {
  key: CircuitParamFieldKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  /** 输入框与输出显示的小数位数。 */
  decimals: number;
}

export interface CircuitParamPreset {
  label: string;
  /** 预设设定的字段值；未列出的字段保持当前值。 */
  values: Partial<Record<CircuitParamFieldKey, number>>;
}

export interface CircuitParamModel {
  fields: readonly CircuitParamField[];
  presets: readonly CircuitParamPreset[];
}

const BATTERY_FIELDS: readonly CircuitParamField[] = [
  { key: 'voltageV', label: '电动势', unit: 'V', min: 0.1, max: 1000, step: 0.1, decimals: 1 },
  { key: 'resistanceOhm', label: '内阻', unit: 'Ω', min: 0, max: 100, step: 0.01, decimals: 2 },
];

const BULB_FIELDS: readonly CircuitParamField[] = [
  { key: 'ratedVoltageV', label: '额定电压', unit: 'V', min: 0.1, max: 1000, step: 0.1, decimals: 1 },
  { key: 'ratedPowerW', label: '额定功率', unit: 'W', min: 0.01, max: 1000, step: 0.05, decimals: 2 },
];

const RESISTOR_FIELDS: readonly CircuitParamField[] = [
  { key: 'resistanceOhm', label: '阻值', unit: 'Ω', min: 0.1, max: 100000, step: 0.1, decimals: 1 },
];

const AMMETER_FIELDS: readonly CircuitParamField[] = [
  { key: 'range', label: '量程', unit: 'A', min: 0.01, max: 100, step: 0.01, decimals: 2 },
];

const VOLTMETER_FIELDS: readonly CircuitParamField[] = [
  { key: 'range', label: '量程', unit: 'V', min: 0.1, max: 1000, step: 0.1, decimals: 1 },
];

const MODELS: Readonly<Record<string, CircuitParamModel>> = {
  battery: {
    fields: BATTERY_FIELDS,
    presets: [
      { label: '1.5 V · 0.2 Ω', values: { voltageV: 1.5, resistanceOhm: 0.2 } },
      { label: '3 V · 0.4 Ω', values: { voltageV: 3, resistanceOhm: 0.4 } },
      { label: '4.5 V · 0.6 Ω', values: { voltageV: 4.5, resistanceOhm: 0.6 } },
    ],
  },
  'battery-pack': {
    fields: BATTERY_FIELDS,
    presets: [
      { label: '3 V · 0.4 Ω', values: { voltageV: 3, resistanceOhm: 0.4 } },
      { label: '4.5 V · 0.6 Ω', values: { voltageV: 4.5, resistanceOhm: 0.6 } },
      { label: '6 V · 0.8 Ω', values: { voltageV: 6, resistanceOhm: 0.8 } },
    ],
  },
  bulb: {
    fields: BULB_FIELDS,
    presets: [
      { label: '2.5 V · 0.75 W', values: { ratedVoltageV: 2.5, ratedPowerW: 0.75 } },
      { label: '3.8 V · 1.14 W', values: { ratedVoltageV: 3.8, ratedPowerW: 1.14 } },
      { label: '6 V · 3 W', values: { ratedVoltageV: 6, ratedPowerW: 3 } },
    ],
  },
  resistor: {
    fields: RESISTOR_FIELDS,
    presets: [
      { label: '5 Ω', values: { resistanceOhm: 5 } },
      { label: '10 Ω', values: { resistanceOhm: 10 } },
      { label: '15 Ω', values: { resistanceOhm: 15 } },
      { label: '20 Ω', values: { resistanceOhm: 20 } },
    ],
  },
  ammeter: {
    fields: AMMETER_FIELDS,
    presets: [
      { label: '0.6 A', values: { range: 0.6 } },
      { label: '3 A', values: { range: 3 } },
    ],
  },
  voltmeter: {
    fields: VOLTMETER_FIELDS,
    presets: [
      { label: '3 V', values: { range: 3 } },
      { label: '15 V', values: { range: 15 } },
    ],
  },
};

/** 返回元件的可编辑字段与预设；不可自定义参数（或由滑片/旋钮直接调节）的元件返回 null。 */
export function getCircuitParamModel(def: ItemDef): CircuitParamModel | null {
  if (!def.circuit) return null;
  return MODELS[def.id] ?? null;
}

/** 从生效规格中读取某个可编辑字段的当前数值。 */
export function readCircuitParamField(spec: CircuitSpec, key: CircuitParamFieldKey): number | undefined {
  switch (key) {
    case 'voltageV':
      return spec.voltageV;
    case 'resistanceOhm':
      return spec.resistanceOhm;
    case 'ratedVoltageV':
      return spec.ratedVoltageV;
    case 'ratedPowerW':
      return spec.ratedVoltageV !== undefined && spec.ratedCurrentA !== undefined
        ? spec.ratedVoltageV * spec.ratedCurrentA
        : undefined;
    case 'range':
      return spec.range;
  }
}

/** 预设与当前生效规格是否一致（全部预设字段都在误差内相等）。 */
export function isPresetActive(spec: CircuitSpec, preset: CircuitParamPreset): boolean {
  return Object.entries(preset.values).every(([key, expected]) => {
    if (expected === undefined) return true;
    const actual = readCircuitParamField(spec, key as CircuitParamFieldKey);
    return actual !== undefined && Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
  });
}

/** 由字段/预设值构造可保存的参数对象；超出范围的值会被规范化舍弃。 */
export function circuitParamsFromValues(
  def: ItemDef,
  values: Partial<Record<CircuitParamFieldKey, number>>,
): CircuitParams | undefined {
  if (!def.circuit) return undefined;
  return sanitizeCircuitParams(def.circuit, values);
}

/** 把预设叠加到当前参数上：只覆盖预设给出的字段，其余字段保留。 */
export function applyPresetToParams(
  def: ItemDef,
  model: CircuitParamModel,
  preset: CircuitParamPreset,
  current: CircuitParams | undefined,
): CircuitParams | undefined {
  const values: Partial<Record<CircuitParamFieldKey, number>> = {};
  for (const field of model.fields) {
    const value = preset.values[field.key] ?? current?.[field.key];
    if (value !== undefined) values[field.key] = value;
  }
  return circuitParamsFromValues(def, values);
}

/** 把当前参数与字段修改合并为新的参数对象。 */
export function withParamFieldValue(
  def: ItemDef,
  model: CircuitParamModel,
  current: CircuitParams | undefined,
  spec: CircuitSpec,
  key: CircuitParamFieldKey,
  value: number,
): CircuitParams | undefined {
  const values: Partial<Record<CircuitParamFieldKey, number>> = {};
  for (const field of model.fields) {
    const existing = field.key === key ? value : (current?.[field.key] ?? readCircuitParamField(spec, field.key));
    if (existing !== undefined) values[field.key] = existing;
  }
  return circuitParamsFromValues(def, values);
}

/** 格式化字段数值用于输入框（固定小数位，去掉多余末尾 0）。 */
export function formatParamValue(value: number, decimals: number): string {
  const fixed = value.toFixed(decimals);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}
