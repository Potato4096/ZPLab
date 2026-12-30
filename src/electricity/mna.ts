/**
 * MNA（改进节点法）线性电路求解器：纯计算、无 DOM。
 *
 * 约定：
 * - 节点编号从 0 开始；每个连通分量取编号最小的节点为参考地（0 V），孤立节点同样为 0 V。
 * - 电压源电流以“从正极流出、经外电路回到负极”为正，即电源放电时为正、充电时为负。
 * - 带内阻的电压源展开为理想电压源串联内阻，中间引入内部节点；解中只返回原始节点电压。
 */

export interface ResistorElement {
  kind: 'resistor';
  a: number;
  b: number;
  resistanceOhm: number;
}

export interface VoltageSourceElement {
  kind: 'voltage-source';
  positive: number;
  negative: number;
  voltageV: number;
  /** 内阻（Ω），缺省 0 表示理想电压源。 */
  internalResistanceOhm?: number;
}

export type MnaElement = ResistorElement | VoltageSourceElement;

export interface MnaSolution {
  /** 原始节点的电位（V），参考节点为 0。 */
  nodeVoltages: number[];
  /** 与输入 elements 等长：电压源位置为支路电流（A，放电为正），其余位置为 0。 */
  sourceCurrents: number[];
  /** 展开内阻后参与求解的总节点数（含内部节点）。 */
  totalNodes: number;
  /** 每个连通分量的参考地节点编号。 */
  referenceNodes: number[];
}

export class CircuitSolveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CircuitSolveError';
  }
}

interface ResistorStamp {
  kind: 'resistor';
  a: number;
  b: number;
  resistanceOhm: number;
}

interface SourceStamp {
  kind: 'source';
  positive: number;
  negative: number;
  voltageV: number;
  /** 在输入 elements 中的索引，用于回填 sourceCurrents。 */
  inputIndex: number;
}

type Stamp = ResistorStamp | SourceStamp;

function assertNode(node: number, nodeCount: number): void {
  if (!Number.isInteger(node) || node < 0 || node >= nodeCount) {
    throw new RangeError(`元件节点编号越界：${node}（节点数 ${nodeCount}）`);
  }
}

