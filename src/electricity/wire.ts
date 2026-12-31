/** 导线与接线柱的世界坐标几何：端点、轨迹路径、命中检测、连接与编辑（无 DOM）。 */

import type { Vec2 } from '../core/math';
import type { Item, Scene, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import { getTerminals, terminalWorldPosition } from './spec';
import type { Terminal, TerminalId, TerminalRef } from './types';

/** 导线两端点允许的最小间距（cm），避免旋转角在端点重合时跳变。 */
export const MIN_WIRE_LENGTH_CM = 1.2;
/** 导线最大长度（cm），防止拖拽时产生跨屏的异常长线。 */
export const MAX_WIRE_LENGTH_CM = 140;
/** 绘制导线时指针轨迹的最小采样间距（cm）。 */
export const WIRE_TRAIL_STEP_CM = 0.4;
/** 轨迹简化为弯折点的最小容差（cm）；轨迹越长，容差按比例放大以减少弯折点数量。 */
export const WIRE_TRAIL_TOLERANCE_CM = 0.45;
/** 轨迹简化容差随轨迹总长放大的比例（容差 = 总长 × 比例，限制在上下限之间）。 */
const WIRE_TRAIL_TOLERANCE_RATIO = 0.01;
const WIRE_TRAIL_TOLERANCE_MAX_CM = 1.6;
/** 相邻弯折点之间保留的最小间距（cm），避免节点扎堆。 */
export const WIRE_WAYPOINT_MIN_SPACING_CM = 2.0;
/** 单根导线由轨迹生成的最多弯折点数，超出时按顺序均匀抽取保留点。 */
export const WIRE_WAYPOINT_MAX = 6;
/** 存档中允许保留的弯折点数量上限（包含拖动后插入的弯折点）。 */
export const WIRE_WAYPOINT_STORAGE_MAX = 32;
/** 轨迹靠近两端时裁掉的长度（cm），让接线夹处保持平顺。 */
const WIRE_TRAIL_END_TRIM_CM = 0.55;
/** 绘制轨迹平滑修整的窗口半宽（cm）：窗口内轨迹按高斯权重平均，消除手绘抖动、让急弯变圆缓。 */
export const WIRE_TRAIL_SMOOTH_RADIUS_CM = 1.2;
/** 高斯权重标准差相对窗口半宽的比例。 */
const WIRE_TRAIL_SMOOTH_SIGMA_RATIO = 0.5;
/** 平滑修整时单点允许偏离原轨迹的最大距离（cm），保证导线整体走向不变。 */
export const WIRE_TRAIL_MAX_SHIFT_CM = 0.8;
/** 修整后轨迹偏离首尾连线不超过该值（cm）时视为直线，不产生弯折点。 */
export const WIRE_STRAIGHT_TOLERANCE_CM = 0.4;
/** 导线平滑曲线的采样步长（cm）。 */
const WIRE_CURVE_SAMPLE_CM = 0.35;
/** 拖动导线时的影响半径（cm，沿导线弧长）：离抓取点越远，跟随位移越小。 */
export const WIRE_SHAPE_FALLOFF = 1.8;
/** 拖动导线时远离抓取点的保底跟随比例：让整根导线都随之轻微调整，而不是只有局部移动。 */
export const WIRE_SHAPE_BASE_WEIGHT = 0.08;
/** 弯折点允许的最大偏转角（弧度）：偏转超过该值（内角小于 70°）视为锐角，轨迹简化后会被抹平。 */
export const WIRE_SHARP_TURN_MAX_RAD = (110 * Math.PI) / 180;
/** 拖动弯折点时，目标位置到两侧基准控制点连线的距离不超过该值（cm）即视为已拉平，松手后自动移除。 */
export const WIRE_WAYPOINT_FLATTEN_CM = 1.0;
/** 拖动弯折点时，目标位置到相邻基准控制点的距离不超过该值（cm）即视为合并，松手后自动移除。 */
export const WIRE_WAYPOINT_MERGE_CM = 1.4;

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

/** 导线的平滑路径模型：控制点、采样点及弧长信息。 */
export interface WirePathModel {
  /** 控制点：左端、中间弯折点、右端（世界坐标 cm）。 */
  control: Vec2[];
  /** 中间弯折点（不含两端）。 */
  waypoints: Vec2[];
  /** 平滑后的采样点（至少两个，按左端到右端顺序）。 */
  samples: Vec2[];
  /** 每个采样段（samples[i] → samples[i+1]）所属的控制段索引。 */
  spans: number[];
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

/** 按左右端点写入导线物品的位置、朝向与长度；连接关系与弯折点由调用方另行维护。 */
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

/** 读取导线的中间弯折点（返回副本）；无效数据会被忽略。 */
export function getWireWaypoints(wire: Item): Vec2[] {
  if (wire.state.kind !== 'circuit') return [];
  const raw = wire.state.circuit.waypoints;
  if (!raw) return [];
  const points: Vec2[] = [];
  for (const point of raw) {
    if (Number.isFinite(point.x) && Number.isFinite(point.y)) points.push({ x: point.x, y: point.y });
  }
  return points;
}

/** 追加导线轨迹采样点：仅当与上一个采样点距离不小于 minStep 时才记录。 */
export function appendWireTrail(trail: Vec2[], point: Vec2, minStep = WIRE_TRAIL_STEP_CM): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const last = trail[trail.length - 1];
  if (last && Math.hypot(point.x - last.x, point.y - last.y) < minStep) return false;
  trail.push({ x: point.x, y: point.y });
  return true;
}

/** 拉姆齐-道格拉斯-普克简化：保留端点和偏离超过 tolerance 的折点。 */
export function simplifyPolyline(points: readonly Vec2[], tolerance: number): Vec2[] {
  if (points.length <= 2) return points.map((point) => ({ x: point.x, y: point.y }));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [first, last] = range;
    const a = points[first];
    const b = points[last];
    if (!a || !b) continue;
    let maxDistance = 0;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const p = points[i];
      if (!p) continue;
      const distance = distanceToSegment(p, a, b);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (index !== -1 && maxDistance > tolerance) {
      keep[index] = true;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, index) => keep[index] === true).map((point) => ({ x: point.x, y: point.y }));
}

