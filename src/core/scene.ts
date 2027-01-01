/** 场景数据模型：实验台上所有物品的集合与选中状态，不依赖 DOM。 */

import { EventBus } from './events';
import type { Vec2 } from './math';
import type { CircuitParams } from '../electricity/types';

export type Phase = 'solid' | 'liquid' | 'gas';

export interface ContentEntry {
  substanceId: string;
  moles: number;
  phase: Phase;
}

/** 反应记录中的一项物质与配平系数。 */
export interface ReactionTermRecord {
  substanceId: string;
  coefficient: number;
}

/**
 * 容器内已发生过的反应（供教学面板展示方程式与 Q / K 推导）。
 * 只记录已观察到的配平反应与累计正向反应进度，属于随存档保留的静态历史。
 */
export interface ContainerReactionRecord {
  reactants: ReactionTermRecord[];
  products: ReactionTermRecord[];
  /** 298.15 K 标准吉布斯自由能变 ΔrG°（kJ/mol）。 */
  deltaGKJPerMol: number;
  /** 298.15 K 标准焓变 ΔrH°（kJ/mol，放热为负）。 */
  deltaHKJPerMol: number;
  /** 累计反应进度（mol，正向为正）。 */
  extentMol: number;
}

export interface ContainerState {
  /** 最大容量（mL）。 */
  capacityMl: number;
  /** 容器内容积（m³ 的千分之一，即 mL），用于气体压强计算。 */
  volumeMl: number;
  contents: ContentEntry[];
  tempK: number;
  sealed: boolean;
  /** 该容器内已发生的反应历史；没有反应时缺省。 */
  reactionHistory?: ContainerReactionRecord[];
}

/** 导线端点所接的元件接线柱。 */
export interface WireEnd {
  itemId: string;
  terminal: 'left' | 'right';
}


/** 电路元件状态：开关开合、自定义参数、求解器写回的动态读数与导线两端连接。 */
export interface CircuitState {
  /** 开关是否闭合（仅开关使用）。 */
  closed?: boolean;
  /** 用户自定义的元件参数（额定值、阻值、量程等）；缺省回退到物品定义规格。 */
  params?: CircuitParams;
  /** 用电器亮度 0–1（求解器写入）。 */
  brightness?: number;
  /** 电表读数，单位 A 或 V（求解器写入）。 */
  reading?: number;
  /** 电表读数是否超过量程（求解器写入）。 */
  overRange?: boolean;
  /** 元件两端电压（左端电位减右端电位，求解器写入，V）。 */
  voltageV?: number;
  /** 从左端流向右端的电流（求解器写入，A）；电池为放电电流。 */
  currentA?: number;
  /** 元件吸收的电功率（求解器写入，W）；电池放电时为负。 */
  powerW?: number;
  /** 电动机输出的机械功率（求解器写入，W）。 */
  mechanicalPowerW?: number;
  /** 电动机相对额定转速的比值（求解器写入，负值表示反转）。 */
  speed?: number;
  /** 导线当前长度（cm，两端点间距）；缺省按物品定义接线柱间距。 */
  lengthCm?: number;
  /** 导线左端连接的元件接线柱；缺省或 null 表示悬空。 */
  left?: WireEnd | null;
  /** 导线右端连接的元件接线柱；缺省或 null 表示悬空。 */
  right?: WireEnd | null;
  /** 导线中间弯折点（世界坐标 cm，按左端到右端顺序）；缺省或空数组表示直线。 */
  waypoints?: Vec2[];
}

export type ItemState =
  | { kind: 'plain'; /** 酒精灯等可点燃道具的点燃状态；未点燃时不带该字段。 */ lit?: boolean }
  | { kind: 'container'; container: ContainerState }
  | { kind: 'circuit'; circuit: CircuitState };

export function createCircuitState(init: CircuitState = {}): CircuitState {
  const state: CircuitState = { ...init };
  if (init.params) state.params = { ...init.params };
  if (init.left) state.left = { ...init.left };
  if (init.right) state.right = { ...init.right };
  if (init.waypoints) state.waypoints = init.waypoints.map((point) => ({ x: point.x, y: point.y }));
  return state;
}

export interface Item {
  id: string;
  defId: string;
  /** 世界坐标（cm），(0, 0) 为实验台中心。 */
  x: number;
  y: number;
  /** 旋转弧度。 */
  rotation: number;
  /** 绘制层级，越大越靠上。 */
  z: number;
  state: ItemState;
}

export interface ItemInit {
  id?: string;
  defId: string;
  x: number;
  y: number;
  rotation?: number;
  z?: number;
  state?: ItemState;
}

export type SceneEvents = {
  'item:add': { item: Item };
  'item:remove': { item: Item };
  'item:move': { item: Item; from: Vec2; to: Vec2 };
  'item:change': { item: Item; reason: string };
  'selection:change': { selectedIds: string[] };
  'scene:clear': undefined;
};

export const DEFAULT_CONTAINER_TEMP_K = 298.15;

