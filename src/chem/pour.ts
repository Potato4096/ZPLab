/** 容器倾倒：按体积比例在容器间转移液相物质，受目标剩余容量限制。 */

import type { ContainerState, ContentEntry } from '../core/scene';
import { cloneReactionHistory } from '../core/scene';
import { getSubstanceVisual, liquidVolumeForMoles } from '../data/substances';
import { coloringLiquidEntries, liquidVolumeMl, remainingCapacityMl } from './container';

export interface PourResult {
  /** 实际转移的液体体积（mL）。 */
  movedMl: number;
  /** 按物质汇总的转移体积（mL）。 */
  movedBySubstance: Array<{ substanceId: string; volumeMl: number }>;
}

const EPSILON = 1e-12;

export function cloneContainerState(state: ContainerState): ContainerState {
  const clone: ContainerState = {
    ...state,
    contents: state.contents.map((entry) => ({ ...entry })),
  };
  const history = cloneReactionHistory(state.reactionHistory);
  if (history) clone.reactionHistory = history;
  else delete clone.reactionHistory;
  return clone;
}

/** 两个不同容器之间最多可倾倒的体积（mL）。 */
export function pourCapacityMl(source: ContainerState, target: ContainerState): number {
  if (source === target) return 0;
  return Math.max(0, Math.min(liquidVolumeMl(source), remainingCapacityMl(target)));
}

export function canPour(source: ContainerState, target: ContainerState): boolean {
  return pourCapacityMl(source, target) > EPSILON;
}

export interface PourOptions {
  /** 不消耗源容器液体（试剂瓶可取之不尽）：仍按体积占比向目标转移，但源内容物保持原样。 */
  keepSource?: boolean;
}

/**
 * 将 source 的液相按各物质体积占比转移 `maxVolumeMl` 到 target。
 * 直接修改两个容器对象并返回实际转移量；volumes 以液体实际体积计算，目标不会超出容量。
 * 传入 `options.keepSource` 时源容器液体不减少（试剂瓶无限取用）。
 */
export function pourLiquid(
  source: ContainerState,
  target: ContainerState,
  maxVolumeMl = Number.POSITIVE_INFINITY,
  options: PourOptions = {},
): PourResult {
  if (source === target) return { movedMl: 0, movedBySubstance: [] };
  const totalSource = liquidVolumeMl(source);
  const room = remainingCapacityMl(target);
  const limit = Number.isFinite(maxVolumeMl) ? Math.max(0, maxVolumeMl) : Number.POSITIVE_INFINITY;
  const requested = Math.min(totalSource, room, limit);
  if (totalSource <= EPSILON || requested <= EPSILON) return { movedMl: 0, movedBySubstance: [] };

  const ratio = Math.min(1, requested / totalSource);
  const movedBySubstance = new Map<string, number>();
  const remainingContents: ContentEntry[] = [];

  for (const entry of source.contents) {
    if (entry.phase !== 'liquid' || entry.moles <= 0) {
      remainingContents.push({ ...entry });
      continue;
    }
    const movedMoles = entry.moles * ratio;
    const keptMoles = entry.moles - movedMoles;
    const movedVolume = movedVolumeFor(entry.substanceId, movedMoles);

    if (movedVolume > 0) {
      movedBySubstance.set(entry.substanceId, (movedBySubstance.get(entry.substanceId) ?? 0) + movedVolume);
      const existing = target.contents.find(
        (item) => item.phase === 'liquid' && item.substanceId === entry.substanceId,
      );
      if (existing) existing.moles += movedMoles;
      else target.contents.push({ substanceId: entry.substanceId, moles: movedMoles, phase: 'liquid' });
    }
    if (keptMoles > 1e-15) remainingContents.push({ ...entry, moles: keptMoles });
  }

  if (!options.keepSource) source.contents = remainingContents;
  const movedMl = [...movedBySubstance.values()].reduce((sum, volume) => sum + volume, 0);
  return {
    movedMl,
    movedBySubstance: [...movedBySubstance.entries()].map(([substanceId, volumeMl]) => ({
      substanceId,
      volumeMl,
    })),
  };
}

function movedVolumeFor(substanceId: string, moles: number): number {
  return liquidVolumeForMoles(substanceId, moles);
}

/** 读取某容器内液体的展示颜色（十六进制），供倾倒动效等使用。 */
export function liquidColorHex(container: ContainerState): string | null {
  const entries = coloringLiquidEntries(container.contents);
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (const entry of entries) {
    const visual = getSubstanceVisual(entry.substanceId);
    const volume = (entry.moles * visual.molarMass) / visual.densityGPerMl;
    if (volume <= 0) continue;
    const hex = visual.color.replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex;
    const num = Number.parseInt(full, 16);
    if (!Number.isFinite(num)) continue;
    r += ((num >> 16) & 255) * volume;
    g += ((num >> 8) & 255) * volume;
    b += (num & 255) * volume;
    total += volume;
  }
  if (total <= 0) return null;
  const toHex = (value: number): string => Math.round(value / total).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
