/** 机械能：动能、重力势能、弹性势能。势能零点取轨道坐标 s = 0。 */

import { DEFAULT_GRAVITY, springExtensionM } from './forces';
import type { BodySpec, BodyState } from './types';

export function kineticEnergyJ(massKg: number, state: BodyState): number {
  return 0.5 * massKg * state.velocityMps * state.velocityMps;
}

/** 重力势能：沿 +t 上坡时随 s 增大，竖直轨道时即 mgh。 */
export function gravitationalPotentialEnergyJ(
  state: BodyState,
  spec: BodySpec,
  gravityMps2: number = DEFAULT_GRAVITY,
): number {
  return spec.massKg * gravityMps2 * state.positionM * Math.sin(spec.surface.angleRad);
}

export function springPotentialEnergyJ(state: BodyState, spec: BodySpec): number {
  if (!spec.spring) return 0;
  const extension = springExtensionM(state.positionM, spec.spring);
  return 0.5 * spec.spring.stiffnessNPerM * extension * extension;
}

/** 机械能（J）：动能 + 重力势能 + 弹性势能；有摩擦或外力做功时机械能不守恒。 */
export function mechanicalEnergyJ(
  state: BodyState,
  spec: BodySpec,
  gravityMps2: number = DEFAULT_GRAVITY,
): number {
  return (
    kineticEnergyJ(spec.massKg, state) +
    gravitationalPotentialEnergyJ(state, spec, gravityMps2) +
    springPotentialEnergyJ(state, spec)
  );
}
