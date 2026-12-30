/** 常用接触面摩擦参数与轨道构造工具。 */

import type { SpringSpec, SurfaceSpec } from './types';

export interface FrictionPair {
  /** 最大静摩擦因数。 */
  staticFriction: number;
  /** 动摩擦因数。 */
  kineticFriction: number;
}

/** 光滑面：无摩擦。 */
export const FRICTION_SMOOTH: FrictionPair = { staticFriction: 0, kineticFriction: 0 };

/** 木块与木质台面 / 斜面。 */
export const FRICTION_WOOD: FrictionPair = { staticFriction: 0.6, kineticFriction: 0.45 };

/** 小车车轮与台面（简化为很小的滑动摩擦）。 */
export const FRICTION_CART: FrictionPair = { staticFriction: 0.08, kineticFriction: 0.05 };

export const HORIZONTAL_ANGLE_RAD = 0;
export const VERTICAL_ANGLE_RAD = Math.PI / 2;

/** 构造一条轨道：倾角（弧度）加摩擦参数，缺省为光滑水平面。 */
export function trackSurface(
  angleRad: number = HORIZONTAL_ANGLE_RAD,
  friction: FrictionPair = FRICTION_SMOOTH,
): SurfaceSpec {
  return {
    angleRad,
    staticFriction: friction.staticFriction,
    kineticFriction: friction.kineticFriction,
  };
}

/** 构造沿轨道的弹簧：固定端坐标、劲度系数与原长。 */
export function springAttachment(
  anchorM: number,
  stiffnessNPerM: number,
  naturalLengthM: number,
): SpringSpec {
  return { anchorM, stiffnessNPerM, naturalLengthM };
}
