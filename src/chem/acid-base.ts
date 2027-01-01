/**
 * 溶液酸碱平衡与离子组成（T67 / T68，无 DOM 依赖）：
 *
 * 由容器中实际存在的物质与其电离组成（`src/data/ions.ts`），以及容器中的难溶固体
 * （`src/data/solubility.ts` 的溶解方程与物质库 Ksp），在 298.15 K 下联立：
 *
 *   电荷守恒： [H⁺] − Kw/[H⁺] + Σ C_s · z̄_s([H⁺]) + Σ c_j · z_j = 0
 *   溶解平衡： Q_i = (f_M·T_M)^{a_i} · (f_X·T_X)^{b_i} ≤ Ksp_i（有固相剩余时取等号）
 *
 * 其中 z̄_s 是某质子化体系按当前 [H⁺] 加权的平均电荷（由各级 pKa 给出），C_s、c_j 是
 * 溶于液相的各质子化体系总量与强电解质离子；固相溶入的离子计入 C_s、c_j（`solubility.ts`）。
 * 外层在 [H⁺] 的对数坐标上对电荷守恒二分（电荷随 [H⁺] 单调），内层对给定 [H⁺] 解固相溶解量。
 * pH = −lg[H⁺]，并按 [H⁺] 与 [OH⁻] 的分布给出全部离子的浓度。
 *
 * 建模范围：以水为溶剂的稀溶液（25 ℃ 常数）；铝、锌计完整的羟基配离子链（含阴离子形态
 * Al(OH)₄⁻、Zn(OH)₃⁻、Zn(OH)₄²⁻，T69 起两性氢氧化物可在强碱中溶解），其余金属离子只计
 * 第一级水解；铬酸根 / 重铬酸根、氯酸根、高锰酸根等按强电解质离子计，不计其进一步缩合与水解；
 * 固相只计溶解 / 析出（不含气相逸出与氨 / 卤素等非羟基配合物）。
 */

import { ION_SYSTEMS, SPECTATOR_IONS, SUBSTANCE_IONIZATION, type IonSystemDef } from '../data/ions';
import { averageCharge, formFractions, WATER_ION_PRODUCT } from './ion-forms';
import {
  hasDissolutionModel,
  solveSolubilityEquilibrium,
  type SolidDissolutionState,
  type SolidPhaseAmount,
} from './solubility';

export { WATER_ION_PRODUCT };
/** 酸碱数据与计算的参考温度（K）。 */
export const ACID_BASE_REFERENCE_TEMPERATURE_K = 298.15;
/** pH 距 7 不超过此值时判为中性（考虑求解与数据精度）。 */
export const PH_NEUTRAL_TOLERANCE = 0.05;
/** 离子组成报告中忽略低于此浓度的离子（mol/L）。 */
export const ION_REPORT_MIN_CONCENTRATION_MOL_PER_L = 1e-6;
/** 离子组成报告最多列出的离子条数。 */
export const ION_REPORT_MAX_COUNT = 12;

const LOG_SEARCH_MIN = Math.log(1e-20);
const LOG_SEARCH_MAX = Math.log(100);
const BISECTION_ITERATIONS = 100;

export type SolutionAcidity = 'acidic' | 'neutral' | 'basic';

export interface SolutionIon {
  id: string;
  label: string;
  charge: number;
  /** 平衡浓度（mol/L）。 */
  concentrationMolPerL: number;
}

/** 溶液的酸碱平衡结果。 */
export interface SolutionAcidBase {
  /** pH = −lg[H⁺]，按 298.15 K 计算。 */
  pH: number;
  hydrogenIonMolPerL: number;
  hydroxideIonMolPerL: number;
  acidity: SolutionAcidity;
  /** 主要离子（按浓度从大到小，含 H⁺ 与 OH⁻）。 */
  ions: SolutionIon[];
  /** 容器中各难溶固体的溶解平衡状态（没有固相时为空）。 */
  solids: SolidDissolutionState[];
}

export function describeAcidity(acidity: SolutionAcidity): string {
  if (acidity === 'acidic') return '酸性';
  if (acidity === 'basic') return '碱性';
  return '中性';
}

interface SolutionTotals {
  systems: ReadonlyMap<string, number>;
  spectators: ReadonlyMap<string, number>;
  solidStates: SolidDissolutionState[];
}

function netCharge(totals: SolutionTotals, hydrogenIon: number): number {
  let total = hydrogenIon - WATER_ION_PRODUCT / hydrogenIon;
  for (const [systemId, concentration] of totals.systems) {
    const definition: IonSystemDef | undefined = ION_SYSTEMS[systemId];
    if (definition) total += concentration * averageCharge(definition, hydrogenIon);
  }
  for (const [ionId, concentration] of totals.spectators) {
    total += (SPECTATOR_IONS[ionId]?.charge ?? 0) * concentration;
  }
  return total;
}

