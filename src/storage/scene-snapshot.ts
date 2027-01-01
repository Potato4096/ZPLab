/**
 * 场景快照：把实验台物品序列化为可写入存储的纯数据，并在读取时校验、还原。
 * 存档只保存物品的摆放与「静态」状态（容器内容物、开关开合、导线连接、弯折点与自定义参数），
 * 不保存求解器写回的动态读数；快照里的 id 原样保留，导线两端的引用因此不会断裂。
 */

import {
  cloneItemState,
  cloneReactionHistory,
  createCircuitState,
  createContainerState,
  type CircuitState,
  type ContainerReactionRecord,
  type ContentEntry,
  type ItemInit,
  type ItemState,
  type ReactionTermRecord,
  type Scene,
  type WireEnd,
} from '../core/scene';
import type { Vec2 } from '../core/math';
import { reagentContents } from '../chem/container';
import type { ItemDef } from '../data/items';
import { CIRCUIT_PARAM_KEYS, sanitizeCircuitParams } from '../electricity/params';
import type { CircuitParams } from '../electricity/types';
import { WIRE_WAYPOINT_STORAGE_MAX } from '../electricity/wire';

/** 存档数据结构版本；字段变更导致不兼容时递增，并在读取时做迁移。 */
export const SAVE_SCHEMA_VERSION = 1;

/** 相机视野快照，与渲染层的相机视图结构兼容。 */
export interface SavedView {
  centerX: number;
  centerY: number;
  zoom: number;
}

export interface SavedItem {
  id: string;
  defId: string;
  x: number;
  y: number;
  rotation: number;
  z: number;
  state: ItemState;
}

export interface SavedScene {
  items: SavedItem[];
  view?: SavedView;
}

