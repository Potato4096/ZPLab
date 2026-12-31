/** 松手吸附的平滑移动：把容器从松手位置缓动到吸附位置的持续时间与偏移换算。 */

import type { Vec2 } from '../core/math';

/** 吸附移动的最短持续时间（秒）。 */
export const SNAP_MOVE_BASE_SECONDS = 0.18;
/** 每厘米位移额外增加的移动时间（秒）。 */
export const SNAP_MOVE_SECONDS_PER_CM = 0.03;
/** 吸附移动的最长持续时间（秒）。 */
export const SNAP_MOVE_MAX_SECONDS = 0.42;

/** 从 from 缓动到 to 的持续时间：按位移长度在最短与最长之间取值。 */
export function snapMoveDurationSeconds(from: Vec2, to: Vec2): number {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return Math.min(SNAP_MOVE_MAX_SECONDS, SNAP_MOVE_BASE_SECONDS + length * SNAP_MOVE_SECONDS_PER_CM);
}

/** 缓出三次曲线：开始时快、临近吸附位时减速，像被磁力拉过去。 */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  const inv = 1 - clamped;
  return 1 - inv * inv * inv;
}

export interface SnapMoveOffset {
  /** 为把绘制位置从松手处拉回吸附位，还需叠加在物品逻辑位置上的世界偏移（cm）。 */
  dx: number;
  dy: number;
  /** 缓动是否已结束。 */
  done: boolean;
}

/** 已进行 elapsedSeconds 时，物品绘制位置相对吸附位置的偏移；结束时偏移为 (0, 0)。 */
export function snapMoveOffset(
  from: Vec2,
  to: Vec2,
  elapsedSeconds: number,
  durationSeconds: number,
): SnapMoveOffset {
  const duration = Math.max(1e-6, durationSeconds);
  const t = Math.min(1, Math.max(0, elapsedSeconds / duration));
  const remaining = 1 - easeOutCubic(t);
  return { dx: (from.x - to.x) * remaining, dy: (from.y - to.y) * remaining, done: t >= 1 };
}
