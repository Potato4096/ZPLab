/**
 * 化学反应发现与容器反应推进：
 *
 * 1. 发现：给定容器中实际存在的物质，由物质库枚举可能的产物组合，用元素守恒自动配平
 *    （`balance.ts`），只保留标准吉布斯自由能变明显为负（ΔrG° < −2 kJ/mol）的反应；
 *    同一组反应物只保留按反应物系数平均后驱动力最大的一条路径。
 *    整个过程不写任何“谁和谁反应生成什么”的规则，候选产物来自物质库的性质与相态。
 * 2. 推进：把发现到的反应放进 `kinetics.ts` 的化学容器，按质量作用定律与阿伦尼乌斯速率
 *    逐步积分到反应基本完成；放热 / 吸热更新温度，气体在敞口容器中逸出并记录生成量，
 *    难溶固体留在容器中成为沉淀，最后写回容器内容物与温度。
 *
 * 建模范围（初高中溶液反应）：容器中需要存在液相（水溶液或纯液体）；水作为溶剂不主动
 * 充当反应物；水溶液中生成的固体产物只允许是难溶物（物质库中带 Ksp 的固体），
 * 避免出现金属氧化物、单质等无法从水溶液中直接析出的固体。
 */

import type { ContainerReactionRecord, ContainerState, ContentEntry } from '../core/scene';
import { cloneReactionHistory } from '../core/scene';
import { ALL_SUBSTANCES, getSubstance, type SubstancePhase } from '../data/substances';
import {
  balanceReaction,
  formatBalancedReaction,
  standardEnthalpyChangeKJPerMol,
  standardGibbsChangeKJPerMol,
  type BalancedReaction,
} from './balance';
import { liquidVolumeMl } from './container';
import { createVessel, stepChemicalVessel, type StepResult, type VesselReaction } from './kinetics';

/** 判定反应能明显自发进行的最小标准吉布斯自由能变（kJ/mol，取负值）。 */
export const REACTION_MIN_DRIVING_FORCE_KJ_PER_MOL = 2;
/** 自动发现时允许的最大反应物种数（单物质分解 / 两种物质反应）。 */
export const REACTION_MAX_REACTANTS = 2;
/** 自动发现时允许的最大产物种数（如 Na2CO3 + 2HCl → 2NaCl + H2O + CO2）。 */
export const REACTION_MAX_PRODUCTS = 3;
/** 一次混合最多保留的反应条数，按平均驱动力从大到小排列。 */
export const REACTION_MAX_PER_MIXTURE = 4;
/** 实验台混合时使用的表观速率常数（mol/(L·s)）：让常见溶液反应在求解窗口内基本进行完全。 */
export const BENCH_RATE_CONSTANT_MOL_PER_L_S = 1000;
/** 实验台反应的活化能（kJ/mol）。 */
export const BENCH_ACTIVATION_ENERGY_KJ_PER_MOL = 50;
/** 求解推进的时间步长（s）。 */
export const REACTION_TIME_STEP_SECONDS = 0.05;
/** 单次混合最多推进的步数（合计 10 s 模拟时间）。 */
export const REACTION_MAX_STEPS = 200;
/** 总反应进度低于此值视为没有发生可观察的反应（mol）。 */
export const REACTION_MIN_EXTENT_MOL = 1e-6;
/** 容器中数量超过此值的物质才参与反应发现（mol）。 */
const PRESENT_THRESHOLD_MOL = 1e-9;

/** 一条自动发现的候选反应及其热力学量。 */
export interface DiscoveredReaction {
  reaction: BalancedReaction;
  /** 配平后的化学方程式，如 “CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4”。 */
  equation: string;
  /** 298.15 K 标准吉布斯自由能变（kJ/mol）。 */
  deltaGKJPerMol: number;
  /** 298.15 K 标准焓变（kJ/mol，放热为负）。 */
  deltaHKJPerMol: number;
  /** 按反应物系数之和平均的 ΔG（kJ/mol），越负表示单位反应物的驱动力越大。 */
  scoreKJPerMol: number;
}

/** 一次混合中实际发生的反应条目。 */
export interface ReactionRecord {
  equation: string;
  deltaGKJPerMol: number;
  deltaHKJPerMol: number;
  /** 实际反应进度累计（mol，正为正向）。 */
  extentMol: number;
}

