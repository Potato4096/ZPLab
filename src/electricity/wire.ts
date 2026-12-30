/** 导线与接线柱的世界坐标几何：视觉端点、命中检测、连接与位置更新（无 DOM）。 */

import type { Item, Scene, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import { getTerminals, terminalWorldPosition } from './spec';
import type { Terminal, TerminalId, TerminalRef } from './types';

/** 导线两端点允许的最小间距（cm），避免旋转角在端点重合时跳变。 */
export const MIN_WIRE_LENGTH_CM = 1.2;
/** 导线最大长度（cm），防止拖拽时产生跨屏的异常长线。 */
export const MAX_WIRE_LENGTH_CM = 140;

/** 指向某一物品接线柱的局部信息：世界坐标、世界点与接线柱标注。 */
export interface ResolvedTerminal {
  ref: TerminalRef;
  item: Item;
  def: ItemDef;
  terminal: Terminal;
  /** 接线柱中心的世界坐标（cm）。 */
  world: { x: number; y: number };
}

/** 一根导线当前的视觉端点与长度（已考虑哪些端头接在接线柱上）。 */
export interface WireVisual {
  left: { x: number; y: number };
  right: { x: number; y: number };
  length: number;
  /** 从左端指向右端的方向角（弧度）。 */
  angle: number;
}

export function isWireDef(def: ItemDef | undefined): boolean {
  return def?.circuit?.kind === 'wire';
}

export function isWireItem(item: Item, def: ItemDef | undefined): boolean {
  return isWireDef(def) && item.state.kind === 'circuit';
}

/** 导线两端接线柱的标称间距（cm），也是 SVG 素材中接线夹中心间距。 */
export function getWireSpan(def: ItemDef): number {
  return def.circuit?.terminalSpanCm ?? Math.max(0.8, def.widthCm - 1.2);
}

/** 读取导线当前长度；未记录时回落到标称接线柱间距。 */
export function getWireLength(item: Item, def: ItemDef): number {
  if (item.state.kind === 'circuit') {
    const value = item.state.circuit.lengthCm;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  }
  return getWireSpan(def);
}

/** 判断一个导线端头是否确实接在某个非导线元件的接线柱上；无效引用视为悬空。 */
export function resolveWireEnd(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  end: TerminalRef | null | undefined,
): ResolvedTerminal | null {
  if (!end) return null;
  const item = scene.getItem(end.itemId);
  if (!item) return null;
  const def = defs[item.defId];
  if (!def?.circuit || def.circuit.kind === 'wire') return null;
  if (end.terminal !== 'left' && end.terminal !== 'right') return null;
  const terminal = getTerminals(def).find((entry) => entry.id === end.terminal);
  if (!terminal) return null;
  return {
    ref: { itemId: item.id, terminal: terminal.id },
    item,
    def,
    terminal,
    world: terminalWorldPosition(item, terminal),
  };
}

/** 求导线某一端当前在世界中的位置：已连接时取接线柱位置，悬空时取导线本体的端头。 */
function localEndWorld(wire: Item, end: TerminalId, length: number): { x: number; y: number } {
  const half = length / 2;
  const cos = Math.cos(wire.rotation);
  const sin = Math.sin(wire.rotation);
  const sign = end === 'left' ? -1 : 1;
  return {
    x: wire.x + sign * half * cos,
    y: wire.y + sign * half * sin,
  };
}

/**
 * 导线的视觉端点：连接端始终吸附到目标接线柱，悬空端留在导线本体的端头。
 * 元件被拖动后无需改写导线数据，视觉端点会跟随接线柱。
 */
export function getWireVisual(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  wire: Item,
  def: ItemDef,
): WireVisual {
  const length = getWireLength(wire, def);
  const state = wire.state.kind === 'circuit' ? wire.state.circuit : {};
  const leftResolved = resolveWireEnd(scene, defs, state.left);
  const rightResolved = resolveWireEnd(scene, defs, state.right);
  const left = leftResolved ? leftResolved.world : localEndWorld(wire, 'left', length);
  const right = rightResolved ? rightResolved.world : localEndWorld(wire, 'right', length);
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const span = Math.hypot(dx, dy);
  return {
    left: { x: left.x, y: left.y },
    right: { x: right.x, y: right.y },
    length: span,
    angle: span > 1e-6 ? Math.atan2(dy, dx) : wire.rotation,
  };
}

/** 按左右端点写入导线物品的位置、朝向与长度；连接关系由调用方另行维护。 */
export function setWireEndpoints(
  item: Item,
  left: { x: number; y: number },
  right: { x: number; y: number },
): void {
  if (item.state.kind !== 'circuit') return;
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const raw = Math.hypot(dx, dy);
  const length = Math.max(MIN_WIRE_LENGTH_CM, raw);
  item.x = (left.x + right.x) / 2;
  item.y = (left.y + right.y) / 2;
  if (raw > 1e-6) item.rotation = Math.atan2(dy, dx);
  item.state.circuit.lengthCm = length;
}

/** 由两个接线柱世界坐标计算新导线的放置参数（中心、朝向、长度）。 */
export function wirePlacement(
  left: { x: number; y: number },
  right: { x: number; y: number },
): { x: number; y: number; rotation: number; lengthCm: number } {
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const length = Math.max(MIN_WIRE_LENGTH_CM, Math.hypot(dx, dy));
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
    rotation: Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : 0,
    lengthCm: length,
  };
}

/**
 * 拖动导线某一端头：另一端保持不动（若已连接则固定在接线柱上），
 * 被拖端头跟随指针并限制在允许长度范围内；被拖端头的连接被清除。
 */
