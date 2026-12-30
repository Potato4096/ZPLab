/**
 * 场景电路求解：把实验台上的电学元件与导线连接映射为节点网表，
 * 调用 MNA 求解器并导出各元件电压、电流、功率、亮度与电表读数。
 */

import type { Item, Scene, WireEnd } from '../core/scene';
import type { ItemDef } from '../data/items';
import { CircuitSolveError, solveMna, type MnaElement, type MnaSolution } from './mna';
import type { CircuitElementKind, CircuitSpec, TerminalId } from './types';

export interface CircuitBranchResult {
  itemId: string;
  kind: CircuitElementKind;
  /** 左端电位减右端电位（V）。 */
  voltageV: number;
  /** 从元件左端子流向右端子的电流（A）；电池为内部从负极到正极的放电电流。 */
  currentA: number;
  /** 元件吸收的电功率（W）；电池放电时为负（输出功率）。 */
  powerW: number;
  /** 小灯泡亮度 0–1（实际功率与额定功率之比，超过额定钳制为 1）。 */
  brightness?: number;
  /** 电流表读数（A，从“+”流入为正）或电压表读数（V，“+”端电位减“−”端电位）。 */
  meterReading?: number;
  /** 电表读数是否超过量程。 */
  overRange?: boolean;
}

export interface CircuitSolution {
  ok: boolean;
  /** 求解失败时的原因（如理想电压源短路冲突）。 */
  error?: string;
  nodeCount: number;
  nodeVoltages: number[];
  /** 各元件结果，按场景物品顺序排列；开关与导线不产生支路结果。 */
  branches: CircuitBranchResult[];
}

interface ActiveElement {
  item: Item;
  spec: CircuitSpec;
}

interface BranchSpec {
  itemId: string;
  kind: CircuitElementKind;
  nodeLeft: number;
  nodeRight: number;
  spec: CircuitSpec;
  /** 电阻类元件的阻值。 */
  resistanceOhm?: number;
  /** 电池在 MNA 输入数组中的索引。 */
  sourceIndex?: number;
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

/**
 * 求解当前场景中的电路。导线两端分别连接两个元件接线柱时把两端节点并接；
 * 闭合开关视为短路，断开开关视为开路；导线与开关本身不产生支路结果。
 */
export function solveSceneCircuit(scene: Scene, defs: Readonly<Record<string, ItemDef>>): CircuitSolution {
  const active: ActiveElement[] = [];
  for (const item of scene.listItems()) {
    const def = defs[item.defId];
    const spec = def?.circuit;
    if (spec) active.push({ item, spec });
  }

  const dsu = new DisjointSet();
  for (const entry of active) {
    if (entry.spec.kind === 'wire') continue;
    dsu.add(terminalKey(entry.item.id, 'left'));
    dsu.add(terminalKey(entry.item.id, 'right'));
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
  for (const entry of active) {
    if (entry.spec.kind !== 'wire') continue;
    const state = circuitOf(entry.item);
    if (!state) continue;
    const a = resolveWireEnd(state.left);
    const b = resolveWireEnd(state.right);
    if (a && b) dsu.union(a, b);
  }

  // 闭合开关：两端并接为同一节点
  for (const entry of active) {
    if (entry.spec.kind !== 'switch') continue;
    if (circuitOf(entry.item)?.closed === true) {
      dsu.union(terminalKey(entry.item.id, 'left'), terminalKey(entry.item.id, 'right'));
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
    const nodeLeft = nodeFor(terminalKey(item.id, 'left'));
    const nodeRight = nodeFor(terminalKey(item.id, 'right'));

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
      branchSpecs.push({ itemId: item.id, kind: spec.kind, nodeLeft, nodeRight, spec, sourceIndex });
      continue;
    }

    const resistanceOhm = spec.resistanceOhm;
    if (resistanceOhm === undefined || !Number.isFinite(resistanceOhm) || resistanceOhm <= 0) continue;
    mnaElements.push({ kind: 'resistor', a: nodeLeft, b: nodeRight, resistanceOhm });
    branchSpecs.push({ itemId: item.id, kind: spec.kind, nodeLeft, nodeRight, spec, resistanceOhm });
  }

  const nodeCount = nodeByRoot.size;
  let solution: MnaSolution;
  try {
    solution = solveMna(nodeCount, mnaElements);
  } catch (error) {
    if (error instanceof CircuitSolveError) {
      return { ok: false, error: error.message, nodeCount, nodeVoltages: [], branches: [] };
    }
    throw error;
  }

  const branches: CircuitBranchResult[] = branchSpecs.map((branch) => {
    const voltageV = solution.nodeVoltages[branch.nodeLeft] - solution.nodeVoltages[branch.nodeRight];
    const currentA =
      branch.kind === 'battery'
        ? (branch.sourceIndex !== undefined ? (solution.sourceCurrents[branch.sourceIndex] ?? 0) : 0)
        : voltageV / (branch.resistanceOhm ?? 1);
    const powerW = voltageV * currentA;
    const result: CircuitBranchResult = { itemId: branch.itemId, kind: branch.kind, voltageV, currentA, powerW };
    if (branch.kind === 'bulb') {
      const ratedPowerW = (branch.spec.ratedVoltageV ?? 0) * (branch.spec.ratedCurrentA ?? 0);
      const brightness = ratedPowerW > 0 ? Math.min(1, Math.max(0, powerW) / ratedPowerW) : 0;
      result.brightness = brightness;
    } else if (branch.kind === 'ammeter' || branch.kind === 'voltmeter') {
      const reading = branch.kind === 'ammeter' ? -currentA : -voltageV;
      result.meterReading = reading;
      result.overRange = branch.spec.range !== undefined && Math.abs(reading) > branch.spec.range + 1e-9;
    }
    return result;
  });

  return { ok: true, nodeCount, nodeVoltages: solution.nodeVoltages, branches };
}