/**
 * 沿折线按等弧长重采样：首尾保持不变，相邻采样点间距尽可能相等（cm）。
 * 手绘轨迹的采样密度不均匀，重采样后再平滑，可让快慢不同的笔画得到一致的修整效果。
 */
export function resamplePolyline(points: readonly Vec2[], stepCm: number): Vec2[] {
  const clean: Vec2[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const last = clean[clean.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) <= 1e-9) continue;
    clean.push({ x: point.x, y: point.y });
  }
  if (clean.length <= 1) return clean;
  const first = clean[0] as Vec2;
  const last = clean[clean.length - 1] as Vec2;
  const cumulative: number[] = [0];
  for (let i = 1; i < clean.length; i += 1) {
    const a = clean[i - 1] as Vec2;
    const b = clean[i] as Vec2;
    cumulative.push((cumulative[i - 1] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (total <= 1e-9 || !(stepCm > 0)) return [{ x: first.x, y: first.y }, { x: last.x, y: last.y }];
  const segments = Math.max(1, Math.round(total / stepCm));
  const out: Vec2[] = [{ x: first.x, y: first.y }];
  let cursor = 1;
  for (let k = 1; k < segments; k += 1) {
    const target = (total * k) / segments;
    while (cursor < clean.length - 1 && (cumulative[cursor] ?? 0) < target) cursor += 1;
    const a = clean[cursor - 1] as Vec2;
    const b = clean[cursor] as Vec2;
    const c0 = cumulative[cursor - 1] ?? 0;
    const c1 = cumulative[cursor] ?? c0;
    const t = c1 - c0 > 1e-9 ? (target - c0) / (c1 - c0) : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  out.push({ x: last.x, y: last.y });
  return out;
}

/**
 * 对折线做平滑修整：首尾固定不动，内部点取窗口内邻居的高斯加权平均。
 * 每个点的位移被限制在 maxShiftCm 以内，因此只抹平手绘抖动、让急弯变圆缓，
 * 而不会把明显的绕行或转折拉直，整体走向保持不变。
 */
export function smoothPolyline(points: readonly Vec2[], radiusCm: number, maxShiftCm: number): Vec2[] {
  const source = points.map((point) => ({ x: point.x, y: point.y }));
  if (source.length <= 2 || !(radiusCm > 0)) return source;
  const cumulative: number[] = [0];
  for (let i = 1; i < source.length; i += 1) {
    const a = source[i - 1] as Vec2;
    const b = source[i] as Vec2;
    cumulative.push((cumulative[i - 1] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const sigma = radiusCm * WIRE_TRAIL_SMOOTH_SIGMA_RATIO;
  const sigmaSq2 = 2 * sigma * sigma;
  const result: Vec2[] = [{ ...(source[0] as Vec2) }];
  for (let i = 1; i < source.length - 1; i += 1) {
    const center = cumulative[i] ?? 0;
    let first = i;
    while (first > 0 && center - (cumulative[first - 1] ?? 0) <= radiusCm) first -= 1;
    let last = i;
    while (last < source.length - 1 && (cumulative[last + 1] ?? 0) - center <= radiusCm) last += 1;
    let sumWeight = 0;
    let sx = 0;
    let sy = 0;
    for (let j = first; j <= last; j += 1) {
      const offset = (cumulative[j] ?? 0) - center;
      const weight = Math.exp(-(offset * offset) / sigmaSq2);
      sumWeight += weight;
      sx += (source[j] as Vec2).x * weight;
      sy += (source[j] as Vec2).y * weight;
    }
    const p = source[i] as Vec2;
    let x = sumWeight > 0 ? sx / sumWeight : p.x;
    let y = sumWeight > 0 ? sy / sumWeight : p.y;
    const dx = x - p.x;
    const dy = y - p.y;
    const shift = Math.hypot(dx, dy);
    if (shift > maxShiftCm && shift > 1e-9) {
      const scale = maxShiftCm / shift;
      x = p.x + dx * scale;
      y = p.y + dy * scale;
    }
    result.push({ x, y });
  }
  result.push({ ...(source[source.length - 1] as Vec2) });
  return result;
}

/** 三个连续控制点 a → b → c 在 b 处的偏转角（弧度）：0 为直线，π 为完全折返。 */
export function turnAngleRad(a: Vec2, b: Vec2, c: Vec2): number {
  const inX = b.x - a.x;
  const inY = b.y - a.y;
  const outX = c.x - b.x;
  const outY = c.y - b.y;
  const inLength = Math.hypot(inX, inY);
  const outLength = Math.hypot(outX, outY);
  if (inLength <= 1e-9 || outLength <= 1e-9) return 0;
  const cos = (inX * outX + inY * outY) / (inLength * outLength);
  return Math.acos(Math.min(1, Math.max(-1, cos)));
}

/**
 * 抹平弯折点中的锐角：反复移除偏转角超过上限的弯折点（每次移除最尖的一个），
 * 让 Catmull-Rom 曲线自然圆滑地绕过急转与回钩；正常转角与直角弯保持不动。
 */
export function smoothSharpWaypoints(
  start: Vec2,
  waypoints: readonly Vec2[],
  end: Vec2,
  maxTurn = WIRE_SHARP_TURN_MAX_RAD,
): Vec2[] {
  let current = waypoints.map((point) => ({ x: point.x, y: point.y }));
  while (current.length > 0) {
    const control: Vec2[] = [{ x: start.x, y: start.y }, ...current, { x: end.x, y: end.y }];
    let worstIndex = -1;
    let worstTurn = maxTurn;
    for (let i = 1; i < control.length - 1; i += 1) {
      const a = control[i - 1] as Vec2;
      const b = control[i] as Vec2;
      const c = control[i + 1] as Vec2;
      const turn = turnAngleRad(a, b, c);
      if (turn > worstTurn) {
        worstTurn = turn;
        worstIndex = i - 1;
      }
    }
    if (worstIndex < 0) break;
    current = [...current.slice(0, worstIndex), ...current.slice(worstIndex + 1)];
  }
  return current;
}

/**
 * 把绘制时记录的指针轨迹转换为导线弯折点：
 * 先按固定步长重采样并做限幅平滑修整（抹平手绘抖动、让急弯变圆缓，允许略微偏离原轨迹），
 * 再裁掉靠近两端的点、按随轨迹长度放大的容差做折线简化保留主要转折；
 * 修整后近似直线的轨迹不产生弯折点，间距过小的弯折点会被合并，过长或过于曲折的轨迹会限制在数量上限内。
 */
export function trailToWaypoints(start: Vec2, trail: readonly Vec2[], end: Vec2): Vec2[] {
  const points: Vec2[] = [{ x: start.x, y: start.y }];
  for (const point of trail) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const last = points[points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) > 1e-6) points.push({ x: point.x, y: point.y });
  }
  points.push({ x: end.x, y: end.y });

  const dense = resamplePolyline(points, WIRE_TRAIL_STEP_CM);
  if (dense.length <= 2) return [];
  const smoothed = smoothPolyline(dense, WIRE_TRAIL_SMOOTH_RADIUS_CM, WIRE_TRAIL_MAX_SHIFT_CM);

  // 修整后整体贴近首尾连线的轨迹视为直线，直接拉直，不产生多余弯折
  let maxDeviation = 0;
  for (let i = 1; i < smoothed.length - 1; i += 1) {
    maxDeviation = Math.max(maxDeviation, distanceToSegment(smoothed[i] as Vec2, start, end));
  }
  if (maxDeviation <= WIRE_STRAIGHT_TOLERANCE_CM) return [];

  let total = 0;
  for (let i = 1; i < dense.length; i += 1) {
    const a = dense[i - 1] as Vec2;
    const b = dense[i] as Vec2;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const tolerance = Math.min(
    WIRE_TRAIL_TOLERANCE_MAX_CM,
    Math.max(WIRE_TRAIL_TOLERANCE_CM, total * WIRE_TRAIL_TOLERANCE_RATIO),
  );
  let simplified = simplifyPolyline(smoothed, tolerance).slice(1, -1);
  while (simplified.length > 0) {
    const first = simplified[0];
    if (first && Math.hypot(first.x - start.x, first.y - start.y) < WIRE_TRAIL_END_TRIM_CM) simplified.shift();
    else break;
  }
  while (simplified.length > 0) {
    const last = simplified[simplified.length - 1];
    if (last && Math.hypot(last.x - end.x, last.y - end.y) < WIRE_TRAIL_END_TRIM_CM) simplified.pop();
    else break;
  }
  // 相邻过近的弯折点只保留先出现的那个，避免节点扎堆
  const spaced: Vec2[] = [];
  for (const point of simplified) {
    const prev = spaced[spaced.length - 1];
    if (prev && Math.hypot(point.x - prev.x, point.y - prev.y) < WIRE_WAYPOINT_MIN_SPACING_CM) continue;
    spaced.push(point);
  }
  simplified = spaced;
  // 急转折与回钩形成的锐角会被抹平，避免曲线在这里出现尖点
  simplified = smoothSharpWaypoints(start, simplified, end);
  // 轨迹极其曲折时仍不超过弯折点数量上限：按顺序均匀抽取保留点
  if (simplified.length > WIRE_WAYPOINT_MAX) {
    const picked: Vec2[] = [];
    for (let k = 0; k < WIRE_WAYPOINT_MAX; k += 1) {
      const index = Math.round(((k + 0.5) * simplified.length) / WIRE_WAYPOINT_MAX - 0.5);
      const point = simplified[Math.min(simplified.length - 1, Math.max(0, index))];
      if (point && picked[picked.length - 1] !== point) picked.push(point);
    }
    simplified = picked;
  }
  return simplified;
}

/**
 * 对控制点做 Catmull-Rom 平滑采样：曲线穿过每个控制点，
 * 得到足够密的折线供渲染、命中检测与电流光点共用，保证三者位置一致。
 */
export function sampleWirePath(control: readonly Vec2[]): Omit<WirePathModel, 'control' | 'waypoints'> {
  const points: Vec2[] = [];
  for (const point of control) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const last = points[points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) <= 1e-6) continue;
    points.push({ x: point.x, y: point.y });
  }
  if (points.length === 0) return { samples: [], spans: [], cumulative: [], length: 0 };
  if (points.length === 1) return { samples: [points[0]], spans: [], cumulative: [0], length: 0 };

  const samples: Vec2[] = [];
  const spans: number[] = [];
  const count = points.length;
  for (let i = 0; i < count - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)] as Vec2;
    const p1 = points[i] as Vec2;
    const p2 = points[i + 1] as Vec2;
    const p3 = points[Math.min(count - 1, i + 2)] as Vec2;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.min(64, Math.max(1, Math.ceil(dist / WIRE_CURVE_SAMPLE_CM)));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      if (samples.length > 0) spans.push(s === 0 ? i - 1 : i);
      samples.push({ x, y });
    }
  }
  spans.push(count - 2);
  samples.push({ x: (points[count - 1] as Vec2).x, y: (points[count - 1] as Vec2).y });

  const cumulative: number[] = [0];
  let length = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1] as Vec2;
    const b = samples[i] as Vec2;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    cumulative.push(length);
  }
  return { samples, spans, cumulative, length };
}

