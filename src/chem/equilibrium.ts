/**
 * 化学平衡的热力学计算：活度、反应商 Q、标准反应吉布斯自由能 ΔrG°(T)、
 * 平衡常数 K、任意时刻的反应吉布斯自由能 ΔrG = ΔrG° + RT·lnQ 与方向判据、
 * 由元素守恒配平结果求解平衡反应进度（到达 Q = K），以及难溶物的溶解度。
 *
 * 温度修正采用 ΔrH°、ΔrS° 视为常数的近似（ΔrS° = (ΔrH° − ΔrG°)/T₀），
 * 不引入任何“谁和谁反应”的规则表：反应由配平模块给出，方向与限度完全由数据表算出。
 */

import {
  standardEnthalpyChangeKJPerMol,
  standardGibbsChangeKJPerMol,
  type BalancedReaction,
} from './balance';
import { getSubstance } from '../data/substances';

/** 摩尔气体常数 R（J/(mol·K)）。 */
export const GAS_CONSTANT_J_PER_MOL_K = 8.314462618;
/** 摩尔气体常数 R（L·bar/(mol·K)），用于 pV = nRT。 */
export const GAS_CONSTANT_L_BAR_PER_MOL_K = 0.08314462618;
/** 热力学标准温度（K）。 */
export const STANDARD_TEMPERATURE_K = 298.15;
/** 气体标准态压强（bar）。 */
export const STANDARD_PRESSURE_BAR = 1;
/** 溶液标准态浓度（mol/L）。 */
export const STANDARD_CONCENTRATION_M = 1;
/** 判定“处于平衡”的 |ΔrG| 阈值（kJ/mol），约相当于 298 K 时 Q/K 在 0.996–1.004 之间。 */
export const EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL = 0.01;

/** 反应方向：正向自发、逆向自发或处于平衡。 */
export type ReactionDirection = 'forward' | 'reverse' | 'equilibrium';

/** 有符号化学计量数：反应物 ν < 0，产物 ν > 0。 */
export interface SignedTerm {
  id: string;
  nu: number;
}

/** 把配平反应展开为有符号化学计量数；同一物质出现在两侧时合并。 */
export function signedTerms(reaction: BalancedReaction): SignedTerm[] {
  const totals = new Map<string, number>();
  for (const term of reaction.reactants) {
    totals.set(term.id, (totals.get(term.id) ?? 0) - term.coefficient);
  }
  for (const term of reaction.products) {
    totals.set(term.id, (totals.get(term.id) ?? 0) + term.coefficient);
  }
  const terms: SignedTerm[] = [];
  for (const [id, nu] of totals) {
    if (nu !== 0) terms.push({ id, nu });
  }
  return terms;
}

/** 标准态纯凝聚相（固体、纯液体）的活度恒为 1。 */
export function hasUnitActivity(id: string): boolean {
  const phase = getSubstance(id)?.phase;
  return phase === 'solid' || phase === 'liquid';
}

export interface Thermodynamics298 {
  /** 298.15 K 标准反应焓变 ΔrH°（kJ/mol）。 */
  deltaH298KJPerMol: number;
  /** 298.15 K 标准反应吉布斯自由能变 ΔrG°（kJ/mol）。 */
  deltaG298KJPerMol: number;
  /** 由 ΔrH°、ΔrG° 反推的标准反应熵变 ΔrS°（kJ/(mol·K)）。 */
  deltaS298KJPerMolK: number;
}

/** 读取反应的 298.15 K 热力学量；存在未知物质时返回 null。 */
export function reactionThermodynamics(reaction: BalancedReaction): Thermodynamics298 | null {
  const deltaH = standardEnthalpyChangeKJPerMol(reaction);
  const deltaG = standardGibbsChangeKJPerMol(reaction);
  if (deltaH === null || deltaG === null) return null;
  return {
    deltaH298KJPerMol: deltaH,
    deltaG298KJPerMol: deltaG,
    deltaS298KJPerMolK: (deltaH - deltaG) / STANDARD_TEMPERATURE_K,
  };
}

/** 温度 T 下的标准反应吉布斯自由能 ΔrG°(T)（kJ/mol），用 ΔrH° − T·ΔrS° 近似。 */
export function standardReactionGibbsKJPerMol(
  reaction: BalancedReaction,
  temperatureK: number = STANDARD_TEMPERATURE_K,
): number | null {
  const thermo = reactionThermodynamics(reaction);
  if (thermo === null || !(temperatureK > 0)) return null;
  return thermo.deltaH298KJPerMol - temperatureK * thermo.deltaS298KJPerMolK;
}

/**
 * 平衡常数 K(T) = exp(−ΔrG°(T) / RT)。
 * 强自发时可能返回 Infinity、极不自发时下溢为 0（调用方需按极限处理）。
 */
