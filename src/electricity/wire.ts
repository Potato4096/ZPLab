/** 导线与接线柱的世界坐标几何：端点、普通曲线路径、命中检测、连接与编辑（无 DOM）。 */

import type { Vec2 } from '../core/math';
import type { Item, Scene, WireCurveOffset, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import { getTerminals, terminalWorldPosition } from './spec';
import type { Terminal, TerminalId, TerminalRef } from './types';

/** 导线两端点允许的最小间距（cm），避免旋转角在端点重合时跳变。 */
export const MIN_WIRE_LENGTH_CM = 1.2;
/** 导线最大长度（cm），防止拖拽时产生跨屏的异常长线。 */
export const MAX_WIRE_LENGTH_CM = 140;
/** 导线弧线下垂量与两端直线距离的比例：线越长垂得越多，像自然垂下的导线。 */
export const WIRE_SAG_RATIO = 0.22;
/** 弧线下垂量的下限（cm），避免短线看不出弯曲。 */
export const WIRE_SAG_MIN_CM = 0.6;
/** 弧线下垂量的上限（cm），避免长线垂得过于夸张。 */
export const WIRE_SAG_MAX_CM = 6;
/** 弧线采样步长（cm）。 */
const WIRE_CURVE_SAMPLE_CM = 0.35;
/** 单根导线弧线的最大采样段数。 */
const WIRE_CURVE_MAX_SEGMENTS = 64;
/** 自由拉伸时控制点相对弦中点的最大偏移（cm），避免拖出极端夸张的曲线。 */
export const WIRE_CURVE_OFFSET_LIMIT_CM = 80;

/** 指向某一物品接线柱的局部信息：世界坐标、世界点与接线柱标注。 */
export interface ResolvedTerminal {
  ref: TerminalRef;
  item: Item;
  def: ItemDef;
  terminal: Terminal;
  /** 接线柱中心的世界坐标（cm）。 */
  world: Vec2;
}

/** 一根导线当前的视觉端点与长度（已考虑哪些端头接在接线柱上）。 */
export interface WireVisual {
  left: Vec2;
  right: Vec2;
  length: number;
  /** 从左端指向右端的方向角（弧度）。 */
  angle: number;
}

/** 导线的曲线路径模型：两端点、控制点与沿弧线的采样折线。 */
export interface WirePathModel {
  /** 控制点：左端点、弧线控制点、右端点（世界坐标 cm）。 */
  control: Vec2[];
  /** 沿二次贝塞尔曲线采样的折线（至少两个点，按左端到右端顺序）。 */
  samples: Vec2[];
  /** 每个采样点距起点的累计弧长（cm）。 */
  cumulative: number[];
  /** 路径总弧长（cm）。 */
  length: number;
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
function localEndWorld(wire: Item, end: TerminalId, length: number): Vec2 {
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
export function setWireEndpoints(item: Item, left: Vec2, right: Vec2): void {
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
export function wirePlacement(left: Vec2, right: Vec2): { x: number; y: number; rotation: number; lengthCm: number } {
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

/** 导线弧线的下垂量（cm）：随两端距离按比例增大，并限制在上下限之间。 */
export function wireSagCm(span: number): number {
  if (!Number.isFinite(span) || span <= 0) return 0;
  return Math.min(WIRE_SAG_MAX_CM, Math.max(WIRE_SAG_MIN_CM, span * WIRE_SAG_RATIO));
}

/**
 * 普通导线弧线的控制点：取两端中点，沿弦的垂线方向偏移。
 * 未自定义时按两端距离自然下垂（水平导线统一朝屏幕 +y 方向，竖直导线统一向右鼓出，与两端先后无关）；
 * 自定义时使用相对弦中点的偏移（along 沿左→右弦方向，across 沿自然下垂法线方向）。
 */
export function wireCurveControl(left: Vec2, right: Vec2, curve?: WireCurveOffset | null): Vec2 {
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const span = Math.hypot(dx, dy);
  const mid: Vec2 = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  if (span < 1e-6) return mid;
  const ex = dx / span;
  const ey = dy / span;
  let nx = -ey;
  let ny = ex;
  // 自然法线：让弧线朝屏幕下方（+y）垂；接近竖直时固定向右侧（+x）鼓出
  if (ny < -1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  if (curve) {
    const along = clampCurveOffset(curve.along);
    const across = clampCurveOffset(curve.across);
    return { x: mid.x + ex * along + nx * across, y: mid.y + ey * along + ny * across };
  }
  const sag = wireSagCm(span);
  return { x: mid.x + nx * sag, y: mid.y + ny * sag };
}

function clampCurveOffset(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(WIRE_CURVE_OFFSET_LIMIT_CM, Math.max(-WIRE_CURVE_OFFSET_LIMIT_CM, value));
}

/** 由控制点世界坐标反算相对弦中点的偏移（供自由拉伸写入状态）。 */
export function wireCurveOffsetFromControl(left: Vec2, right: Vec2, control: Vec2): WireCurveOffset | null {
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const span = Math.hypot(dx, dy);
  if (span < 1e-6) return null;
  const ex = dx / span;
  const ey = dy / span;
  let nx = -ey;
  let ny = ex;
  if (ny < -1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  const ox = control.x - (left.x + right.x) / 2;
  const oy = control.y - (left.y + right.y) / 2;
  return {
    along: clampCurveOffset(ox * ex + oy * ey),
    across: clampCurveOffset(ox * nx + oy * ny),
  };
}

function sampleQuadraticCurve(left: Vec2, control: Vec2, right: Vec2): WirePathModel {
  const chord = Math.hypot(right.x - left.x, right.y - left.y);
  const rough =
    chord + Math.hypot(control.x - left.x, control.y - left.y) + Math.hypot(right.x - control.x, right.y - control.y);
  const steps = Math.min(WIRE_CURVE_MAX_SEGMENTS, Math.max(2, Math.ceil(rough / WIRE_CURVE_SAMPLE_CM)));
  const samples: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    samples.push({
      x: u * u * left.x + 2 * u * t * control.x + t * t * right.x,
      y: u * u * left.y + 2 * u * t * control.y + t * t * right.y,
    });
  }
  const cumulative: number[] = [0];
  let length = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1] as Vec2;
    const b = samples[i] as Vec2;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    cumulative.push(length);
  }
  return {
    control: [{ x: left.x, y: left.y }, { x: control.x, y: control.y }, { x: right.x, y: right.y }],
    samples,
    cumulative,
    length,
  };
}

/** 由两端点生成一根导线的普通弧线路径（预览与成品共用同一规则，可带自由拉伸偏移）。 */
export function wireCurvePath(left: Vec2, right: Vec2, curve?: WireCurveOffset | null): WirePathModel {
  return sampleQuadraticCurve(left, wireCurveControl(left, right, curve), right);
}

/** 取得一根导线的当前路径：两端吸附接线柱或悬空端，中间为普通弧线（或自由拉伸后的弧线）。 */
export function getWirePath(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  wire: Item,
  def: ItemDef,
): WirePathModel {
  const visual = getWireVisual(scene, defs, wire, def);
  const curve = wire.state.kind === 'circuit' ? wire.state.circuit.curve : undefined;
  return wireCurvePath(visual.left, visual.right, curve);
}

/** 清除导线的自由拉伸形状，恢复自然下垂的普通弧线。 */
export function resetWireCurve(item: Item): void {
  if (item.state.kind !== 'circuit') return;
  delete item.state.circuit.curve;
}

/** 取路径上距起点弧长为 distance（cm）处的点，用于电流光点沿导线运动。 */
export function pointAtWirePath(
  path: Pick<WirePathModel, 'samples' | 'cumulative' | 'length'>,
  distance: number,
): Vec2 {
  const { samples, cumulative, length } = path;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last) return { x: 0, y: 0 };
  if (distance <= 0 || length <= 1e-9) return { x: first.x, y: first.y };
  if (distance >= length) return { x: last.x, y: last.y };
  let low = 0;
  let high = cumulative.length - 1;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if ((cumulative[mid] ?? 0) <= distance) low = mid;
    else high = mid;
  }
  const a = samples[low] ?? first;
  const b = samples[low + 1] ?? last;
  const c0 = cumulative[low] ?? 0;
  const c1 = cumulative[low + 1] ?? c0;
  const t = c1 - c0 > 1e-9 ? (distance - c0) / (c1 - c0) : 0;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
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
  pointer: Vec2,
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
  // 端点被拉伸后弧线按新两端重新自然下垂，不再保留此前的自由拉伸形状
  delete wire.state.circuit.curve;
}

/**
 * 拖动导线弧线自由拉伸：两端保持不动（连接关系不变），让抓取点沿曲线参数 param 跟随指针。
 * 弧线仍是单条二次贝塞尔普通曲线，只调整控制点偏移并写入导线状态。
 */
export function dragWireCurve(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  wire: Item,
  def: ItemDef,
  param: number,
  pointer: Vec2,
): void {
  if (wire.state.kind !== 'circuit') return;
  const visual = getWireVisual(scene, defs, wire, def);
  const span = Math.hypot(visual.right.x - visual.left.x, visual.right.y - visual.left.y);
  if (span < 1e-6) return;
  // 限制抓取参数不过分靠近端点，避免求解控制点时放大倍数过大
  const t = Math.min(0.82, Math.max(0.18, Number.isFinite(param) ? param : 0.5));
  const u = 1 - t;
  const weight = 2 * t * u;
  const control: Vec2 = {
    x: (pointer.x - u * u * visual.left.x - t * t * visual.right.x) / weight,
    y: (pointer.y - u * u * visual.left.y - t * t * visual.right.y) / weight,
  };
  const offset = wireCurveOffsetFromControl(visual.left, visual.right, control);
  if (!offset) return;
  wire.state.circuit.curve = offset;
  scene.notifyItemChanged(wire.id, 'wire-drag');
}

/** 把导线某一端接到目标接线柱；另一端位置保持不变。 */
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
  // 改接到新的接线柱后弧线按新两端重新自然下垂
  delete wire.state.circuit.curve;
  return true;
}

/** 点到线段的距离（cm）。 */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** 点到曲线采样折线的最近点，并给出最近点对应的曲线参数（0–1）。 */
function nearestOnPath(
  point: Vec2,
  path: WirePathModel,
): { distance: number; closest: Vec2; param: number } | null {
  const { samples } = path;
  const first = samples[0];
  if (!first) return null;
  if (samples.length === 1) {
    return { distance: Math.hypot(point.x - first.x, point.y - first.y), closest: { ...first }, param: 0.5 };
  }
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestPoint: Vec2 = { ...first };
  let bestParam = 0.5;
  const segments = samples.length - 1;
  for (let i = 0; i < segments; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    let t = lengthSq > 1e-12 ? ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq : 0;
    t = Math.min(1, Math.max(0, t));
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const distance = Math.hypot(point.x - px, point.y - py);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestPoint = { x: px, y: py };
      bestParam = (i + t) / segments;
    }
  }
  return { distance: bestDistance, closest: bestPoint, param: bestParam };
}

