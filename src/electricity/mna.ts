/**
 * MNA（改进节点法）电路求解器：纯计算、无 DOM。
 *
 * 约定：
 * - 节点编号从 0 开始；每个连通分量取编号最小的节点为参考地（0 V），孤立节点同样为 0 V。
 * - 电压源电流以“从正极流出、经外电路回到负极”为正，即电源放电时为正、充电时为负。
 * - 带内阻的电压源展开为理想电压源串联内阻，中间引入内部节点；解中只返回原始节点电压。
 * - 二极管采用肖克利方程（可带串联电阻），线性电路直接求解，含二极管时用带结电压限幅的牛顿迭代求解。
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

export interface DiodeElement {
  kind: 'diode';
  /** 阳极（正极）。 */
  anode: number;
  /** 阴极（负极）。 */
  cathode: number;
  /** 反向饱和电流（A）。 */
  saturationA: number;
  /** 发射系数（理想因子）。 */
  emissionCoefficient: number;
  /** 串联电阻（Ω），缺省 0。 */
  seriesResistanceOhm?: number;
}

export type MnaElement = ResistorElement | VoltageSourceElement | DiodeElement;

export interface MnaSolution {
  /** 原始节点的电位（V），参考节点为 0。 */
  nodeVoltages: number[];
  /** 与输入 elements 等长：电压源位置为支路电流（A，放电为正），其余位置为 0。 */
  sourceCurrents: number[];
  /** 与输入 elements 等长：二极管位置为阳极→阴极电流（A），其余位置为 0。 */
  diodeCurrents: number[];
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

/** 300 K 时的热电压（V），与二极管模型共用。 */
export const THERMAL_VOLTAGE_300K = 8.617333262e-5 * 300;
/** 二极管结上并联的微小电导（S），保证反向截止时节点矩阵非奇异。 */
export const DIODE_GMIN_SIEMENS = 1e-8;
const DIODE_MAX_EXP_ARG = 40;
const NEWTON_MAX_ITERATIONS = 200;

/** 给定结电压时的二极管电流（A），正向指数过陡时改用线性外推避免溢出。 */
export function diodeJunctionCurrent(voltageV: number, saturationA: number, emissionCoefficient: number): number {
  const nVt = emissionCoefficient * THERMAL_VOLTAGE_300K;
  const arg = voltageV / nVt;
  if (arg > DIODE_MAX_EXP_ARG) {
    const expMax = Math.exp(DIODE_MAX_EXP_ARG);
    return saturationA * (expMax * (1 + arg - DIODE_MAX_EXP_ARG) - 1);
  }
  return saturationA * (Math.exp(arg) - 1);
}

/** 二极管通过给定正向电流时的端电压（V）：结电压 + 串联电阻压降；非正电流返回 0。 */
export function diodeForwardVoltage(
  currentA: number,
  saturationA: number,
  emissionCoefficient: number,
  seriesResistanceOhm = 0,
): number {
  if (!(currentA > 0)) return 0;
  const nVt = emissionCoefficient * THERMAL_VOLTAGE_300K;
  const junctionV = nVt * Math.log(currentA / saturationA + 1);
  return junctionV + currentA * seriesResistanceOhm;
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

interface DiodeStamp {
  kind: 'diode';
  /** 结的阳极节点（经串联电阻后的内部节点或原始阳极）。 */
  anode: number;
  cathode: number;
  saturationA: number;
  emissionCoefficient: number;
  /** 在输入 elements 中的索引，用于回填 diodeCurrents。 */
  inputIndex: number;
}

type Stamp = ResistorStamp | SourceStamp;

function assertNode(node: number, nodeCount: number): void {
  if (!Number.isInteger(node) || node < 0 || node >= nodeCount) {
    throw new RangeError(`元件节点编号越界：${node}（节点数 ${nodeCount}）`);
  }
}

function assertPositive(value: number, message: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(message);
}

function assertNonNegative(value: number, message: string): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(message);
}

/** 结电压限幅（pnjlim）：限制每次牛顿迭代的结电压变化，避免指数过冲。 */
function limitJunctionVoltage(vnew: number, vold: number, nVt: number, saturationA: number): number {
  const vcrit = nVt * Math.log(nVt / (Math.SQRT2 * saturationA));
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * nVt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / nVt;
      if (arg > 0) return vold + nVt * Math.log(arg);
      return vcrit;
    }
    return nVt * Math.log(Math.max(vnew / nVt, 1e-12));
  }
  return vnew;
}

