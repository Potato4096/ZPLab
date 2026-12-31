/** 容器相关的纯计算辅助，供渲染、交互与后续化学引擎复用。 */

import type { ContainerState, ContentEntry } from '../core/scene';
import { getSubstanceVisual, liquidMolesForVolume, liquidVolumeForMoles } from '../data/substances';

export function liquidEntries(contents: readonly ContentEntry[]): ContentEntry[] {
  return contents.filter((entry) => entry.phase === 'liquid' && entry.moles > 0);
}

/** 容器内的沉淀（固相）条目。 */
export function solidEntries(contents: readonly ContentEntry[]): ContentEntry[] {
  return contents.filter((entry) => entry.phase === 'solid' && entry.moles > 0);
}

/** 容器内的气体条目。 */
export function gasEntries(contents: readonly ContentEntry[]): ContentEntry[] {
  return contents.filter((entry) => entry.phase === 'gas' && entry.moles > 0);
}

/** 试剂瓶内容物规格：水溶液给出浓度，纯液体（水）按体积取用。 */
export interface ReagentContentsSpec {
  substanceId: string;
  amountMl: number;
  /** 水溶液浓度（mol/L）；缺省表示按纯液体取用。 */
  concentrationMolPerL?: number;
}

/**
 * 按试剂瓶规格生成初始内容物。
 * 水溶液同时装入溶质与溶剂水，使液相总体积约等于取用体积、倾倒时浓度保持不变；
 * 纯液体直接按密度折算为摩尔数。
 */
export function reagentContents(spec: ReagentContentsSpec): ContentEntry[] {
  if (!(spec.amountMl > 0)) return [];
  if (spec.concentrationMolPerL !== undefined && spec.concentrationMolPerL > 0) {
    const soluteMoles = (spec.concentrationMolPerL * spec.amountMl) / 1000;
    const soluteVolumeMl = liquidVolumeForMoles(spec.substanceId, soluteMoles);
    const solventVolumeMl = Math.max(0, spec.amountMl - soluteVolumeMl);
    const solventMoles = liquidMolesForVolume('water', solventVolumeMl);
    const entries: ContentEntry[] = [{ substanceId: spec.substanceId, moles: soluteMoles, phase: 'liquid' }];
    if (solventMoles > 0) entries.push({ substanceId: 'water', moles: solventMoles, phase: 'liquid' });
    return entries;
  }
  const moles = liquidMolesForVolume(spec.substanceId, spec.amountMl);
  return moles > 0 ? [{ substanceId: spec.substanceId, moles, phase: 'liquid' }] : [];
}

/**
 * 用于显示液相颜色的条目：水是溶剂，视为无色透明，不冲淡溶质的颜色；
 * 只有当液相中除水外没有其他溶质时才按水自身的颜色显示。
 */
export function coloringLiquidEntries(contents: readonly ContentEntry[]): ContentEntry[] {
  const liquids = liquidEntries(contents);
  const solutes = liquids.filter((entry) => entry.substanceId !== 'water');
  return solutes.length > 0 ? solutes : liquids;
}

/**
 * 试剂瓶瓶身标签上的当前溶液名称：有溶质时取体积最大的溶质名称，
 * 只有水时显示“水”，无液体时返回空串。
 */
export function reagentLabelText(container: ContainerState): string {
  if (liquidEntries(container.contents).length === 0) return '';
  let bestId = 'water';
  let bestVolume = 0;
  for (const entry of coloringLiquidEntries(container.contents)) {
    const volume = liquidVolumeForMoles(entry.substanceId, entry.moles);
    if (volume > bestVolume) {
      bestVolume = volume;
      bestId = entry.substanceId;
    }
  }
  return getSubstanceVisual(bestId).name;
}

/** 容器内液相总体积（mL）。 */
export function liquidVolumeMl(container: ContainerState): number {
  let total = 0;
  for (const entry of liquidEntries(container.contents)) {
    total += liquidVolumeForMoles(entry.substanceId, entry.moles);
  }
  return total;
}

/** 液面占容器容量的比例，范围 0–1。 */
export function fillFraction(container: ContainerState): number {
  if (container.capacityMl <= 0) return 0;
  return Math.min(1, Math.max(0, liquidVolumeMl(container) / container.capacityMl));
}

/** 容器剩余可加入的液体体积（mL）。 */
export function remainingCapacityMl(container: ContainerState): number {
  return Math.max(0, container.capacityMl - liquidVolumeMl(container));
}

/** 容器内液相物质的文字摘要，如“水 300 mL”。 */
export function describeLiquids(container: ContainerState): string {
  const totals = new Map<string, number>();
  for (const entry of liquidEntries(container.contents)) {
    totals.set(entry.substanceId, (totals.get(entry.substanceId) ?? 0) + liquidVolumeForMoles(entry.substanceId, entry.moles));
  }
  if (totals.size === 0) return '空';
  return [...totals.entries()]
    .map(([substanceId, volume]) => `${getSubstanceVisual(substanceId).name} ${formatMl(volume)} mL`)
    .join('、');
}

/** 容器内沉淀的文字摘要，如“氢氧化铜 0.96 g”；没有沉淀时返回空串。 */
export function describeSolids(container: ContainerState): string {
  const totals = new Map<string, number>();
  for (const entry of solidEntries(container.contents)) {
    totals.set(entry.substanceId, (totals.get(entry.substanceId) ?? 0) + entry.moles);
  }
  if (totals.size === 0) return '';
  return [...totals.entries()]
    .map(([substanceId, moles]) => {
      const visual = getSubstanceVisual(substanceId);
      const grams = moles * visual.molarMass;
      return `${visual.name} ${grams >= 0.01 ? grams.toFixed(2) : grams.toFixed(3)} g`;
    })
    .join('、');
}

export function formatMl(volume: number): string {
  if (!Number.isFinite(volume)) return '0';
  if (volume >= 100) return volume.toFixed(0);
  if (volume >= 10) return volume.toFixed(1).replace(/\.0$/, '');
  return volume.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}