/** 命中最近的元件接线柱（忽略导线与无效引用）。 */
export function findTerminalAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: Vec2,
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

/** 导线端头命中信息：悬空端与已接端都可拖动（拉伸、改接或拆下）。 */
export interface WireEndHit {
  wire: Item;
  def: ItemDef;
  end: TerminalId;
  world: Vec2;
  /** 该端当前是否接在接线柱上。 */
  connected: boolean;
}

/** 命中最近的导线端头（含已连接端）。 */
export function findWireEndAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: Vec2,
  radiusCm: number,
): WireEndHit | null {
  let best: WireEndHit | null = null;
  let bestDistance = radiusCm;
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    if (!isWireItem(item, def) || !def || item.state.kind !== 'circuit') continue;
    const visual = getWireVisual(scene, defs, item, def);
    for (const end of ['left', 'right'] as const) {
      const world = end === 'left' ? visual.left : visual.right;
      const distance = Math.hypot(point.x - world.x, point.y - world.y);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = {
          wire: item,
          def,
          end,
          world: { x: world.x, y: world.y },
          connected: resolveWireEnd(scene, defs, item.state.circuit[end]) !== null,
        };
      }
    }
  }
  return best;
}

/** 导线本体命中信息：最近点、对应曲线参数与完整路径模型。 */
export interface WireHit {
  wire: Item;
  def: ItemDef;
  distance: number;
  closest: Vec2;
  /** 最近点在曲线上的参数（0 左端，1 右端），拖动自由拉伸时保持该处跟随指针。 */
  param: number;
  path: WirePathModel;
}

