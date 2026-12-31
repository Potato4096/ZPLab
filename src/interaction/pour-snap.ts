/** 容器靠近吸附：拖动中的容器靠近可盛装容器时，自动贴到被倒入容器右侧并把两者口部对齐。 */

import { pourCapacityMl } from '../chem/pour';
import type { Item } from '../core/scene';
import type { ItemDef } from '../data/items';
import { getPourMouthLocal, getPourOpeningLocal } from './pour-geometry';
import type { PourEntity } from './pour-target';

/** 落点与吸附位置的最大距离（cm），超过则脱离吸附。 */
export const POUR_SNAP_RADIUS_CM = 5;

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
 * 拖动中的容器（源）在落点处是否应吸附到某个候选目标（目标有余量且源有液体）。
 * 返回距离最近的吸附目标及吸附后的中心坐标；没有可吸附目标时返回 null。
 */
export function findPourSnap(
  source: PourEntity,
  candidates: readonly PourEntity[],
  at: { x: number; y: number },
): PourSnapPlacement | null {
  if (source.item.state.kind !== 'container') return null;
  let best: (PourSnapPlacement & { distance: number }) | null = null;
  for (const candidate of candidates) {
    if (candidate.item.id === source.item.id) continue;
    if (candidate.item.state.kind !== 'container') continue;
    if (!(pourCapacityMl(source.item.state.container, candidate.item.state.container) > 1e-9)) continue;
    const position = getPourSnapPosition(source.def, candidate.def, candidate.item);
    const gap = Math.hypot(position.x - at.x, position.y - at.y);
    if (gap > POUR_SNAP_RADIUS_CM) continue;
    if (!best || gap < best.distance) {
      best = { targetId: candidate.item.id, x: position.x, y: position.y, distance: gap };
    }
  }
  return best ? { targetId: best.targetId, x: best.x, y: best.y } : null;
}
