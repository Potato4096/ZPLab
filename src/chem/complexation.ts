/**
 * 配位平衡的分布计算（T70，无 DOM 依赖）：
 *
 * 给定 [H⁺] 与各配体的游离分子浓度 [L]，把“某金属中心的总浓度 T”换算为
 *   - 未配位部分（只按质子化 / 水解体系分布）：T_u = T / D
 *   - 游离金属离子（中心起始形态，Ksp 检验用）：[M] = f₀ · T_u
 *   - 配离子： [ML_n] = β_n · [M] · [L]^n
 * 其中 D = 1 + f₀ · Σ β_n [L]^n，f₀ 为未配位金属在起始形态的分布分数（强电解质中心 f₀ = 1）。
 *
 * 配体可以是中性分子（如 NH₃），也可以是阴离子（如 Cl⁻、Br⁻、I⁻，T72）：中性配体配位
 * 不改变金属中心的电荷总量，阴离子配体配位则使中心电荷按配离子电荷减少（已计入配离子的
 * `charge`）；两者都会把金属从水解形态拉回游离离子再配上配体，因而影响电荷守恒与 Ksp 平衡。
 * 配体的消耗由 `solubility.ts` 中的配体物料衡算（与固相溶解联立）完成。
 */

import type { ComplexCenterRef, ComplexDef, LigandDef } from '../data/complexes';
import { COMPLEXES, LIGANDS } from '../data/complexes';
import { ION_SYSTEMS, SPECTATOR_IONS } from '../data/ions';
import { formFractions } from './ion-forms';

/** 配体定义列表（按 id 固定顺序）。 */
export const LIGAND_DEFS: readonly LigandDef[] = Object.values(LIGANDS);

/** 金属中心键：'system:<systemId>' 或 'spectator:<ionId>'。 */
export function centerKey(center: ComplexCenterRef): string {
  return center.kind === 'system' ? `system:${center.systemId}` : `spectator:${center.ionId}`;
}

export function systemCenter(systemId: string): ComplexCenterRef {
  return { kind: 'system', systemId };
}

export function spectatorCenter(ionId: string): ComplexCenterRef {
  return { kind: 'spectator', ionId };
}

export interface ComplexCenterEntry {
  readonly key: string;
  readonly center: ComplexCenterRef;
  readonly complexes: readonly ComplexDef[];
}

const NO_COMPLEXES: readonly ComplexDef[] = [];

const CENTER_MAP = new Map<string, { center: ComplexCenterRef; complexes: ComplexDef[] }>();
for (const definition of Object.values(COMPLEXES)) {
  const key = centerKey(definition.center);
  let entry = CENTER_MAP.get(key);
  if (!entry) {
    entry = { center: definition.center, complexes: [] };
    CENTER_MAP.set(key, entry);
  }
  entry.complexes.push(definition);
}

/** 所有登记了配离子的金属中心。 */
export const COMPLEX_CENTERS: readonly ComplexCenterEntry[] = [...CENTER_MAP.entries()].map(
  ([key, entry]) => ({ key, center: entry.center, complexes: entry.complexes }),
);

/** 某金属中心登记的配离子；没有时返回空数组。 */
export function complexesForCenter(center: ComplexCenterRef): readonly ComplexDef[] {
  return CENTER_MAP.get(centerKey(center))?.complexes ?? NO_COMPLEXES;
}

/** 游离配体分子（如 NH₃）在配体体系总浓度中的分布分数；强电解质配体（如 Cl⁻）全部以游离离子存在，返回 1。 */
export function ligandFreeFraction(ligand: LigandDef, hydrogenIon: number): number {
  if (ligand.source.kind === 'spectator') return 1;
  const definition = ION_SYSTEMS[ligand.source.systemId];
  if (!definition) return 0;
  return formFractions(definition, hydrogenIon)[ligand.source.formIndex] ?? 0;
}

export interface ComplexAmount {
  readonly definition: ComplexDef;
  readonly concentrationMolPerL: number;
}

/** 某金属中心在给定 [H⁺] 与游离配体浓度下的配位分布。 */
export interface MetalDistribution {
  readonly totalMolPerL: number;
  /** 未配位部分总浓度（只按水解 / 质子化链分布）。 */
  readonly uncomplexedMolPerL: number;
  /** 游离金属离子（中心起始形态）浓度。 */
  readonly freeMetalMolPerL: number;
  /** 未配位各形态浓度（体系 forms 顺序；强电解质中心只有一个元素）。 */
  readonly uncomplexedFormMolPerL: readonly number[];
  readonly complexes: readonly ComplexAmount[];
  /** 该金属中心对电荷密度 Σ c·z（mol/L）的贡献。 */
  readonly chargeMolPerL: number;
}

/**
 * 计算金属中心总浓度为 totalMolPerL 时的配位分布。
 * 没有登记配离子的中心（如各阴离子体系）退化为普通的 [H⁺] 分布。
 */
export function metalDistribution(
  center: ComplexCenterRef,
  totalMolPerL: number,
  hydrogenIon: number,
  ligandMolPerL: ReadonlyMap<string, number>,
): MetalDistribution {
  const complexes = complexesForCenter(center);
  let fractions: number[];
  let formCharges: number[];
  if (center.kind === 'system') {
    const definition = ION_SYSTEMS[center.systemId];
    if (definition) {
      fractions = formFractions(definition, hydrogenIon);
      formCharges = definition.forms.map((form) => form.charge);
    } else {
      fractions = [1];
      formCharges = [0];
    }
  } else {
    fractions = [1];
    formCharges = [SPECTATOR_IONS[center.ionId]?.charge ?? 0];
  }
  const freeFraction = fractions[0] ?? 1;
  if (!(totalMolPerL > 0)) {
    return {
      totalMolPerL: 0,
      uncomplexedMolPerL: 0,
      freeMetalMolPerL: 0,
      uncomplexedFormMolPerL: fractions.map(() => 0),
      complexes: complexes.map((definition) => ({ definition, concentrationMolPerL: 0 })),
      chargeMolPerL: 0,
    };
  }
  let sumComplex = 0;
  const coefficients: number[] = [];
  for (const definition of complexes) {
    const ligand = ligandMolPerL.get(definition.ligandId) ?? 0;
    const coefficient = ligand > 0 ? definition.beta * ligand ** definition.ligandCount : 0;
    coefficients.push(coefficient);
    sumComplex += coefficient;
  }
  const denominator = 1 + freeFraction * sumComplex;
  const uncomplexed = totalMolPerL / denominator;
  const freeMetal = freeFraction * uncomplexed;
  const uncomplexedFormMolPerL = fractions.map((fraction) => fraction * uncomplexed);
  const complexAmounts: ComplexAmount[] = [];
  let charge = 0;
  for (let index = 0; index < formCharges.length; index += 1) {
    charge += (formCharges[index] as number) * (uncomplexedFormMolPerL[index] as number);
  }
  for (let index = 0; index < complexes.length; index += 1) {
    const definition = complexes[index] as ComplexDef;
    const concentration = (coefficients[index] as number) * freeMetal;
    complexAmounts.push({ definition, concentrationMolPerL: concentration });
    charge += definition.charge * concentration;
  }
  return {
    totalMolPerL,
    uncomplexedMolPerL: uncomplexed,
    freeMetalMolPerL: freeMetal,
    uncomplexedFormMolPerL,
    complexes: complexAmounts,
    chargeMolPerL: charge,
  };
}
