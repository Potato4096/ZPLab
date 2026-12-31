/**
 * 化学动力学：把配平反应连同速率参数放进“化学容器”中按时间积分推进。
 *
 * 净速率采用热力学一致的形式：
 *   dξ/dt = k(T)·V·( Π_react a^|ν| − Π_prod a^ν / K(T) ) = k(T)·V·Π_react a^|ν|·(1 − Q/K)
 * 其中 k(T) 由阿伦尼乌斯关系随温度修正，K(T) 来自 `equilibrium.ts`。
 * 每个时间步按最大子步长细分，显式推进；单步进度不超过限制反应物现有量的一半，
 * 保证任何物质的摩尔数都不会变为负数。放热 / 吸热按 ΔrH° 与溶液热容更新温度；
 * 气体按顶空体积产生分压，超过设定压强时按比例逸出；固体产物按析出量记录。
 *
 * 该模块纯计算、无 DOM 依赖，供实验台接入与后续教学面板复用。
 */

import { standardEnthalpyChangeKJPerMol, type BalancedReaction } from './balance';
import {
  GAS_CONSTANT_J_PER_MOL_K,
  GAS_CONSTANT_L_BAR_PER_MOL_K,
  STANDARD_TEMPERATURE_K,
  equilibriumConstant,
  signedTerms,
  speciesActivity,
  type SolutionContext,
} from './equilibrium';
import { getSubstance } from '../data/substances';

/** 298.15 K 下的默认表观速率常数（mol/(L·s)）：各反应物活度为 1 时每秒每升转化的物质的量。 */
export const DEFAULT_RATE_CONSTANT_MOL_PER_L_S = 1;
/** 默认活化能（kJ/mol），用于阿伦尼乌斯温度修正。 */
export const DEFAULT_ACTIVATION_ENERGY_KJ_PER_MOL = 50;
/** 水溶液默认比热容（J/(mL·K)），用于估算温度变化。 */
export const DEFAULT_SPECIFIC_HEAT_J_PER_ML_K = 4.18;
/** 开放体系默认逸出压强（bar）：顶空中气体总压超过它时按比例逸出。 */
export const DEFAULT_VENT_PRESSURE_BAR = 1;
/** 积分的最大子步长（s）。 */
export const MAX_SUBSTEP_SECONDS = 0.004;
/** 单个时间步最多细分的子步数。 */
export const MAX_SUBSTEPS_PER_STEP = 32;
/** 物质摩尔数的数值下限（mol）：低于它的残留量在步进后清除，避免负浓度与数值发散。 */
export const SPECIES_FLOOR_MOLES = 1e-12;
/** 温度安全范围（K）。 */
export const MIN_TEMPERATURE_K = 50;
export const MAX_TEMPERATURE_K = 5000;

/** 放入容器中参与积分的一个反应及其动力学参数。 */
export interface VesselReaction {
  reaction: BalancedReaction;
  /** 298.15 K 下的表观速率常数（mol/(L·s)），缺省 1。 */
  rateConstant?: number;
  /** 活化能（kJ/mol），缺省 50；0 表示速率不随温度变化。 */
  activationEnergyKJPerMol?: number;
}

/** 化学容器的状态：溶液体积、顶空体积、温度与各物质摩尔数。 */
export interface ChemicalVessel {
  /** 液相（或反应有效）体积（L）。 */
  volumeL: number;
  /** 顶空体积（L）；为 0 时气体一生成就逸出。 */
  headspaceL: number;
  temperatureK: number;
  /** 各物质摩尔数（mol）；只保留大于 0 的项。 */
  amounts: Record<string, number>;
}

export interface StepOptions {
  /** 气体总压超过此值时逸出（bar）；Infinity 表示密封，缺省 1 bar。 */
  ventPressureBar?: number;
  /** 溶液热容（J/K）；缺省按 4.18 J/(mL·K) × 液相体积估算。 */
  heatCapacityJPerK?: number;
  /** 是否允许反应热改变温度，缺省 true。 */
  thermal?: boolean;
  /** 最大子步长（s），缺省 0.004。 */
  maxSubstepSeconds?: number;
  /** 单步最多子步数，缺省 32。 */
  maxSubsteps?: number;
}