/** 取得一根导线的完整路径：两端吸附接线柱或悬空端，中间穿过记录的弯折点。 */
export function getWirePath(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  wire: Item,
  def: ItemDef,
): WirePathModel {
  const visual = getWireVisual(scene, defs, wire, def);
  const waypoints = getWireWaypoints(wire);
  const control: Vec2[] = [
    { x: visual.left.x, y: visual.left.y },
    ...waypoints,
    { x: visual.right.x, y: visual.right.y },
  ];
  return { control, waypoints, ...sampleWirePath(control) };
}

/** 由起终点和指针轨迹直接得到预览路径（与最终创建的导线采用同一套简化与平滑规则）。 */
export function trailWirePath(start: Vec2, trail: readonly Vec2[], end: Vec2): WirePathModel {
  const waypoints = trailToWaypoints(start, trail, end);
  const control: Vec2[] = [{ x: start.x, y: start.y }, ...waypoints, { x: end.x, y: end.y }];
  return { control, waypoints, ...sampleWirePath(control) };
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
 * 端点移动时按两端点变化对弯折点做相似变换（绕固定端等比缩放并旋转）：
 * 固定端保持不动，移动端从 oldEnd 变到 newEnd，弯折点相对固定端的距离按两端点间距同比例缩放，
 * 方向随两端点连线一起旋转。因此向外拉伸导线时弧线随跨度等比展开，往回拉时弧线同步收缩，
 * 弯折点与两端点的相对形状保持不变。
 */
export function scaleWireWaypoints(
  waypoints: readonly Vec2[],
  fixed: Vec2,
  oldEnd: Vec2,
  newEnd: Vec2,
): Vec2[] {
  const d0x = oldEnd.x - fixed.x;
  const d0y = oldEnd.y - fixed.y;
  const l0sq = d0x * d0x + d0y * d0y;
  if (l0sq <= 1e-12) return waypoints.map((point) => ({ x: point.x, y: point.y }));
  const d1x = newEnd.x - fixed.x;
  const d1y = newEnd.y - fixed.y;
  // 复数比 d1 / d0 = (d1 · conj(d0)) / |d0|²：实部 re 为缩放因子（无旋转时），虚部 im 为旋转分量
  const re = (d1x * d0x + d1y * d0y) / l0sq;
  const im = (d1y * d0x - d1x * d0y) / l0sq;
  return waypoints.map((point) => {
    const rx = point.x - fixed.x;
    const ry = point.y - fixed.y;
    return {
      x: fixed.x + rx * re - ry * im,
      y: fixed.y + rx * im + ry * re,
    };
  });
}

/** 写入导线中间弯折点（空列表时移除字段）。 */
function setWireWaypoints(wire: Item, waypoints: readonly Vec2[]): void {
  if (wire.state.kind !== 'circuit') return;
  if (waypoints.length > 0) {
    wire.state.circuit.waypoints = waypoints.map((point) => ({ x: point.x, y: point.y }));
  } else {
    delete wire.state.circuit.waypoints;
  }
}

/**
 * 拖动导线某一端头：另一端保持不动（若已连接则固定在接线柱上），
 * 被拖端头跟随指针并限制在允许长度范围内；弯折点随两端点同比缩放（拉长时展开、回拉时收缩），
 * 被拖端头的连接被清除。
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
  const oldEnd = end === 'left' ? visual.left : visual.right;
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
  const waypoints = scaleWireWaypoints(getWireWaypoints(wire), fixed, oldEnd, moving);
  const left = end === 'left' ? moving : fixed;
  const right = end === 'left' ? fixed : moving;
  setWireEndpoints(wire, left, right);
  setWireWaypoints(wire, waypoints);
  wire.state.circuit[end] = null;
}

/** 把导线某一端接到目标接线柱；另一端点保持不动，弯折点随该端点的移动同比缩放。 */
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
  const fixed = end === 'left' ? visual.right : visual.left;
  const oldEnd = end === 'left' ? visual.left : visual.right;
  const waypoints = scaleWireWaypoints(getWireWaypoints(wire), fixed, oldEnd, resolved.world);
  const left = end === 'left' ? resolved.world : visual.left;
  const right = end === 'left' ? visual.right : resolved.world;
  setWireEndpoints(wire, left, right);
  setWireWaypoints(wire, waypoints);
  wire.state.circuit[end] = { itemId: resolved.item.id, terminal: resolved.ref.terminal };
  return true;
}

