/** 容器松手时吸附：松手落点靠近或压在可盛装容器上时，自动贴到被倒入容器右侧并把两者口部对齐。 */

import { pourCapacityMl } from '../chem/pour';
import type { Item } from '../core/scene';
import type { ItemDef } from '../data/items';
import { getPourMouthLocal, getPourOpeningLocal } from './pour-geometry';
import type { PourEntity } from './pour-target';

/** 松手落点与吸附位置的最大距离（cm）。 */
export const POUR_SNAP_RADIUS_CM = 5;
/** 落点压在目标容器外框外扩该距离以内也视为“拖到容器上”，直接触发吸附（cm）。 */
export const POUR_SNAP_ON_TARGET_MARGIN_CM = 1.5;

export interface PourSnapPlacement {
  targetId: string;
  x: number;
  y: number;
}

/**
 * 源容器贴到目标容器右侧紧贴（双方外框在 x 方向相切）时的中心坐标；
 * y 使源容器倒出嘴与目标容器接收口同高（源更矮时相当于被拿起悬空）。
 */
export function getPourSnapPosition(
  sourceDef: ItemDef,
  targetDef: ItemDef,
  targetItem: Pick<Item, 'x' | 'y'>,
): { x: number; y: number } {
  const sourceMouth = getPourMouthLocal(sourceDef);
  const targetOpening = getPourOpeningLocal(targetDef);
  return {
    x: targetItem.x + (targetDef.widthCm + sourceDef.widthCm) / 2,
    y: targetItem.y + targetOpening.y - sourceMouth.y,
  };
}

/**
 * 松手时容器（源）的落点是否应吸附到某个候选目标（目标有余量且不是试剂瓶、源有液体）。
 * 落点在吸附位附近，或直接压在目标容器上，都算命中；返回最近的目标及吸附后的中心坐标。
 */
export function findPourSnap(
  source: PourEntity,
  candidates: readonly PourEntity[],
  at: { x: number; y: number },
): PourSnapPlacement | null {
  if (source.item.state.kind !== 'container') return null;
  let best: (PourSnapPlacement & { score: number }) | null = null;
  for (const candidate of candidates) {
    if (candidate.item.id === source.item.id) continue;
    if (candidate.def.reagent) continue;
    if (candidate.item.state.kind !== 'container') continue;
    if (!(pourCapacityMl(source.item.state.container, candidate.item.state.container) > 1e-9)) continue;
    const position = getPourSnapPosition(source.def, candidate.def, candidate.item);
    const snapGap = Math.hypot(position.x - at.x, position.y - at.y);
    const targetGap = Math.hypot(at.x - candidate.item.x, at.y - candidate.item.y);
    const onTarget =
      Math.abs(at.x - candidate.item.x) <= candidate.def.widthCm / 2 + POUR_SNAP_ON_TARGET_MARGIN_CM &&
      Math.abs(at.y - candidate.item.y) <= candidate.def.heightCm / 2 + POUR_SNAP_ON_TARGET_MARGIN_CM;
    // 直接压在容器上时按到目标中心的距离排序，靠近吸附位时按到吸附位的距离排序
    let score: number;
    if (onTarget) score = targetGap;
    else if (snapGap <= POUR_SNAP_RADIUS_CM) score = snapGap;
    else continue;
    if (!best || score < best.score) {
      best = { targetId: candidate.item.id, x: position.x, y: position.y, score };
    }
  }
  return best ? { targetId: best.targetId, x: best.x, y: best.y } : null;
}
