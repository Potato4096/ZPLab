/** 实验台初始视野（世界坐标，cm）与常用约束。实验台本身无边界，物品可放置在任意位置。 */

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 初始视野框：打开实验台或点击“适应”时展示的中心区域，104 cm × 62 cm。 */
export const INITIAL_VIEW: Bounds = { minX: -52, minY: -31, maxX: 52, maxY: 31 };

/** 拖拽吸附步长（cm）。 */
export const GRID_SNAP_CM = 0.5;