/** 删除指定索引的弯折点；删除最后一个后清除空数组。 */
export function removeWireWaypoint(wire: Item, index: number): boolean {
  if (wire.state.kind !== 'circuit') return false;
  const waypoints = getWireWaypoints(wire);
  if (index < 0 || index >= waypoints.length) return false;
  waypoints.splice(index, 1);
  if (waypoints.length > 0) wire.state.circuit.waypoints = waypoints;
  else delete wire.state.circuit.waypoints;
  return true;
}

/**
 * 判断被拖动的弯折点是否已拉平：目标位置贴到两侧基准控制点的连线上，
 * 或贴到相邻基准控制点上，松手后即可移除该弯折点让导线更平滑。
 */
export function isWaypointFlattened(
  point: Vec2,
  prev: Vec2,
  next: Vec2,
  flattenCm = WIRE_WAYPOINT_FLATTEN_CM,
  mergeCm = WIRE_WAYPOINT_MERGE_CM,
): boolean {
  if (distanceToSegment(point, prev, next) <= flattenCm) return true;
  return (
    Math.hypot(point.x - prev.x, point.y - prev.y) <= mergeCm ||
    Math.hypot(point.x - next.x, point.y - next.y) <= mergeCm
  );
}

/** 在弯折点列表的 index 处插入一个新弯折点（越界时钳制到两端），返回实际索引。 */
export function insertWireWaypoint(wire: Item, index: number, point: Vec2): number {
  if (wire.state.kind !== 'circuit') return -1;
  const waypoints = getWireWaypoints(wire);
  const clamped = Math.min(Math.max(index, 0), waypoints.length);
  waypoints.splice(clamped, 0, { x: point.x, y: point.y });
  wire.state.circuit.waypoints = waypoints;
  return clamped;
}

