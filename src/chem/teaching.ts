/**
 * 化学教学面板的数据导出（无 DOM 依赖）：
 * 由容器当前状态与其反应历史算出各物质的量浓度 / 质量 / 分压、温度、压强，
 * 并对每个已发生的反应按当前组成与温度计算反应商 Q、平衡常数 K、ΔrG 与方向。
 * 所有数值都来自通用热力学与平衡模块，不写任何“谁和谁反应”的规则。
 */

import type { ContainerReactionRecord, ContainerState } from '../core/scene';
import { getSubstance, getSubstanceVisual } from '../data/substances';
import { computeSolutionAcidBase, type SolutionAcidBase } from './acid-base';
import type { SolidPhaseAmount } from './solubility';
import { formatBalancedReaction, type BalancedReaction } from './balance';
import { gasEntries, liquidVolumeMl } from './container';
import {
  describeReactionDirection,
  evaluateReaction,
  formatEquilibriumConstant,
  mixtureActivities,
  type ReactionDirection,
  type ReactionState,
} from './equilibrium';

/** 敞口容器所处的环境压强（bar）。 */
export const AMBIENT_PRESSURE_BAR = 1;
/** mol 与 L·bar/(mol·K) 换算用气体常数。 */
const GAS_CONSTANT_L_BAR_PER_MOL_K = 0.08314462618;
const KELVIN_OFFSET = 273.15;

export interface TeachingSpecies {
  substanceId: string;
  name: string;
  formula: string;
  phase: 'liquid' | 'solid' | 'gas';
  moles: number;
  /** 液相：物质的量浓度（mol/L）。 */
  concentrationMolPerL?: number;
  /** 固相：质量（g）。 */
  massG?: number;
  /** 气相：在顶空中的分压（bar）；敞口容器为 0。 */
  partialPressureBar?: number;
}

export interface TeachingReaction {
  equation: string;
  /** 带下标排版的方程式，如 “CuSO₄ + 2NaOH → Cu(OH)₂ + Na₂SO₄”。 */
  prettyEquation: string;
  /** 298.15 K 标准反应吉布斯自由能 ΔrG°（kJ/mol）。 */
  deltaGKJPerMol: number;
  /** 298.15 K 标准反应焓 ΔrH°（kJ/mol，放热为负）。 */
  deltaHKJPerMol: number;
  /** 累计反应进度（mol）。 */
  extentMol: number;
  /** 当前组成与温度下的反应商 Q。 */
  Q: number;
  /** 当前温度下的平衡常数 K。 */
  K: number;
  /** 当前温度下的标准反应吉布斯自由能 ΔrG°(T)（kJ/mol）。 */
  standardGibbsKJPerMol: number;
  /** 当前组成下的 ΔrG = ΔrG°(T) + RT·lnQ（kJ/mol）。 */
  gibbsKJPerMol: number;
  direction: ReactionDirection;
  directionLabel: string;
}

export interface TeachingReport {
  liquidVolumeMl: number;
  temperatureK: number;
  temperatureC: number;
  sealed: boolean;
  /** 顶空体积（mL）；敞口容器为 0。 */
  headspaceMl: number;
  /** 气相总压（bar）：密闭容器为顶空气体分压之和，敞口容器为环境压强。 */
  pressureBar: number;
  species: TeachingSpecies[];
  reactions: TeachingReaction[];
  /** 水溶液的酸碱平衡结果（pH、[H⁺]、[OH⁻]、酸碱性、主要离子、难溶固体的溶解平衡）；没有水时为空。 */
  solution: SolutionAcidBase | null;
  /** 容器内既无物质也无反应历史。 */
  empty: boolean;
}

const PHASE_ORDER: Record<TeachingSpecies['phase'], number> = { liquid: 0, solid: 1, gas: 2 };

/**
 * 由容器状态生成教学面板数据。
 * 物质条目按液相 → 固相 → 气相排列，同相内按物质的量从大到小；
 * 反应取容器反应历史，按当前组成重新计算 Q / K / ΔrG（缺少热力学数据的历史条目会被跳过）。
 */
