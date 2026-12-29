/** 容器相关的纯计算辅助，供渲染、交互与后续化学引擎复用。 */

import type { ContainerState, ContentEntry } from '../core/scene';
import { getSubstanceVisual, liquidVolumeForMoles } from '../data/substances';

export function liquidEntries(contents: readonly ContentEntry[]): ContentEntry[] {
  return contents.filter((entry) => entry.phase === 'liquid' && entry.moles > 0);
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

export function formatMl(volume: number): string {
  if (!Number.isFinite(volume)) return '0';
  if (volume >= 100) return volume.toFixed(0);
  if (volume >= 10) return volume.toFixed(1).replace(/\.0$/, '');
  return volume.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}