/**
 * 各弯折点在导线上的归一化位置（0 为左端、1 为右端），按左端→弯折点→右端的折线弦长计算。
 * 拖动整线时用它与抓取点比较，得到每个弯折点的跟随权重。
 */
export function waypointFractions(visual: WireVisual, waypoints: readonly Vec2[]): number[] {
  if (waypoints.length === 0) return [];
  const control: Vec2[] = [
    { x: visual.left.x, y: visual.left.y },
    ...waypoints.map((point) => ({ x: point.x, y: point.y })),
    { x: visual.right.x, y: visual.right.y },
  ];
  const cumulative: number[] = [0];
  for (let i = 1; i < control.length; i += 1) {
    const a = control[i - 1] as Vec2;
    const b = control[i] as Vec2;
    cumulative.push((cumulative[i - 1] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (total <= 1e-9) return waypoints.map((_, index) => (index + 1) / (waypoints.length + 1));
  return waypoints.map((_, index) => (cumulative[index + 1] ?? 0) / total);
}

/** 各弯折点沿控制折线（左端 → 弯折点 → 右端）距左端的弧长（cm）。 */
export function waypointArcLengths(visual: WireVisual, waypoints: readonly Vec2[]): number[] {
  if (waypoints.length === 0) return [];
  const control: Vec2[] = [
    { x: visual.left.x, y: visual.left.y },
    ...waypoints.map((point) => ({ x: point.x, y: point.y })),
  ];
  const arcs: number[] = [];
  let total = 0;
  for (let i = 1; i < control.length; i += 1) {
    const a = control[i - 1] as Vec2;
    const b = control[i] as Vec2;
    total += Math.hypot(b.x - a.x, b.y - a.y);
    arcs.push(total);
  }
  return arcs;
}

/**
 * 拖动导线时的弯折点权重：抓取处为 1（完全跟随指针），
 * 沿导线弧长向两侧按高斯核衰减，同时保留保底权重，使整根导线的形状都随之轻微调整。
 * 参数为各弯折点距左端的弧长（cm）与抓取点弧长（cm）。
 */
export function wireShapeWeights(
  arcs: readonly number[],
  grab: number,
  falloff = WIRE_SHAPE_FALLOFF,
  base = WIRE_SHAPE_BASE_WEIGHT,
): number[] {
  return arcs.map((arc) => {
    const d = arc - grab;
    const kernel = Math.exp(-(d * d) / (falloff * falloff));
    return base + (1 - base) * kernel;
  });
}

/**
 * 以拖动开始时的弯折点（base）为基准整体形变：每个弯折点按权重沿 delta 平移，
 * 抓取处完全跟随指针，其余处按距离递减并保留轻微位移，基准数据不被改写。
 */
export function dragWireShape(
  wire: Item,
  base: readonly Vec2[],
  weights: readonly number[],
  delta: Vec2,
): boolean {
  if (wire.state.kind !== 'circuit') return false;
  if (base.length === 0 || weights.length !== base.length) return false;
  wire.state.circuit.waypoints = base.map((point, j) => {
    const weight = weights[j] ?? 0;
    return { x: point.x + delta.x * weight, y: point.y + delta.y * weight };
  });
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

/** 点到路径采样折线的最近点及所属控制段。 */
function nearestOnPath(
  point: Vec2,
  path: WirePathModel,
): { distance: number; closest: Vec2; spanIndex: number } | null {
  const { samples, spans } = path;
  const first = samples[0];
  if (!first) return null;
  if (samples.length === 1) {
    return { distance: Math.hypot(point.x - first.x, point.y - first.y), closest: { ...first }, spanIndex: 0 };
  }
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestPoint: Vec2 = { ...first };
  let bestSpan = 0;
  for (let i = 0; i < samples.length - 1; i += 1) {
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
      bestSpan = spans[i] ?? 0;
    }
  }
  return { distance: bestDistance, closest: bestPoint, spanIndex: bestSpan };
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

/** 命中导线已有的中间弯折点。 */
export function findWireWaypointAt(
  scene: Scene,
  defs: Readonly<Record<string, ItemDef>>,
  point: Vec2,
  radiusCm: number,
): { wire: Item; def: ItemDef; index: number; world: Vec2 } | null {
  let best: { wire: Item; def: ItemDef; index: number; world: Vec2 } | null = null;
  let bestDistance = radiusCm;
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    if (!isWireItem(item, def) || !def) continue;
    const waypoints = getWireWaypoints(item);
    for (let index = 0; index < waypoints.length; index += 1) {
      const world = waypoints[index];
      if (!world) continue;
      const distance = Math.hypot(point.x - world.x, point.y - world.y);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = { wire: item, def, index, world: { x: world.x, y: world.y } };
      }
    }
  }
  return best;
}

/** 导线本体命中信息：最近点、所在控制段与完整路径模型。 */
export interface WireHit {
  wire: Item;
  def: ItemDef;
  distance: number;
  closest: Vec2;
  /** 最近点所在控制段的索引，即插入新弯折点时在 waypoints 中的位置。 */
  spanIndex: number;
  path: WirePathModel;
}

/** 命中导线本体（按轨迹路径的采样折线计算距离）。 */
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
        spanIndex: nearest.spanIndex,
        path,
      };
    }
  }
  return best;
}

/** 导线可撤销编辑所需的完整快照：位置、朝向、长度、两端连接与弯折点。 */
export interface WireEditSnapshot {
  x: number;
  y: number;
  rotation: number;
  lengthCm: number | undefined;
  left: WireEnd | null;
  right: WireEnd | null;
  waypoints: Vec2[];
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
    waypoints: getWireWaypoints(item),
  };
}

export function applyWireEdit(scene: Scene, wireId: string, snapshot: WireEditSnapshot): void {
  const item = scene.getItem(wireId);
  if (!item || item.state.kind !== 'circuit') return;
  item.x = snapshot.x;
  item.y = snapshot.y;
  item.rotation = snapshot.rotation;
  const waypoints = snapshot.waypoints.map((point) => ({ x: point.x, y: point.y }));
  item.state.circuit = {
    ...item.state.circuit,
    lengthCm: snapshot.lengthCm,
    left: cloneWireEnd(snapshot.left),
    right: cloneWireEnd(snapshot.right),
  };
  if (waypoints.length > 0) item.state.circuit.waypoints = waypoints;
  else delete item.state.circuit.waypoints;
  scene.notifyItemChanged(wireId, 'wire');
}
