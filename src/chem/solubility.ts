/**
 * 难溶电解质的溶解平衡与配位平衡求解（T68 / T70，无 DOM 依赖）：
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
 * 配位（T70 / T72）：金属中心（如 Ag⁺、Cu²⁺、Zn²⁺、Cu⁺）与配体（如 NH₃、Cl⁻、Br⁻、I⁻）形成配离子时，
 * 游离金属浓度取配位分布后的游离离子（`complexation.ts` 的 metalDistribution），
 * 配体游离浓度由物料衡算  T_配体 = 游离配体总量 + Σ n·[ML_n]  决定：
 * 在给定 [H⁺] 下对游离配体总量做对数对分（残差随游离量单调递增），每个试值内层解一次
 * 固相溶解。中性配体（NH₃）的总量就是投料量；强电解质配体（Cl⁻、Br⁻、I⁻）的总量还包括
 * 难溶盐（AgCl、AgBr、AgI、CuCl 等）溶解带入的部分，因此需要把固相溶入贡献一并计入物料衡算
 * （T72）。这样 AgCl 在氨水中因生成 Ag(NH₃)₂⁺ 而溶解、AgBr / AgI 只微溶、AgCl / AgBr / AgI
 * 在浓卤离子中生成 AgCl₂⁻ / AgBr₂⁻ / AgI₂⁻ 而配位溶解、CuCl 溶于浓氯离子生成 CuCl₂⁻ 等结果
 * 都由 β 与 Ksp 自动给出，不写任何个别反应规则。
 *
 * 边界：固相溶完为止（s_i ≤ 投料浓度），也可由过饱和溶液析出（s_i < 0，下限为耗尽溶液中的
 * 某离子）；不引入气相（CO₂、H₂S 逸出）与混合配体配合物（只计单一配体的配离子）；
 * 配体须由投料带入（固相自身溶出的微量配体不参与配位）。
 * 两性氢氧化物（Al(OH)₃、Zn(OH)₂）在强碱中的溶解已由羟基配离子链的阴离子形态
 * （Al(OH)₄⁻、Zn(OH)₄²⁻）自动包含，无需额外方程（T69）。
 */

import { LIGAND_DEFS, COMPLEX_CENTERS, centerKey, ligandFreeFraction, metalDistribution, spectatorCenter, systemCenter, type MetalDistribution } from './complexation';
import type { LigandDef } from '../data/complexes';
import { ION_SYSTEMS, SPECTATOR_IONS } from '../data/ions';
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

/** 某配体在平衡时的游离状态（游离量 = 体系中未与金属配位的部分，含中性配体的共轭酸）。 */
export interface LigandEquilibriumState {
  ligandId: string;
  label: string;
  /** 游离配体总浓度（中性配体为 NH₄⁺ + NH₃ 等体系总量，强电解质配体即游离离子浓度，mol/L）。 */
  freeSystemMolPerL: number;
  /** 游离配体分子（强电解质配体即游离离子）浓度，mol/L。 */
  freeMoleculeMolPerL: number;
}