export function dragWireEnd(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  wire: Item,
  def: ItemDef,
  end: TerminalId,
  pointer: { x: number; y: number },
): void {
  if (wire.state.kind !== 'circuit') return;
  const visual = getWireVisual(scene, defs, wire, def);
  const fixed = end === 'left' ? visual.right : visual.left;
  let dx = pointer.x - fixed.x;
  let dy = pointer.y - fixed.y;
  let dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    // 指针与固定端重合时沿原方向延伸，避免方向突变
    dx = Math.cos(wire.rotation);
    dy = Math.sin(wire.rotation);
    dist = 1;
  }
  const ux = dx / dist;
  const uy = dy / dist;
  const length = Math.min(MAX_WIRE_LENGTH_CM, Math.max(MIN_WIRE_LENGTH_CM, dist));
  const moving = { x: fixed.x + ux * length, y: fixed.y + uy * length };
  const left = end === 'left' ? moving : fixed;
  const right = end === 'left' ? fixed : moving;
  setWireEndpoints(wire, left, right);
  wire.state.circuit[end] = null;
}

/** 把导线某一端接到目标接线柱；若另一端悬空则保持原位，另一端已连接则保持其连接。 */
export function connectWireEnd(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  wire: Item,
  def: ItemDef,
  end: TerminalId,
  target: TerminalRef,
): boolean {
  if (wire.state.kind !== 'circuit') return false;
  const resolved = resolveWireEnd(scene, defs, target);
  if (!resolved) return false;
  const visual = getWireVisual(scene, defs, wire, def);
  const left = end === 'left' ? resolved.world : visual.left;
  const right = end === 'left' ? visual.right : resolved.world;
  setWireEndpoints(wire, left, right);
  wire.state.circuit[end] = { itemId: resolved.item.id, terminal: resolved.ref.terminal };
  return true;
}

/** 点到线段的距离（cm）。 */
export function distanceToSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** 命中最近的元件接线柱（忽略导线与无效引用）。 */
export function findTerminalAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: { x: number; y: number },
  radiusCm: number,
): ResolvedTerminal | null {
  let best: ResolvedTerminal | null = null;
  let bestDistance = radiusCm;
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    if (!def?.circuit || def.circuit.kind === 'wire') continue;
    for (const terminal of getTerminals(def)) {
      const world = terminalWorldPosition(item, terminal);
      const distance = Math.hypot(point.x - world.x, point.y - world.y);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = {
          ref: { itemId: item.id, terminal: terminal.id },
          item,
          def,
          terminal,
          world,
        };
      }
    }
  }
  return best;
}

/** 命中最近的悬空导线端头；已接在接线柱上的端头不参与（从其接线柱起拖是接新线）。 */
export function findFreeWireEndAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: { x: number; y: number },
  radiusCm: number,
): { wire: Item; def: ItemDef; end: TerminalId; world: { x: number; y: number } } | null {
  let best: { wire: Item; def: ItemDef; end: TerminalId; world: { x: number; y: number } } | null = null;
  let bestDistance = radiusCm;
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    if (!isWireItem(item, def) || !def || item.state.kind !== 'circuit') continue;
    const visual = getWireVisual(scene, defs, item, def);
    for (const end of ['left', 'right'] as const) {
      if (resolveWireEnd(scene, defs, item.state.circuit[end])) continue;
      const world = end === 'left' ? visual.left : visual.right;
      const distance = Math.hypot(point.x - world.x, point.y - world.y);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = { wire: item, def, end, world };
      }
    }
  }
  return best;
}

/** 命中导线本体（按当前视觉端点的线段距离）。 */
export function findWireAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: { x: number; y: number },
  radiusCm: number,
): { wire: Item; def: ItemDef } | null {
  let best: { wire: Item; def: ItemDef } | null = null;
  let bestDistance = radiusCm;
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    if (!isWireItem(item, def) || !def) continue;
    const visual = getWireVisual(scene, defs, item, def);
    const distance = distanceToSegment(point, visual.left, visual.right);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = { wire: item, def };
    }
  }
  return best;
}

/** 导线可撤销编辑所需的完整快照：位置、朝向、长度与两端连接。 */
export interface WireEditSnapshot {
  x: number;
  y: number;
  rotation: number;
  lengthCm: number | undefined;
  left: WireEnd | null;
  right: WireEnd | null;
}

function cloneWireEnd(end: WireEnd | null | undefined): WireEnd | null {
  return end ? { itemId: end.itemId, terminal: end.terminal } : null;
}

export function captureWireEdit(item: Item): WireEditSnapshot | null {
  if (item.state.kind !== 'circuit') return null;
  const circuit = item.state.circuit;
  return {
    x: item.x,
    y: item.y,
    rotation: item.rotation,
    lengthCm: circuit.lengthCm,
    left: cloneWireEnd(circuit.left),
    right: cloneWireEnd(circuit.right),
  };
}

export function applyWireEdit(scene: Scene, wireId: string, snapshot: WireEditSnapshot): void {
  const item = scene.getItem(wireId);
  if (!item || item.state.kind !== 'circuit') return;
  item.x = snapshot.x;
  item.y = snapshot.y;
  item.rotation = snapshot.rotation;
  item.state.circuit = {
    ...item.state.circuit,
    lengthCm: snapshot.lengthCm,
    left: cloneWireEnd(snapshot.left),
    right: cloneWireEnd(snapshot.right),
  };
  scene.notifyItemChanged(wireId, 'wire');
}