export interface RestoreResult {
  /** 成功还原的物品数。 */
  added: number;
  /** 因物品定义不存在或数据损坏而被跳过的物品数。 */
  skipped: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeView(raw: unknown): SavedView | undefined {
  if (!isRecord(raw)) return undefined;
  const centerX = finiteNumber(raw.centerX);
  const centerY = finiteNumber(raw.centerY);
  const zoom = finiteNumber(raw.zoom);
  if (centerX === null || centerY === null || zoom === null || zoom <= 0) return undefined;
  return { centerX, centerY, zoom };
}

function parseWireEnd(raw: unknown): WireEnd | null {
  if (!isRecord(raw)) return null;
  const { itemId, terminal } = raw;
  if (typeof itemId !== 'string' || itemId.length === 0) return null;
  if (terminal !== 'left' && terminal !== 'right') return null;
  return { itemId, terminal };
}

function parseWireWaypoints(raw: unknown): Vec2[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const points: Vec2[] = [];
  for (const entry of raw) {
    if (points.length >= WIRE_WAYPOINT_STORAGE_MAX) break;
    if (!isRecord(entry)) continue;
    const x = finiteNumber(entry.x);
    const y = finiteNumber(entry.y);
    if (x === null || y === null) continue;
    points.push({ x, y });
  }
  return points.length > 0 ? points : undefined;
}

/** 旧版（T41）导线自由拉伸弧线偏移：along / across 为相对两端弦中点的偏移（cm）。 */
interface LegacyWireCurve {
  along: number;
  across: number;
}

const LEGACY_WIRE_CURVE_LIMIT_CM = 80;

function parseLegacyWireCurve(raw: unknown): LegacyWireCurve | undefined {
  if (!isRecord(raw)) return undefined;
  const along = finiteNumber(raw.along);
  const across = finiteNumber(raw.across);
  if (along === null || across === null) return undefined;
  const clamp = (value: number): number =>
    Math.min(LEGACY_WIRE_CURVE_LIMIT_CM, Math.max(-LEGACY_WIRE_CURVE_LIMIT_CM, value));
  return { along: clamp(along), across: clamp(across) };
}

/**
 * 把旧版弧线偏移迁移为一个中间弯折点：二次贝塞尔曲线在参数 0.5 处的点
 * 恰好位于弦中点沿弦方向偏移 along/2、沿自然下垂法线方向偏移 across/2 的位置。
 */
function legacyCurveWaypoint(x: number, y: number, rotation: number, curve: LegacyWireCurve): Vec2 {
  const ex = Math.cos(rotation);
  const ey = Math.sin(rotation);
  let nx = -ey;
  let ny = ex;
  if (ny < -1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  return {
    x: x + 0.5 * (ex * curve.along + nx * curve.across),
    y: y + 0.5 * (ey * curve.along + ny * curve.across),
  };
}

const MAX_STORED_REACTION_HISTORY = 16;

function parseReactionTerm(raw: unknown): ReactionTermRecord | null {
  if (!isRecord(raw)) return null;
  const substanceId = raw.substanceId;
  const coefficient = finiteNumber(raw.coefficient);
  if (typeof substanceId !== 'string' || substanceId.length === 0) return null;
  if (coefficient === null || coefficient <= 0) return null;
  return { substanceId, coefficient };
}

function parseReactionHistory(raw: unknown): ContainerReactionRecord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const history: ContainerReactionRecord[] = [];
  for (const entry of raw) {
    if (history.length >= MAX_STORED_REACTION_HISTORY) break;
    if (!isRecord(entry)) continue;
    if (!Array.isArray(entry.reactants) || !Array.isArray(entry.products)) continue;
    const reactants = entry.reactants.map(parseReactionTerm).filter((term): term is ReactionTermRecord => term !== null);
    const products = entry.products.map(parseReactionTerm).filter((term): term is ReactionTermRecord => term !== null);
    if (reactants.length !== entry.reactants.length || products.length !== entry.products.length) continue;
    if (reactants.length === 0 || products.length === 0) continue;
    const deltaGKJPerMol = finiteNumber(entry.deltaGKJPerMol);
    const deltaHKJPerMol = finiteNumber(entry.deltaHKJPerMol);
    const extentMol = finiteNumber(entry.extentMol);
    if (deltaGKJPerMol === null || deltaHKJPerMol === null || extentMol === null) continue;
    history.push({ reactants, products, deltaGKJPerMol, deltaHKJPerMol, extentMol });
  }
  return history.length > 0 ? history : undefined;
}

function parseContainer(raw: unknown): ItemState | null {
  if (!isRecord(raw)) return null;
  const capacityMl = finiteNumber(raw.capacityMl);
  const tempK = finiteNumber(raw.tempK);
  if (capacityMl === null || capacityMl <= 0 || tempK === null || tempK <= 0) return null;
  if (!Array.isArray(raw.contents)) return null;
  const rawVolume = finiteNumber(raw.volumeMl);
  const volumeMl = rawVolume !== null && rawVolume > 0 ? rawVolume : capacityMl;
  const contents: ContentEntry[] = [];
  for (const entry of raw.contents) {
    if (!isRecord(entry)) continue;
    const { substanceId, phase } = entry;
    const moles = finiteNumber(entry.moles);
    if (typeof substanceId !== 'string' || substanceId.length === 0) continue;
    if (moles === null || moles < 0) continue;
    if (phase !== 'solid' && phase !== 'liquid' && phase !== 'gas') continue;
    contents.push({ substanceId, moles, phase });
  }
  const container = {
    capacityMl,
    volumeMl,
    contents,
    tempK,
    sealed: raw.sealed === true,
  } as {
    capacityMl: number;
    volumeMl: number;
    contents: ContentEntry[];
    tempK: number;
    sealed: boolean;
    reactionHistory?: ContainerReactionRecord[];
  };
  const reactionHistory = parseReactionHistory(raw.reactionHistory);
  if (reactionHistory) container.reactionHistory = reactionHistory;
  return { kind: 'container', container };
}

function parseCircuitParams(raw: unknown): CircuitParams | undefined {
  if (!isRecord(raw)) return undefined;
  const params: CircuitParams = {};
  for (const key of CIRCUIT_PARAM_KEYS) {
    const value = finiteNumber(raw[key]);
    if (value === null) continue;
    if (key === 'resistanceOhm') {
      if (value >= 0) params[key] = value;
    } else if (value > 0) {
      params[key] = value;
    }
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

function serializeCircuitParams(params: CircuitParams | undefined): CircuitParams | undefined {
  if (!params) return undefined;
  const out: CircuitParams = {};
  for (const key of CIRCUIT_PARAM_KEYS) {
    const value = params[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseCircuit(raw: unknown): ItemState | null {
  if (!isRecord(raw)) return null;
  const circuit: CircuitState = {};
  if (typeof raw.closed === 'boolean') circuit.closed = raw.closed;
  const params = parseCircuitParams(raw.params);
  if (params) circuit.params = params;
  const lengthCm = finiteNumber(raw.lengthCm);
  if (lengthCm !== null && lengthCm > 0) circuit.lengthCm = lengthCm;
  const left = parseWireEnd(raw.left);
  if (left) circuit.left = left;
  const right = parseWireEnd(raw.right);
  if (right) circuit.right = right;
  const waypoints = parseWireWaypoints(raw.waypoints);
  if (waypoints) circuit.waypoints = waypoints;
  return { kind: 'circuit', circuit };
}

function parseState(raw: unknown): ItemState | null {
  if (!isRecord(raw)) return null;
  switch (raw.kind) {
    case 'container':
      return parseContainer(raw.container);
    case 'circuit':
      return parseCircuit(raw.circuit);
    case 'plain':
      return raw.lit === true ? { kind: 'plain', lit: true } : { kind: 'plain' };
    default:
      return null;
  }
}

/** 校验并规范化未知来源（存储、导入、云存档）的场景快照；结构不合法时返回 null。 */
export function parseSavedScene(raw: unknown): SavedScene | null {
  if (!isRecord(raw) || !Array.isArray(raw.items)) return null;
  const items: SavedItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw.items) {
    if (!isRecord(entry)) continue;
    const { id, defId } = entry;
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue;
    if (typeof defId !== 'string' || defId.length === 0) continue;
    const x = finiteNumber(entry.x);
    const y = finiteNumber(entry.y);
    if (x === null || y === null) continue;
    const rotation = finiteNumber(entry.rotation) ?? 0;
    const z = finiteNumber(entry.z) ?? 0;
    const state = parseState(entry.state);
    if (!state) continue;
    // 兼容旧版存档：只有弧线偏移、没有弯折点数据的导线，迁移为一个中间弯折点
    if (
      state.kind === 'circuit' &&
      !state.circuit.waypoints &&
      isRecord(entry.state) &&
      isRecord(entry.state.circuit)
    ) {
      const legacyCurve = parseLegacyWireCurve(entry.state.circuit.curve);
      if (legacyCurve) state.circuit.waypoints = [legacyCurveWaypoint(x, y, rotation, legacyCurve)];
    }
    seen.add(id);
    items.push({ id, defId, x, y, rotation, z, state });
  }
  const saved: SavedScene = { items };
  const view = normalizeView(raw.view);
  if (view) saved.view = view;
  return saved;
}

/** 深拷贝一份场景快照（不共享内部数组与状态对象）。 */
export function cloneSavedScene(scene: SavedScene): SavedScene {
  return parseSavedScene(scene) ?? { items: [] };
}

/** 把当前场景物品序列化为纯数据；view 为可选的相机视野。 */
export function serializeScene(scene: Scene, view?: SavedView): SavedScene {
  const items: SavedItem[] = scene.listItems().map((item) => ({
    id: item.id,
    defId: item.defId,
    x: item.x,
    y: item.y,
    rotation: item.rotation,
    z: item.z,
    state: serializeState(item.state),
  }));
  const saved: SavedScene = { items };
  const normalizedView = normalizeView(view);
  if (normalizedView) saved.view = normalizedView;
  return saved;
}

/** 状态序列化：容器完整保留；电路只保留用户状态，剔除求解器写回的动态读数。 */
function serializeState(state: ItemState): ItemState {
  if (state.kind === 'container') {
    const cloned = cloneItemState(state);
    return cloned.kind === 'container' ? cloned : { kind: 'container', container: createContainerState() };
  }
  if (state.kind === 'circuit') {
    const source = state.circuit;
    const circuit: CircuitState = {};
    if (typeof source.closed === 'boolean') circuit.closed = source.closed;
    const params = serializeCircuitParams(source.params);
    if (params) circuit.params = params;
    if (typeof source.lengthCm === 'number' && Number.isFinite(source.lengthCm)) circuit.lengthCm = source.lengthCm;
    if (source.left) circuit.left = { itemId: source.left.itemId, terminal: source.left.terminal };
    if (source.right) circuit.right = { itemId: source.right.itemId, terminal: source.right.terminal };
    if (source.waypoints && source.waypoints.length > 0) {
      const waypoints: Vec2[] = [];
      for (const point of source.waypoints) {
        if (waypoints.length >= WIRE_WAYPOINT_STORAGE_MAX) break;
        if (finiteNumber(point.x) !== null && finiteNumber(point.y) !== null) {
          waypoints.push({ x: point.x, y: point.y });
        }
      }
      if (waypoints.length > 0) circuit.waypoints = waypoints;
    }
    return { kind: 'circuit', circuit };
  }
  if (state.kind === 'plain' && state.lit === true) return { kind: 'plain', lit: true };
  return { kind: 'plain' };
}

/** 按物品定义规范化状态类型，避免存档里的状态与定义错配。 */
function stateForDef(state: ItemState, def: ItemDef): ItemState {
  if (def.capacityMl !== undefined) {
    // 试剂瓶内容物由定义固定：读档时恢复为标准装量，兼容旧存档中曾被倒出的瓶
    if (def.reagent) {
      return {
        kind: 'container',
        container: createContainerState({ capacityMl: def.capacityMl, contents: reagentContents(def.reagent) }),
      };
    }
    if (state.kind !== 'container') {
      return { kind: 'container', container: createContainerState({ capacityMl: def.capacityMl }) };
    }
    const container = {
      ...state.container,
      contents: state.container.contents.map((entry) => ({ ...entry })),
    };
    const history = cloneReactionHistory(state.container.reactionHistory);
    if (history) container.reactionHistory = history;
    else delete container.reactionHistory;
    return { kind: 'container', container };
  }
  if (def.circuit) {
    if (state.kind !== 'circuit') return { kind: 'circuit', circuit: createCircuitState() };
    const circuit = createCircuitState(state.circuit);
    const params = sanitizeCircuitParams(def.circuit, state.circuit.params);
    if (params) circuit.params = params;
    else delete circuit.params;
    return { kind: 'circuit', circuit };
  }
  if (state.kind === 'plain' && state.lit === true) return { kind: 'plain', lit: true };
  return { kind: 'plain' };
}

/** 清空场景并按快照还原物品；缺少定义的物品被跳过并在结果里计数。 */
export function restoreScene(scene: Scene, saved: SavedScene, defs: Readonly<Record<string, ItemDef>>): RestoreResult {
  scene.clear();
  let added = 0;
  let skipped = 0;
  for (const item of saved.items) {
    const def = defs[item.defId];
    if (!def) {
      skipped += 1;
      continue;
    }
    const init: ItemInit = {
      id: item.id,
      defId: item.defId,
      x: item.x,
      y: item.y,
      rotation: item.rotation,
      z: item.z,
      state: stateForDef(item.state, def),
    };
    try {
      scene.addItem(init);
      added += 1;
    } catch {
      skipped += 1;
    }
  }
  return { added, skipped };
}