export interface SolubilityEquilibriumResult {
  solids: SolidDissolutionState[];
  /** 包含固相溶入贡献后的各质子化体系总浓度（mol/L）。 */
  systemTotals: Map<string, number>;
  /** 包含固相溶入贡献后的各强电解质离子总浓度（mol/L）。 */
  spectatorTotals: Map<string, number>;
  /** 溶液中存在配体体系时的游离配体状态（没有则不列）。 */
  ligands: LigandEquilibriumState[];
  /** 存在游离配体时各金属中心的配位分布（键为 centerKey）；没有游离配体时为空。 */
  metalDistributions: Map<string, MetalDistribution>;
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
  baseSystems: Map<string, number>;
  baseSpectators: Map<string, number>;
  models: SolidModel[];
  lnKsp: number[];
  /** 游离配体分子浓度（mol/L），键为配体 id。 */
  ligandMolPerL: Map<string, number>;
  /** 作为游离配体参与配位的强电解质离子（如 Cl⁻）的游离浓度（mol/L），键为离子 id。 */
  ligandFreeSpectator: Map<string, number>;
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

/** 某离子在当前总浓度、[H⁺] 与游离配体浓度下的游离形态浓度；无该离子（浓度为 0）时返回 NaN。 */
function freeConcentration(
  ref: SolubilityIonRef,
  context: SolveContext,
  systems: Map<string, number>,
  spectators: Map<string, number>,
): number {
  if (ref.kind === 'hydroxide') return WATER_ION_PRODUCT / context.hydrogenIon;
  if (ref.kind === 'spectator') {
    // 作为配体的强电解质离子（Cl⁻、Br⁻、I⁻ 等）参与 Ksp 时取游离（未配位）部分，
    // 与配体物料衡算中的游离量一致；其余强电解质离子全部以游离形式存在，取分析总量
    const freeLigand = context.ligandFreeSpectator.get(ref.ionId);
    if (freeLigand !== undefined) return freeLigand > 0 ? freeLigand : Number.NaN;
    const total = spectators.get(ref.ionId) ?? 0;
    if (!(total > 0)) return Number.NaN;
    const distribution = metalDistribution(spectatorCenter(ref.ionId), total, context.hydrogenIon, context.ligandMolPerL);
    const value = distribution.uncomplexedFormMolPerL[0] ?? 0;
    return value > 0 ? value : Number.NaN;
  }
  const total = systems.get(ref.systemId) ?? 0;
  if (!(total > 0)) return Number.NaN;
  const distribution = metalDistribution(systemCenter(ref.systemId), total, context.hydrogenIon, context.ligandMolPerL);
  const value = distribution.uncomplexedFormMolPerL[ref.formIndex] ?? 0;
  return value > 0 ? value : Number.NaN;
}

/** 体系在给定 [H⁺]、游离配体浓度与作为配体的强电解质离子游离浓度下的求解上下文。 */
function buildContext(
  params: SolveSolubilityParams,
  ligandMolPerL: Map<string, number>,
  ligandFreeSpectator: Map<string, number>,
): SolveContext {
  const baseSystems = new Map(params.systemTotals);
  const baseSpectators = new Map(params.spectatorTotals);
  const models: SolidModel[] = [];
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
  return {
    hydrogenIon: params.hydrogenIon,
    baseSystems,
    baseSpectators,
    models,
    lnKsp: models.map((model) => Math.log(model.ksp)),
    ligandMolPerL,
    ligandFreeSpectator,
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
 * 在给定 [H⁺] 与各配体的游离总量（`freeLigandTotals`，键为配体 id）下求解全部固相的溶解平衡。
 * `listedLigandIds` 为需要计入配位平衡并报告的配体（中性配体体系与当前确有金属中心配位的
 * 强电解质配体）。返回结果与各配体在平衡组成中的分析总浓度（含固相溶入的配体量、未扣结合量）。
 */
interface CoreSolution {
  result: SolubilityEquilibriumResult;
  /** 各配体在平衡组成中的分析总浓度（mol/L，含固相溶入的配体，未扣配位消耗），键为配体 id。 */
  analyticalLigandTotals: Map<string, number>;
}

function solveCore(
  params: SolveSolubilityParams,
  freeLigandTotals: ReadonlyMap<string, number>,
  listedLigandIds: ReadonlySet<string>,
): CoreSolution {
  const ligandMolPerL = new Map<string, number>();
  const ligandFreeSpectator = new Map<string, number>();
  const ligands: LigandEquilibriumState[] = [];
  for (const ligand of LIGAND_DEFS) {
    if (!listedLigandIds.has(ligand.id)) continue;
    const freeTotal = freeLigandTotals.get(ligand.id) ?? 0;
    if (!(freeTotal > 0)) continue;
    const freeMolecule = freeTotal * ligandFreeFraction(ligand, params.hydrogenIon);
    ligandMolPerL.set(ligand.id, freeMolecule);
    if (ligand.source.kind === 'spectator') ligandFreeSpectator.set(ligand.source.ionId, freeMolecule);
    ligands.push({
      ligandId: ligand.id,
      label: ligand.label,
      freeSystemMolPerL: freeTotal,
      freeMoleculeMolPerL: freeMolecule,
    });
  }
  const context = buildContext(params, ligandMolPerL, ligandFreeSpectator);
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
  // 配体只保留未配位的游离部分（已配位的配体计入 metalDistributions 的配离子中），
  // 这样电荷守恒与离子列表使用的都是游离配体（中性配体含其共轭酸，阴离子配体即游离离子）的平衡浓度。
  // 同时记下配体在平衡组成中的分析总浓度（含固相溶入的配体量），供配体物料衡算检验残差。
  const analyticalLigandTotals = new Map<string, number>();
  for (const ligand of LIGAND_DEFS) {
    if (!listedLigandIds.has(ligand.id)) continue;
    const freeTotal = freeLigandTotals.get(ligand.id) ?? 0;
    if (ligand.source.kind === 'system') {
      const systemId = ligand.source.systemId;
      if (!finalSystems.has(systemId)) continue;
      analyticalLigandTotals.set(ligand.id, finalSystems.get(systemId) ?? 0);
      finalSystems.set(systemId, freeTotal);
    } else {
      const ionId = ligand.source.ionId;
      if (!finalSpectators.has(ionId)) continue;
      analyticalLigandTotals.set(ligand.id, finalSpectators.get(ionId) ?? 0);
      finalSpectators.set(ionId, freeTotal);
    }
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

  const metalDistributions = new Map<string, MetalDistribution>();
  if (ligandMolPerL.size > 0) {
    for (const entry of COMPLEX_CENTERS) {
      const total =
        entry.center.kind === 'system'
          ? (finalSystems.get(entry.center.systemId) ?? 0)
          : (finalSpectators.get(entry.center.ionId) ?? 0);
      if (!(total > 0)) continue;
      metalDistributions.set(
        entry.key,
        metalDistribution(entry.center, total, params.hydrogenIon, ligandMolPerL),
      );
    }
  }

  return {
    result: {
      solids,
      systemTotals: finalSystems,
      spectatorTotals: finalSpectators,
      ligands,
      metalDistributions,
    },
    analyticalLigandTotals,
  };
}

/** 可能提供金属中心的键：原溶液中已有的离子体系 / 强电解质离子，以及可能溶出的固相离子。 */
function potentialCenterKeys(params: SolveSolubilityParams): Set<string> {
  const keys = new Set<string>();
  for (const [systemId, concentration] of params.systemTotals) {
    if (concentration > 0) keys.add(centerKey(systemCenter(systemId)));
  }
  for (const [ionId, concentration] of params.spectatorTotals) {
    if (concentration > 0) keys.add(centerKey(spectatorCenter(ionId)));
  }
  for (const input of params.solids) {
    if (!(input.moles > 0) || !(params.volumeL > 0)) continue;
    const definition = SOLUBILITY_EQUILIBRIA[input.substanceId];
    const ksp = getSubstance(input.substanceId)?.ksp;
    if (!definition || !(ksp !== undefined && ksp > 0)) continue;
    for (const ref of [definition.cation, definition.anion]) {
      if (ref.kind === 'system') keys.add(centerKey(systemCenter(ref.systemId)));
      else if (ref.kind === 'spectator') keys.add(centerKey(spectatorCenter(ref.ionId)));
    }
  }
  return keys;
}

/** 某配体由投料带入的总浓度（mol/L）：中性配体为对应质子化体系总量，强电解质配体为对应离子总量。 */
function ligandBaseTotal(params: SolveSolubilityParams, ligand: LigandDef): number {
  return ligand.source.kind === 'system'
    ? (params.systemTotals.get(ligand.source.systemId) ?? 0)
    : (params.spectatorTotals.get(ligand.source.ionId) ?? 0);
}

/** 固相全部溶完时最多能带入液相的配体浓度（mol/L）：强电解质配体可能是某些难溶盐的组成离子。 */
function solidLigandCapacity(params: SolveSolubilityParams, ligand: LigandDef): number {
  if (ligand.source.kind !== 'spectator') return 0;
  const ionId = ligand.source.ionId;
  let capacity = 0;
  for (const input of params.solids) {
    if (!(input.moles > 0) || !(params.volumeL > 0)) continue;
    if (!hasDissolutionModel(input.substanceId)) continue;
    const definition = SOLUBILITY_EQUILIBRIA[input.substanceId];
    if (!definition) continue;
    const concentration = input.moles / params.volumeL;
    for (const [ref, count] of [
      [definition.cation, definition.cationCount],
      [definition.anion, definition.anionCount],
    ] as const) {
      if (ref.kind === 'spectator' && ref.ionId === ionId) capacity += count * concentration;
    }
  }
  return capacity;
}

/** 平衡结果中与某配体结合的配体总量（mol/L，= Σ n·[ML_n]）。 */
function ligandBoundAmount(result: SolubilityEquilibriumResult, ligandId: string): number {
  let bound = 0;
  for (const distribution of result.metalDistributions.values()) {
    for (const complex of distribution.complexes) {
      if (complex.definition.ligandId === ligandId) {
        bound += complex.definition.ligandCount * complex.concentrationMolPerL;
      }
    }
  }
  return bound;
}

/**
 * 在给定 [H⁺] 下对单个配体做物料衡算，更新并返回其游离总量（mol/L）。
 * 残差 = 游离总量 + 已配位总量 − 平衡组成中的配体分析总量（含固相溶入的配体）。
 * 中性配体（NH₃）的分析总量就是投料量，退化为 T70 的 T_L = 游离 + Σn·[ML_n]；
 * 强电解质配体（Cl⁻、Br⁻、I⁻）的分析总量还会随难溶盐溶解带入，残差仍随游离量单调递增，
 * 同样用对数对分求解（上界 = 投料量 + 固相全溶可带入量；上界处已无明显配位时直接取上界）。
 */
function relaxLigand(
  params: SolveSolubilityParams,
  ligand: LigandDef,
  listedLigandIds: ReadonlySet<string>,
  freeLigandTotals: Map<string, number>,
): number {
  const upper = ligandBaseTotal(params, ligand) + solidLigandCapacity(params, ligand);
  const tolerance = Math.max(upper * 1e-13, 1e-300);
  const residualAt = (freeTotal: number): number => {
    freeLigandTotals.set(ligand.id, freeTotal);
    const core = solveCore(params, freeLigandTotals, listedLigandIds);
    const analytical = core.analyticalLigandTotals.get(ligand.id) ?? 0;
    return freeTotal + ligandBoundAmount(core.result, ligand.id) - analytical;
  };
  freeLigandTotals.set(ligand.id, upper);
  if (!(residualAt(upper) > tolerance)) return upper;
  let logLow = Math.log10(Math.max(upper * 1e-45, 1e-300));
  let logHigh = Math.log10(upper);
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const logMid = (logLow + logHigh) / 2;
    const freeTotal = 10 ** logMid;
    const residual = residualAt(freeTotal);
    if (Math.abs(residual) <= tolerance) return freeTotal;
    if (residual > 0) logHigh = logMid;
    else logLow = logMid;
    if (logHigh - logLow < 1e-13) break;
  }
  return 10 ** ((logLow + logHigh) / 2);
}

/**
 * 对给定的 [H⁺] 求解全部固相的溶解平衡（含配体的配位平衡与物料衡算）。
 * 返回包含固相贡献的总浓度、各固相状态（净溶解量、是否饱和、游离离子浓度）、
 * 游离配体状态与各金属中心的配位分布。
 */
export function solveSolubilityEquilibrium(params: SolveSolubilityParams): SolubilityEquilibriumResult {
  const potential = potentialCenterKeys(params);
  // 参与物料衡算的配体：有投料、且溶液中（或可能溶出的固相中）存在能与它配位的金属中心
  const relevant = LIGAND_DEFS.filter((ligand) => {
    if (!(ligandBaseTotal(params, ligand) > 0)) return false;
    return COMPLEX_CENTERS.some(
      (entry) => potential.has(entry.key) && entry.complexes.some((complex) => complex.ligandId === ligand.id),
    );
  });
  // 需要报告的配体：中性配体体系（如氨水）有投料就列出；强电解质配体（Cl⁻、Br⁻、I⁻）只在确有
  // 可配位金属中心时列出，普通氯化钠 / 盐酸溶液不会因此出现“配位平衡”区块
  const listed = new Set<string>();
  const freeLigandTotals = new Map<string, number>();
  for (const ligand of LIGAND_DEFS) {
    const base = ligandBaseTotal(params, ligand);
    if (!(base > 0)) continue;
    freeLigandTotals.set(ligand.id, base);
    if (ligand.source.kind === 'system') listed.add(ligand.id);
  }
  for (const ligand of relevant) listed.add(ligand.id);
  if (relevant.length === 0) return solveCore(params, freeLigandTotals, listed).result;

  for (let round = 0; round < 4; round += 1) {
    let changed = false;
    for (const ligand of relevant) {
      const previous = freeLigandTotals.get(ligand.id) ?? 0;
      const next = relaxLigand(params, ligand, listed, freeLigandTotals);
      freeLigandTotals.set(ligand.id, next);
      if (!(previous > 0) || Math.abs(next - previous) > 1e-10 * Math.max(next, previous)) changed = true;
    }
    if (!changed || relevant.length === 1) break;
  }
  return solveCore(params, freeLigandTotals, listed).result;
}

/** 供调试与测试：体系在给定 [H⁺] 下的分布分数。 */
export function fractionsAt(systemId: string, hydrogenIon: number): number[] | undefined {
  const definition = ION_SYSTEMS[systemId];
  return definition ? formFractions(definition, hydrogenIon) : undefined;
}

/** 供调试与测试：强电解质离子电荷。 */
export function spectatorCharge(ionId: string): number | undefined {
  return SPECTATOR_IONS[ionId]?.charge;
}
