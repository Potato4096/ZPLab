/** 场景摆放与力学求解器之间的绑定：把物品几何映射为轨道、接触面与弹簧连接。无 DOM 依赖。
 *
 * 约定：
 * - 场景世界坐标以 cm 为单位，x 向右、y 向下；求解器以 m 为单位。
 * - 地面与水平弹簧轨道取向右为 +t；斜面取沿坡面向上为 +t；竖直悬挂取向上为 +t。
 * - 物体运动时与轨道的法向偏移保持不变，只沿轨道坐标 s 变化。
 */

import type { Item } from '../core/scene';
import type { ItemDef } from '../data/items';
import { FRICTION_CART, FRICTION_WOOD, type FrictionPair } from './presets';

export type TrackKind = 'ground' | 'incline' | 'horizontal-spring' | 'vertical-spring';

export interface SpringBinding {
  itemId: string;
  /** 弹簧固定端（器材中心）在轨道坐标中的位置（m）。 */
  anchorM: number;
  stiffnessNPerM: number;
  naturalLengthM: number;
  /** 固定端世界坐标（cm），用于绘制连接线。 */
  anchorXCm: number;
  anchorYCm: number;
}

export interface TrackBinding {
  itemId: string;
  defId: string;
  kind: TrackKind;
  massKg: number;
  /** 轨道与水平面夹角（弧度），直接作为求解器 SurfaceSpec.angleRad。 */
  angleRad: number;
  friction: FrictionPair;
  /** 轨道原点世界坐标（cm）。 */
  originXCm: number;
  originYCm: number;
  /** +t 方向单位向量（世界坐标，y 向下）。 */
  ux: number;
  uy: number;
  /** 轨道法向单位向量（指向离开接触面的一侧）。 */
  nx: number;
  ny: number;
  /** 物体中心相对轨道原点的法向偏移（cm），运动过程中保持不变。 */
  perpOffsetCm: number;
  /** 绑定后物体应对齐到的姿态角（弧度）：斜面贴合坡面，其余保持水平。 */
  targetRotationRad: number;
  spring?: SpringBinding;
}

/** 物体中心可低于坡面的容差（cm）。 */
export const INCLINE_MIN_ABOVE_CM = -0.8;
/** 物体中心高出自身半高多少仍算放在坡面上（cm）。 */
export const INCLINE_SLACK_CM = 2.5;
/** 弹簧与物体沿垂直于轴线方向的容差（cm）。 */
export const SPRING_LATERAL_TOLERANCE_CM = 2.4;
/** 物体中心与弹簧中心的最小分离距离（cm），避免与固定端重合。 */
export const SPRING_MIN_SEPARATION_CM = 0.6;
/** 弹簧可连接的最大伸长余量（m），用于判断物体是否挂在弹簧作用范围内。 */
export const SPRING_REACH_EXTRA_M = 0.18;

export function isBodyDef(def: ItemDef | undefined): def is ItemDef & { massKg: number } {
  return !!def && def.massKg !== undefined && Number.isFinite(def.massKg) && def.massKg > 0;
}

export function isInclineDef(def: ItemDef | undefined): boolean {
  return !!def && def.shape === 'incline';
}

export function isSpringDef(def: ItemDef | undefined): boolean {
  return (
    !!def &&
    def.stiffnessNPerM !== undefined &&
    def.naturalLengthM !== undefined &&
    Number.isFinite(def.stiffnessNPerM) &&
    Number.isFinite(def.naturalLengthM) &&
    def.naturalLengthM >= 0
  );
}

/** 物体与接触面之间的默认摩擦：小车取车轮与台面，其余取木块与台面。 */
export function contactFrictionFor(def: ItemDef): FrictionPair {
  const pair = def.shape === 'cart' ? FRICTION_CART : FRICTION_WOOD;
  return { staticFriction: pair.staticFriction, kineticFriction: pair.kineticFriction };
}

/** 轨道坐标 s（m）→ 世界坐标（cm）。 */
export function trackToWorldCm(binding: TrackBinding, sM: number): { x: number; y: number } {
  const alongCm = sM * 100;
  return {
    x: binding.originXCm + alongCm * binding.ux + binding.perpOffsetCm * binding.nx,
    y: binding.originYCm + alongCm * binding.uy + binding.perpOffsetCm * binding.ny,
  };
}

/** 世界坐标（cm）→ 轨道坐标 s（m）。 */
export function worldToTrackM(binding: TrackBinding, xCm: number, yCm: number): number {
  return (
    ((xCm - binding.originXCm) * binding.ux + (yCm - binding.originYCm) * binding.uy) / 100
  );
}

interface InclineCandidate {
  binding: TrackBinding;
  /** 物体中心与坡面的垂直距离偏离理想贴面位置的程度（cm），越小越贴合。 */
  closenessCm: number;
}

