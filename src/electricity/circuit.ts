/**
 * 场景电路求解：把实验台上的电学元件与导线连接映射为节点网表，
 * 调用 MNA 求解器并导出各元件电压、电流、功率、亮度、转速与电表读数。
 * 每个物品的自定义参数（额定值、阻值、量程等）在求解前合并到元件规格中。
 */

import type { Item, Scene, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import { CircuitSolveError, solveMna, type MnaElement, type MnaSolution } from './mna';
import { applyCircuitParams, MIN_OPERATING_RESISTANCE_OHM } from './params';
import type { CircuitElementKind, CircuitSpec, TerminalId } from './types';

const DEFAULT_LED_RATED_CURRENT_A = 0.02;
const DEFAULT_LED_SATURATION_A = 2e-18;
const DEFAULT_LED_EMISSION = 1.9;
const DEFAULT_LED_SERIES_OHM = 8;

export interface CircuitBranchResult {
  itemId: string;
  kind: CircuitElementKind;
  /** 左端电位减右端电位（V）。 */
  voltageV: number;
  /** 从元件左端子流向右端子的电流（A）；电池为内部从负极到正极的放电电流，二极管为正向电流。 */
  currentA: number;
  /** 元件吸收的电功率（W）；电池放电时为负（输出功率）。 */
  powerW: number;
  /** 小灯泡或发光二极管亮度 0–1（实际功率/电流与额定值之比，超过额定钳制为 1）。 */
  brightness?: number;
  /** 电流表读数（A，从“+”流入为正）或电压表读数（V，“+”端电位减“−”端电位）。 */
  meterReading?: number;
  /** 电表读数是否超过量程。 */
  overRange?: boolean;
  /** 电动机输出的机械功率（W）：电功率减去线圈发热。 */
  mechanicalPowerW?: number;
  /** 电动机相对额定转速的比值（求解器输出的稳态模型，负值表示反转）。 */
  speed?: number;
}

export interface CircuitSolution {
  ok: boolean;
  /** 求解失败时的原因（如理想电压源短路冲突）。 */
  error?: string;
  nodeCount: number;
  nodeVoltages: number[];
  /** 各元件结果，按场景物品顺序排列；开关与导线不产生支路结果。 */
  branches: CircuitBranchResult[];
  /** 每根导线从左端流向右端的电流（A），供电流动画与读数使用；求解失败时为空对象。 */
  wireCurrents: Record<string, number>;
}

interface ActiveElement {
  item: Item;
  /** 已合并物品自定义参数的生效规格。 */
  spec: CircuitSpec;
}

interface BranchSpec {
  itemId: string;
  kind: CircuitElementKind;
  nodeLeft: number;
  nodeRight: number;
  /** 元件左右接线柱对应的网表顶点键，用于把支路电流分配到导线。 */
  leftKey: string;
  rightKey: string;
  spec: CircuitSpec;
  /** 电阻类元件的阻值。 */
  resistanceOhm?: number;
  /** 电池在 MNA 输入数组中的索引。 */
  sourceIndex?: number;
  /** 二极管在 MNA 输入数组中的索引。 */
  diodeIndex?: number;
}

class DisjointSet {
  private readonly parent = new Map<string, string>();
  private readonly rank = new Map<string, number>();

  add(key: string): void {
    if (!this.parent.has(key)) {
      this.parent.set(key, key);
      this.rank.set(key, 0);
    }
  }

  find(key: string): string {
    this.add(key);
    let root = key;
    while (this.parent.get(root) !== root) root = this.parent.get(root) as string;
    let cursor = key;
    while (this.parent.get(cursor) !== root) {
      const next = this.parent.get(cursor) as string;
      this.parent.set(cursor, root);
      cursor = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    let rootA = this.find(a);
    let rootB = this.find(b);
    if (rootA === rootB) return;
    const rankA = this.rank.get(rootA) ?? 0;
    const rankB = this.rank.get(rootB) ?? 0;
    if (rankA < rankB) {
      const swap = rootA;
      rootA = rootB;
      rootB = swap;
    }
    this.parent.set(rootB, rootA);
    if (rankA === rankB) this.rank.set(rootA, rankA + 1);
  }
}

function terminalKey(itemId: string, terminal: TerminalId): string {
  return `${itemId}:${terminal}`;
}

function circuitOf(item: Item) {
  return item.state.kind === 'circuit' ? item.state.circuit : null;
}

/** 提取元件支路电流：电池取电压源支路电流，二极管取牛顿解出的正向电流，其余按 U/R。 */
function branchCurrentOf(branch: BranchSpec, voltageV: number, solution: MnaSolution): number {
  if (branch.kind === 'battery') {
    return branch.sourceIndex !== undefined ? (solution.sourceCurrents[branch.sourceIndex] ?? 0) : 0;
  }
  if (branch.kind === 'led') {
    return branch.diodeIndex !== undefined ? (solution.diodeCurrents[branch.diodeIndex] ?? 0) : 0;
  }
  return voltageV / (branch.resistanceOhm ?? 1);
}

/**
 * 求解当前场景中的电路。导线两端分别连接两个元件接线柱时把两端节点并接；
 * 闭合开关视为短路，断开开关视为开路；导线与开关本身不产生支路结果。
 */
export function solveSceneCircuit(scene: Scene, defs: Readonly<Record<string, ItemDef>>): CircuitSolution {
  const active: ActiveElement[] = [];
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    const base = def?.circuit;
    if (!base) continue;
    active.push({ item, spec: applyCircuitParams(base, circuitOf(item)?.params) });
  }

  const dsu = new DisjointSet();
  const vertexKeys: string[] = [];
  for (const entry of active) {
    if (entry.spec.kind === 'wire') continue;
    for (const side of ['left', 'right'] as const) {
      const key = terminalKey(entry.item.id, side);
      dsu.add(key);
      vertexKeys.push(key);
    }
  }

  // 导线：两端都指向有效元件端子时并接两点；仅一端悬空的导线不导通
  const resolveWireEnd = (end: WireEnd | null | undefined): string | null => {
    if (!end) return null;
    const target = scene.getItem(end.itemId);
    if (!target) return null;
    const targetSpec = defs[target.defId]?.circuit;
    if (!targetSpec || targetSpec.kind === 'wire') return null;
    if (end.terminal !== 'left' && end.terminal !== 'right') return null;
    return terminalKey(target.id, end.terminal);
  };
  interface ConductorEdge {
    itemId: string;
    kind: 'wire' | 'switch';
    /** 导线左端 / 开关左端接线柱顶点。 */
    from: string;
    /** 导线右端 / 开关右端接线柱顶点。 */
    to: string;
  }
  const conductorEdges: ConductorEdge[] = [];
  for (const entry of active) {
    if (entry.spec.kind !== 'wire') continue;
    const state = circuitOf(entry.item);
    if (!state) continue;
    const a = resolveWireEnd(state.left);
    const b = resolveWireEnd(state.right);
    if (a && b) {
      dsu.union(a, b);
      conductorEdges.push({ itemId: entry.item.id, kind: 'wire', from: a, to: b });
    }
  }

  // 闭合开关：两端并接为同一节点，同时作为导体边参与电流分配
  for (const entry of active) {
    if (entry.spec.kind !== 'switch') continue;
    if (circuitOf(entry.item)?.closed === true) {
      const leftKey = terminalKey(entry.item.id, 'left');
      const rightKey = terminalKey(entry.item.id, 'right');
      dsu.union(leftKey, rightKey);
      conductorEdges.push({ itemId: entry.item.id, kind: 'switch', from: leftKey, to: rightKey });
    }
  }

  // 给合并后的节点根分配连续编号（按场景物品顺序稳定编号）
  const nodeByRoot = new Map<string, number>();
  const nodeFor = (key: string): number => {
    const root = dsu.find(key);
    const existing = nodeByRoot.get(root);
    if (existing !== undefined) return existing;
    const assigned = nodeByRoot.size;
    nodeByRoot.set(root, assigned);
    return assigned;
  };

  const mnaElements: MnaElement[] = [];
  const branchSpecs: BranchSpec[] = [];
  for (const entry of active) {
    const { item, spec } = entry;
    if (spec.kind === 'wire' || spec.kind === 'switch') continue;
    const leftKey = terminalKey(item.id, 'left');
    const rightKey = terminalKey(item.id, 'right');
    const nodeLeft = nodeFor(leftKey);
    const nodeRight = nodeFor(rightKey);

    if (spec.kind === 'battery') {
      if (spec.voltageV === undefined || !Number.isFinite(spec.voltageV)) continue;
      const internalResistanceOhm = Math.max(0, spec.resistanceOhm ?? 0);
      const sourceIndex = mnaElements.length;
      mnaElements.push({
        kind: 'voltage-source',
        positive: nodeRight,
        negative: nodeLeft,
        voltageV: spec.voltageV,
        internalResistanceOhm,
      });
      branchSpecs.push({
        itemId: item.id,
        kind: spec.kind,
        nodeLeft,
        nodeRight,
        leftKey,
        rightKey,
        spec,
        sourceIndex,
      });
      continue;
    }

    if (spec.kind === 'led') {
      const diodeIndex = mnaElements.length;
      mnaElements.push({
        kind: 'diode',
        anode: nodeLeft,
        cathode: nodeRight,
        saturationA: spec.saturationCurrentA ?? DEFAULT_LED_SATURATION_A,
        emissionCoefficient: spec.emissionCoefficient ?? DEFAULT_LED_EMISSION,
        seriesResistanceOhm: spec.seriesResistanceOhm ?? DEFAULT_LED_SERIES_OHM,
      });
      branchSpecs.push({
        itemId: item.id,
        kind: spec.kind,
        nodeLeft,
        nodeRight,
        leftKey,
        rightKey,
        spec,
        diodeIndex,
      });
      continue;
    }

    let resistanceOhm = spec.resistanceOhm;
    if (spec.kind === 'rheostat' || spec.kind === 'resistance-box') {
      // 可调电阻允许调到 0 Ω：求解时用极小工作阻值代替，避免 0 Ω 电阻
      const raw = spec.resistanceOhm;
      resistanceOhm =
        raw !== undefined && Number.isFinite(raw) && raw > 0
          ? raw
          : MIN_OPERATING_RESISTANCE_OHM;
    }
    if (resistanceOhm === undefined || !Number.isFinite(resistanceOhm) || resistanceOhm <= 0) continue;
    mnaElements.push({ kind: 'resistor', a: nodeLeft, b: nodeRight, resistanceOhm });
    branchSpecs.push({
      itemId: item.id,
      kind: spec.kind,
      nodeLeft,
      nodeRight,
      leftKey,
      rightKey,
      spec,
      resistanceOhm,
    });
  }

  const nodeCount = nodeByRoot.size;
  let solution: MnaSolution;
  try {
    solution = solveMna(nodeCount, mnaElements);
  } catch (error) {
    if (error instanceof CircuitSolveError) {
      return { ok: false, error: error.message, nodeCount, nodeVoltages: [], branches: [], wireCurrents: {} };
    }
    throw error;
  }

  const branches: CircuitBranchResult[] = branchSpecs.map((branch) => {
    const voltageV = solution.nodeVoltages[branch.nodeLeft] - solution.nodeVoltages[branch.nodeRight];
    const currentA = branchCurrentOf(branch, voltageV, solution);
    const powerW = voltageV * currentA;
    const result: CircuitBranchResult = { itemId: branch.itemId, kind: branch.kind, voltageV, currentA, powerW };
    if (branch.kind === 'bulb') {
      const ratedPowerW = (branch.spec.ratedVoltageV ?? 0) * (branch.spec.ratedCurrentA ?? 0);
      const brightness = ratedPowerW > 0 ? Math.min(1, Math.max(0, powerW) / ratedPowerW) : 0;
      result.brightness = brightness;
    } else if (branch.kind === 'led') {
      const ratedCurrentA = branch.spec.ratedCurrentA ?? DEFAULT_LED_RATED_CURRENT_A;
      result.brightness =
        ratedCurrentA > 0 ? Math.min(1, Math.max(0, currentA) / ratedCurrentA) : 0;
    } else if (branch.kind === 'motor') {
      const coilResistanceOhm = Math.max(0, branch.spec.coilResistanceOhm ?? 0);
      result.mechanicalPowerW = Math.max(0, powerW - currentA * currentA * coilResistanceOhm);
      const ratedVoltageV = branch.spec.ratedVoltageV ?? 0;
      const ratedCurrentA = branch.spec.ratedCurrentA ?? 0;
      const ratedBackEmf = ratedVoltageV - ratedCurrentA * coilResistanceOhm;
      const backEmf = voltageV - currentA * coilResistanceOhm;
      result.speed = ratedBackEmf > 1e-9 ? backEmf / ratedBackEmf : 0;
    } else if (branch.kind === 'ammeter' || branch.kind === 'voltmeter') {
      const reading = branch.kind === 'ammeter' ? -currentA : -voltageV;
      result.meterReading = reading;
      result.overRange = branch.spec.range !== undefined && Math.abs(reading) > branch.spec.range + 1e-9;
    }
    return result;
  });

  const wireCurrents = assignWireCurrents(vertexKeys, conductorEdges, branchSpecs, solution);
  return { ok: true, nodeCount, nodeVoltages: solution.nodeVoltages, branches, wireCurrents };
}

/**
 * 把支路电流分配到导线：
 * 以导线与闭合开关为边在接线柱顶点上建生成森林；非树边（并联冗余导线）电流记 0，
 * 树边电流由子树注入电流之和确定，再按导线左→右方向给出正负号。
 */
function assignWireCurrents(
  vertexKeys: readonly string[],
  edges: readonly { itemId: string; kind: 'wire' | 'switch'; from: string; to: string }[],
  branches: readonly BranchSpec[],
  solution: MnaSolution,
): Record<string, number> {
  const injection = new Map<string, number>();
  const addInjection = (key: string, value: number): void => {
    injection.set(key, (injection.get(key) ?? 0) + value);
  };
  for (const branch of branches) {
    const voltageV = solution.nodeVoltages[branch.nodeLeft] - solution.nodeVoltages[branch.nodeRight];
    const currentA = branchCurrentOf(branch, voltageV, solution);
    // 支路约定电流从元件左端流向右端：对左端是流出（注入为负），对右端是流入（注入为正）
    addInjection(branch.leftKey, -currentA);
    addInjection(branch.rightKey, currentA);
  }

  interface AdjEntry {
    to: string;
    edgeIndex: number;
  }
  const adjacency = new Map<string, AdjEntry[]>();
  for (const key of vertexKeys) adjacency.set(key, []);
  edges.forEach((edge, edgeIndex) => {
    if (edge.from === edge.to) return;
    adjacency.get(edge.from)?.push({ to: edge.to, edgeIndex });
    adjacency.get(edge.to)?.push({ to: edge.from, edgeIndex });
  });

  const visited = new Set<string>();
  const parent = new Map<string, string | null>();
  const order: string[] = [];
  const treeEdge = new Map<number, { parent: string; child: string }>();
  for (const root of vertexKeys) {
    if (visited.has(root)) continue;
    visited.add(root);
    parent.set(root, null);
    const queue: string[] = [root];
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head];
      if (current === undefined) continue;
      order.push(current);
      for (const entry of adjacency.get(current) ?? []) {
        if (visited.has(entry.to)) continue;
        visited.add(entry.to);
        parent.set(entry.to, current);
        treeEdge.set(entry.edgeIndex, { parent: current, child: entry.to });
        queue.push(entry.to);
      }
    }
  }

  const subtreeInjection = new Map<string, number>();
  for (const key of order) subtreeInjection.set(key, injection.get(key) ?? 0);
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const node = order[i];
    if (node === undefined) continue;
    const p = parent.get(node);
    if (p !== null && p !== undefined) {
      subtreeInjection.set(p, (subtreeInjection.get(p) ?? 0) + (subtreeInjection.get(node) ?? 0));
    }
  }

  const currents: Record<string, number> = {};
  edges.forEach((edge, edgeIndex) => {
    if (edge.kind !== 'wire') return;
    let value = 0;
    const tree = treeEdge.get(edgeIndex);
    if (tree) {
      // 从父节点流向子节点的电流等于子树总注入的相反数
      const parentToChild = -(subtreeInjection.get(tree.child) ?? 0);
      if (tree.parent === edge.from && tree.child === edge.to) value = parentToChild;
      else if (tree.parent === edge.to && tree.child === edge.from) value = -parentToChild;
    }
    currents[edge.itemId] = Math.abs(value) < 1e-12 ? 0 : value;
  });
  return currents;
}
