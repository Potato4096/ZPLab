/** 电路元件的端子布局、规格文字与实时读数描述（无 DOM，可单元测试）。 */

import type { Item, Scene, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import {
  formatAdjustableResistance,
  formatAmpere,
  formatLedCurrent,
  formatMeterReading,
  formatResistanceOhm,
  formatVolt,
  formatWatt,
} from './format';
import { diodeForwardVoltage } from './mna';
import { applyCircuitParams, effectiveResistanceOhm } from './params';
import type { CircuitElementKind, CircuitParams, CircuitSpec, Terminal } from './types';

const DEFAULT_TERMINAL_MARGIN_CM = 0.6;
const DEFAULT_LED_RATED_CURRENT_A = 0.02;
const DEFAULT_LED_SATURATION_A = 2e-18;
const DEFAULT_LED_EMISSION = 1.9;
const DEFAULT_LED_SERIES_OHM = 8;

/** 电源与电表的极性标注：左侧为负、右侧为正；发光二极管左正右负。 */
const POLARITY_LABELS: Partial<Record<CircuitElementKind, { left: string; right: string }>> = {
  battery: { left: '−', right: '+' },
  ammeter: { left: '−', right: '+' },
  voltmeter: { left: '−', right: '+' },
  led: { left: '+', right: '−' },
};

/** 元件的两个接线柱（左、右），位于物品局部坐标系中；非电路元件返回空数组。 */
export function getTerminals(def: ItemDef): Terminal[] {
  const spec = def.circuit;
  if (!spec) return [];
  const span = spec.terminalSpanCm ?? Math.max(0.8, def.widthCm - DEFAULT_TERMINAL_MARGIN_CM * 2);
  const y = spec.terminalOffsetYCm ?? 0;
  const labels = POLARITY_LABELS[spec.kind];
  return [
    { id: 'left', x: -span / 2, y, label: labels?.left ?? '' },
    { id: 'right', x: span / 2, y, label: labels?.right ?? '' },
  ];
}

/** 把接线柱局部坐标换算为场景世界坐标（考虑物品位置与旋转）。 */
export function terminalWorldPosition(item: Item, terminal: Terminal): { x: number; y: number } {
  const cos = Math.cos(item.rotation);
  const sin = Math.sin(item.rotation);
  return {
    x: item.x + terminal.x * cos - terminal.y * sin,
    y: item.y + terminal.x * sin + terminal.y * cos,
  };
}

function trimNumber(value: number, digits = 2): string {
  return String(Number(value.toFixed(digits)));
}

/** 小灯泡按额定电压与额定电流计算额定功率（W）。 */
export function bulbRatedPowerW(spec: CircuitSpec): number | undefined {
  if (spec.ratedVoltageV === undefined || spec.ratedCurrentA === undefined) return undefined;
  return spec.ratedVoltageV * spec.ratedCurrentA;
}

/** 发光二极管在参考电流下的典型正向压降（V）。 */
export function ledTypicalForwardVoltage(spec: CircuitSpec): number {
  const current = spec.ratedCurrentA ?? DEFAULT_LED_RATED_CURRENT_A;
  return diodeForwardVoltage(
    current,
    spec.saturationCurrentA ?? DEFAULT_LED_SATURATION_A,
    spec.emissionCoefficient ?? DEFAULT_LED_EMISSION,
    spec.seriesResistanceOhm ?? DEFAULT_LED_SERIES_OHM,
  );
}

/** 属性栏展示的电路规格参数列表，与物品定义中的结构化参数（及自定义覆盖）保持一致。 */
export function describeCircuitSpec(
  def: ItemDef,
  params?: CircuitParams | null,
): Array<{ label: string; value: string }> {
  const base = def.circuit;
  if (!base) return [];
  const spec = applyCircuitParams(base, params);
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: string | undefined): void => {
    if (value !== undefined) rows.push({ label, value });
  };
  switch (spec.kind) {
    case 'battery':
      push('电动势', spec.voltageV !== undefined ? `${trimNumber(spec.voltageV)} V` : undefined);
      push('内阻', spec.resistanceOhm !== undefined ? formatResistanceOhm(spec.resistanceOhm) : undefined);
      break;
    case 'switch':
      rows.push({ label: '触点', value: '单刀单掷' });
      break;
    case 'bulb': {
      push('额定电压', spec.ratedVoltageV !== undefined ? `${trimNumber(spec.ratedVoltageV)} V` : undefined);
      const powerW = bulbRatedPowerW(spec);
      push('额定功率', powerW !== undefined ? `${trimNumber(powerW)} W` : undefined);
      push('额定电流', spec.ratedCurrentA !== undefined ? `${trimNumber(spec.ratedCurrentA, 3)} A` : undefined);
      push('灯丝电阻', spec.resistanceOhm !== undefined ? formatResistanceOhm(spec.resistanceOhm) : undefined);
      break;
    }
    case 'led':
      push('正向压降', `≈ ${formatVolt(ledTypicalForwardVoltage(spec))}`);
      push(
        '参考电流',
        `${formatAmpere(spec.ratedCurrentA ?? DEFAULT_LED_RATED_CURRENT_A)}（达到时亮度 100%）`,
      );
      break;
    case 'motor':
      push('额定电压', spec.ratedVoltageV !== undefined ? `${trimNumber(spec.ratedVoltageV)} V` : undefined);
      push('额定电流', spec.ratedCurrentA !== undefined ? `${trimNumber(spec.ratedCurrentA)} A` : undefined);
      push('线圈电阻', spec.coilResistanceOhm !== undefined ? formatResistanceOhm(spec.coilResistanceOhm) : undefined);
      break;
    case 'resistor':
      push('阻值', spec.resistanceOhm !== undefined ? formatResistanceOhm(spec.resistanceOhm) : undefined);
      break;
    case 'rheostat':
      if (spec.minResistanceOhm !== undefined && spec.maxResistanceOhm !== undefined) {
        push('阻值范围', `${trimNumber(spec.minResistanceOhm)}–${trimNumber(spec.maxResistanceOhm)} Ω`);
      }
      push('允许电流', spec.ratedCurrentA !== undefined ? `${trimNumber(spec.ratedCurrentA)} A` : undefined);
      break;
    case 'resistance-box':
      if (spec.minResistanceOhm !== undefined && spec.maxResistanceOhm !== undefined) {
        push('阻值范围', `${trimNumber(spec.minResistanceOhm)}–${trimNumber(spec.maxResistanceOhm)} Ω`);
      }
      break;
    case 'ammeter':
      push('量程', spec.range !== undefined ? `${trimNumber(spec.range)} A` : undefined);
      push('内阻', spec.resistanceOhm !== undefined ? formatResistanceOhm(spec.resistanceOhm) : undefined);
      break;
    case 'voltmeter':
      push('量程', spec.range !== undefined ? `${trimNumber(spec.range)} V` : undefined);
      push('内阻', spec.resistanceOhm !== undefined ? formatResistanceOhm(spec.resistanceOhm) : undefined);
      break;
    case 'wire':
      push('电阻', '≈ 0 Ω');
      break;
  }
  return rows;
}

