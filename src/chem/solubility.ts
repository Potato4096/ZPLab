/**
 * 难溶电解质的溶解平衡求解（T68，无 DOM 依赖）：
 *
 * 给定 [H⁺] 与溶液中原有离子总量，对容器中存在的各固相求其净溶解量 s_i（mol/L）：
 *
 *   Q_i = (f_M·T_M)^{a_i} · (f_X·T_X)^{b_i} = Ksp_i
 *
 * 其中 f 为游离形态在当前 [H⁺] 下的分布分数（强电解质离子 f = 1，OH⁻ 直接取 Kw/[H⁺]），
 * T 为该离子的总浓度 = 原溶液中的量 + 各固相按化学式计量数溶入的量。
 * 多个固相共享离子（如 AgCl 与 AgBr 共享 Ag⁺、各种碳酸盐共享 CO₃²⁻）时方程互相耦合，
 * 用带阻尼的牛顿法联立求解；单个固相用对分法求根（残差随 s 单调递增）。
 *
 * 边界：固相溶完为止（s_i ≤ 投料浓度），也可由过饱和溶液析出（s_i < 0，下限为耗尽溶液中的
 * 某离子）；不引入气相（CO₂、H₂S 逸出）与非羟基配合物（如银氨、铜氨）。两性氢氧化物
 * （Al(OH)₃、Zn(OH)₂）在强碱中的溶解已由羟基配离子链的阴离子形态（Al(OH)₄⁻、Zn(OH)₄²⁻）
 * 自动包含，无需额外方程（T69）。
 */

import { ION_SYSTEMS, SPECTATOR_IONS, type IonSystemDef } from '../data/ions';
import { SOLUBILITY_EQUILIBRIA, type SolubilityIonRef } from '../data/solubility';
import { getSubstance } from '../data/substances';
import { WATER_ION_PRODUCT, formFractions } from './ion-forms';

const NEWTON_MAX_ITERATIONS = 60;
const NEWTON_TOLERANCE = 1e-9;
const BISECTION_ITERATIONS = 90;

/** 容器中存在的固相（物质的量）。 */
export interface SolidPhaseAmount {
  substanceId: string;
  moles: number;
}

/** 某个固相达到溶解平衡后的状态。 */
export interface SolidDissolutionState {
  substanceId: string;
  ksp: number;
  /** 平衡时由固相净溶入液相的物质的量（mol）；负值表示由溶液析出到固相。 */
  netDissolvedMoles: number;
  /** 固相是否仍有剩余（为 true 时溶液对该固相饱和）。 */
  saturated: boolean;
  /** 平衡时游离阳离子浓度（mol/L）。 */
  freeCationMolPerL: number;
  /** 平衡时游离阴离子浓度（mol/L）；氢氧化物为 OH⁻。 */
  freeAnionMolPerL: number;
}

export interface SolubilityEquilibriumResult {
  solids: SolidDissolutionState[];
  /** 包含固相溶入贡献后的各质子化体系总浓度（mol/L）。 */
  systemTotals: Map<string, number>;
  /** 包含固相溶入贡献后的各强电解质离子总浓度（mol/L）。 */
  spectatorTotals: Map<string, number>;
}

interface SolidModel {
  substanceId: string;
  ksp: number;
  cation: SolubilityIonRef;
  anion: SolubilityIonRef;
  cationCount: number;
  anionCount: number;
  /** 固相可溶入液相的浓度上限（mol/L）。 */
  inventoryConc: number;
  /** 净溶解浓度的下限（mol/L，负值；由溶液中可被消耗的离子总量决定）。 */
  lowerBound: number;
  /** 纯水溶解度的量级估计，用作初值与差分步长尺度。 */
  scale: number;
}

export interface SolveSolubilityParams {
  hydrogenIon: number;
  systemTotals: ReadonlyMap<string, number>;
  spectatorTotals: ReadonlyMap<string, number>;
  solids: readonly SolidPhaseAmount[];
  volumeL: number;
}

interface SolveContext {
  hydrogenIon: number;
  fractions: Map<string, number[]>;
  baseSystems: Map<string, number>;
  baseSpectators: Map<string, number>;
  models: SolidModel[];
  lnKsp: number[];
}

/** 物质是否有溶解平衡模型（带 Ksp 且登记了溶解方程）。 */
export function hasDissolutionModel(substanceId: string): boolean {
  const definition = SOLUBILITY_EQUILIBRIA[substanceId];
  const ksp = getSubstance(substanceId)?.ksp;
  return definition !== undefined && ksp !== undefined && ksp > 0;
}