/** 容器反应推进的结果；未发生反应时 reactions 为空、changed 为 false。 */
export interface ReactionOutcome {
  changed: boolean;
  reactions: ReactionRecord[];
  /** 反应生成的气体总量（mol，按物质汇总，含已逸出部分）。 */
  gasProducedMoles: Record<string, number>;
  /** 反应生成的固体总量（mol，按物质汇总）。 */
  solidProducedMoles: Record<string, number>;
  /** 从敞口容器逸出的气体总量（mol，按物质汇总）。 */
  ventedMoles: Record<string, number>;
  /** 溶液温度变化（K，升温为正）。 */
  deltaTemperatureK: number;
}

export function createEmptyReactionOutcome(): ReactionOutcome {
  return {
    changed: false,
    reactions: [],
    gasProducedMoles: {},
    solidProducedMoles: {},
    ventedMoles: {},
    deltaTemperatureK: 0,
  };
}

const PHASE_PREFERENCE: Record<SubstancePhase, number> = {
  aqueous: 4,
  liquid: 3,
  gas: 2,
  solid: 1,
};

/** 同一化学式的多种形态中选一种代表：溶液优先于纯液体、气体和固体。 */
function buildRepresentativePool(elements: ReadonlySet<string>): string[] {
  const byFormula = new Map<string, { id: string; preference: number }>();
  for (const substance of ALL_SUBSTANCES) {
    const compositionElements = Object.keys(substance.composition);
    if (compositionElements.length === 0) continue;
    if (!compositionElements.every((element) => elements.has(element))) continue;
    // 水溶液中的固体产物只允许难溶物（带溶度积数据），避免生成金属氧化物、单质或结晶水合物
    if (substance.phase === 'solid' && substance.ksp === undefined) continue;
    // 有机共价物（同时含 C、H 的纯液体或气体，如甲烷、乙醇、苯）只作反应物，
    // 不进入产物池：否则含碳体系会把它们“凭空生成”或分解成甲烷、苯等不合理的产物
    if (substance.phase !== 'aqueous' && compositionElements.includes('C') && compositionElements.includes('H')) continue;
    // 难溶硫化物（含 S 不含 O 的固体）不进入产物池：硫在硫化物与硫酸盐、亚硫酸盐中
    // 氧化态不同，反应发现只按元素守恒配平、未建模电子转移，会把它们误判为复分解产物
    if (substance.phase === 'solid' && substance.composition.S !== undefined && substance.composition.O === undefined) continue;
    const preference = PHASE_PREFERENCE[substance.phase];
    const current = byFormula.get(substance.formula);
    if (!current || preference > current.preference) {
      byFormula.set(substance.formula, { id: substance.id, preference });
    }
  }
  return [...byFormula.values()].map((entry) => entry.id);
}

function combinations<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  const current: T[] = [];
  const walk = (start: number): void => {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let index = start; index < items.length; index += 1) {
      current.push(items[index] as T);
      walk(index + 1);
      current.pop();
    }
  };
  walk(0);
  return result;
}

const discoveryCache = new Map<string, readonly DiscoveredReaction[]>();
const poolCache = new Map<string, readonly string[]>();
const MAX_CACHE_ENTRIES = 200;

function representativePool(elements: ReadonlySet<string>): readonly string[] {
  const key = [...elements].sort().join(',');
  const cached = poolCache.get(key);
  if (cached) return cached;
  const pool = buildRepresentativePool(elements);
  if (poolCache.size >= MAX_CACHE_ENTRIES) poolCache.clear();
  poolCache.set(key, pool);
  return pool;
}

/**
 * 由容器中现有的物质自动发现可能发生的反应。
 * 只返回 ΔrG° 明显为负且按反应物平均驱动力最大的一组路径，同一组反应物最多一条。
 * 水作为溶剂不参与反应物枚举，但可以作为产物参与配平。
 */