/** 属性栏标题旁展示的当前规格摘要（随自定义参数变化）。 */
export function describeCircuitMeta(def: ItemDef, params?: CircuitParams | null): string {
  const base = def.circuit;
  if (!base) return '';
  const spec = applyCircuitParams(base, params);
  switch (spec.kind) {
    case 'battery': {
      const parts: string[] = [];
      if (spec.voltageV !== undefined) parts.push(`${trimNumber(spec.voltageV)} V`);
      if (spec.resistanceOhm !== undefined) parts.push(`内阻 ${formatResistanceOhm(spec.resistanceOhm)}`);
      return parts.join(' · ');
    }
    case 'bulb': {
      if (spec.ratedVoltageV === undefined) return def.meta ?? '';
      const powerW = bulbRatedPowerW(spec);
      return powerW !== undefined ? `${trimNumber(spec.ratedVoltageV)} V · ${trimNumber(powerW)} W` : `${trimNumber(spec.ratedVoltageV)} V`;
    }
    case 'resistor':
      return spec.resistanceOhm !== undefined ? formatResistanceOhm(spec.resistanceOhm) : (def.meta ?? '');
    case 'rheostat':
    case 'resistance-box':
      if (spec.minResistanceOhm !== undefined && spec.maxResistanceOhm !== undefined) {
        return `${trimNumber(spec.minResistanceOhm)}–${trimNumber(spec.maxResistanceOhm)} Ω`;
      }
      return def.meta ?? '';
    case 'ammeter':
      return spec.range !== undefined ? `量程 ${trimNumber(spec.range)} A` : (def.meta ?? '');
    case 'voltmeter':
      return spec.range !== undefined ? `量程 ${trimNumber(spec.range)} V` : (def.meta ?? '');
    default:
      return def.meta ?? '';
  }
}