function addContribution(
  ref: SolubilityIonRef,
  count: number,
  amount: number,
  systems: Map<string, number>,
  spectators: Map<string, number>,
): void {
  if (amount === 0) return;
  if (ref.kind === 'system') {
    systems.set(ref.systemId, (systems.get(ref.systemId) ?? 0) + count * amount);
  } else if (ref.kind === 'spectator') {
    spectators.set(ref.ionId, (spectators.get(ref.ionId) ?? 0) + count * amount);
  }
}

/** 某离子在当前总浓度与 [H⁺] 下的游离形态浓度；无该离子（浓度为 0）时返回 NaN。 */
function freeConcentration(
  ref: SolubilityIonRef,
  context: SolveContext,
  systems: Map<string, number>,
  spectators: Map<string, number>,
): number {
  if (ref.kind === 'hydroxide') return WATER_ION_PRODUCT / context.hydrogenIon;
  if (ref.kind === 'spectator') {
    const total = spectators.get(ref.ionId) ?? 0;
    return total > 0 ? total : Number.NaN;
  }
  const total = systems.get(ref.systemId) ?? 0;
  const fraction = context.fractions.get(ref.systemId)?.[ref.formIndex] ?? 0;
  const value = total * fraction;
  return value > 0 ? value : Number.NaN;
}

/** 体系在给定 [H⁺] 下的分布分数缓存。 */
function buildContext(params: SolveSolubilityParams): SolveContext {
  const baseSystems = new Map(params.systemTotals);
  const baseSpectators = new Map(params.spectatorTotals);
  const models: SolidModel[] = [];
  const systemIds = new Set<string>();
  for (const input of params.solids) {
    if (!(input.moles > 0) || !(params.volumeL > 0)) continue;
    const definition = SOLUBILITY_EQUILIBRIA[input.substanceId];
    const ksp = getSubstance(input.substanceId)?.ksp;
    if (!definition || !(ksp !== undefined && ksp > 0)) continue;
    const inventoryConc = input.moles / params.volumeL;
    const totalCount = definition.cationCount + definition.anionCount;
    const factor = definition.cationCount ** definition.cationCount * definition.anionCount ** definition.anionCount;
    const scale = (ksp / factor) ** (1 / totalCount);

    let lowerBound = 0;
    for (const [ref, count] of [
      [definition.cation, definition.cationCount],
      [definition.anion, definition.anionCount],
    ] as const) {
      if (ref.kind === 'hydroxide') continue;
      let available = 0;
      if (ref.kind === 'system') {
        available = params.systemTotals.get(ref.systemId) ?? 0;
        systemIds.add(ref.systemId);
      } else {
        available = params.spectatorTotals.get(ref.ionId) ?? 0;
      }
      lowerBound = Math.min(lowerBound, -(available / count));
    }
    models.push({
      substanceId: input.substanceId,
      ksp,
      cation: definition.cation,
      anion: definition.anion,
      cationCount: definition.cationCount,
      anionCount: definition.anionCount,
      inventoryConc,
      lowerBound,
      scale: Math.max(scale, 1e-300),
    });
  }
  const fractions = new Map<string, number[]>();
  for (const systemId of systemIds) {
    const definition = ION_SYSTEMS[systemId];
    if (definition) fractions.set(systemId, formFractions(definition, params.hydrogenIon));
  }
  return {
    hydrogenIon: params.hydrogenIon,
    fractions,
    baseSystems,
    baseSpectators,
    models,
    lnKsp: models.map((model) => Math.log(model.ksp)),
  };
}

/** 计算全部固相取给定净溶解量时的总浓度图与各固相残差（ln Q − ln Ksp）。 */
function residualsAt(
  modelIndices: readonly number[],
  amounts: readonly number[],
  context: SolveContext,
): number[] | null {
  const systems = new Map(context.baseSystems);
  const spectators = new Map(context.baseSpectators);
  for (let index = 0; index < context.models.length; index += 1) {
    const model = context.models[index] as SolidModel;
    const amount = amounts[index] as number;
    addContribution(model.cation, model.cationCount, amount, systems, spectators);
    addContribution(model.anion, model.anionCount, amount, systems, spectators);
  }
  const residuals: number[] = [];
  for (const index of modelIndices) {
    const model = context.models[index] as SolidModel;
    const freeCation = freeConcentration(model.cation, context, systems, spectators);
    const freeAnion = freeConcentration(model.anion, context, systems, spectators);
    if (Number.isNaN(freeCation) || Number.isNaN(freeAnion)) return null;
    const lnQ = model.cationCount * Math.log(freeCation) + model.anionCount * Math.log(freeAnion);
    residuals.push(lnQ - (context.lnKsp[index] as number));
  }
  return residuals;
}