export function equilibriumConstant(
  reaction: BalancedReaction,
  temperatureK: number = STANDARD_TEMPERATURE_K,
): number | null {
  const standard = standardReactionGibbsKJPerMol(reaction, temperatureK);
  if (standard === null || !(temperatureK > 0)) return null;
  const exponent = -(standard * 1000) / (GAS_CONSTANT_J_PER_MOL_K * temperatureK);
  return Math.exp(exponent);
}

/** 混合体系的浓度 / 压强上下文。 */
export interface SolutionContext {
  /** 液相（溶液）体积（L），水溶液活度 = c / (1 mol/L)。 */
  volumeL: number;
  /** 顶空体积（L），气体分压 p = nRT/V；为 0 时气体一生成即逸散、活度按 0 计。 */
  headspaceL: number;
  temperatureK: number;
}

export type ActivityMap = Readonly<Record<string, number>>;

/**
 * 单个物质在给定混合体系中的活度（相对标准态，无量纲）。
 * 固体与纯液体取 1；水溶液取 c/(1 mol/L)；气体取 p/(1 bar)；不存在或未知物质取 0。
 */
export function speciesActivity(substanceId: string, moles: number, context: SolutionContext): number {
  const substance = getSubstance(substanceId);
  if (!substance) return 0;
  if (substance.phase === 'solid' || substance.phase === 'liquid') return 1;
  if (!(moles > 0)) return 0;
  if (substance.phase === 'aqueous') {
    if (!(context.volumeL > 0)) return 0;
    return moles / context.volumeL / STANDARD_CONCENTRATION_M;
  }
  // 气体：理想气体 p = nRT/V
  if (!(context.headspaceL > 0)) return 0;
  const pressureBar = (moles * GAS_CONSTANT_L_BAR_PER_MOL_K * context.temperatureK) / context.headspaceL;
  return pressureBar / STANDARD_PRESSURE_BAR;
}

/** 给定各物质摩尔数与体系上下文，返回所有已列出物质的活度表。 */
export function mixtureActivities(
  amounts: Readonly<Record<string, number>>,
  context: SolutionContext,
): Record<string, number> {
  const activities: Record<string, number> = {};
  for (const id of Object.keys(amounts)) {
    activities[id] = speciesActivity(id, amounts[id] ?? 0, context);
  }
  return activities;
}

function termActivity(id: string, activities: ActivityMap): number {
  // 标准态纯凝聚相（固体、纯液体）的活度恒为 1，不因给出 0 或未列出而改变
  if (hasUnitActivity(id)) return 1;
  const value = activities[id];
  return value !== undefined ? value : 0;
}

/**
 * 反应商的自然对数 ln Q = Σ νᵢ·ln aᵢ，用对数求和避免大数溢出。
 * 反应物活度为 0 时返回 +∞，产物活度为 0 时返回 −∞。
 */
export function logReactionQuotient(reaction: BalancedReaction, activities: ActivityMap): number {
  let total = 0;
  for (const term of signedTerms(reaction)) {
    const activity = termActivity(term.id, activities);
    if (!(activity > 0)) {
      return term.nu > 0 ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
    }
    total += term.nu * Math.log(activity);
  }
  return total;
}

/**
 * 反应商 Q = Π aᵢ^νᵢ（相对标准态的无量纲量）。
 * 缺少活度的固体 / 纯液体按 1 计；水溶液或气体产物的活度为 0 时 Q = 0，反应物为 0 时 Q = Infinity。
 */
export function reactionQuotient(reaction: BalancedReaction, activities: ActivityMap): number {
  const logQ = logReactionQuotient(reaction, activities);
  if (logQ === Number.NEGATIVE_INFINITY) return 0;
  if (logQ === Number.POSITIVE_INFINITY) return Number.POSITIVE_INFINITY;
  return Math.exp(logQ);
}

export interface ReactionState {
  /** 反应商 Q（无量纲，可能为 0 或 Infinity）。 */
  Q: number;
  /** 平衡常数 K（无量纲，可能下溢为 0 或溢出为 Infinity）。 */
  K: number;
  /** ΔrG°(T)（kJ/mol）。 */
  standardGibbsKJPerMol: number;
  /** ΔrG = ΔrG° + RT·lnQ（kJ/mol）；平衡时约为 0，Q 为 0 / ∞ 时为 ∓∞。 */
  gibbsKJPerMol: number;
  direction: ReactionDirection;
  /** Q / K：小于 1 正向自发，大于 1 逆向自发，等于 1 处于平衡。 */
  quotientRatio: number;
}

