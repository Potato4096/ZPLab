/** 画布键盘操作的纯逻辑：方向键微调位移、循环选中顺序与把物品拉回视野的相机修正（无 DOM 依赖）。 */

import { GRID_SNAP_CM } from '../data/bench';

export interface NudgeDelta {
  dx: number;
  dy: number;
}

export interface Point2 {
  x: number;
  y: number;
}

/** 方向键单步位移（cm）：与拖拽吸附一致，为一个网格步长。 */
export const NUDGE_STEP_CM = GRID_SNAP_CM;
/** 按住 Shift 时的步长倍数：一次跨 5 格（2.5 cm）。 */
export const NUDGE_FAST_MULTIPLIER = 5;
/** 连续微调的合并窗口：窗口内对同一组选中物品的移动并入上一条命令，撤销时一步回到起始位置。 */
export const NUDGE_MERGE_WINDOW_MS = 700;
/** 循环选中时，物品与视野边缘至少保留的距离（cm）。 */
export const REVEAL_MARGIN_CM = 2;

/** 把方向键映射为世界坐标位移（cm）；非方向键返回 null。 */
export function nudgeDeltaForKey(key: string, shiftKey = false): NudgeDelta | null {
  const step = shiftKey ? NUDGE_STEP_CM * NUDGE_FAST_MULTIPLIER : NUDGE_STEP_CM;
  switch (key) {
    case 'ArrowLeft':
      return { dx: -step, dy: 0 };
    case 'ArrowRight':
      return { dx: step, dy: 0 };
    case 'ArrowUp':
      return { dx: 0, dy: -step };
    case 'ArrowDown':
      return { dx: 0, dy: step };
    default:
      return null;
  }
}

/** 选中集合的无序标识：用于判断连续微调是否仍针对同一组物品。 */
export function selectionKey(ids: readonly string[]): string {
  return [...new Set(ids)].sort().join('\u0000');
}

/**
 * 在按绘制层级排列的物品 id 中循环选中下一个（direction = 1）或上一个（-1）。
 * 当前未选中（或当前项已不在列表）时，正向从首个开始、反向从末个开始；列表为空返回 null。
 */
export function cycleSelection(
  ids: readonly string[],
  currentId: string | null,
  direction: 1 | -1,
): string | null {
  if (ids.length === 0) return null;
  const index = currentId === null ? -1 : ids.indexOf(currentId);
  if (index < 0) {
    return direction > 0 ? (ids[0] ?? null) : (ids[ids.length - 1] ?? null);
  }
  const nextIndex = (index + direction + ids.length) % ids.length;
  return ids[nextIndex] ?? null;
}

/**
 * 计算使目标物品完整落入视野（至少留出 marginCm 边距）所需的最小相机中心平移。
 * 物品已在视野内时原样返回当前中心；物品比可视区域还大时直接把它居中。
 * viewWidthCm / viewHeightCm 为当前缩放下的可视世界范围（cm）。
 */
export function revealCenter(
  current: Point2,
  target: { x: number; y: number; halfWidth: number; halfHeight: number },
  view: { widthCm: number; heightCm: number },
  marginCm = REVEAL_MARGIN_CM,
): Point2 {
  const axis = (center: number, targetPos: number, halfSize: number, viewSize: number): number => {
    if (!(viewSize > 0)) return center;
    const slack = viewSize / 2 - marginCm - halfSize;
    if (slack <= 0) return targetPos;
    if (targetPos < center - slack) return targetPos + slack;
    if (targetPos > center + slack) return targetPos - slack;
    return center;
  };
  return {
    x: axis(current.x, target.x, target.halfWidth, view.widthCm),
    y: axis(current.y, target.y, target.halfHeight, view.heightCm),
  };
}