/**
 * 由容器中已溶解物质的量、液相体积与存在的难溶固体，求溶液酸碱状态。
 * 不是水溶液（没有水或没有液相体积）时返回 undefined。
 */
export function computeSolutionAcidBase(
  amounts: Readonly<Record<string, number>>,
  volumeL: number,
  solids: readonly SolidPhaseAmount[] = [],
): SolutionAcidBase | undefined {
  if (!(volumeL > 0)) return undefined;
  if (!((amounts.water ?? 0) > 0)) return undefined;

  const systemTotals = new Map<string, number>();
  const spectatorTotals = new Map<string, number>();
  for (const [substanceId, moles] of Object.entries(amounts)) {
    if (!(moles > 0)) continue;
    const ionization = SUBSTANCE_IONIZATION[substanceId];
    if (!ionization) continue;
    for (const [systemId, count] of Object.entries(ionization.systems ?? {})) {
      if (!ION_SYSTEMS[systemId]) continue;
      systemTotals.set(systemId, (systemTotals.get(systemId) ?? 0) + (moles * count) / volumeL);
    }
    for (const [ionId, count] of Object.entries(ionization.ions ?? {})) {
      if (!SPECTATOR_IONS[ionId]) continue;
      spectatorTotals.set(ionId, (spectatorTotals.get(ionId) ?? 0) + (moles * count) / volumeL);
    }
  }

  const usesSolids = solids.some((solid) => solid.moles > 0 && hasDissolutionModel(solid.substanceId));
  const totalsAt = (hydrogenIon: number): SolutionTotals => {
    if (!usesSolids) {
      return { systems: systemTotals, spectators: spectatorTotals, solidStates: [] };
    }
    const result = solveSolubilityEquilibrium({
      hydrogenIon,
      systemTotals,
      spectatorTotals,
      solids,
      volumeL,
    });
    return {
      systems: result.systemTotals,
      spectators: result.spectatorTotals,
      solidStates: result.solids,
    };
  };

  let logLow = LOG_SEARCH_MIN;
  let logHigh = LOG_SEARCH_MAX;
  for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
    const logMid = (logLow + logHigh) / 2;
    if (netCharge(totalsAt(Math.exp(logMid)), Math.exp(logMid)) > 0) logHigh = logMid;
    else logLow = logMid;
  }
  const hydrogenIon = Math.exp((logLow + logHigh) / 2);
  const hydroxideIon = WATER_ION_PRODUCT / hydrogenIon;
  const totals = totalsAt(hydrogenIon);
  const pH = -Math.log10(hydrogenIon);
  const acidity: SolutionAcidity =
    Math.abs(pH - 7) <= PH_NEUTRAL_TOLERANCE ? 'neutral' : pH < 7 ? 'acidic' : 'basic';

  const ions: SolutionIon[] = [];
  for (const [systemId, concentration] of totals.systems) {
    const definition = ION_SYSTEMS[systemId];
    if (!definition || !(concentration > 0)) continue;
    const fractions = formFractions(definition, hydrogenIon);
    definition.forms.forEach((form, index) => {
      if (form.charge === 0) return;
      const formConcentration = concentration * (fractions[index] as number);
      if (formConcentration < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) return;
      ions.push({
        id: `${systemId}:${index}`,
        label: form.label,
        charge: form.charge,
        concentrationMolPerL: formConcentration,
      });
    });
  }
  for (const [ionId, concentration] of totals.spectators) {
    const definition = SPECTATOR_IONS[ionId];
    if (!definition || concentration < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) continue;
    ions.push({
      id: ionId,
      label: definition.label,
      charge: definition.charge,
      concentrationMolPerL: concentration,
    });
  }
  // H⁺ 与 OH⁻ 在浓度可观（或纯水中没有其他离子）时列入，避免在强电解质溶液中出现无意义的痕量项
  const showWaterIons =
    ions.length === 0 ||
    hydrogenIon >= ION_REPORT_MIN_CONCENTRATION_MOL_PER_L ||
    hydroxideIon >= ION_REPORT_MIN_CONCENTRATION_MOL_PER_L;
  if (showWaterIons) {
    ions.push({ id: 'h+', label: 'H⁺', charge: 1, concentrationMolPerL: hydrogenIon });
    ions.push({ id: 'oh-', label: 'OH⁻', charge: -1, concentrationMolPerL: hydroxideIon });
  }
  ions.sort((a, b) => b.concentrationMolPerL - a.concentrationMolPerL);

  return {
    pH,
    hydrogenIonMolPerL: hydrogenIon,
    hydroxideIonMolPerL: hydroxideIon,
    acidity,
    ions: ions.slice(0, ION_REPORT_MAX_COUNT),
    solids: totals.solidStates,
  };
}
