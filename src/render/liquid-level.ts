/** 液面高度换算：按容器形状对截面积分，把“体积占比”换算为“内腔高度占比”。 */

import type { ItemShape } from '../data/items';

type Profile = (t: number) => number;

/** 各形状在归一化高度 t（0 底部，1 顶部）处的相对半径系数。 */
const PROFILES: Record<string, Profile> = {
  // 直筒容器：截面积处处相同
  beaker: () => 1,
  'test-tube': () => 1,
  'graduated-cylinder': () => 1,
  'gas-jar': () => 1,
  // 锥形瓶：从瓶底向瓶颈线性收窄（相对半径 1 → 0.34）
  flask: (t) => 1 - 0.66 * t,
  // 圆底烧瓶：球形内腔，半径按半圆变化
  'round-flask': (t) => {
    const x = 2 * t - 1;
    return Math.sqrt(Math.max(0, 1 - x * x));
  },
  // 广口瓶：直筒瓶身 + 肩部收窄 + 短瓶颈
  'wide-mouth-bottle': (t) => {
    if (t < 0.655) return 1;
    if (t < 0.83) return 1 - ((0.57 * (t - 0.655)) / 0.175);
    return 0.57;
  },
  // 试剂瓶：直筒瓶身 + 圆肩收窄到细瓶颈（瓶身占约 70% 高度）
  'reagent-bottle': (t) => {
    if (t < 0.704) return 1;
    if (t < 0.858) return 1 - ((0.564 * (t - 0.704)) / 0.154);
    return 0.436;
  },
  // 胶头滴管：内腔是等径直细管（下端尖嘴由内腔路径裁剪）
  dropper: () => 1,
  // 蒸发皿：浅碗，碗壁近似球冠，半径随高度开方增长
  'evaporating-dish': (t) => Math.sqrt(Math.max(0, t)),
  // 非盛液器皿：退化为线性
  'alcohol-lamp': (t) => t,
  'glass-rod': (t) => t,
};

const SAMPLES = 128;
const curves = new Map<ItemShape, number[]>();

function buildCurve(shape: ItemShape): number[] {
  const profile = PROFILES[shape] ?? ((t: number) => t);
  const curve: number[] = [0];
  let total = 0;
  // 区间中点采样，累计体积（截面积正比于半径平方）
  for (let i = 0; i < SAMPLES; i += 1) {
    const t = (i + 0.5) / SAMPLES;
    const radius = profile(t);
    total += radius * radius;
    curve.push(total);
  }
  for (let i = 0; i < curve.length; i += 1) curve[i] = (curve[i] as number) / total;
  return curve;
}

function curveFor(shape: ItemShape): number[] {
  let curve = curves.get(shape);
  if (!curve) {
    curve = buildCurve(shape);
    curves.set(shape, curve);
  }
  return curve;
}

/**
 * 已知液体体积占容器容量的比例 fill（0–1），返回液面占内腔有效高度的比例（0–1）。
 * 直筒容器为线性；锥形瓶、圆底烧瓶、蒸发皿等随截面积变化自动换算。
 */
export function fillToLevel(shape: ItemShape, fill: number): number {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(fill) ? fill : 0));
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;
  const curve = curveFor(shape);
  let lo = 0;
  let hi = curve.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((curve[mid] as number) <= clamped) lo = mid;
    else hi = mid;
  }
  const v0 = curve[lo] as number;
  const v1 = curve[hi] as number;
  const span = v1 - v0;
  const inner = span > 1e-12 ? (clamped - v0) / span : 0;
  return (lo + inner) / (curve.length - 1);
}

/** 容器内腔在物品本地坐标中的几何范围（用于倾斜时的水平液面计算）。 */
export interface LiquidBounds {
  xL: number;
  xR: number;
  /** 液面达到 100% 时的 y。 */
  top: number;
  /** 内腔底部的 y。 */
  bottom: number;
}

/** 倾斜液面计算结果：surfaceY 为局部坐标中世界竖直方向上的液面高度（向下为正）。 */
export interface TiltedLiquidLevel {
  surfaceY: number;
  /** 内腔在竖直方向上的最低点，用于渐变范围。 */
  bottomY: number;
}