export function createContainerState(init: Partial<ContainerState> = {}): ContainerState {
  const container: ContainerState = {
    capacityMl: init.capacityMl ?? 250,
    volumeMl: init.volumeMl ?? init.capacityMl ?? 250,
    contents: init.contents ? init.contents.map((entry) => ({ ...entry })) : [],
    tempK: init.tempK ?? DEFAULT_CONTAINER_TEMP_K,
    sealed: init.sealed ?? false,
  };
  const history = cloneReactionHistory(init.reactionHistory);
  if (history) container.reactionHistory = history;
  return container;
}

export class Scene {
  readonly events = new EventBus<SceneEvents>();

  private readonly items = new Map<string, Item>();
  private readonly selected = new Set<string>();
  private idCounter = 0;

  /** 生成场景内唯一的物品 id。 */
  nextId(prefix = 'item'): string {
    let id: string;
    do {
      this.idCounter += 1;
      id = `${prefix}-${this.idCounter}`;
    } while (this.items.has(id));
    return id;
  }

  addItem(init: ItemInit): Item {
    const id = init.id ?? this.nextId();
    if (this.items.has(id)) throw new Error(`物品 id 重复：${id}`);
    const item: Item = {
      id,
      defId: init.defId,
      x: init.x,
      y: init.y,
      rotation: init.rotation ?? 0,
      z: init.z ?? 0,
      state: init.state ? cloneItemState(init.state) : { kind: 'plain' },
    };
    this.items.set(id, item);
    this.events.emit('item:add', { item });
    return item;
  }

  removeItem(id: string): boolean {
    const item = this.items.get(id);
    if (!item) return false;
    this.items.delete(id);
    if (this.selected.delete(id)) {
      this.events.emit('selection:change', { selectedIds: this.getSelectedIds() });
    }
    this.events.emit('item:remove', { item });
    return true;
  }

  getItem(id: string): Item | undefined {
    return this.items.get(id);
  }

  hasItem(id: string): boolean {
    return this.items.has(id);
  }

  /** 按绘制层级升序返回全部物品。 */
  listItems(): Item[] {
    return [...this.items.values()].sort((a, b) => a.z - b.z);
  }

  get size(): number {
    return this.items.size;
  }

  /** 移动物品到世界坐标，位置未变化时返回 false 且不发事件。 */
  moveItem(id: string, x: number, y: number): boolean {
    const item = this.items.get(id);
    if (!item) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (item.x === x && item.y === y) return false;
    const from: Vec2 = { x: item.x, y: item.y };
    item.x = x;
    item.y = y;
    this.events.emit('item:move', { item, from, to: { x, y } });
    return true;
  }

  /** 物品内部状态被直接修改后调用，通知订阅者刷新。 */
  notifyItemChanged(id: string, reason = 'state'): void {
    const item = this.items.get(id);
    if (!item) return;
    this.events.emit('item:change', { item, reason });
  }

  setSelection(ids: readonly string[]): void {
    const next = new Set(ids.filter((id) => this.items.has(id)));
    if (sameSet(this.selected, next)) return;
    this.selected.clear();
    for (const id of next) this.selected.add(id);
    this.events.emit('selection:change', { selectedIds: this.getSelectedIds() });
  }

  getSelectedIds(): string[] {
    return [...this.selected];
  }

  getSelectedItems(): Item[] {
    return [...this.selected]
      .map((id) => this.items.get(id))
      .filter((item): item is Item => item !== undefined);
  }

  isSelected(id: string): boolean {
    return this.selected.has(id);
  }

  clear(): void {
    this.items.clear();
    this.selected.clear();
    this.events.emit('selection:change', { selectedIds: [] });
    this.events.emit('scene:clear', undefined);
  }
}

export function cloneReactionHistory(
  history: readonly ContainerReactionRecord[] | undefined,
): ContainerReactionRecord[] | undefined {
  if (!history || history.length === 0) return undefined;
  return history.map((record) => ({
    ...record,
    reactants: record.reactants.map((term) => ({ ...term })),
    products: record.products.map((term) => ({ ...term })),
  }));
}

/** 深拷贝物品状态，避免场景内外共享可变引用（命令快照与撤销重做同样使用）。 */
export function cloneItemState(state: ItemState): ItemState {
  if (state.kind === 'container') {
    const container: ContainerState = {
      ...state.container,
      contents: state.container.contents.map((entry) => ({ ...entry })),
    };
    const history = cloneReactionHistory(state.container.reactionHistory);
    if (history) container.reactionHistory = history;
    else delete container.reactionHistory;
    return { kind: 'container', container };
  }
  if (state.kind === 'circuit') {
    const circuit: CircuitState = { ...state.circuit };
    if (state.circuit.params) circuit.params = { ...state.circuit.params };
    if (state.circuit.left) circuit.left = { ...state.circuit.left };
    if (state.circuit.right) circuit.right = { ...state.circuit.right };
    if (state.circuit.waypoints) {
      circuit.waypoints = state.circuit.waypoints.map((point) => ({ x: point.x, y: point.y }));
    }
    return { kind: 'circuit', circuit };
  }
  if (state.kind === 'plain' && state.lit === true) return { kind: 'plain', lit: true };
  return { kind: 'plain' };
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}