/** 高斯-约当消元（部分主元）原地求解线性方程组，奇异时抛出 CircuitSolveError。 */
function solveLinearSystem(matrix: number[][], rhs: number[], size: number): void {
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
    let pivotAbs = Math.abs(matrix[column]?.[column] ?? 0);
    for (let row = column + 1; row < size; row += 1) {
      const magnitude = Math.abs(matrix[row]?.[column] ?? 0);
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
      matrix[column] = matrix[pivotRow] as number[];
      matrix[pivotRow] = swapRow as number[];
      const swapRhs = rhs[column];
      rhs[column] = rhs[pivotRow] as number;
      rhs[pivotRow] = swapRhs as number;
    }
    const pivotRowData = matrix[column] as number[];
    const pivot = pivotRowData[column] as number;
    for (let c = column; c < size; c += 1) pivotRowData[c] = (pivotRowData[c] as number) / pivot;
    rhs[column] = (rhs[column] as number) / pivot;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const rowData = matrix[row] as number[];
      const factor = rowData[column] as number;
      if (factor === 0) continue;
      for (let c = column; c < size; c += 1) {
        rowData[c] = (rowData[c] as number) - factor * (pivotRowData[c] as number);
      }
      rhs[row] = (rhs[row] as number) - factor * (rhs[column] as number);
    }
  }
}

