/** 实验台几何边界（世界坐标，cm）与常用约束。 */

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 实验台台面：104 cm × 62 cm，原点在中心。 */
export const BENCH: Bounds = { minX: -52, minY: -31, maxX: 52, maxY: 31 };

/** 拖拽吸附步长（cm）。 */
export const GRID_SNAP_CM = 0.5;
