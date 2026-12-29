/** 倾倒控件：选中容器靠近另一容器时出现的水滴图标，以及拖动图标控制倒出量的换算。 */

export interface PourControl {
  sourceId: string;
  targetId: string;
  /** 本次最多可倒出的体积（mL），由源液体量与目标剩余容量共同决定。 */
  maxMl: number;
  /** `null` 表示图标待操作；数值表示正在拖动选量（mL）。 */
  amountMl: number | null;
}

export interface PourBadgeLayout {
  x: number;
  y: number;
  radius: number;
}

/** 图标半径（CSS px）。 */
export const POUR_BADGE_RADIUS_PX = 17;
/** 图标圆心相对容器顶部中心的向上偏移（CSS px）。 */
export const POUR_BADGE_OFFSET_Y_PX = 34;
/** 点击命中半径，比图标本身略大，便于触屏操作。 */
export const POUR_BADGE_HIT_RADIUS_PX = 26;
/** 按下图标后的拖动死区（CSS px）。 */
export const POUR_DRAG_DEADZONE_PX = 6;
/** 超过死区后，再多拖多少像素对应倒出全部可倒体积。 */
export const POUR_DRAG_RANGE_PX = 110;

export function getPourBadgeLayout(topCenter: { x: number; y: number }): PourBadgeLayout {
  return {
    x: topCenter.x,
    y: topCenter.y - POUR_BADGE_OFFSET_Y_PX,
    radius: POUR_BADGE_RADIUS_PX,
  };
}

export function isInPourBadge(point: { x: number; y: number }, layout: PourBadgeLayout): boolean {
  return Math.hypot(point.x - layout.x, point.y - layout.y) <= POUR_BADGE_HIT_RADIUS_PX;
}

/** 拖动距离（CSS px）映射为倒出比例 0–1。 */
export function pourFractionForDrag(distancePx: number): number {
  if (!Number.isFinite(distancePx)) return 0;
  const usable = distancePx - POUR_DRAG_DEADZONE_PX;
  if (usable <= 0) return 0;
  return Math.min(1, usable / POUR_DRAG_RANGE_PX);
}

/** 拖动距离映射为实际倒出体积（mL），保留一位小数。 */
export function pourAmountForDrag(distancePx: number, maxVolumeMl: number): number {
  if (!(maxVolumeMl > 0)) return 0;
  const raw = pourFractionForDrag(distancePx) * maxVolumeMl;
  return Math.min(maxVolumeMl, Math.round(raw * 10) / 10);
}