export interface StepResult {
  /** 实际推进的时长（s）。 */
  dtSeconds: number;
  substeps: number;
  /** 与传入 reactions 一一对应的净反应进度（mol，正为正向）。 */
  extents: number[];
  /** 本步净生成的气体摩尔数，按物质汇总（用于气泡现象与读数）。 */
  gasProducedMoles: Record<string, number>;
  /** 本步净析出的固体摩尔数，按物质汇总（用于沉淀现象与读数）。 */
  solidProducedMoles: Record<string, number>;
  /** 本步逸出的气体摩尔数，按物质汇总。 */
  ventedMoles: Record<string, number>;
  /** 本步温度变化（K，放热为正）。 */
  deltaTemperatureK: number;
  /** 步进结束时各反应的净速率绝对值都不超过 1e-9 mol/s（已达平衡或反应物耗尽）。 */
  settled: boolean;
}

const SETTLED_RATE_THRESHOLD_MOL_PER_S = 1e-9;

/** 创建一个化学容器；未知物质、非正摩尔数会被忽略。 */
export function createVessel(init: Partial<ChemicalVessel> = {}): ChemicalVessel {
  const volumeL = init.volumeL !== undefined && Number.isFinite(init.volumeL) && init.volumeL > 0 ? init.volumeL : 0.05;
  const headspaceL =
    init.headspaceL !== undefined && Number.isFinite(init.headspaceL) && init.headspaceL >= 0 ? init.headspaceL : 0.5;
  const temperatureK =
    init.temperatureK !== undefined && Number.isFinite(init.temperatureK) && init.temperatureK > 0
      ? init.temperatureK
      : STANDARD_TEMPERATURE_K;
  const amounts: Record<string, number> = {};
  for (const [id, moles] of Object.entries(init.amounts ?? {})) {
    if (getSubstance(id) && Number.isFinite(moles) && moles > 0) amounts[id] = moles;
  }
  return { volumeL, headspaceL, temperatureK, amounts };
}

/** 深拷贝容器状态，便于在命令撤销 / 求解前保存快照。 */
export function cloneVessel(vessel: ChemicalVessel): ChemicalVessel {
  return {
    volumeL: vessel.volumeL,
    headspaceL: vessel.headspaceL,
    temperatureK: vessel.temperatureK,
    amounts: { ...vessel.amounts },
  };
}

/** 由容器状态得到活度计算上下文。 */
export function vesselContext(vessel: ChemicalVessel): SolutionContext {
  return { volumeL: vessel.volumeL, headspaceL: vessel.headspaceL, temperatureK: vessel.temperatureK };
}

/** 容器中某物质的总摩尔数（缺省为 0）。 */
export function vesselMoles(vessel: ChemicalVessel, substanceId: string): number {
  return vessel.amounts[substanceId] ?? 0;
}

/** 容器中某物质的量浓度（mol/L，仅水溶液相有意义；其余返回 0）。 */
export function vesselConcentrationM(vessel: ChemicalVessel, substanceId: string): number {
  const substance = getSubstance(substanceId);
  if (!substance || substance.phase !== 'aqueous' || !(vessel.volumeL > 0)) return 0;
  return (vessel.amounts[substanceId] ?? 0) / vessel.volumeL;
}

/** 容器顶空中某气体的分压（bar）；顶空为 0 时返回 0。 */
export function gasPartialPressureBar(vessel: ChemicalVessel, substanceId: string): number {
  const substance = getSubstance(substanceId);
  if (!substance || substance.phase !== 'gas' || !(vessel.headspaceL > 0)) return 0;
  const moles = vessel.amounts[substanceId] ?? 0;
  if (!(moles > 0)) return 0;
  return (moles * GAS_CONSTANT_L_BAR_PER_MOL_K * vessel.temperatureK) / vessel.headspaceL;
}

/** 容器顶空中所有气体的总压（bar）；顶空为 0 时返回 0。 */
export function totalGasPressureBar(vessel: ChemicalVessel): number {
  if (!(vessel.headspaceL > 0)) return 0;
  let moles = 0;
  for (const [id, amount] of Object.entries(vessel.amounts)) {
    if (getSubstance(id)?.phase === 'gas') moles += amount;
  }
  return (moles * GAS_CONSTANT_L_BAR_PER_MOL_K * vessel.temperatureK) / vessel.headspaceL;
}

/** 由阿伦尼乌斯关系计算给定温度下的表观速率常数 k(T)（mol/(L·s)）。 */
export function rateConstantAt(vesselReaction: VesselReaction, temperatureK: number): number {
  const k0 = vesselReaction.rateConstant ?? DEFAULT_RATE_CONSTANT_MOL_PER_L_S;
  if (!(k0 > 0) || !(temperatureK > 0)) return 0;
  const activationEnergy = vesselReaction.activationEnergyKJPerMol ?? DEFAULT_ACTIVATION_ENERGY_KJ_PER_MOL;
  if (!(activationEnergy > 0)) return k0;
  const exponent = -((activationEnergy * 1000) / GAS_CONSTANT_J_PER_MOL_K) * (1 / temperatureK - 1 / STANDARD_TEMPERATURE_K);
  return k0 * Math.exp(exponent);
}