function describeWireEnd(scene: Scene, defs: Readonly<Record<string, ItemDef>>, end: WireEnd | null | undefined): string {
  if (!end) return '未连接';
  const target = scene.getItem(end.itemId);
  const def = target ? defs[target.defId] : undefined;
  if (!target || !def?.circuit || def.circuit.kind === 'wire') return '未连接';
  const terminal = getTerminals(def).find((entry) => entry.id === end.terminal);
  if (!terminal) return '未连接';
  const suffix = terminal.label ? ` ${terminal.label}` : end.terminal === 'left' ? ' 左端' : ' 右端';
  return `${def.name}${suffix}`;
}

function describeMotorSpeed(speed: number): string {
  const percent = Math.round(Math.abs(speed) * 100);
  if (speed < -0.005) return `反转 ${percent}%`;
  return `${percent}%`;
}

/** 属性栏展示的电路实时读数（来自求解器写回的状态）与导线连接情况。 */
export function describeCircuitRuntime(
  item: Item,
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
): Array<{ label: string; value: string }> {
  const def = defs[item.defId];
  const base = def?.circuit;
  const state = item.state.kind === 'circuit' ? item.state.circuit : null;
  if (!base || !state) return [];
  const spec = applyCircuitParams(base, state.params);
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: string): void => {
    rows.push({ label, value });
  };
  const hasBranch =
    typeof state.voltageV === 'number' && typeof state.currentA === 'number' && typeof state.powerW === 'number';
  switch (spec.kind) {
    case 'battery':
      if (hasBranch) {
        push('端电压', formatVolt(Math.abs(state.voltageV as number)));
        push('电流', formatAmpere(Math.abs(state.currentA as number)));
        push('输出功率', formatWatt(Math.max(0, -(state.powerW as number))));
      }
      break;
    case 'switch':
      push('状态', state.closed ? '闭合' : '断开');
      break;
    case 'bulb':
      if (hasBranch) {
        push('实际功率', formatWatt(Math.max(0, state.powerW as number)));
        push('亮度', `${Math.round((state.brightness ?? 0) * 100)}%`);
      }
      break;
    case 'led':
      if (hasBranch) {
        push('正向电流', formatLedCurrent(Math.max(0, state.currentA as number)));
        push('亮度', `${Math.round((state.brightness ?? 0) * 100)}%`);
      }
      break;
    case 'motor':
      if (hasBranch) {
        push('电流', formatAmpere(Math.abs(state.currentA as number)));
        push('电压', formatVolt(Math.abs(state.voltageV as number)));
        push('机械功率', formatWatt(Math.max(0, state.mechanicalPowerW ?? 0)));
        push('转速', describeMotorSpeed(state.speed ?? 0));
      }
      break;
    case 'resistor':
      if (hasBranch) {
        push('电流', formatAmpere(Math.abs(state.currentA as number)));
        push('电压', formatVolt(Math.abs(state.voltageV as number)));
      }
      break;
    case 'rheostat':
    case 'resistance-box': {
      const resistance = effectiveResistanceOhm(base, state.params) ?? 0;
      push('接入阻值', formatAdjustableResistance(spec.kind, resistance));
      if (hasBranch) push('电流', formatAmpere(Math.abs(state.currentA as number)));
      break;
    }
    case 'ammeter':
    case 'voltmeter':
      push('读数', formatMeterReading(spec.kind, state.reading ?? 0, state.overRange ?? false));
      break;
    case 'wire': {
      push('左端', describeWireEnd(scene, defs, state.left));
      push('右端', describeWireEnd(scene, defs, state.right));
      const waypointCount = state.waypoints?.length ?? 0;
      if (waypointCount > 0) push('弯折', `${waypointCount} 处`);
      break;
    }
  }
  return rows;
}