/** 命中导线本体（按普通曲线路径的采样折线计算距离）。 */
export function findWireAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: Vec2,
  radiusCm: number,
): WireHit | null {
  let best: WireHit | null = null;
  let bestDistance = radiusCm;
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    if (!isWireItem(item, def) || !def) continue;
    const path = getWirePath(scene, defs, item, def);
    const nearest = nearestOnPath(point, path);
    if (!nearest) continue;
    if (nearest.distance <= bestDistance) {
      bestDistance = nearest.distance;
      best = {
        wire: item,
        def,
        distance: nearest.distance,
        closest: nearest.closest,
        param: nearest.param,
        path,
      };
    }
  }
  return best;
}

/** 导线可撤销编辑所需的完整快照：位置、朝向、长度、两端连接与自由拉伸形状。 */
export interface WireEditSnapshot {
  x: number;
  y: number;
  rotation: number;
  lengthCm: number | undefined;
  left: WireEnd | null;
  right: WireEnd | null;
  curve: WireCurveOffset | null;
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
    curve: circuit.curve ? { ...circuit.curve } : null,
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
    curve: snapshot.curve ? { ...snapshot.curve } : null,
  };
  if (!snapshot.curve) delete item.state.circuit.curve;
  scene.notifyItemChanged(wireId, 'wire');
}