/**
 * 某反应在当前容器状态下的净速率 dξ/dt（mol/s）：正为正向、负为逆向。
 * 活化能为 50 kJ/mol 时温度每升高 10 K 速率约增至 1.9 倍。
 */
export function reactionRate(vesselReaction: VesselReaction, vessel: ChemicalVessel): number {
  const reaction = vesselReaction.reaction;
  const terms = signedTerms(reaction);
  const k = rateConstantAt(vesselReaction, vessel.temperatureK);
  if (!(k > 0) || !(vessel.volumeL > 0)) return 0;

  let forward = 1;
  let reverse = 1;
  for (const term of terms) {
    const activity = speciesActivity(term.id, vessel.amounts[term.id] ?? 0, vesselContext(vessel));
    if (term.nu < 0) forward *= Math.pow(activity, -term.nu);
    else reverse *= Math.pow(activity, term.nu);
  }
  if (forward === 0 && reverse === 0) return 0;

  const constant = equilibriumConstant(reaction, vessel.temperatureK);
  if (constant === null) return 0;
  const kVolume = k * vessel.volumeL;
  // K 下溢为 0 时按极难正向（几乎不可逆）处理：逆向项除以极小数后溢出为极限值
  const effectiveK = constant > 0 ? constant : Number.MIN_VALUE;
  const forwardRate = forward > 0 ? kVolume * forward : 0;
  const reverseRate = reverse > 0 ? (kVolume * reverse) / effectiveK : 0;
  if (!Number.isFinite(forwardRate) || !Number.isFinite(reverseRate)) {
    if (forwardRate > reverseRate) return Number.MAX_VALUE;
    if (reverseRate > forwardRate) return -Number.MAX_VALUE;
    return 0;
  }
  return forwardRate - reverseRate;
}

function addToTotals(totals: Record<string, number>, id: string, delta: number): void {
  if (!(delta > 0)) return;
  totals[id] = (totals[id] ?? 0) + delta;
}

/**
 * 按给定时间步长推进容器内的全部反应。
 *
 * - 子步长不超过 `maxSubstepSeconds`，子步数不超过 `maxSubsteps`；
 * - 每个反应的单步进度被钳制在现有反应物 / 产物的一半以内，摩尔数不会变成负数；
 * - 放热（ΔrH° < 0）升温、吸热降温，温度限制在 50–5000 K；
 * - 顶空中气体总压超过 `ventPressureBar` 时按比例逸出；顶空体积为 0 时气体全部逸出；
 * - 步进结束后清除低于 `SPECIES_FLOOR_MOLES` 的残留量。
 */