/** 仅让单个固相溶入原溶液时的残差，供初值估计与单固相求根使用。 */
function singleResidual(amount: number, model: SolidModel, context: SolveContext): number {
  const systems = new Map(context.baseSystems);
  const spectators = new Map(context.baseSpectators);
  addContribution(model.cation, model.cationCount, amount, systems, spectators);
  addContribution(model.anion, model.anionCount, amount, systems, spectators);
  const freeCation = freeConcentration(model.cation, context, systems, spectators);
  const freeAnion = freeConcentration(model.anion, context, systems, spectators);
  if (Number.isNaN(freeCation) || Number.isNaN(freeAnion)) return Number.NEGATIVE_INFINITY;
  return (
    model.cationCount * Math.log(freeCation) +
    model.anionCount * Math.log(freeAnion) -
    Math.log(model.ksp)
  );
}

/** 单固相在 [下限, 投料浓度] 内的根；全部溶完仍未饱和时返回投料浓度。 */
function singleSolidAmount(model: SolidModel, context: SolveContext): number {
  let high = model.inventoryConc;
  const highResidual = singleResidual(high, model, context);
  if (!(highResidual > 0)) return high;
  let low = model.lowerBound;
  let lowResidual = singleResidual(low, model, context);
  if (lowResidual > 0) return low;
  for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
    const mid = (low + high) / 2;
    const midResidual = singleResidual(mid, model, context);
    if (midResidual > 0) {
      high = mid;
    } else {
      low = mid;
      lowResidual = midResidual;
    }
  }
  return (low + high) / 2;
}

function residualNorm(residuals: readonly number[]): number {
  let total = 0;
  for (const value of residuals) total += Math.abs(value);
  return total;
}

/** 高斯消元（列主元）解 A·x = b；奇异时返回 null。 */
function solveLinearSystem(matrix: number[][], rhs: readonly number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, index) => [...row, rhs[index] as number]);
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotAbs = Math.abs(a[col]?.[col] ?? 0);
    for (let row = col + 1; row < n; row += 1) {
      const candidate = Math.abs(a[row]?.[col] ?? 0);
      if (candidate > pivotAbs) {
        pivotAbs = candidate;
        pivotRow = row;
      }
    }
    if (!(pivotAbs > 1e-300)) return null;
    if (pivotRow !== col) {
      const temp = a[col] as number[];
      a[col] = a[pivotRow] as number[];
      a[pivotRow] = temp;
    }
    const pivot = a[col]?.[col] as number;
    for (let row = col + 1; row < n; row += 1) {
      const factor = (a[row]?.[col] as number) / pivot;
      if (factor === 0) continue;
      for (let k = col; k <= n; k += 1) {
        (a[row] as number[])[k] = ((a[row] as number[])[k] as number) - factor * ((a[col] as number[])[k] as number);
      }
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = a[row]?.[n] as number;
    for (let col = row + 1; col < n; col += 1) sum -= (a[row]?.[col] as number) * (x[col] as number);
    x[row] = sum / (a[row]?.[row] as number);
  }
  return x;
}

/** 对当前活跃固相联立求解（阻尼牛顿法），fixedAmounts 为已固定固相的溶解量。 */
function solveActive(
  active: readonly number[],
  fixedAmounts: readonly number[],
  context: SolveContext,
): { amounts: number[]; converged: boolean } {
  const amounts = fixedAmounts.slice();
  for (const index of active) {
    const model = context.models[index] as SolidModel;
    amounts[index] = singleSolidAmount(model, context);
  }
  let residuals = residualsAt(active, amounts, context);
  if (!residuals) return { amounts, converged: false };
  for (let iteration = 0; iteration < NEWTON_MAX_ITERATIONS; iteration += 1) {
    let maxAbs = 0;
    for (const value of residuals) maxAbs = Math.max(maxAbs, Math.abs(value));
    if (maxAbs < NEWTON_TOLERANCE) return { amounts, converged: true };
    const n = active.length;
    const jacobian: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let col = 0; col < n; col += 1) {
      const index = active[col] as number;
      const model = context.models[index] as SolidModel;
      const base = amounts[index] as number;
      let delta = Math.max(Math.abs(base) * 1e-6, model.scale * 1e-8, 1e-300);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const probe = amounts.slice();
        probe[index] = base + delta;
        let probeResiduals = residualsAt(active, probe, context);
        let usedDelta = delta;
        if (!probeResiduals) {
          probe[index] = base - delta;
          probeResiduals = residualsAt(active, probe, context);
          usedDelta = -delta;
        }
        if (probeResiduals) {
          for (let row = 0; row < n; row += 1) {
            (jacobian[row] as number[])[col] =
              ((probeResiduals[row] as number) - (residuals[row] as number)) / usedDelta;
          }
          break;
        }
        delta /= 16;
      }
    }
    const step = solveLinearSystem(
      jacobian,
      residuals.map((value) => -value),
    );
    if (!step) break;
    const currentNorm = residualNorm(residuals);
    let alpha = 1;
    let accepted = false;
    for (let attempt = 0; attempt < 36; attempt += 1) {
      const trial = amounts.slice();
      for (let j = 0; j < n; j += 1) {
        const index = active[j] as number;
        trial[index] = (amounts[index] as number) + alpha * (step[j] as number);
      }
      const trialResiduals = residualsAt(active, trial, context);
      if (trialResiduals && residualNorm(trialResiduals) < currentNorm) {
        for (let j = 0; j < n; j += 1) amounts[active[j] as number] = trial[active[j] as number] as number;
        residuals = trialResiduals;
        accepted = true;
        break;
      }
      alpha *= 0.5;
    }
    if (!accepted) break;
  }
  return { amounts, converged: false };
}