function inclineCandidate(
  item: Item,
  def: ItemDef,
  incline: Item,
  inclineDef: ItemDef,
): InclineCandidate | null {
  const width = inclineDef.widthCm;
  const height = inclineDef.heightCm;
  if (!(width > 0) || !(height > 0)) return null;

  const dx = item.x - incline.x;
  const dy = item.y - incline.y;
  const cos = Math.cos(incline.rotation);
  const sin = Math.sin(incline.rotation);
  // 转到斜面自身坐标系（原点在斜面中心，未旋转）
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  if (Math.abs(lx) > width / 2 + 1) return null;

  // 坡面在斜面局部坐标中为过原点的对角线 y = (height / width) x
  const slope = height / width;
  const aboveCm = (slope * lx - ly) / Math.hypot(slope, 1);
  if (aboveCm < INCLINE_MIN_ABOVE_CM || aboveCm > def.heightCm / 2 + INCLINE_SLACK_CM) return null;

  const angleRad = Math.atan2(height, width) + incline.rotation;
  const binding: TrackBinding = {
    itemId: item.id,
    defId: item.defId,
    kind: 'incline',
    massKg: def.massKg ?? 0,
    angleRad,
    friction: contactFrictionFor(def),
    originXCm: incline.x,
    originYCm: incline.y,
    ux: -Math.cos(angleRad),
    uy: -Math.sin(angleRad),
    nx: Math.sin(angleRad),
    ny: -Math.cos(angleRad),
    perpOffsetCm: dx * Math.sin(angleRad) + dy * -Math.cos(angleRad),
    targetRotationRad: angleRad,
  };
  return { binding, closenessCm: Math.abs(aboveCm - def.heightCm / 2) };
}

interface SpringCandidate {
  binding: TrackBinding;
  score: number;
}

function springCandidate(
  item: Item,
  def: ItemDef,
  spring: Item,
  springDef: ItemDef,
): SpringCandidate | null {
  const stiffness = springDef.stiffnessNPerM;
  const naturalLength = springDef.naturalLengthM;
  if (stiffness === undefined || naturalLength === undefined) return null;

  const dx = item.x - spring.x;
  const dy = item.y - spring.y;
  const reachCm = naturalLength * 100 + SPRING_REACH_EXTRA_M * 100;
  const springBinding: SpringBinding = {
    itemId: spring.id,
    anchorM: 0,
    stiffnessNPerM: stiffness,
    naturalLengthM: naturalLength,
    anchorXCm: spring.x,
    anchorYCm: spring.y,
  };

  // 以两轴中分离更大的一轴判断连接方向：下方为竖直悬挂，侧面为水平连接
  const vertical = dy > Math.abs(dx);
  if (vertical) {
    if (dy < SPRING_MIN_SEPARATION_CM || dy > reachCm) return null;
    if (Math.abs(dx) > SPRING_LATERAL_TOLERANCE_CM) return null;
    const binding: TrackBinding = {
      itemId: item.id,
      defId: item.defId,
      kind: 'vertical-spring',
      massKg: def.massKg ?? 0,
      angleRad: Math.PI / 2,
      friction: contactFrictionFor(def),
      originXCm: spring.x,
      originYCm: spring.y,
      ux: 0,
      uy: -1,
      nx: 1,
      ny: 0,
      perpOffsetCm: dx,
      targetRotationRad: 0,
      spring: springBinding,
    };
    return { binding, score: Math.abs(dx) + Math.abs(dy) * 0.001 };
  }

  if (Math.abs(dx) < SPRING_MIN_SEPARATION_CM || Math.abs(dx) > reachCm) return null;
  if (Math.abs(dy) > SPRING_LATERAL_TOLERANCE_CM) return null;
  const binding: TrackBinding = {
    itemId: item.id,
    defId: item.defId,
    kind: 'horizontal-spring',
    massKg: def.massKg ?? 0,
    angleRad: 0,
    friction: contactFrictionFor(def),
    originXCm: spring.x,
    originYCm: spring.y,
    ux: 1,
    uy: 0,
    nx: 0,
    ny: -1,
    perpOffsetCm: -dy,
    targetRotationRad: 0,
    spring: springBinding,
  };
  return { binding, score: Math.abs(dy) + Math.abs(dx) * 0.001 };
}

function groundBinding(item: Item, def: ItemDef): TrackBinding {
  return {
    itemId: item.id,
    defId: item.defId,
    kind: 'ground',
    massKg: def.massKg ?? 0,
    angleRad: 0,
    friction: contactFrictionFor(def),
    originXCm: 0,
    originYCm: 0,
    ux: 1,
    uy: 0,
    nx: 0,
    ny: -1,
    perpOffsetCm: -item.y,
    targetRotationRad: 0,
  };
}

/** 为场景中所有带质量的物体计算轨道与弹簧绑定；未绑定的物体按水平地面处理。 */
export function buildMechanicsBindings(
  items: readonly Item[],
  defs: Readonly<Record<string, ItemDef>>,
): TrackBinding[] {
  const entries: Array<{ item: Item; def: ItemDef }> = [];
  for (const item of items) {
    const def = defs[item.defId];
    if (def) entries.push({ item, def });
  }
  const inclines = entries.filter((entry) => isInclineDef(entry.def));
  const springs = entries.filter((entry) => isSpringDef(entry.def));

  const result: TrackBinding[] = [];
  for (const { item, def } of entries) {
    if (!isBodyDef(def)) continue;

    let bestIncline: InclineCandidate | null = null;
    for (const incline of inclines) {
      const candidate = inclineCandidate(item, def, incline.item, incline.def);
      if (candidate && (!bestIncline || candidate.closenessCm < bestIncline.closenessCm)) {
        bestIncline = candidate;
      }
    }
    if (bestIncline) {
      result.push(bestIncline.binding);
      continue;
    }

    let bestSpring: SpringCandidate | null = null;
    for (const spring of springs) {
      const candidate = springCandidate(item, def, spring.item, spring.def);
      if (candidate && (!bestSpring || candidate.score < bestSpring.score)) {
        bestSpring = candidate;
      }
    }
    if (bestSpring) {
      result.push(bestSpring.binding);
      continue;
    }

    result.push(groundBinding(item, def));
  }
  return result;
}
