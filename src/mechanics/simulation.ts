/** 力学模拟控制器：把实验台场景绑定到力学求解器，推进时间并把结果写回物品位置。无 DOM 依赖。 */

import type { Scene } from '../core/scene';
import type { ItemDef } from '../data/items';
import {
  buildMechanicsBindings,
  isBodyDef,
  isInclineDef,
  isSpringDef,
  trackToWorldCm,
  worldToTrackM,
  type TrackBinding,
  type TrackKind,
} from './binding';
import { DEFAULT_GRAVITY } from './forces';
import { MechanicsWorld } from './solver';
import type { BodyInit, ForceBreakdown } from './types';

export interface BodyOverrides {
  /** 沿轨道 +t 方向的恒定外力（N）。 */
  appliedForceN: number;
  /** 重置后（以及尚未开始时的）初速度（m/s，沿 +t 方向）。 */
  initialVelocityMps: number;
  friction?: { staticFriction: number; kineticFriction: number };
}

export interface ResolvedOverrides {
  appliedForceN: number;
  initialVelocityMps: number;
  staticFriction: number;
  kineticFriction: number;
}

export interface BodyReadout {
  itemId: string;
  kind: TrackKind;
  angleRad: number;
  massKg: number;
  timeS: number;
  /** 当前轨道坐标（m）。 */
  positionM: number;
  /** 相对初始位置的位移（m，沿 +t 为正）。 */
  displacementM: number;
  velocityMps: number;
  accelerationMps2: number;
  forces: ForceBreakdown;
  /** 弹簧伸长量（m，伸长为正）；无弹簧时为 null。 */
  springExtensionM: number | null;
  staticFriction: number;
  kineticFriction: number;
  appliedForceN: number;
  initialVelocityMps: number;
}

/** 世界坐标方向向量：x 向右、y 向下。力向量单位为 N，速度向量单位为 m/s。 */
export interface BodyVectors {
  gravity: { x: number; y: number };
  normal: { x: number; y: number };
  friction: { x: number; y: number };
  spring: { x: number; y: number };
  applied: { x: number; y: number };
  net: { x: number; y: number };
  velocity: { x: number; y: number };
}

export interface MechanicsSimulationOptions {
  gravityMps2?: number;
}

interface BodyEntry {
  binding: TrackBinding;
  initialSM: number;
  initialPose: { x: number; y: number; rotation: number };
}

const MAX_FRICTION = 2;

function isRelevantDef(def: ItemDef | undefined): boolean {
  return isBodyDef(def) || isInclineDef(def) || isSpringDef(def);
}

/**
 * 力学实验台模拟：监听场景增删移动，自动重建绑定；播放时按固定步长推进求解器并同步物品位置。
 * 任何摆放或参数结构变化都会回到 t = 0 并暂停，保证实验从确定的初始条件开始。
 */
export class MechanicsSimulation {
  readonly gravityMps2: number;

  private readonly scene: Scene;
  private readonly defs: Readonly<Record<string, ItemDef>>;
  private readonly entries = new Map<string, BodyEntry>();
  private readonly overrides = new Map<string, BodyOverrides>();
  private readonly eventOffs: Array<() => void> = [];
  private world: MechanicsWorld;
  private playingState = false;
  private elapsedS = 0;
  private dirty = false;
  private applying = false;

  constructor(scene: Scene, defs: Readonly<Record<string, ItemDef>>, options: MechanicsSimulationOptions = {}) {
    this.scene = scene;
    this.defs = defs;
    this.gravityMps2 = options.gravityMps2 ?? DEFAULT_GRAVITY;
    this.world = new MechanicsWorld([], { gravityMps2: this.gravityMps2 });
    this.bind();
    this.eventOffs.push(
      scene.events.on('item:add', ({ item }) => this.onSceneTopologyChange(item)),
      scene.events.on('item:remove', ({ item }) => this.onSceneTopologyChange(item)),
      scene.events.on('item:move', ({ item }) => this.onSceneMove(item)),
      scene.events.on('scene:clear', () => this.invalidate()),
    );
  }

  destroy(): void {
    for (const off of this.eventOffs.splice(0)) off();
    this.entries.clear();
    this.playingState = false;
  }

  get playing(): boolean {
    return this.playingState;
  }

  get timeS(): number {
    return this.elapsedS;
  }

  get hasBodies(): boolean {
    return this.entries.size > 0;
  }

  get bodyIds(): string[] {
    return [...this.entries.keys()];
  }

  play(): void {
    this.ensureFresh();
    this.playingState = true;
  }

  pause(): void {
    this.playingState = false;
  }

  toggle(): void {
    if (this.playingState) this.pause();
    else this.play();
  }