export function discoverReactions(reactantIds: readonly string[]): readonly DiscoveredReaction[] {
  const active = [...new Set(reactantIds)]
    .filter((id) => id !== 'water' && getSubstance(id) !== undefined)
    .sort();
  if (active.length === 0) return [];
  const cacheKey = active.join(',');
  const cached = discoveryCache.get(cacheKey);
  if (cached) return cached;

  const elements = new Set<string>();
  for (const id of active) {
    const substance = getSubstance(id);
    if (!substance) continue;
    for (const element of Object.keys(substance.composition)) elements.add(element);
  }
  const pool = representativePool(elements);

  const reactantSets: string[][] = [];
  for (let size = 1; size <= Math.min(REACTION_MAX_REACTANTS, active.length); size += 1) {
    reactantSets.push(...combinations(active, size));
  }

  const chosen: DiscoveredReaction[] = [];
  for (const reactants of reactantSets) {
    const productsPool = pool.filter((id) => !reactants.includes(id));
    let best: DiscoveredReaction | null = null;
    for (let size = 1; size <= Math.min(REACTION_MAX_PRODUCTS, productsPool.length); size += 1) {
      for (const products of combinations(productsPool, size)) {
        const balanced = balanceReaction(reactants, products);
        if (!balanced.ok) continue;
        const deltaG = standardGibbsChangeKJPerMol(balanced.reaction);
        const deltaH = standardEnthalpyChangeKJPerMol(balanced.reaction);
        if (deltaG === null || deltaH === null) continue;
        if (deltaG > -REACTION_MIN_DRIVING_FORCE_KJ_PER_MOL) continue;
        const reactantSum = balanced.reaction.reactants.reduce((sum, term) => sum + term.coefficient, 0);
        const score = deltaG / Math.max(1, reactantSum);
        const candidate: DiscoveredReaction = {
          reaction: balanced.reaction,
          equation: formatBalancedReaction(balanced.reaction),
          deltaGKJPerMol: deltaG,
          deltaHKJPerMol: deltaH,
          scoreKJPerMol: score,
        };
        if (
          !best ||
          score < best.scoreKJPerMol - 1e-9 ||
          (Math.abs(score - best.scoreKJPerMol) <= 1e-9 && candidate.equation < best.equation)
        ) {
          best = candidate;
        }
      }
    }
    if (best) chosen.push(best);
  }

  chosen.sort((a, b) =>
    Math.abs(a.scoreKJPerMol - b.scoreKJPerMol) > 1e-9
      ? a.scoreKJPerMol - b.scoreKJPerMol
      : a.equation.localeCompare(b.equation),
  );
  const result = chosen.slice(0, REACTION_MAX_PER_MIXTURE);
  if (discoveryCache.size >= MAX_CACHE_ENTRIES) discoveryCache.clear();
  discoveryCache.set(cacheKey, result);
  return result;
}

/** 物质在容器里的物理相态（水溶液与纯液体都记为液相条目，固体、气体各归其类）。 */
export function containerPhaseFor(substanceId: string): ContentEntry['phase'] {
  const phase = getSubstance(substanceId)?.phase;
  if (phase === 'solid') return 'solid';
  if (phase === 'gas') return 'gas';
  return 'liquid';
}

/** 每个容器最多保留的反应历史条数（超出时丢弃最早的记录）。 */
const MAX_REACTION_HISTORY = 16;

function reactionRecordKey(record: Pick<ContainerReactionRecord, 'reactants' | 'products'>): string {
  const side = (terms: readonly { substanceId: string; coefficient: number }[]): string =>
    terms.map((term) => `${term.substanceId}:${term.coefficient}`).join('+');
  return `${side(record.reactants)}>${side(record.products)}`;
}

/** 把本次实际发生的反应并入容器的反应历史：同一方程式累加反应进度，最多保留 16 条。 */
function recordReactionHistory(
  container: ContainerState,
  discovered: readonly DiscoveredReaction[],
  extents: readonly number[],
): void {
  const history = cloneReactionHistory(container.reactionHistory) ?? [];
  discovered.forEach((item, index) => {
    const extent = extents[index] ?? 0;
    if (Math.abs(extent) < 1e-9) return;
    const reactants = item.reaction.reactants.map((term) => ({
      substanceId: term.id,
      coefficient: term.coefficient,
    }));
    const products = item.reaction.products.map((term) => ({
      substanceId: term.id,
      coefficient: term.coefficient,
    }));
    const key = reactionRecordKey({ reactants, products });
    const existing = history.find((record) => reactionRecordKey(record) === key);
    if (existing) {
      existing.extentMol += extent;
      existing.deltaGKJPerMol = item.deltaGKJPerMol;
      existing.deltaHKJPerMol = item.deltaHKJPerMol;
    } else {
      history.push({
        reactants,
        products,
        deltaGKJPerMol: item.deltaGKJPerMol,
        deltaHKJPerMol: item.deltaHKJPerMol,
        extentMol: extent,
      });
    }
  });
  while (history.length > MAX_REACTION_HISTORY) history.shift();
  container.reactionHistory = history;
}

