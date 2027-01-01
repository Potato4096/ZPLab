/**
 * 溶液酸碱平衡、离子组成、配位平衡、依数性与卤配离子（T67 / T68 / T70 / T71 / T72，无 DOM 依赖）：
 *
 * 由容器中实际存在的物质与其电离组成（`src/data/ions.ts`），以及容器中的难溶固体
 * （`src/data/solubility.ts` 的溶解方程与物质库 Ksp）和配离子（`src/data/complexes.ts` 的 β），
 * 在 298.15 K 下联立：
 *
 *   电荷守恒： [H⁺] − Kw/[H⁺] + Σ C_s · z̄_s([H⁺], [L]) + Σ c_j · z_j = 0
 *   溶解平衡： Q_i = (f_M·T_M)^{a_i} · (f_X·T_X)^{b_i} ≤ Ksp_i（有固相剩余时取等号）
 *   配位平衡： [ML_n] = β_n · [M] · [L]^n，配体物料衡算 T_L = 游离配体 + Σ n·[ML_n]
 *
 * 其中 z̄_s 是某金属中心在给定 [H⁺] 与游离配体浓度下对电荷的平均贡献（未配位的水解链
 * 加上配离子）；C_s、c_j 是溶于液相的各质子化体系总量与强电解质离子；固相溶入的离子计入
 * C_s、c_j（`solubility.ts`）。外层在 [H⁺] 的对数坐标上对电荷守恒二分（电荷随 [H⁺] 单调），
 * 内层对给定 [H⁺] 解固相溶解与配体物料衡算。pH = −lg[H⁺]，并按分布给出全部离子与配离子的浓度；
 * 同时统计平衡时溶质粒子总浓度（离子、未电离分子、配离子，不含水与固相），交 `colligative.ts`
 * 计算稀溶液依数性（T71：渗透压、沸点升高、凝固点降低）。
 *
 * 建模范围：以水为溶剂的稀溶液（25 ℃ 常数）；铝、锌计完整的羟基配离子链（含阴离子形态
 * Al(OH)₄⁻、Zn(OH)₃⁻、Zn(OH)₄²⁻，T69 起两性氢氧化物可在强碱中溶解），其余金属离子只计
 * 第一级水解；银、铜、锌另计氨配离子（T70），银、亚铜计氯 / 溴 / 碘配离子（T72，如 AgCl₂⁻、
 * AgBr₂⁻、AgI₂⁻、CuCl₂⁻；只计单配体、整比配离子，中间配位数并入 β_n，不含混合配体）；
 * 铬酸根 / 重铬酸根、氯酸根、高锰酸根等按强电解质离子计，不计其进一步缩合与水解；
 * 固相只计溶解 / 析出（不含气相逸出）。
 */