/**
 * 对给定的 [H⁺] 求解全部固相的溶解平衡。
 * 返回包含固相贡献的总浓度与各固相状态（净溶解量、是否饱和、游离离子浓度）。
 */
export function solveSolubilityEquilibrium(params: SolveSolubilityParams): SolubilityEquilibriumResult {
  const context = buildContext(params);
  const models = context.models;
  const amounts = new Array<number>(models.length).fill(0);
  const clamped = new Array<boolean>(models.length).fill(false);
  let active = models.map((_, index) => index);
  for (let round = 0; round <= models.length; round += 1) {
    if (active.length === 0) break;
    const solved = solveActive(active, amounts, context);
    const solution = solved.amounts;
    let clampedIndex = -1;
    let clampedValue = 0;
    for (const index of active) {
      const model = models[index] as SolidModel;
      const value = solution[index] as number;
      if (value > model.inventoryConc * (1 + 1e-9)) {
        clampedIndex = index;
        clampedValue = model.inventoryConc;
        break;
      }
      if (value < model.lowerBound - Math.max(1e-15, Math.abs(model.lowerBound) * 1e-9)) {
        clampedIndex = index;
        clampedValue = model.lowerBound;
        break;
      }
    }
    if (clampedIndex >= 0) {
      amounts[clampedIndex] = clampedValue;
      clamped[clampedIndex] = true;
      active = active.filter((index) => index !== clampedIndex);
      continue;
    }
    for (const index of active) {
      amounts[index] = solution[index] as number;
    }
    break;
  }
  // 饱和判定：固相未溶完（且未因耗尽溶液中的离子被夹在下限）时 Q = Ksp，视为饱和
  const saturated = models.map((model, index) => {
    if (clamped[index]) return false;
    const amount = amounts[index] as number;
    if (amount < model.inventoryConc * (1 - 1e-9)) return true;
    const residual = residualsAt([index], amounts, context);
    return !(residual !== null && (residual[0] as number) < -1e-8);
  });

  const finalSystems = new Map(context.baseSystems);
  const finalSpectators = new Map(context.baseSpectators);
  for (let index = 0; index < models.length; index += 1) {
    const model = models[index] as SolidModel;
    addContribution(model.cation, model.cationCount, amounts[index] as number, finalSystems, finalSpectators);
    addContribution(model.anion, model.anionCount, amounts[index] as number, finalSystems, finalSpectators);
  }

  const solids: SolidDissolutionState[] = models.map((model, index) => {
    const amount = amounts[index] as number;
    const freeCation = freeConcentration(model.cation, context, finalSystems, finalSpectators);
    const freeAnion = freeConcentration(model.anion, context, finalSystems, finalSpectators);
    return {
      substanceId: model.substanceId,
      ksp: model.ksp,
      netDissolvedMoles: amount * params.volumeL,
      saturated: saturated[index] as boolean,
      freeCationMolPerL: Number.isNaN(freeCation) ? 0 : freeCation,
      freeAnionMolPerL: Number.isNaN(freeAnion) ? 0 : freeAnion,
    };
  });

  return { solids, systemTotals: finalSystems, spectatorTotals: finalSpectators };
}

/** 供调试与测试：体系在给定 [H⁺] 下的分布分数。 */
export function fractionsAt(systemId: string, hydrogenIon: number): number[] | undefined {
  const definition: IonSystemDef | undefined = ION_SYSTEMS[systemId];
  return definition ? formFractions(definition, hydrogenIon) : undefined;
}

/** 供调试与测试：强电解质离子电荷。 */
export function spectatorCharge(ionId: string): number | undefined {
  return SPECTATOR_IONS[ionId]?.charge;
}