function addInto(target: Record<string, number>, source: Record<string, number>): void {
  for (const [id, value] of Object.entries(source)) {
    if (!(value > 0)) continue;
    target[id] = (target[id] ?? 0) + value;
  }
}

/**
 * 让容器内的现有物质发生反应并推进到基本完成：直接修改传入的容器内容物与温度，返回反应结果。
 * 没有液相或没有可自发反应时不修改容器，返回 changed = false 的结果。
 */
export function settleContainerReaction(container: ContainerState, maxSteps: number = REACTION_MAX_STEPS): ReactionOutcome {
  const outcome = createEmptyReactionOutcome();
  const liquidMl = liquidVolumeMl(container);
  if (!(liquidMl > 0)) return outcome;

  const presentIds = [
    ...new Set(
      container.contents
        .filter((entry) => entry.moles > PRESENT_THRESHOLD_MOL)
        .map((entry) => entry.substanceId),
    ),
  ];
  if (presentIds.length === 0) return outcome;
  const discovered = discoverReactions(presentIds);
  if (discovered.length === 0) return outcome;

  const amounts: Record<string, number> = {};
  for (const entry of container.contents) {
    if (!(entry.moles > 0)) continue;
    amounts[entry.substanceId] = (amounts[entry.substanceId] ?? 0) + entry.moles;
  }
  const volumeL = liquidMl / 1000;
  const headspaceL = container.sealed ? Math.max(0, container.volumeMl - liquidMl) / 1000 : 0;
  const vessel = createVessel({
    volumeL,
    headspaceL,
    temperatureK: container.tempK,
    amounts,
  });
  const vesselReactions: VesselReaction[] = discovered.map((item) => ({
    reaction: item.reaction,
    rateConstant: BENCH_RATE_CONSTANT_MOL_PER_L_S,
    activationEnergyKJPerMol: BENCH_ACTIVATION_ENERGY_KJ_PER_MOL,
  }));

  const initialTemperatureK = vessel.temperatureK;
  const extents = discovered.map(() => 0);
  const gasProduced: Record<string, number> = {};
  const solidProduced: Record<string, number> = {};
  const vented: Record<string, number> = {};
  let last: StepResult | null = null;

  for (let step = 0; step < maxSteps; step += 1) {
    last = stepChemicalVessel(vessel, vesselReactions, REACTION_TIME_STEP_SECONDS, {
      ventPressureBar: container.sealed ? Number.POSITIVE_INFINITY : 0,
      thermal: true,
    });
    last.extents.forEach((extent, index) => {
      extents[index] = (extents[index] ?? 0) + extent;
    });
    addInto(gasProduced, last.gasProducedMoles);
    addInto(solidProduced, last.solidProducedMoles);
    addInto(vented, last.ventedMoles);
    if (last.settled) break;
  }

  const totalExtent = extents.reduce((sum, extent) => sum + Math.abs(extent), 0);
  if (!(totalExtent >= REACTION_MIN_EXTENT_MOL)) return outcome;

  // 写回容器：保留原有物质顺序，新生成的物质追加在后；气体在敞口容器中已逸出
  const order: string[] = [];
  const seen = new Set<string>();
  for (const id of [...presentIds, ...Object.keys(amounts), ...Object.keys(vessel.amounts)]) {
    if (seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  const contents: ContentEntry[] = [];
  for (const id of order) {
    const moles = vessel.amounts[id] ?? 0;
    if (!(moles > 0)) continue;
    contents.push({ substanceId: id, moles, phase: containerPhaseFor(id) });
  }
  container.contents = contents;
  container.tempK = vessel.temperatureK;

  outcome.changed = true;
  outcome.reactions = discovered
    .map((item, index) => ({
      equation: item.equation,
      deltaGKJPerMol: item.deltaGKJPerMol,
      deltaHKJPerMol: item.deltaHKJPerMol,
      extentMol: extents[index] ?? 0,
    }))
    .filter((record) => Math.abs(record.extentMol) >= 1e-9);
  outcome.gasProducedMoles = gasProduced;
  outcome.solidProducedMoles = solidProduced;
  outcome.ventedMoles = vented;
  outcome.deltaTemperatureK = container.tempK - initialTemperatureK;
  recordReactionHistory(container, discovered, extents);
  return outcome;
}
