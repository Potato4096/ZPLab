/** 电路元件的端子布局与规格描述（无 DOM，可单元测试）。 */

import type { Item, Scene, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import { formatAmpere, formatMeterReading, formatVolt, formatWatt } from './format';
import type { CircuitElementKind, Terminal } from './types';

const DEFAULT_TERMINAL_MARGIN_CM = 0.6;

/** 电源与电表的两端极性：左侧为负、右侧为正。 */
const POLARITY_LABELS: Partial<Record<CircuitElementKind, { left: string; right: string }>> = {
  battery: { left: '−', right: '+' },
  ammeter: { left: '−', right: '+' },
  voltmeter: { left: '−', right: '+' },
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

function formatOhm(value: number): string {
  if (value === 0) return '≈ 0 Ω';
  if (value >= 1000) return `${Number((value / 1000).toFixed(2))} kΩ`;
  return `${Number(value.toFixed(2))} Ω`;
}

/** 属性栏展示的电路规格参数列表，与物品定义中的结构化参数保持一致。 */
export function describeCircuitSpec(def: ItemDef): Array<{ label: string; value: string }> {
  const spec = def.circuit;
  if (!spec) return [];
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: string | undefined): void => {
    if (value !== undefined) rows.push({ label, value });
  };
  switch (spec.kind) {
    case 'battery':
      push('电动势', spec.voltageV !== undefined ? `${spec.voltageV} V` : undefined);
      push('内阻', spec.resistanceOhm !== undefined ? formatOhm(spec.resistanceOhm) : undefined);
      break;
    case 'switch':
      rows.push({ label: '触点', value: '单刀单掷' });
      break;
    case 'bulb':
      push('额定电压', spec.ratedVoltageV !== undefined ? `${spec.ratedVoltageV} V` : undefined);
      push('额定电流', spec.ratedCurrentA !== undefined ? `${spec.ratedCurrentA} A` : undefined);
      push('灯丝电阻', spec.resistanceOhm !== undefined ? formatOhm(spec.resistanceOhm) : undefined);
      break;
    case 'resistor':
      push('阻值', spec.resistanceOhm !== undefined ? formatOhm(spec.resistanceOhm) : undefined);
      break;
    case 'ammeter':
      push('量程', spec.range !== undefined ? `${spec.range} A` : undefined);
      push('内阻', spec.resistanceOhm !== undefined ? formatOhm(spec.resistanceOhm) : undefined);
      break;
    case 'voltmeter':
      push('量程', spec.range !== undefined ? `${spec.range} V` : undefined);
      push('内阻', spec.resistanceOhm !== undefined ? formatOhm(spec.resistanceOhm) : undefined);
      break;
    case 'wire':
      push('电阻', '≈ 0 Ω');
      break;
  }
  return rows;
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

/** 属性栏展示的电路实时读数（来自求解器写回的状态）与导线连接情况。 */
export function describeCircuitRuntime(
  item: Item,
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
): Array<{ label: string; value: string }> {
  const def = defs[item.defId];
  const spec = def?.circuit;
  const state = item.state.kind === 'circuit' ? item.state.circuit : null;
  if (!spec || !state) return [];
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
    case 'resistor':
      if (hasBranch) {
        push('电流', formatAmpere(Math.abs(state.currentA as number)));
        push('电压', formatVolt(Math.abs(state.voltageV as number)));
      }
      break;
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