const TILT_SAMPLE_COLUMNS = 20;
const TILT_SAMPLE_ROWS = 96;

interface TiltSamples {
  xs: Float64Array;
  ys: Float64Array;
  ws: Float64Array;
  count: number;
}

const tiltSampleCache = new Map<string, TiltSamples>();

/** 按剖面在高度上分层采样内腔，每个采样点的权重正比于其所在层半径，用于面积分位求解。 */
function tiltSamplesFor(shape: ItemShape, bounds: LiquidBounds): TiltSamples {
  const key = `${shape}|${bounds.xL.toFixed(3)}|${bounds.xR.toFixed(3)}|${bounds.top.toFixed(3)}|${bounds.bottom.toFixed(3)}`;
  const cached = tiltSampleCache.get(key);
  if (cached) return cached;

  // 与 buildCurve 保持一致：未登记剖面形状退化为线性，避免新器皿在倾斜时抛错
  const profile = PROFILES[shape] ?? ((t: number) => t);
  const cx = (bounds.xL + bounds.xR) / 2;
  const half = (bounds.xR - bounds.xL) / 2;
  const height = bounds.bottom - bounds.top;
  const xs: number[] = [];
  const ys: number[] = [];
  const ws: number[] = [];
  if (half > 0 && height > 0) {
    for (let row = 0; row < TILT_SAMPLE_ROWS; row += 1) {
      const t = (row + 0.5) / TILT_SAMPLE_ROWS;
      const width = half * Math.max(0, profile(t));
      if (width <= 1e-6) continue;
      const y = bounds.bottom - t * height;
      for (let col = 0; col < TILT_SAMPLE_COLUMNS; col += 1) {
        xs.push(cx - width + (2 * width * (col + 0.5)) / TILT_SAMPLE_COLUMNS);
        ys.push(y);
        ws.push(width);
      }
    }
  }
  const samples: TiltSamples = {
    xs: Float64Array.from(xs),
    ys: Float64Array.from(ys),
    ws: Float64Array.from(ws),
    count: xs.length,
  };
  tiltSampleCache.set(key, samples);
  return samples;
}

/**
 * 计算容器倾斜 rotation（弧度，局部→世界）后，体积占比 fill 的液体在重力下形成的水平液面。
 * 局部点 (x, y) 的世界竖直坐标为 x·sin(rotation) + y·cos(rotation)，液体占据其 >= surfaceY 的内腔区域。
 * 返回 null 表示没有液体。
 */
export function tiltedLiquidLevel(
  shape: ItemShape,
  fill: number,
  rotation: number,
  bounds: LiquidBounds,
): TiltedLiquidLevel | null {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(fill) ? fill : 0));
  if (clamped <= 0) return null;
  const samples = tiltSamplesFor(shape, bounds);
  if (samples.count === 0) return null;

  const theta = Number.isFinite(rotation) ? rotation : 0;
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  const count = samples.count;
  const points = new Array<{ u: number; w: number }>(count);
  let totalWeight = 0;
  let minU = Number.POSITIVE_INFINITY;
  let maxU = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < count; i += 1) {
    const u = (samples.xs[i] ?? 0) * sin + (samples.ys[i] ?? 0) * cos;
    const w = samples.ws[i] ?? 0;
    points[i] = { u, w };
    totalWeight += w;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
  }
  if (!(totalWeight > 0)) return null;
  if (clamped >= 1) return { surfaceY: minU, bottomY: maxU };

  points.sort((a, b) => a.u - b.u);
  const target = clamped * totalWeight;
  let accumulated = 0;
  for (let i = count - 1; i >= 0; i -= 1) {
    const point = points[i];
    if (!point) continue;
    const next = accumulated + point.w;
    if (next >= target) {
      const lower = i > 0 ? (points[i - 1]?.u ?? point.u) : point.u;
      const within = point.w > 0 ? (target - accumulated) / point.w : 0;
      // 把该采样点的权重线性展开到与下一个采样点之间，让液面随体积连续变化
      return { surfaceY: point.u - within * (point.u - lower), bottomY: maxU };
    }
    accumulated = next;
  }
  return { surfaceY: minU, bottomY: maxU };
}