export function buildTeachingReport(container: ContainerState): TeachingReport {
  const liquidMl = liquidVolumeMl(container);
  const volumeL = liquidMl / 1000;
  const headspaceMl = container.sealed ? Math.max(0, container.volumeMl - liquidMl) : 0;
  const headspaceL = headspaceMl / 1000;

  const grouped = new Map<string, TeachingSpecies>();
  for (const entry of container.contents) {
    if (!(entry.moles > 0)) continue;
    const key = `${entry.phase}:${entry.substanceId}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.moles += entry.moles;
      continue;
    }
    const substance = getSubstance(entry.substanceId);
    const visual = getSubstanceVisual(entry.substanceId);
    const species: TeachingSpecies = {
      substanceId: entry.substanceId,
      name: visual.name,
      formula: substance?.formula ?? entry.substanceId,
      phase: entry.phase,
      moles: entry.moles,
    };
    if (entry.phase === 'liquid') {
      species.concentrationMolPerL = volumeL > 0 ? entry.moles / volumeL : 0;
    } else if (entry.phase === 'solid') {
      species.massG = entry.moles * visual.molarMass;
    } else {
      species.partialPressureBar =
        headspaceL > 0
          ? (entry.moles * GAS_CONSTANT_L_BAR_PER_MOL_K * container.tempK) / headspaceL
          : 0;
    }
    grouped.set(key, species);
  }

  const species = [...grouped.values()].sort((a, b) => {
    const phaseDiff = PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase];
    return phaseDiff !== 0 ? phaseDiff : b.moles - a.moles;
  });

  const amounts: Record<string, number> = {};
  for (const entry of container.contents) {
    if (!(entry.moles > 0)) continue;
    amounts[entry.substanceId] = (amounts[entry.substanceId] ?? 0) + entry.moles;
  }
  const activities = mixtureActivities(amounts, {
    volumeL,
    headspaceL,
    temperatureK: container.tempK,
  });

  const solidAmounts = new Map<string, number>();
  for (const entry of container.contents) {
    if (entry.phase !== 'solid' || !(entry.moles > 0)) continue;
    solidAmounts.set(entry.substanceId, (solidAmounts.get(entry.substanceId) ?? 0) + entry.moles);
  }
  const solidPhases: SolidPhaseAmount[] = [...solidAmounts.entries()].map(([substanceId, moles]) => ({
    substanceId,
    moles,
  }));
  const solution = computeSolutionAcidBase(amounts, volumeL, solidPhases);

  const reactions: TeachingReaction[] = [];
  for (const record of container.reactionHistory ?? []) {
    const reaction = balancedReactionFromRecord(record);
    if (!reaction) continue;
    const state = evaluateReaction(reaction, activities, container.tempK);
    if (!state) continue;
    reactions.push(toTeachingReaction(record, reaction, state));
  }

  let gasPressureBar = 0;
  if (headspaceL > 0) {
    for (const entry of gasEntries(container.contents)) {
      gasPressureBar += (entry.moles * GAS_CONSTANT_L_BAR_PER_MOL_K * container.tempK) / headspaceL;
    }
  }
  const pressureBar = container.sealed ? gasPressureBar : AMBIENT_PRESSURE_BAR;

  return {
    liquidVolumeMl: liquidMl,
    temperatureK: container.tempK,
    temperatureC: container.tempK - KELVIN_OFFSET,
    sealed: container.sealed,
    headspaceMl,
    pressureBar,
    species,
    reactions,
    solution: solution ?? null,
    empty: species.length === 0 && reactions.length === 0,
  };
}

function balancedReactionFromRecord(record: ContainerReactionRecord): BalancedReaction | null {
  const reactants = record.reactants.filter((term) => getSubstance(term.substanceId) !== undefined);
  const products = record.products.filter((term) => getSubstance(term.substanceId) !== undefined);
  if (reactants.length !== record.reactants.length || products.length !== record.products.length) return null;
  const reaction: BalancedReaction = {
    reactants: reactants.map((term) => ({ id: term.substanceId, coefficient: term.coefficient })),
    products: products.map((term) => ({ id: term.substanceId, coefficient: term.coefficient })),
  };
  return reaction.reactants.length > 0 && reaction.products.length > 0 ? reaction : null;
}

function toTeachingReaction(
  record: ContainerReactionRecord,
  reaction: BalancedReaction,
  state: ReactionState,
): TeachingReaction {
  return {
    equation: formatBalancedReaction(reaction),
    prettyEquation: prettyReactionEquation(record),
    deltaGKJPerMol: record.deltaGKJPerMol,
    deltaHKJPerMol: record.deltaHKJPerMol,
    extentMol: record.extentMol,
    Q: state.Q,
    K: state.K,
    standardGibbsKJPerMol: state.standardGibbsKJPerMol,
    gibbsKJPerMol: state.gibbsKJPerMol,
    direction: state.direction,
    directionLabel: describeReactionDirection(state.direction),
  };
}

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
};

/** 把化学式中的原子个数写成下标（如 CuSO4 → CuSO₄、Cu(OH)2 → Cu(OH)₂）。 */
export function prettyFormula(formula: string): string {
  return formula.replace(/([A-Za-z)\]])(\d+)/g, (_match, head: string, digits: string) => {
    const sub = [...digits].map((digit) => SUBSCRIPT_DIGITS[digit] ?? digit).join('');
    return `${head}${sub}`;
  });
}

/** 把容器反应历史中的一条记录渲染成带下标的方程式，如 “CuSO₄ + 2NaOH → Cu(OH)₂ + Na₂SO₄”。 */
export function prettyReactionEquation(record: Pick<ContainerReactionRecord, 'reactants' | 'products'>): string {
  const side = (terms: readonly { substanceId: string; coefficient: number }[]): string =>
    terms
      .map((term) => {
        const formula = prettyFormula(getSubstance(term.substanceId)?.formula ?? term.substanceId);
        return `${term.coefficient > 1 ? term.coefficient : ''}${formula}`;
      })
      .join(' + ');
  return `${side(record.reactants)} → ${side(record.products)}`;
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

/** 通用数值格式化：极大 / 极小值用科学计数法，其余保留约 3 位有效数字。 */
export function formatNumber(value: number, infiniteLabel = '∞'): string {
  if (Number.isNaN(value)) return '—';
  if (!Number.isFinite(value)) return value > 0 ? infiniteLabel : `−${infiniteLabel}`;
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e5 || abs < 1e-3) {
    const exponent = Math.floor(Math.log10(abs));
    const mantissa = value / 10 ** exponent;
    const rounded = Math.round(mantissa * 100) / 100;
    return `${Number(rounded.toPrecision(3))}×10${toSuperscript(String(exponent))}`;
  }
  const digits = abs >= 100 ? 1 : abs >= 10 ? 2 : abs >= 1 ? 3 : 4;
  return String(Number(value.toFixed(digits)));
}

/** 反应商 Q 的文本：0 保持 0，正向极大写作 ∞，其余同平衡常数格式。 */
export function formatReactionQuotient(Q: number): string {
  if (Number.isNaN(Q)) return '—';
  if (Q === 0) return '0';
  if (!Number.isFinite(Q)) return Q > 0 ? '∞' : '0';
  return formatEquilibriumConstant(Q);
}

/** 平衡常数 K 的文本（极大值显示「极大」）。 */
export function formatEquilibriumK(K: number): string {
  return formatEquilibriumConstant(K);
}

/** 带正负号的热力学量（kJ/mol），如 “−123.6 kJ/mol”“+12.0 kJ/mol”。 */
export function formatGibbsKJ(value: number): string {
  if (Number.isNaN(value)) return '— kJ/mol';
  if (!Number.isFinite(value)) return `${value > 0 ? '+' : '−'}∞ kJ/mol`;
  const abs = Math.abs(value);
  if (abs >= 1e5) return `${value < 0 ? '−' : '+'}${formatNumber(abs)} kJ/mol`;
  const text = abs >= 100 ? abs.toFixed(1) : abs >= 1 ? abs.toFixed(2) : abs.toFixed(3);
  return `${value < 0 ? '−' : '+'}${text} kJ/mol`;
}

/** pH 文本，保留两位小数。 */
export function formatPH(pH: number): string {
  if (!Number.isFinite(pH)) return '—';
  return pH.toFixed(2);
}

/** 物质的量浓度文本，如 “0.0500 mol/L”。 */
export function formatConcentration(value: number): string {
  return `${formatNumber(value)} mol/L`;
}

/** 压强文本，如 “1.00 bar”。 */
export function formatPressureBar(value: number): string {
  if (!Number.isFinite(value)) return '— bar';
  if (value >= 1e5 || (value > 0 && value < 1e-2)) return `${formatNumber(value)} bar`;
  return `${value.toFixed(2)} bar`;
}

/** 物质的量文本（mol），极少量时用科学计数法。 */
export function formatMoles(moles: number): string {
  return `${formatNumber(moles)} mol`;
}

/** 质量文本（g）。 */
export function formatGrams(grams: number): string {
  if (grams >= 0.01) return `${grams.toFixed(grams >= 10 ? 1 : 2)} g`;
  return `${formatNumber(grams)} g`;
}

/** 相态的中文标签。 */
export function phaseLabel(phase: TeachingSpecies['phase']): string {
  switch (phase) {
    case 'liquid':
      return '液相';
    case 'solid':
      return '沉淀';
    default:
      return '气相';
  }
}