/** 由 ΔrG 判定反应方向；|ΔrG| 不超过阈值视为平衡。 */
export function reactionDirectionFromGibbs(gibbsKJPerMol: number): ReactionDirection {
  if (gibbsKJPerMol < -EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL) return 'forward';
  if (gibbsKJPerMol > EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL) return 'reverse';
  return 'equilibrium';
}

/** 由已算好的 lnQ 计算 Q、K、ΔrG 与方向；避免先算 Q 再取对数造成的溢出 / 精度损失。 */
export function evaluateReactionWithLogQ(
  reaction: BalancedReaction,
  logQ: number,
  temperatureK: number = STANDARD_TEMPERATURE_K,
): ReactionState | null {
  const standard = standardReactionGibbsKJPerMol(reaction, temperatureK);
  if (standard === null || !(temperatureK > 0)) return null;
  const rtKJ = (GAS_CONSTANT_J_PER_MOL_K * temperatureK) / 1000;
  const lnK = -standard / rtKJ;
  let gibbsKJPerMol: number;
  if (logQ === Number.NEGATIVE_INFINITY) gibbsKJPerMol = Number.NEGATIVE_INFINITY;
  else if (logQ === Number.POSITIVE_INFINITY) gibbsKJPerMol = Number.POSITIVE_INFINITY;
  else gibbsKJPerMol = standard + rtKJ * logQ;

  let Q: number;
  if (logQ === Number.NEGATIVE_INFINITY) Q = 0;
  else if (logQ === Number.POSITIVE_INFINITY) Q = Number.POSITIVE_INFINITY;
  else Q = Math.exp(logQ);

  let quotientRatio: number;
  if (logQ === Number.NEGATIVE_INFINITY) quotientRatio = 0;
  else if (logQ === Number.POSITIVE_INFINITY) quotientRatio = Number.POSITIVE_INFINITY;
  else quotientRatio = Math.exp(logQ - lnK);

  return {
    Q,
    K: Math.exp(lnK),
    standardGibbsKJPerMol: standard,
    gibbsKJPerMol,
    direction: reactionDirectionFromGibbs(gibbsKJPerMol),
    quotientRatio,
  };
}

/** 由活度表计算某温度下的 Q、K、ΔrG 与方向；未知物质返回 null。 */
export function evaluateReaction(
  reaction: BalancedReaction,
  activities: ActivityMap,
  temperatureK: number = STANDARD_TEMPERATURE_K,
): ReactionState | null {
  return evaluateReactionWithLogQ(reaction, logReactionQuotient(reaction, activities), temperatureK);
}

/** 反应方向的中文文案，供教学面板与提示使用。 */
export function describeReactionDirection(direction: ReactionDirection): string {
  switch (direction) {
    case 'forward':
      return '正向自发';
    case 'reverse':
      return '逆向自发';
    default:
      return '处于平衡';
  }
}

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
};

function toSuperscript(text: string): string {
  return [...text].map((char) => SUPERSCRIPT_DIGITS[char] ?? char).join('');
}

/** 把平衡常数格式化为易读文本：极大或极小时用科学计数法（4.6×10⁻³¹）。 */
export function formatEquilibriumConstant(K: number): string {
  if (Number.isNaN(K) || K <= 0) return '0';
  if (!Number.isFinite(K)) return '极大';
  if (K >= 1e5 || K < 1e-3) {
    const exponent = Math.floor(Math.log10(K));
    const mantissa = K / 10 ** exponent;
    const rounded = Math.round(mantissa * 10) / 10;
    if (rounded >= 10) return `1.0×10${toSuperscript(String(exponent + 1))}`;
    return `${rounded.toFixed(1)}×10${toSuperscript(String(exponent))}`;
  }
  return String(Number(K.toPrecision(3)));
}

export interface ExtentSolution {
  /** 从初态到平衡的反应进度（mol）：正为正向、负为逆向、0 为初态即平衡。 */
  extent: number;
  /** 平衡时各物质的摩尔数（mol，非负）。 */
  amounts: Record<string, number>;
  /** 平衡时的反应状态（Q、K、ΔrG 与方向）；无热力学数据时为 null。 */
  state: ReactionState | null;
}

const EXTENT_SNAP = 1e-13;
const BISECTION_ITERATIONS = 100;

/**
 * 由元素守恒配平的反应与初态组成，求达到平衡（Q = K）时的反应进度。
 *
 * 令 f(ξ) = ΔrG° + RT·lnQ(ξ)，Q(ξ) 随 ξ 单调递增，故 f 在允许区间
 * [−逆向最大进度, 正向最大进度] 内单调递增；先判两端与 ξ = 0，再用二分法求 f(ξ) = 0。
 * 初态即满足 |ΔrG| ≤ 阈值时返回进度 0。
 */
