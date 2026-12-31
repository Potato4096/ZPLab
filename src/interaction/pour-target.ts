/** 倾倒目标判定：拖动的容器靠近另一个可盛装的容器时给出目标与可倒体积。 */

import { distance } from '../core/math';
import type { Item } from '../core/scene';
import type { ItemDef } from '../data/items';
import { pourCapacityMl } from '../chem/pour';

export interface PourEntity {
  item: Item;
  def: ItemDef;
}

export interface PourTarget {
  targetId: string;
  amountMl: number;
}

/** 两容器轮廓边缘允许的最大间距（cm），超过则不提示倾倒。 */
export const POUR_MAX_GAP_CM = 3.5;

/**
 * 在候选中寻找最近的倾倒目标。
 * 条件：目标容器有余量且不是试剂瓶（试剂瓶不允许倒入）、源容器有液体、两者轮廓边缘间距不超过阈值。
 */
export function findPourTarget(source: PourEntity, candidates: readonly PourEntity[]): PourTarget | null {
  if (source.item.state.kind !== 'container') return null;
  const sourceContainer = source.item.state.container;

  let best: { targetId: string; amountMl: number; gap: number } | null = null;
  for (const candidate of candidates) {
    if (candidate.item.id === source.item.id) continue;
    if (candidate.def.reagent) continue;
    if (candidate.item.state.kind !== 'container') continue;
    const amountMl = pourCapacityMl(sourceContainer, candidate.item.state.container);
    if (amountMl <= 1e-9) continue;

    const centerDistance = distance(source.item, candidate.item);
    const gap = centerDistance - (source.def.widthCm + candidate.def.widthCm) / 2;
    if (gap > POUR_MAX_GAP_CM) continue;

    if (!best || gap < best.gap) {
      best = { targetId: candidate.item.id, amountMl, gap };
    }
  }

  return best ? { targetId: best.targetId, amountMl: best.amountMl } : null;
}
