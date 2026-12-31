/** 倾倒控件：选中容器靠近另一容器时出现在容器右侧的水滴图标，以及向上拖动图标控制倾角与倒出量的换算。 */

export type PourDirection = 1 | -1;

export interface PourControl {
  sourceId: string;
  targetId: string;
  /** 本次最多可倒出的体积（mL），由源液体量与目标剩余容量共同决定。 */
  maxMl: number;
  /** `null` 表示图标待操作；数值表示正在拖动选量（mL）。 */
  amountMl: number | null;
  /** 朝目标一侧倾倒的方向：+1 顺时针（目标在右），-1 逆时针（目标在左）。 */
  direction: PourDirection;
  /** 源容器当前附加的倾角（弧度，带方向）。 */
  tiltRad: number;
  /** 图标已被向上拉动的距离（CSS px），用于图标跟随与进度显示。 */
  pullPx: number;
}

export interface PourBadgeLayout {
  x: number;
  y: number;
  radius: number;
}

/** 图标半径（CSS px）。 */
export const POUR_BADGE_RADIUS_PX = 17;
/** 图标圆心相对容器右侧中点的向右偏移（CSS px）。 */
export const POUR_BADGE_OFFSET_X_PX = 34;
/** 点击命中半径，比图标本身略大，便于触屏操作。 */
export const POUR_BADGE_HIT_RADIUS_PX = 26;
/** 按下图标后的拖动死区（CSS px）。 */
export const POUR_DRAG_DEADZONE_PX = 6;
/** 超过死区后，再多向上拖多少像素对应倒出全部可倒体积与最大倾角。 */
export const POUR_DRAG_RANGE_PX = 110;
/** 拖满行程时源容器的最大倾角（度）。 */
export const POUR_MAX_TILT_DEG = 80;
/** 最大倾角（弧度）。 */
export const POUR_MAX_TILT_RAD = (POUR_MAX_TILT_DEG * Math.PI) / 180;

/** 图标位于容器右侧中点外侧；向上拖动时图标随上拉而升高。 */
export function getPourBadgeLayout(sideAnchor: { x: number; y: number }, pullPx = 0): PourBadgeLayout {
  const pull = Number.isFinite(pullPx) ? Math.max(0, pullPx) : 0;
  return {
    x: sideAnchor.x + POUR_BADGE_OFFSET_X_PX,
    y: sideAnchor.y - pull,
    radius: POUR_BADGE_RADIUS_PX,
  };
}

export function isInPourBadge(point: { x: number; y: number }, layout: PourBadgeLayout): boolean {
  return Math.hypot(point.x - layout.x, point.y - layout.y) <= POUR_BADGE_HIT_RADIUS_PX;
}

/** 目标相对源容器的方向：目标在左侧时逆时针倾斜，否则顺时针。 */
export function pourDirectionFor(targetX: number, sourceX: number): PourDirection {
  return targetX < sourceX ? -1 : 1;
}

/** 向上拖动的距离（CSS px）映射为倾倒比例 0–1；向下或死区内为 0。 */
export function pourFractionForDrag(upwardPx: number): number {
  if (!Number.isFinite(upwardPx)) return 0;
  const usable = upwardPx - POUR_DRAG_DEADZONE_PX;
  if (usable <= 0) return 0;
  return Math.min(1, usable / POUR_DRAG_RANGE_PX);
}

/** 向上拖动距离映射为实际倒出体积（mL），保留一位小数。 */
export function pourAmountForDrag(upwardPx: number, maxVolumeMl: number): number {
  if (!(maxVolumeMl > 0)) return 0;
  const raw = pourFractionForDrag(upwardPx) * maxVolumeMl;
  return Math.min(maxVolumeMl, Math.round(raw * 10) / 10);
}

/** 向上拖动距离映射为带方向的倾角（弧度）：拉得越高，倾角越大。 */
export function pourTiltForDrag(upwardPx: number, direction: PourDirection): number {
  const tilt = pourFractionForDrag(upwardPx) * POUR_MAX_TILT_RAD;
  return tilt === 0 ? 0 : direction * tilt;
}

/** 向上拖动距离映射为图标自身被拉向上方的像素距离。 */
export function pourPullForDrag(upwardPx: number): number {
  return pourFractionForDrag(upwardPx) * POUR_DRAG_RANGE_PX;
}
