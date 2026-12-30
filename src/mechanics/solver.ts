/** 力学求解器：固定子步的速度 Verlet 积分与多物体世界。无 DOM 依赖。
 *
 * 模型假设：
 * - 物体视为质点，只能沿一条直线轨道（水平面、斜面或竖直轨道）运动；
 * - 弹簧无质量、沿轨道方向作用，物体位于固定端时弹簧力记为零；
 * - 忽略空气阻力；法向只承受重力分量，因此支持力 N = m g cosθ；
 * - 静摩擦不超过最大静摩擦，滑动后动摩擦大小恒为 μk N。
 */

import { computeForces, DEFAULT_GRAVITY } from './forces';
import type {
  BodyInit,
  BodySnapshot,
  BodySpec,
  BodyState,
  SurfaceSpec,
} from './types';

export interface MechanicsWorldOptions {
  /** 重力加速度（m/s²），缺省 9.8。 */
  gravityMps2?: number;
  /** 单个积分子步的最大时长（s）。 */
  maxSubStepS?: number;
  /** 单次 step 允许推进的最大时长（s），超出部分截断以防掉帧后发散。 */
  maxFrameS?: number;
}

/** 更新物体参数时的补丁；spring 传 null 表示拆除弹簧。 */
export interface BodySpecPatch {
  massKg?: number;
  surface?: SurfaceSpec;
  spring?: BodySpec['spring'] | null;
  appliedForceN?: number;
}

export const DEFAULT_MAX_SUBSTEP_S = 1 / 480;
export const DEFAULT_MAX_FRAME_S = 0.1;

interface Entry {
  spec: BodySpec;
  state: BodyState;
}

function cloneSurface(surface: SurfaceSpec): SurfaceSpec {
  return {
    angleRad: surface.angleRad,
    staticFriction: surface.staticFriction,
    kineticFriction: surface.kineticFriction,
  };
}

function validateSpec(spec: BodySpec): void {
  if (!spec.id) throw new RangeError('物体 id 不能为空');
  if (!Number.isFinite(spec.massKg) || spec.massKg <= 0) {
    throw new RangeError(`物体 ${spec.id} 的质量必须为正数`);
  }
  const { angleRad, staticFriction, kineticFriction } = spec.surface;
  if (!Number.isFinite(angleRad)) throw new RangeError(`物体 ${spec.id} 的轨道角度无效`);
  if (!Number.isFinite(staticFriction) || staticFriction < 0) {
    throw new RangeError(`物体 ${spec.id} 的静摩擦因数无效`);
  }
  if (!Number.isFinite(kineticFriction) || kineticFriction < 0) {
    throw new RangeError(`物体 ${spec.id} 的动摩擦因数无效`);
  }
  if (spec.spring) {
    const { stiffnessNPerM, naturalLengthM, anchorM } = spec.spring;
    if (!Number.isFinite(stiffnessNPerM) || stiffnessNPerM < 0) {
      throw new RangeError(`物体 ${spec.id} 的弹簧劲度系数无效`);
    }
    if (!Number.isFinite(naturalLengthM) || naturalLengthM < 0) {
      throw new RangeError(`物体 ${spec.id} 的弹簧原长无效`);
    }
    if (!Number.isFinite(anchorM)) throw new RangeError(`物体 ${spec.id} 的弹簧固定端无效`);
  }
  if (spec.appliedForceN !== undefined && !Number.isFinite(spec.appliedForceN)) {
    throw new RangeError(`物体 ${spec.id} 的外力无效`);
  }
}

/** 推进单个物体一个子步，返回新状态（不修改入参）。 */
export function advanceBody(
  state: BodyState,
  spec: BodySpec,
  dt: number,
  gravityMps2: number = DEFAULT_GRAVITY,
): BodyState {
  const position = state.positionM;
  const velocity = state.velocityMps;
  if (!(dt > 0) || !Number.isFinite(dt)) return { positionM: position, velocityMps: velocity };

  const startForces = computeForces(state, spec, gravityMps2);
  if (startForces.atRest) return { positionM: position, velocityMps: 0 };

  const a0 = startForces.accelerationMps2;
  const predictedVelocity = velocity + a0 * dt;

  // 速度在子步内过零：先精确积分到停止点，再判断静摩擦能否锁住。
  if (velocity !== 0 && velocity * predictedVelocity < 0) {
    const stopTime = -velocity / a0;
    const stopPosition = position + velocity * stopTime + 0.5 * a0 * stopTime * stopTime;
    const stopState: BodyState = { positionM: stopPosition, velocityMps: 0 };
    const stopForces = computeForces(stopState, spec, gravityMps2);
    if (stopForces.atRest) return stopState;
    const remaining = dt - stopTime;
    const aRest = stopForces.accelerationMps2;
    return {
      positionM: stopPosition + 0.5 * aRest * remaining * remaining,
      velocityMps: aRest * remaining,
    };
  }

  // 速度 Verlet：位置用初加速度精确推进，速度用首末加速度平均更新。
  const nextPosition = position + velocity * dt + 0.5 * a0 * dt * dt;
  const endForces = computeForces(
    { positionM: nextPosition, velocityMps: predictedVelocity },
    spec,
    gravityMps2,
  );
  const nextVelocity = velocity + 0.5 * (a0 + endForces.accelerationMps2) * dt;

  // 理论上速度已在更早的子步过零；保守置零交给下一子步的静摩擦判定，避免反向抖动。
  if (velocity !== 0 && nextVelocity * velocity < 0) {
    return { positionM: nextPosition, velocityMps: 0 };
  }
  return { positionM: nextPosition, velocityMps: nextVelocity };
}