export function solveReactionEquilibrium(
  reaction: BalancedReaction,
  initialAmounts: Readonly<Record<string, number>>,
  context: SolutionContext,
): ExtentSolution | null {
  const terms = signedTerms(reaction);
  if (terms.length === 0) return null;
  if (standardReactionGibbsKJPerMol(reaction, context.temperatureK) === null) return null;

  const rows = terms.map((term) => ({
    id: term.id,
    nu: term.nu,
    initial: Math.max(0, initialAmounts[term.id] ?? 0),
  }));

  let maxForward = Number.POSITIVE_INFINITY;
  let maxReverse = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    if (row.nu < 0) maxForward = Math.min(maxForward, row.initial / -row.nu);
    else maxReverse = Math.min(maxReverse, row.initial / row.nu);
  }
  if (!Number.isFinite(maxForward)) maxForward = 0;
  if (!Number.isFinite(maxReverse)) maxReverse = 0;
  maxForward = Math.max(0, maxForward);
  maxReverse = Math.max(0, maxReverse);

  const amountsAt = (extent: number): Record<string, number> => {
    const amounts: Record<string, number> = {};
    for (const row of rows) {
      const value = row.initial + row.nu * extent;
      amounts[row.id] = value > 0 ? value : 0;
    }
    return amounts;
  };

  const stateAt = (extent: number): ReactionState | null => {
    const activities = mixtureActivities(amountsAt(extent), context);
    return evaluateReaction(reaction, activities, context.temperatureK);
  };

  const gibbsAt = (extent: number): number => stateAt(extent)?.gibbsKJPerMol ?? Number.NaN;

  const finish = (extent: number): ExtentSolution => {
    let snapped = extent;
    if (Math.abs(snapped) < EXTENT_SNAP) snapped = 0;
    else if (maxForward > 0 && Math.abs(snapped - maxForward) < EXTENT_SNAP) snapped = maxForward;
    else if (maxReverse > 0 && Math.abs(snapped + maxReverse) < EXTENT_SNAP) snapped = -maxReverse;
    return { extent: snapped, amounts: amountsAt(snapped), state: stateAt(snapped) };
  };

  const f0 = gibbsAt(0);
  if (Number.isNaN(f0)) return null;
  if (Number.isFinite(f0) && Math.abs(f0) <= EQUILIBRIUM_GIBBS_TOLERANCE_KJ_PER_MOL) {
    return finish(0);
  }

  if (f0 < 0) {
    // 正向进行：ξ ∈ [0, maxForward]
    if (maxForward <= 0) return finish(0);
    const fHigh = gibbsAt(maxForward);
    if (Number.isNaN(fHigh)) return null;
    if (fHigh <= 0) return finish(maxForward);
    let lo = 0;
    let hi = maxForward;
    for (let i = 0; i < BISECTION_ITERATIONS; i += 1) {
      const mid = (lo + hi) / 2;
      const fMid = gibbsAt(mid);
      if (Number.isNaN(fMid)) break;
      if (fMid < 0) lo = mid;
      else hi = mid;
      if (hi - lo <= EXTENT_SNAP) break;
    }
    return finish((lo + hi) / 2);
  }

  // 逆向进行：ξ ∈ [−maxReverse, 0]
  if (maxReverse <= 0) return finish(0);
  const fLow = gibbsAt(-maxReverse);
  if (Number.isNaN(fLow)) return null;
  if (fLow >= 0) return finish(-maxReverse);
  let lo = -maxReverse;
  let hi = 0;
  for (let i = 0; i < BISECTION_ITERATIONS; i += 1) {
    const mid = (lo + hi) / 2;
    const fMid = gibbsAt(mid);
    if (Number.isNaN(fMid)) break;
    if (fMid < 0) lo = mid;
    else hi = mid;
    if (hi - lo <= EXTENT_SNAP) break;
  }
  return finish((lo + hi) / 2);
}

/**
 * 难溶电解质在纯水中的摩尔溶解度（mol/L）：Ksp = (a·s)^a · (b·s)^b，
 * 即 s = [Ksp / (a^a · b^b)]^(1/(a+b))。a、b 为化学式中阳离子与阴离子的个数
 * （如 AgCl 为 1、1；Ca(OH)₂ 为 1、2；BaSO₄ 为 1、1）。Ksp 非正时返回 0。
 */
export function molarSolubilityFromKsp(ksp: number, cationCount = 1, anionCount = 1): number {
  if (!Number.isInteger(cationCount) || !Number.isInteger(anionCount) || cationCount <= 0 || anionCount <= 0) {
    throw new Error('离子个数必须为正整数');
  }
  if (!(ksp > 0) || !Number.isFinite(ksp)) return 0;
  const factor = cationCount ** cationCount * anionCount ** anionCount;
  return (ksp / factor) ** (1 / (cationCount + anionCount));
}