export function stepChemicalVessel(
  vessel: ChemicalVessel,
  reactions: readonly VesselReaction[],
  dtSeconds: number,
  options: StepOptions = {},
): StepResult {
  const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
  const maxSubstep = Math.max(1e-4, options.maxSubstepSeconds ?? MAX_SUBSTEP_SECONDS);
  const maxSubsteps = Math.max(1, Math.floor(options.maxSubsteps ?? MAX_SUBSTEPS_PER_STEP));
  const substeps = dt > 0 ? Math.min(maxSubsteps, Math.max(1, Math.ceil(dt / maxSubstep))) : 0;
  const substepSeconds = substeps > 0 ? dt / substeps : 0;
  const thermal = options.thermal ?? true;
  const heatCapacityJPerK =
    options.heatCapacityJPerK ?? DEFAULT_SPECIFIC_HEAT_J_PER_ML_K * Math.max(0, vessel.volumeL) * 1000;
  const ventPressureBar = options.ventPressureBar ?? DEFAULT_VENT_PRESSURE_BAR;

  const totalExtents = reactions.map(() => 0);
  const gasProducedMoles: Record<string, number> = {};
  const solidProducedMoles: Record<string, number> = {};
  const ventedMoles: Record<string, number> = {};
  let deltaTemperatureK = 0;

  const prepared = reactions.map((vesselReaction) => ({
    vesselReaction,
    terms: signedTerms(vesselReaction.reaction),
    deltaHKJPerMol: standardEnthalpyChangeKJPerMol(vesselReaction.reaction) ?? 0,
  }));

  for (let substep = 0; substep < substeps; substep += 1) {
    for (let index = 0; index < prepared.length; index += 1) {
      const { vesselReaction, terms, deltaHKJPerMol } = prepared[index];
      let maxForward = Number.POSITIVE_INFINITY;
      let maxReverse = Number.POSITIVE_INFINITY;
      for (const term of terms) {
        const moles = vessel.amounts[term.id] ?? 0;
        if (term.nu < 0) maxForward = Math.min(maxForward, moles / -term.nu);
        else maxReverse = Math.min(maxReverse, moles / term.nu);
      }
      if (!Number.isFinite(maxForward)) maxForward = 0;
      if (!Number.isFinite(maxReverse)) maxReverse = 0;
      if (maxForward <= 0 && maxReverse <= 0) continue;

      const rate = reactionRate(vesselReaction, vessel);
      if (rate === 0 || Number.isNaN(rate)) continue;
      let extent = rate * substepSeconds;
      const limitForward = maxForward * 0.5;
      const limitReverse = maxReverse * 0.5;
      if (extent > limitForward) extent = limitForward;
      if (extent < -limitReverse) extent = -limitReverse;
      if (extent === 0) continue;

      for (const term of terms) {
        const delta = term.nu * extent;
        const next = (vessel.amounts[term.id] ?? 0) + delta;
        if (next > 0) vessel.amounts[term.id] = next;
        else delete vessel.amounts[term.id];
        if (delta > 0) {
          const phase = getSubstance(term.id)?.phase;
          if (phase === 'gas') addToTotals(gasProducedMoles, term.id, delta);
          else if (phase === 'solid') addToTotals(solidProducedMoles, term.id, delta);
        }
      }
      totalExtents[index] += extent;

      // 放热反应（ΔH < 0）正向进行时放热：heatJ = −ΔH·dξ
      const heatJ = -deltaHKJPerMol * 1000 * extent;
      if (thermal && heatCapacityJPerK > 0 && heatJ !== 0) {
        const nextTemperature = Math.min(
          MAX_TEMPERATURE_K,
          Math.max(MIN_TEMPERATURE_K, vessel.temperatureK + heatJ / heatCapacityJPerK),
        );
        deltaTemperatureK += nextTemperature - vessel.temperatureK;
        vessel.temperatureK = nextTemperature;
      }
    }

    if (!(vessel.headspaceL > 0)) {
      // 没有顶空：生成的气体立即逸出
      for (const id of Object.keys(vessel.amounts)) {
        if (getSubstance(id)?.phase !== 'gas') continue;
        addToTotals(ventedMoles, id, vessel.amounts[id]);
        delete vessel.amounts[id];
      }
    } else if (Number.isFinite(ventPressureBar) && ventPressureBar >= 0) {
      const pressure = totalGasPressureBar(vessel);
      if (pressure > ventPressureBar) {
        const keepRatio = pressure > 0 ? ventPressureBar / pressure : 0;
        for (const id of Object.keys(vessel.amounts)) {
          if (getSubstance(id)?.phase !== 'gas') continue;
          const before = vessel.amounts[id];
          const after = before * keepRatio;
          addToTotals(ventedMoles, id, before - after);
          if (after > SPECIES_FLOOR_MOLES) vessel.amounts[id] = after;
          else delete vessel.amounts[id];
        }
      }
    }

    for (const id of Object.keys(vessel.amounts)) {
      if (!(vessel.amounts[id] >= SPECIES_FLOOR_MOLES)) delete vessel.amounts[id];
    }
  }

  // 判断是否已无可观察变化：净速率很小，或速率方向上的反应物已经耗尽（进度被限制为 0）
  const effectiveRates = reactions.map((vesselReaction) => {
    const rate = reactionRate(vesselReaction, vessel);
    if (rate === 0 || Number.isNaN(rate)) return 0;
    let limiting = Number.POSITIVE_INFINITY;
    for (const term of signedTerms(vesselReaction.reaction)) {
      const moles = vessel.amounts[term.id] ?? 0;
      if (rate > 0 && term.nu < 0) limiting = Math.min(limiting, moles / -term.nu);
      if (rate < 0 && term.nu > 0) limiting = Math.min(limiting, moles / term.nu);
    }
    const available = Number.isFinite(limiting) ? limiting : 0;
    return available > 0 ? Math.abs(rate) : 0;
  });
  const settled = dt > 0 && effectiveRates.every((rate) => rate <= SETTLED_RATE_THRESHOLD_MOL_PER_S);

  return {
    dtSeconds: dt,
    substeps,
    extents: totalExtents,
    gasProducedMoles,
    solidProducedMoles,
    ventedMoles,
    deltaTemperatureK,
    settled,
  };
}
