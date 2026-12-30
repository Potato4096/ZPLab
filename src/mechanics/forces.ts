/** 基本受力定律：重力分解、支持力、库仑摩擦与胡克定律。无 DOM 依赖。 */

import type { BodySpec, BodyState, ForceBreakdown, SpringSpec } from './types';

/** 默认重力加速度（m/s²），取初高中常用的 9.8。 */
export const DEFAULT_GRAVITY = 9.8;

/** 判定速度为零的阈值（m/s）。 */
export const REST_SPEED_EPS = 1e-9;

const STATIC_EPS = 1e-9;

/** 重力沿轨道方向的分力（N）：沿 +t 为正，斜面时指向坡下。 */
export function gravityAlongTrackN(
  massKg: number,
  angleRad: number,
  gravityMps2: number = DEFAULT_GRAVITY,
): number {
  return -massKg * gravityMps2 * Math.sin(angleRad);
}

/** 重力压向轨道的法向分量（N）。 */
export function gravityNormalN(
  massKg: number,
  angleRad: number,
  gravityMps2: number = DEFAULT_GRAVITY,
): number {
  return Math.max(0, massKg * gravityMps2 * Math.cos(angleRad));
}

/** 轨道对物体的支持力（N）。本模型只考虑重力引起的法向压力。 */
export function normalForceN(
  massKg: number,
  angleRad: number,
  gravityMps2: number = DEFAULT_GRAVITY,
): number {
  return gravityNormalN(massKg, angleRad, gravityMps2);
}

/** 弹簧形变量（m）：伸长为正，压缩为负。 */
export function springExtensionM(positionM: number, spring: SpringSpec): number {
  return Math.abs(positionM - spring.anchorM) - spring.naturalLengthM;
}

/** 胡克定律：弹簧对物体的力沿轨道方向（N），伸长时拉向固定端，压缩时推离固定端。 */
export function springForceN(positionM: number, spring: SpringSpec): number {
  const offset = positionM - spring.anchorM;
  const length = Math.abs(offset);
  if (length < 1e-12) return 0;
  return -spring.stiffnessNPerM * (length - spring.naturalLengthM) * Math.sign(offset);
}

/** 计算物体在当前状态下的受力分解。 */
export function computeForces(
  state: BodyState,
  spec: BodySpec,
  gravityMps2: number = DEFAULT_GRAVITY,
): ForceBreakdown {
  const { massKg } = spec;
  const angleRad = spec.surface.angleRad;
  const gravityAlong = gravityAlongTrackN(massKg, angleRad, gravityMps2);
  const gravityNormal = gravityNormalN(massKg, angleRad, gravityMps2);
  const normal = normalForceN(massKg, angleRad, gravityMps2);
  const spring = spec.spring ? springForceN(state.positionM, spec.spring) : 0;
  const applied = spec.appliedForceN ?? 0;
  /** 不考虑摩擦时沿轨道方向的驱动力。 */
  const drive = gravityAlong + spring + applied;
  const staticLimit = Math.max(0, spec.surface.staticFriction) * normal;
  const kineticLimit = Math.max(0, spec.surface.kineticFriction) * normal;
  const velocity = state.velocityMps;

  if (Math.abs(velocity) <= REST_SPEED_EPS) {
    if (Math.abs(drive) <= staticLimit + STATIC_EPS) {
      return {
        gravityAlongN: gravityAlong,
        gravityNormalN: gravityNormal,
        normalForceN: normal,
        springForceN: spring,
        appliedForceN: applied,
        frictionN: drive === 0 ? 0 : -drive,
        netForceN: 0,
        accelerationMps2: 0,
        atRest: true,
      };
    }
    const friction = kineticLimit > 0 ? -Math.sign(drive) * kineticLimit : 0;
    const net = drive + friction;
    return {
      gravityAlongN: gravityAlong,
      gravityNormalN: gravityNormal,
      normalForceN: normal,
      springForceN: spring,
      appliedForceN: applied,
      frictionN: friction,
      netForceN: net,
      accelerationMps2: net / massKg,
      atRest: false,
    };
  }

  // 运动时动摩擦力始终与速度方向相反。
  const friction = kineticLimit > 0 ? -Math.sign(velocity) * kineticLimit : 0;
  const net = drive + friction;
  return {
    gravityAlongN: gravityAlong,
    gravityNormalN: gravityNormal,
    normalForceN: normal,
    springForceN: spring,
    appliedForceN: applied,
    frictionN: friction,
    netForceN: net,
    accelerationMps2: net / massKg,
    atRest: false,
  };
}