/** 求解以 0 号节点为参考地的线性电路，返回各节点电位与电压源电流。 */
export function solveMna(nodeCount: number, elements: readonly MnaElement[]): MnaSolution {
  if (!Number.isInteger(nodeCount) || nodeCount < 0) {
    throw new RangeError('节点数必须是非负整数');
  }

  // 1. 展开元件；带内阻电压源拆成“内阻 + 理想电压源”
  let totalNodes = nodeCount;
  const stamps: Stamp[] = [];
  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    if (element.kind === 'resistor') {
      assertNode(element.a, nodeCount);
      assertNode(element.b, nodeCount);
      if (!Number.isFinite(element.resistanceOhm) || element.resistanceOhm <= 0) {
        throw new RangeError('电阻阻值必须为有限正数');
      }
      if (element.a !== element.b) {
        stamps.push({ kind: 'resistor', a: element.a, b: element.b, resistanceOhm: element.resistanceOhm });
      }
      continue;
    }
    if (element.kind === 'voltage-source') {
      assertNode(element.positive, nodeCount);
      assertNode(element.negative, nodeCount);
      if (!Number.isFinite(element.voltageV)) throw new RangeError('电压源电动势必须为有限数');
      const internal = element.internalResistanceOhm ?? 0;
      if (!Number.isFinite(internal) || internal < 0) {
        throw new RangeError('电压源内阻必须为有限非负数');
      }
      let positive = element.positive;
      if (internal > 0) {
        // 正极端子 — 内阻 — 内部节点 — 理想电压源 — 负极端子
        const inner = totalNodes;
        totalNodes += 1;
        stamps.push({ kind: 'resistor', a: element.positive, b: inner, resistanceOhm: internal });
        positive = inner;
      }
      stamps.push({ kind: 'source', positive, negative: element.negative, voltageV: element.voltageV, inputIndex: index });
      continue;
    }
    throw new RangeError('未知的电路元件类型');
  }

  // 2. 连通分量：并查集合并每条支路两端，根取分量内最小编号（作为参考地）
  const parent = Array.from({ length: totalNodes }, (_, i) => i);
  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root] as number;
    let cursor = x;
    while (parent[cursor] !== root) {
      const next = parent[cursor] as number;
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return;
    if (rootA < rootB) parent[rootB] = rootA;
    else parent[rootA] = rootB;
  };
  for (const stamp of stamps) {
    if (stamp.kind === 'resistor') union(stamp.a, stamp.b);
    else union(stamp.positive, stamp.negative);
  }
  const isReference = new Array<boolean>(totalNodes).fill(false);
  const referenceNodes: number[] = [];
  for (let node = 0; node < totalNodes; node += 1) {
    if (find(node) === node) {
      isReference[node] = true;
      referenceNodes.push(node);
    }
  }

  // 3. 未知量：非参考节点电压 + 每个电压源的支路电流
  const voltageIndex = new Array<number>(totalNodes).fill(-1);
  let voltageUnknowns = 0;
  for (let node = 0; node < totalNodes; node += 1) {
    if (!isReference[node]) {
      voltageIndex[node] = voltageUnknowns;
      voltageUnknowns += 1;
    }
  }
  const sources = stamps.filter((stamp): stamp is SourceStamp => stamp.kind === 'source');
  const size = voltageUnknowns + sources.length;
  const nodeVoltages = new Array<number>(nodeCount).fill(0);
  const sourceCurrents = new Array<number>(elements.length).fill(0);
  if (size === 0) return { nodeVoltages, sourceCurrents, totalNodes, referenceNodes };

  // 4. 组装增广矩阵：前 voltageUnknowns 行为节点 KCL，随后为电压源约束 V+ − V− = E
  const matrix: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const rhs = new Array<number>(size).fill(0);

  for (const stamp of stamps) {
    if (stamp.kind !== 'resistor') continue;
    const conductance = 1 / stamp.resistanceOhm;
    const rowA = voltageIndex[stamp.a] ?? -1;
    const rowB = voltageIndex[stamp.b] ?? -1;
    if (rowA >= 0) matrix[rowA][rowA] += conductance;
    if (rowB >= 0) matrix[rowB][rowB] += conductance;
    if (rowA >= 0 && rowB >= 0) {
      matrix[rowA][rowB] -= conductance;
      matrix[rowB][rowA] -= conductance;
    }
  }
  sources.forEach((source, index) => {
    const column = voltageUnknowns + index;
    const rowPositive = voltageIndex[source.positive] ?? -1;
    const rowNegative = voltageIndex[source.negative] ?? -1;
    // KCL：支路电流从正极流向外部电路（注入正极节点），在“流出之和 = 0”中系数为 −1；
    // 从负极流入电源，系数为 +1。
    if (rowPositive >= 0) matrix[rowPositive][column] -= 1;
    if (rowNegative >= 0) matrix[rowNegative][column] += 1;
    // 约束行：V_pos − V_neg = E
    if (rowPositive >= 0) matrix[column][rowPositive] += 1;
    if (rowNegative >= 0) matrix[column][rowNegative] -= 1;
    rhs[column] = source.voltageV;
  });

  // 5. 高斯-约当消元（部分主元）
  let maxAbs = 0;
  for (const row of matrix) {
    for (const value of row) {
      const magnitude = Math.abs(value);
      if (magnitude > maxAbs) maxAbs = magnitude;
    }
  }
  const pivotEps = 1e-11 * Math.max(1, maxAbs);
  for (let column = 0; column < size; column += 1) {
    let pivotRow = column;
    let pivotAbs = Math.abs(matrix[column][column]);
    for (let row = column + 1; row < size; row += 1) {
      const magnitude = Math.abs(matrix[row][column]);
      if (magnitude > pivotAbs) {
        pivotAbs = magnitude;
        pivotRow = row;
      }
    }
    if (pivotAbs < pivotEps) {
      throw new CircuitSolveError('电路方程无唯一解：可能存在理想电压源短路或并联冲突');
    }
    if (pivotRow !== column) {
      const swapRow = matrix[column];
      matrix[column] = matrix[pivotRow];
      matrix[pivotRow] = swapRow;
      const swapRhs = rhs[column];
      rhs[column] = rhs[pivotRow];
      rhs[pivotRow] = swapRhs;
    }
    const pivotRowData = matrix[column];
    const pivot = pivotRowData[column];
    for (let c = column; c < size; c += 1) pivotRowData[c] /= pivot;
    rhs[column] /= pivot;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = matrix[row][column];
      if (factor === 0) continue;
      const rowData = matrix[row];
      for (let c = column; c < size; c += 1) rowData[c] -= factor * pivotRowData[c];
      rhs[row] -= factor * rhs[column];
    }
  }

  // 6. 回填结果
  for (let node = 0; node < nodeCount; node += 1) {
    const index = voltageIndex[node] ?? -1;
    if (index >= 0) nodeVoltages[node] = rhs[index];
  }
  sources.forEach((source, index) => {
    sourceCurrents[source.inputIndex] = rhs[voltageUnknowns + index];
  });
  return { nodeVoltages, sourceCurrents, totalNodes, referenceNodes };
}