import { centerKey, spectatorCenter, systemCenter, type MetalDistribution } from './complexation';
import {
  computeColligativeProperties,
  COLLIGATIVE_REFERENCE_TEMPERATURE_K,
  type ColligativeProperties,
} from './colligative';
import { ION_SYSTEMS, SPECTATOR_IONS, SUBSTANCE_IONIZATION } from '../data/ions';
import { getSubstance } from '../data/substances';
import { averageCharge, formFractions, WATER_ION_PRODUCT } from './ion-forms';
import {
  solveSolubilityEquilibrium,
  type LigandEquilibriumState,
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
const LOG_BISECTION_TOLERANCE = 1e-10;

export type SolutionAcidity = 'acidic' | 'neutral' | 'basic';

export interface SolutionIon {
  id: string;
  label: string;
  charge: number;
  /** 平衡浓度（mol/L）。 */
  concentrationMolPerL: number;
}

/** 配位平衡中游离配体分子的浓度（如 NH₃）。 */
export interface SolutionLigand {
  id: string;
  label: string;
  concentrationMolPerL: number;
}

/** 溶液的酸碱平衡结果。 */
export interface SolutionAcidBase {
  /** pH = −lg[H⁺]，按 298.15 K 计算。 */
  pH: number;
  hydrogenIonMolPerL: number;
  hydroxideIonMolPerL: number;
  acidity: SolutionAcidity;
  /** 主要离子（按浓度从大到小，含 H⁺、OH⁻ 与配离子）。 */
  ions: SolutionIon[];
  /** 容器中各难溶固体的溶解平衡状态（没有固相时为空）。 */
  solids: SolidDissolutionState[];
  /** 配位平衡：游离配体（如 NH₃、Cl⁻、Br⁻、I⁻）浓度；没有配体时为空。 */
  ligands: SolutionLigand[];
  /** 配位平衡：主要配离子（按浓度从大到小，同时已计入 ions）。 */
  complexIons: SolutionIon[];
  /** 溶液中溶质粒子总浓度（mol/L：离子、未电离分子与配离子，不含水与固相）。 */
  soluteParticlesMolPerL: number;
  /** 稀溶液依数性（渗透压、沸点升高、凝固点降低；按 25 ℃ 与水的质量计算，见 colligative.ts）。 */
  colligative: ColligativeProperties;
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
  distributions: ReadonlyMap<string, MetalDistribution>;
  ligands: readonly LigandEquilibriumState[];
}

function netCharge(totals: SolutionTotals, hydrogenIon: number): number {
  let total = hydrogenIon - WATER_ION_PRODUCT / hydrogenIon;
  for (const [systemId, concentration] of totals.systems) {
    const distribution = totals.distributions.get(centerKey(systemCenter(systemId)));
    if (distribution) {
      total += distribution.chargeMolPerL;
      continue;
    }
    const definition = ION_SYSTEMS[systemId];
    if (definition) total += concentration * averageCharge(definition, hydrogenIon);
  }
  for (const [ionId, concentration] of totals.spectators) {
    const distribution = totals.distributions.get(centerKey(spectatorCenter(ionId)));
    if (distribution) {
      total += distribution.chargeMolPerL;
      continue;
    }
    total += (SPECTATOR_IONS[ionId]?.charge ?? 0) * concentration;
  }
  return total;
}

/** 未列入电离组成的非电解质溶解分子（蔗糖、乙醇等）对粒子浓度的贡献，mol/L。 */
function molecularSoluteMolPerL(
  amounts: Readonly<Record<string, number>>,
  solids: readonly SolidPhaseAmount[],
  volumeL: number,
): number {
  const solidMoles = new Map<string, number>();
  for (const solid of solids) {
    if (solid.moles > 0) solidMoles.set(solid.substanceId, (solidMoles.get(solid.substanceId) ?? 0) + solid.moles);
  }
  let total = 0;
  for (const [substanceId, moles] of Object.entries(amounts)) {
    if (!(moles > 0) || substanceId === 'water') continue;
    if (SUBSTANCE_IONIZATION[substanceId]) continue;
    const substance = getSubstance(substanceId);
    if (!substance || substance.phase === 'gas') continue;
    // 固相中未溶解的部分不计入溶液粒子；作为液相 / 水溶液投入或未被列入固相的按溶解分子计
    const dissolved = substance.phase === 'solid' ? moles - (solidMoles.get(substanceId) ?? 0) : moles;
    if (dissolved > 0) total += dissolved / volumeL;
  }
  return total;
}

/** 平衡时溶质粒子总浓度（mol/L）：H⁺、OH⁻、各体系形态（含配位中心未配位部分）、配离子、强电解质离子与未电离分子。 */
function soluteParticlesMolPerL(
  totals: SolutionTotals,
  hydrogenIon: number,
  hydroxideIon: number,
  molecularSolutes: number,
): number {
  let particles = hydrogenIon + hydroxideIon + molecularSolutes;
  for (const [systemId, concentration] of totals.systems) {
    const distribution = totals.distributions.get(centerKey(systemCenter(systemId)));
    if (distribution) {
      particles += distribution.uncomplexedMolPerL;
      for (const complex of distribution.complexes) particles += complex.concentrationMolPerL;
    } else {
      particles += concentration;
    }
  }
  for (const [ionId, concentration] of totals.spectators) {
    const distribution = totals.distributions.get(centerKey(spectatorCenter(ionId)));
    if (distribution) {
      particles += distribution.uncomplexedMolPerL;
      for (const complex of distribution.complexes) particles += complex.concentrationMolPerL;
    } else {
      particles += concentration;
    }
  }
  return particles;
}

/**
 * 由容器中已溶解物质的量、液相体积与存在的难溶固体，求溶液酸碱状态、
 * 离子组成、配位平衡、溶质粒子总浓度与依数性。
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

  const totalsAt = (hydrogenIon: number): SolutionTotals => {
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
      distributions: result.metalDistributions,
      ligands: result.ligands,
    };
  };

  let logLow = LOG_SEARCH_MIN;
  let logHigh = LOG_SEARCH_MAX;
  for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
    const logMid = (logLow + logHigh) / 2;
    if (netCharge(totalsAt(Math.exp(logMid)), Math.exp(logMid)) > 0) logHigh = logMid;
    else logLow = logMid;
    if (logHigh - logLow < LOG_BISECTION_TOLERANCE) break;
  }
  const hydrogenIon = Math.exp((logLow + logHigh) / 2);
  const hydroxideIon = WATER_ION_PRODUCT / hydrogenIon;
  const totals = totalsAt(hydrogenIon);
  const pH = -Math.log10(hydrogenIon);
  const acidity: SolutionAcidity =
    Math.abs(pH - 7) <= PH_NEUTRAL_TOLERANCE ? 'neutral' : pH < 7 ? 'acidic' : 'basic';

  const ions: SolutionIon[] = [];
  const complexIons: SolutionIon[] = [];
  const pushIon = (ion: SolutionIon): void => {
    ions.push(ion);
  };
  const pushComplex = (complex: MetalDistribution['complexes'][number]): void => {
    if (complex.concentrationMolPerL < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) return;
    const ion: SolutionIon = {
      id: complex.definition.id,
      label: complex.definition.label,
      charge: complex.definition.charge,
      concentrationMolPerL: complex.concentrationMolPerL,
    };
    ions.push(ion);
    complexIons.push(ion);
  };
  for (const [systemId, concentration] of totals.systems) {
    const definition = ION_SYSTEMS[systemId];
    if (!definition || !(concentration > 0)) continue;
    const distribution = totals.distributions.get(centerKey(systemCenter(systemId)));
    if (distribution) {
      definition.forms.forEach((form, index) => {
        if (form.charge === 0) return;
        const formConcentration = distribution.uncomplexedFormMolPerL[index] ?? 0;
        if (formConcentration < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) return;
        pushIon({
          id: `${systemId}:${index}`,
          label: form.label,
          charge: form.charge,
          concentrationMolPerL: formConcentration,
        });
      });
      for (const complex of distribution.complexes) pushComplex(complex);
      continue;
    }
    const fractions = formFractions(definition, hydrogenIon);
    definition.forms.forEach((form, index) => {
      if (form.charge === 0) return;
      const formConcentration = concentration * (fractions[index] as number);
      if (formConcentration < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) return;
      pushIon({
        id: `${systemId}:${index}`,
        label: form.label,
        charge: form.charge,
        concentrationMolPerL: formConcentration,
      });
    });
  }
  for (const [ionId, concentration] of totals.spectators) {
    const definition = SPECTATOR_IONS[ionId];
    if (!definition) continue;
    const distribution = totals.distributions.get(centerKey(spectatorCenter(ionId)));
    if (distribution) {
      const freeIon = distribution.uncomplexedFormMolPerL[0] ?? 0;
      if (freeIon >= ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) {
        pushIon({
          id: ionId,
          label: definition.label,
          charge: definition.charge,
          concentrationMolPerL: freeIon,
        });
      }
      for (const complex of distribution.complexes) pushComplex(complex);
      continue;
    }
    if (concentration < ION_REPORT_MIN_CONCENTRATION_MOL_PER_L) continue;
    pushIon({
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
  ions.sort((a, b) => {
    const diff = b.concentrationMolPerL - a.concentrationMolPerL;
    // 浓度在数值精度内相等时（如中性水中 H⁺ 与 OH⁻）固定把 H⁺ 排在前面，保证输出顺序稳定
    if (Math.abs(diff) <= 1e-9 * Math.max(a.concentrationMolPerL, b.concentrationMolPerL)) {
      if (a.id === 'h+' && b.id === 'oh-') return -1;
      if (a.id === 'oh-' && b.id === 'h+') return 1;
      return 0;
    }
    return diff;
  });
  complexIons.sort((a, b) => b.concentrationMolPerL - a.concentrationMolPerL);

  const ligands: SolutionLigand[] = [];
  for (const ligand of totals.ligands) {
    if (!(ligand.freeMoleculeMolPerL > 0)) continue;
    ligands.push({
      id: ligand.ligandId,
      label: ligand.label,
      concentrationMolPerL: ligand.freeMoleculeMolPerL,
    });
  }
  ligands.sort((a, b) => b.concentrationMolPerL - a.concentrationMolPerL);

  const molecularSolutes = molecularSoluteMolPerL(amounts, solids, volumeL);
  const soluteParticles = soluteParticlesMolPerL(totals, hydrogenIon, hydroxideIon, molecularSolutes);
  const colligative = computeColligativeProperties(
    soluteParticles,
    amounts.water ?? 0,
    volumeL,
    COLLIGATIVE_REFERENCE_TEMPERATURE_K,
  );

  return {
    pH,
    hydrogenIonMolPerL: hydrogenIon,
    hydroxideIonMolPerL: hydroxideIon,
    acidity,
    ions: ions.slice(0, ION_REPORT_MAX_COUNT),
    solids: totals.solidStates,
    ligands,
    complexIons: complexIons.slice(0, ION_REPORT_MAX_COUNT),
    soluteParticlesMolPerL: soluteParticles,
    colligative,
  };
}