  /** 回到绑定时的初始位置与初速度，暂停并清零计时。 */
  reset(): void {
    this.ensureFresh();
    this.playingState = false;
    this.elapsedS = 0;
    this.applying = true;
    try {
      for (const [id, entry] of this.entries) {
        const overrides = this.resolveOverrides(entry.binding);
        this.world.setState(id, {
          positionM: entry.initialSM,
          velocityMps: overrides.initialVelocityMps,
        });
        this.applyPose(id, entry, entry.initialSM);
        const item = this.scene.getItem(id);
        if (item && item.rotation !== entry.initialPose.rotation) {
          item.rotation = entry.initialPose.rotation;
          this.scene.notifyItemChanged(id, 'mechanics-reset');
        }
      }
    } finally {
      this.applying = false;
    }
  }

  /** 每个固定步长调用：重建挂起的绑定；播放中则推进求解器并写回场景位置。 */
  update(dt: number): void {
    if (this.dirty) this.rebind();
    if (!this.playingState) return;
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const advanced = Math.min(dt, this.world.maxFrameS);
    this.world.step(advanced);
    this.elapsedS += advanced;
    this.applying = true;
    try {
      for (const [id, entry] of this.entries) {
        const state = this.world.getState(id);
        if (state) this.applyPose(id, entry, state.positionM);
      }
    } finally {
      this.applying = false;
    }
  }

  bindings(): TrackBinding[] {
    return [...this.entries.values()].map((entry) => entry.binding);
  }

  getBinding(itemId: string): TrackBinding | undefined {
    return this.entries.get(itemId)?.binding;
  }

  /** 当前生效的参数（含默认值）；物品未被绑定时返回 null。 */
  getOverrides(itemId: string): ResolvedOverrides | null {
    this.ensureFresh();
    const entry = this.entries.get(itemId);
    return entry ? this.resolveOverrides(entry.binding) : null;
  }

  setAppliedForce(itemId: string, forceN: number): void {
    if (!Number.isFinite(forceN)) throw new RangeError('外力必须为有限数值');
    this.requireEntry(itemId);
    this.mutableOverrides(itemId).appliedForceN = forceN;
    this.world.updateSpec(itemId, { appliedForceN: forceN });
  }

  setInitialVelocity(itemId: string, velocityMps: number): void {
    if (!Number.isFinite(velocityMps)) throw new RangeError('初速度必须为有限数值');
    this.requireEntry(itemId);
    this.mutableOverrides(itemId).initialVelocityMps = velocityMps;
    // 尚未推进时（t = 0）同步为当前速度，方便在开始前直接看到初速度设定
    if (this.elapsedS === 0) this.world.setState(itemId, { velocityMps });
  }

  setFriction(
    itemId: string,
    patch: { staticFriction?: number; kineticFriction?: number },
  ): void {
    this.ensureFresh();
    const entry = this.entries.get(itemId);
    if (!entry) throw new RangeError(`物品 ${itemId} 不是当前可模拟的力学物体`);
    const current = this.resolveOverrides(entry.binding);
    const staticFriction = patch.staticFriction ?? current.staticFriction;
    const kineticFriction = patch.kineticFriction ?? current.kineticFriction;
    for (const value of [staticFriction, kineticFriction]) {
      if (!Number.isFinite(value) || value < 0 || value > MAX_FRICTION) {
        throw new RangeError(`摩擦因数必须在 0 到 ${MAX_FRICTION} 之间`);
      }
    }
    this.mutableOverrides(itemId).friction = { staticFriction, kineticFriction };
    this.world.updateSpec(itemId, {
      surface: { angleRad: entry.binding.angleRad, staticFriction, kineticFriction },
    });
  }

  getReadout(itemId: string): BodyReadout | null {
    this.ensureFresh();
    const entry = this.entries.get(itemId);
    if (!entry) return null;
    const snapshot = this.world.getSnapshot(itemId);
    if (!snapshot) return null;
    const overrides = this.resolveOverrides(entry.binding);
    const spring = entry.binding.spring;
    return {
      itemId,
      kind: entry.binding.kind,
      angleRad: entry.binding.angleRad,
      massKg: snapshot.massKg,
      timeS: this.elapsedS,
      positionM: snapshot.positionM,
      displacementM: snapshot.positionM - entry.initialSM,
      velocityMps: snapshot.velocityMps,
      accelerationMps2: snapshot.forces.accelerationMps2,
      forces: snapshot.forces,
      springExtensionM: spring
        ? Math.abs(snapshot.positionM - spring.anchorM) - spring.naturalLengthM
        : null,
      staticFriction: overrides.staticFriction,
      kineticFriction: overrides.kineticFriction,
      appliedForceN: overrides.appliedForceN,
      initialVelocityMps: overrides.initialVelocityMps,
    };
  }