/** 求解以 0 号节点为参考地的电路（线性或含二极管），返回各节点电位、电源电流与二极管电流。 */
export function solveMna(nodeCount: number, elements: readonly MnaElement[]): MnaSolution {
  if (!Number.isInteger(nodeCount) || nodeCount < 0) {
    throw new RangeError('节点数必须是非负整数');
  }

  // 1. 展开元件；带内阻电压源拆成“内阻 + 理想电压源”，二极管串联电阻引入内部节点
  let totalNodes = nodeCount;
  const stamps: Stamp[] = [];
  const diodes: DiodeStamp[] = [];
  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    if (!element) continue;
    if (element.kind === 'resistor') {
      assertNode(element.a, nodeCount);
      assertNode(element.b, nodeCount);
      assertPositive(element.resistanceOhm, '电阻阻值必须为有限正数');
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
    if (element.kind === 'diode') {
      assertNode(element.anode, nodeCount);
      assertNode(element.cathode, nodeCount);
      assertPositive(element.saturationA, '二极管饱和电流必须为有限正数');
      assertPositive(element.emissionCoefficient, '二极管发射系数必须为有限正数');
      const series = element.seriesResistanceOhm ?? 0;
      assertNonNegative(series, '二极管串联电阻必须为有限非负数');
      let junctionAnode = element.anode;
      if (series > 0) {
        // 阳极 — 串联电阻 — 内部节点 — 二极管结 — 阴极
        const inner = totalNodes;
        totalNodes += 1;
        stamps.push({ kind: 'resistor', a: element.anode, b: inner, resistanceOhm: series });
        junctionAnode = inner;
      }
      diodes.push({
        kind: 'diode',
        anode: junctionAnode,
        cathode: element.cathode,
        saturationA: element.saturationA,
        emissionCoefficient: element.emissionCoefficient,
        inputIndex: index,
      });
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
  for (const diode of diodes) union(diode.anode, diode.cathode);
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

  const buildAndSolve = (
    junctionVoltages: readonly number[] | null,
  ): { fullVoltages: number[]; sourceCurrents: number[] } => {
    const sourceCurrents = new Array<number>(elements.length).fill(0);
    const fullVoltages = new Array<number>(totalNodes).fill(0);
    if (size === 0) return { fullVoltages, sourceCurrents };

    const matrix: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const rhs = new Array<number>(size).fill(0);

    for (const stamp of stamps) {
      if (stamp.kind !== 'resistor') continue;
      const conductance = 1 / stamp.resistanceOhm;
      const rowA = voltageIndex[stamp.a] ?? -1;
      const rowB = voltageIndex[stamp.b] ?? -1;
      if (rowA >= 0) matrix[rowA]![rowA] += conductance;
      if (rowB >= 0) matrix[rowB]![rowB] += conductance;
      if (rowA >= 0 && rowB >= 0) {
        matrix[rowA]![rowB] -= conductance;
        matrix[rowB]![rowA] -= conductance;
      }
    }
    sources.forEach((source, index) => {
      const column = voltageUnknowns + index;
      const rowPositive = voltageIndex[source.positive] ?? -1;
      const rowNegative = voltageIndex[source.negative] ?? -1;
      // KCL：支路电流从正极流向外部电路（注入正极节点），在“流出之和 = 0”中系数为 −1；
      // 从负极流入电源，系数为 +1。
      if (rowPositive >= 0) matrix[rowPositive]![column] -= 1;
      if (rowNegative >= 0) matrix[rowNegative]![column] += 1;
      // 约束行：V_pos − V_neg = E
      if (rowPositive >= 0) matrix[column]![rowPositive] += 1;
      if (rowNegative >= 0) matrix[column]![rowNegative] -= 1;
      rhs[column] = source.voltageV;
    });

    // 二极管在当前结电压处线性化：I ≈ G·V + Ieq
    if (junctionVoltages) {
      diodes.forEach((diode, index) => {
        if (diode.anode === diode.cathode) return;
        const v = junctionVoltages[index] ?? 0;
        const nVt = diode.emissionCoefficient * THERMAL_VOLTAGE_300K;
        const arg = v / nVt;
        let expVal: number;
        if (arg > DIODE_MAX_EXP_ARG) {
          expVal = Math.exp(DIODE_MAX_EXP_ARG) * (1 + arg - DIODE_MAX_EXP_ARG);
        } else {
          expVal = Math.exp(arg);
        }
        const current = diode.saturationA * (expVal - 1) + DIODE_GMIN_SIEMENS * v;
        const conductance = (diode.saturationA / nVt) * expVal + DIODE_GMIN_SIEMENS;
        const equivalentCurrent = current - conductance * v;
        const rowA = voltageIndex[diode.anode] ?? -1;
        const rowC = voltageIndex[diode.cathode] ?? -1;
        if (rowA >= 0) matrix[rowA]![rowA] += conductance;
        if (rowC >= 0) matrix[rowC]![rowC] += conductance;
        if (rowA >= 0 && rowC >= 0) {
          matrix[rowA]![rowC] -= conductance;
          matrix[rowC]![rowA] -= conductance;
        }
        if (rowA >= 0) rhs[rowA] -= equivalentCurrent;
        if (rowC >= 0) rhs[rowC] += equivalentCurrent;
      });
    }

    solveLinearSystem(matrix, rhs, size);

    // 回填结果
    for (let node = 0; node < totalNodes; node += 1) {
      const index = voltageIndex[node] ?? -1;
      if (index >= 0) fullVoltages[node] = rhs[index] as number;
    }
    sources.forEach((source, index) => {
      sourceCurrents[source.inputIndex] = rhs[voltageUnknowns + index] as number;
    });
    return { fullVoltages, sourceCurrents };
  };

  const diodeCurrents = new Array<number>(elements.length).fill(0);
  if (diodes.length === 0) {
    const { fullVoltages, sourceCurrents } = buildAndSolve(null);
    return {
      nodeVoltages: fullVoltages.slice(0, nodeCount),
      sourceCurrents,
      diodeCurrents,
      totalNodes,
      referenceNodes,
    };
  }

  // 4. 含二极管：对结电压做牛顿迭代（初值 0 V，逐步升高到导通压降）
  let junctionVoltages: number[] = diodes.map(() => 0);
  let fullVoltages = new Array<number>(totalNodes).fill(0);
  let sourceCurrents = new Array<number>(elements.length).fill(0);
  let converged = false;
  for (let iteration = 0; iteration < NEWTON_MAX_ITERATIONS; iteration += 1) {
    const solved = buildAndSolve(junctionVoltages);
    fullVoltages = solved.fullVoltages;
    sourceCurrents = solved.sourceCurrents;
    let changed = false;
    const next = diodes.map((diode, index) => {
      if (diode.anode === diode.cathode) return 0;
      const vnew = (fullVoltages[diode.anode] as number) - (fullVoltages[diode.cathode] as number);
      const vold = junctionVoltages[index] ?? 0;
      const tolerance = 1e-10 * Math.max(1, Math.abs(vnew), Math.abs(vold));
      if (Math.abs(vnew - vold) > tolerance) changed = true;
      const nVt = diode.emissionCoefficient * THERMAL_VOLTAGE_300K;
      return limitJunctionVoltage(vnew, vold, nVt, diode.saturationA);
    });
    junctionVoltages = next;
    if (!changed) {
      converged = true;
      break;
    }
  }
  if (!converged) {
    throw new CircuitSolveError('含二极管的电路求解未收敛，请检查电路连接');
  }

  diodes.forEach((diode) => {
    if (diode.anode === diode.cathode) return;
    const v = (fullVoltages[diode.anode] as number) - (fullVoltages[diode.cathode] as number);
    diodeCurrents[diode.inputIndex] =
      diodeJunctionCurrent(v, diode.saturationA, diode.emissionCoefficient) + DIODE_GMIN_SIEMENS * v;
  });

  return {
    nodeVoltages: fullVoltages.slice(0, nodeCount),
    sourceCurrents,
    diodeCurrents,
    totalNodes,
    referenceNodes,
  };
}
