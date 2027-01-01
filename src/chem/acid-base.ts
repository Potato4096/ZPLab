/**
 * 溶液酸碱平衡与离子组成（T67，无 DOM 依赖）：
 *
 * 由容器中实际存在的物质与其电离组成（`src/data/ions.ts`），在 298.15 K 下按
 * 「电荷守恒 + 各质子化体系的分布分数 + 水的离子积 Kw」联立求 [H⁺]：
 *
 *   [H⁺] − Kw/[H⁺] + Σ C_s · z̄_s([H⁺]) + Σ c_j · z_j = 0
 *
 * 其中 z̄_s 是某质子化体系按当前 [H⁺] 加权的平均电荷（由各级 pKa 给出），c_j、z_j 是
 * 不参与质子转移的强电解质离子。左边随 [H⁺] 单调递增，在 [H⁺] 的对数坐标上二分求零点。
 * pH = −lg[H⁺]，并按 [H⁺] 与 [OH⁻] 的分布给出全部离子的浓度。
 *
 * 建模范围：以水为溶剂的稀溶液（25 ℃ 常数）；金属离子只计第一级水解；
 * 铬酸根 / 重铬酸根、氯酸根、高锰酸根等按强电解质离子计，不计其进一步缩合与水解。
 */

import { ION_SYSTEMS, SPECTATOR_IONS, SUBSTANCE_IONIZATION, type IonSystemDef } from '../data/ions';

/** 298.15 K 下水的离子积 Kw = [H⁺]·[OH⁻]（mol²/L²）。 */
export const WATER_ION_PRODUCT = 1e-14;
/** 酸碱数据与计算的参考温度（K）。 */
export const ACID_BASE_REFERENCE_TEMPERATURE_K = 298.15;
/** pH 距 7 不超过此值时判为中性（考虑求解与数据精度）。 */
export const PH_NEUTRAL_TOLERANCE = 0.05;
/** 离子组成报告中忽略低于此浓度的离子（mol/L）。 */
export const ION_REPORT_MIN_CONCENTRATION_MOL_PER_L = 1e-6;
/** 离子组成报告最多列出的离子条数。 */
export const ION_REPORT_MAX_COUNT = 12;

const NATURAL_LOG_OF_TEN = Math.log(10);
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
}

export function describeAcidity(acidity: SolutionAcidity): string {
  if (acidity === 'acidic') return '酸性';
  if (acidity === 'basic') return '碱性';
  return '中性';
}

/** 给定 [H⁺]，各质子化形态的分布分数（最质子化形态在前）。 */
function formFractions(def: IonSystemDef, hydrogenIon: number): number[] {
  const lnH = Math.log(hydrogenIon);
  const lnWeights: number[] = [0];
  for (let index = 0; index < def.pKa.length; index += 1) {
    const pKa = def.pKa[index] as number;
    const previous = lnWeights[index] as number;
    // 相邻形态浓度比 [去质子化]/[质子化] = Ka / [H⁺]
    lnWeights.push(previous - pKa * NATURAL_LOG_OF_TEN - lnH);
  }
  const max = Math.max(...lnWeights);
  const weights = lnWeights.map((value) => Math.exp(value - max));
  const sum = weights.reduce((total, value) => total + value, 0);
  return weights.map((value) => value / sum);
}

function averageCharge(def: IonSystemDef, hydrogenIon: number): number {
  const fractions = formFractions(def, hydrogenIon);
  let charge = 0;
  def.forms.forEach((form, index) => {
    charge += form.charge * (fractions[index] as number);
  });
  return charge;
}

interface PreparedSystem {
  id: string;
  def: IonSystemDef;
  concentrationMolPerL: number;
}

interface PreparedSpectator {
  id: string;
  charge: number;
  concentrationMolPerL: number;
}

/**
 * 由容器中已溶解物质的量与液相体积求溶液酸碱状态。
 * 不是水溶液（没有水或没有液相体积）时返回 undefined。
 */
export function computeSolutionAcidBase(
  amounts: Readonly<Record<string, number>>,
  volumeL: number,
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

  const systems: PreparedSystem[] = [...systemTotals.entries()]
    .filter(([, concentration]) => concentration > 0)
    .map(([id, concentration]) => ({ id, def: ION_SYSTEMS[id] as IonSystemDef, concentrationMolPerL: concentration }));
  const spectators: PreparedSpectator[] = [...spectatorTotals.entries()]
    .filter(([, concentration]) => concentration > 0)
    .map(([id, concentration]) => ({
      id,
      charge: (SPECTATOR_IONS[id] as { charge: number }).charge,
      concentrationMolPerL: concentration,
    }));

  const chargeBalance = (hydrogenIon: number): number => {
    let total = hydrogenIon - WATER_ION_PRODUCT / hydrogenIon;
    for (const system of systems) total += system.concentrationMolPerL * averageCharge(system.def, hydrogenIon);
    for (const spectator of spectators) total += spectator.charge * spectator.concentrationMolPerL;
    return total;
  };

  let logLow = LOG_SEARCH_MIN;
  let logHigh = LOG_SEARCH_MAX;
  for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
    const logMid = (logLow + logHigh) / 2;
    if (chargeBalance(Math.exp(logMid)) > 0) logHigh = logMid;
    else logLow = logMid;
  }
  const hydrogenIon = Math.exp((logLow + logHigh) / 2);
  const hydroxideIon = WATER_ION_PRODUCT / hydrogenIon;
  const pH = -Math.log10(hydrogenIon);
  const acidity: SolutionAcidity =
    Math.abs(pH - 7) <= PH_NEUTRAL_TOLERANCE ? 'neutral' : pH < 7 ? 'acidic' : 'basic';

  const ions: SolutionIon[] = [];
  for (const system of systems) {
    const fractions = formFractions(system.def, hydrogenIon);
    system.def.forms.forEach((form, index) => {
      if (form.charge === 0) return;
      const concentration = system.concentrationMolPerL * (fractions[index] as number);
      if (concentration < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) return;
      ions.push({
        id: `${system.id}:${index}`,
        label: form.label,
        charge: form.charge,
        concentrationMolPerL: concentration,
      });
    });
  }
  for (const spectator of spectators) {
    if (spectator.concentrationMolPerL < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) continue;
    ions.push({
      id: spectator.id,
      label: (SPECTATOR_IONS[spectator.id] as { label: string }).label,
      charge: spectator.charge,
      concentrationMolPerL: spectator.concentrationMolPerL,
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
  };
}