  /** 选中物体当前各力与速度的世界方向向量，供箭头绘制使用。 */
  getVectors(itemId: string): BodyVectors | null {
    this.ensureFresh();
    const entry = this.entries.get(itemId);
    if (!entry) return null;
    const snapshot = this.world.getSnapshot(itemId);
    if (!snapshot) return null;
    const { ux, uy, nx, ny } = entry.binding;
    const forces = snapshot.forces;
    const along = (value: number) => ({ x: ux * value, y: uy * value });
    return {
      gravity: { x: 0, y: snapshot.massKg * this.gravityMps2 },
      normal: { x: nx * forces.normalForceN, y: ny * forces.normalForceN },
      friction: along(forces.frictionN),
      spring: along(forces.springForceN),
      applied: along(forces.appliedForceN),
      net: along(forces.netForceN),
      velocity: along(snapshot.velocityMps),
    };
  }

  private ensureFresh(): void {
    if (this.dirty) this.rebind();
  }

  private rebind(): void {
    this.playingState = false;
    this.elapsedS = 0;
    this.bind();
  }

  /** 依据当前场景重新建立全部绑定与求解器物体；保持已有参数覆盖。 */
  private bind(): void {
    this.entries.clear();
    const bindings = buildMechanicsBindings(this.scene.listItems(), this.defs);
    const bodies: BodyInit[] = [];
    this.applying = true;
    try {
      for (const binding of bindings) {
        const item = this.scene.getItem(binding.itemId);
        if (!item) continue;
        const initialSM = worldToTrackM(binding, item.x, item.y);
        const pose = trackToWorldCm(binding, initialSM);
        // 绑定后对齐物品姿态（斜面贴合坡面，其余摆正）
        if (item.rotation !== binding.targetRotationRad) {
          item.rotation = binding.targetRotationRad;
          this.scene.notifyItemChanged(item.id, 'mechanics-bind');
        }
        if (Math.abs(pose.x - item.x) > 1e-9 || Math.abs(pose.y - item.y) > 1e-9) {
          this.scene.moveItem(item.id, pose.x, pose.y);
        }
        this.entries.set(binding.itemId, {
          binding,
          initialSM,
          initialPose: { x: item.x, y: item.y, rotation: item.rotation },
        });
        const overrides = this.resolveOverrides(binding);
        const body: BodyInit = {
          id: binding.itemId,
          massKg: binding.massKg,
          surface: {
            angleRad: binding.angleRad,
            staticFriction: overrides.staticFriction,
            kineticFriction: overrides.kineticFriction,
          },
          positionM: initialSM,
          velocityMps: overrides.initialVelocityMps,
        };
        if (binding.spring) {
          body.spring = {
            anchorM: binding.spring.anchorM,
            stiffnessNPerM: binding.spring.stiffnessNPerM,
            naturalLengthM: binding.spring.naturalLengthM,
          };
        }
        if (overrides.appliedForceN !== 0) body.appliedForceN = overrides.appliedForceN;
        bodies.push(body);
      }
    } finally {
      this.applying = false;
    }
    this.world = new MechanicsWorld(bodies, { gravityMps2: this.gravityMps2 });
    this.dirty = false;
  }

  /** 把物体按轨道坐标放到场景中；位置未变化时不触发场景事件。 */
  private applyPose(itemId: string, entry: BodyEntry, sM: number): void {
    const item = this.scene.getItem(itemId);
    if (!item) return;
    const { x, y } = trackToWorldCm(entry.binding, sM);
    if (Math.abs(item.x - x) > 1e-9 || Math.abs(item.y - y) > 1e-9) {
      this.scene.moveItem(itemId, x, y);
    }
  }

  private resolveOverrides(binding: TrackBinding): ResolvedOverrides {
    const overrides = this.overrides.get(binding.itemId);
    return {
      appliedForceN: overrides?.appliedForceN ?? 0,
      initialVelocityMps: overrides?.initialVelocityMps ?? 0,
      staticFriction: overrides?.friction?.staticFriction ?? binding.friction.staticFriction,
      kineticFriction: overrides?.friction?.kineticFriction ?? binding.friction.kineticFriction,
    };
  }

  private mutableOverrides(itemId: string): BodyOverrides {
    let overrides = this.overrides.get(itemId);
    if (!overrides) {
      overrides = { appliedForceN: 0, initialVelocityMps: 0 };
      this.overrides.set(itemId, overrides);
    }
    return overrides;
  }

  private requireEntry(itemId: string): BodyEntry {
    this.ensureFresh();
    const entry = this.entries.get(itemId);
    if (!entry) throw new RangeError(`物品 ${itemId} 不是当前可模拟的力学物体`);
    return entry;
  }

  private invalidate(): void {
    if (this.applying) return;
    this.playingState = false;
    this.dirty = true;
  }

  private onSceneTopologyChange(item: { defId: string }): void {
    if (this.applying) return;
    if (!isRelevantDef(this.defs[item.defId])) return;
    this.invalidate();
  }

  private onSceneMove(item: { defId: string }): void {
    if (this.applying) return;
    if (!isRelevantDef(this.defs[item.defId])) return;
    this.invalidate();
  }
}