/** 多物体力学世界：每个物体独立沿自己的轨道运动，互不碰撞。 */
export class MechanicsWorld {
  gravityMps2: number;
  maxSubStepS: number;
  maxFrameS: number;

  private readonly entries = new Map<string, Entry>();

  constructor(bodies: readonly BodyInit[] = [], options: MechanicsWorldOptions = {}) {
    this.gravityMps2 = options.gravityMps2 ?? DEFAULT_GRAVITY;
    this.maxSubStepS = options.maxSubStepS ?? DEFAULT_MAX_SUBSTEP_S;
    this.maxFrameS = options.maxFrameS ?? DEFAULT_MAX_FRAME_S;
    if (!Number.isFinite(this.gravityMps2)) throw new RangeError('重力加速度无效');
    if (!(this.maxSubStepS > 0) || !Number.isFinite(this.maxSubStepS)) {
      throw new RangeError('maxSubStepS 必须为正数');
    }
    if (!(this.maxFrameS > 0) || !Number.isFinite(this.maxFrameS)) {
      throw new RangeError('maxFrameS 必须为正数');
    }
    for (const body of bodies) this.addBody(body);
  }

  get size(): number {
    return this.entries.size;
  }

  get ids(): string[] {
    return [...this.entries.keys()];
  }

  addBody(init: BodyInit): void {
    if (this.entries.has(init.id)) throw new Error(`物体 ${init.id} 已存在`);
    const spec: BodySpec = {
      id: init.id,
      massKg: init.massKg,
      surface: cloneSurface(init.surface),
    };
    if (init.spring) spec.spring = { ...init.spring };
    if (init.appliedForceN !== undefined) spec.appliedForceN = init.appliedForceN;
    validateSpec(spec);

    const positionM = init.positionM ?? 0;
    const velocityMps = init.velocityMps ?? 0;
    if (!Number.isFinite(positionM) || !Number.isFinite(velocityMps)) {
      throw new RangeError(`物体 ${init.id} 的初始状态无效`);
    }
    this.entries.set(spec.id, { spec, state: { positionM, velocityMps } });
  }

  removeBody(id: string): boolean {
    return this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
  }

  /** 返回物体参数副本；不存在时返回 undefined。 */
  getSpec(id: string): BodySpec | undefined {
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    return {
      ...entry.spec,
      surface: cloneSurface(entry.spec.surface),
      ...(entry.spec.spring ? { spring: { ...entry.spec.spring } } : {}),
    };
  }

  /** 更新物体参数（如换质量、改摩擦、加外力），保留当前运动状态。 */
  updateSpec(id: string, patch: BodySpecPatch): void {
    const entry = this.require(id);
    const next: BodySpec = {
      id,
      massKg: patch.massKg ?? entry.spec.massKg,
      surface: patch.surface ? cloneSurface(patch.surface) : entry.spec.surface,
    };
    if (patch.spring === null) {
      // 显式拆除弹簧
    } else if (patch.spring) {
      next.spring = { ...patch.spring };
    } else if (entry.spec.spring) {
      next.spring = { ...entry.spec.spring };
    }
    const appliedForceN =
      patch.appliedForceN !== undefined ? patch.appliedForceN : entry.spec.appliedForceN;
    if (appliedForceN !== undefined) next.appliedForceN = appliedForceN;
    validateSpec(next);
    entry.spec = next;
  }

  getState(id: string): BodyState | undefined {
    const entry = this.entries.get(id);
    return entry ? { ...entry.state } : undefined;
  }

  setState(id: string, next: Partial<BodyState>): void {
    const entry = this.require(id);
    const positionM = next.positionM ?? entry.state.positionM;
    const velocityMps = next.velocityMps ?? entry.state.velocityMps;
    if (!Number.isFinite(positionM) || !Number.isFinite(velocityMps)) {
      throw new RangeError(`物体 ${id} 的状态无效`);
    }
    entry.state = { positionM, velocityMps };
  }

  getSnapshot(id: string): BodySnapshot | undefined {
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    return {
      id,
      massKg: entry.spec.massKg,
      ...entry.state,
      forces: computeForces(entry.state, entry.spec, this.gravityMps2),
    };
  }

  snapshots(): BodySnapshot[] {
    const result: BodySnapshot[] = [];
    for (const id of this.entries.keys()) {
      const snapshot = this.getSnapshot(id);
      if (snapshot) result.push(snapshot);
    }
    return result;
  }

  /** 推进 dt 秒；超过 maxFrameS 的部分截断，内部按 maxSubStepS 细分。 */
  step(frameDt: number): void {
    if (!(frameDt > 0) || !Number.isFinite(frameDt)) return;
    const total = Math.min(frameDt, this.maxFrameS);
    const steps = Math.max(1, Math.ceil(total / this.maxSubStepS - 1e-9));
    const dt = total / steps;
    for (let i = 0; i < steps; i++) {
      for (const entry of this.entries.values()) {
        entry.state = advanceBody(entry.state, entry.spec, dt, this.gravityMps2);
      }
    }
  }

  private require(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new Error(`物体 ${id} 不存在`);
    return entry;
  }
}
