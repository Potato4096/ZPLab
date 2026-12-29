/** 液面高度换算：按容器形状对截面积分，把“体积占比”换算为“内腔高度占比”。 */

import type { ItemShape } from '../data/items';

type Profile = (t: number) => number;

/** 各形状在归一化高度 t（0 底部，1 顶部）处的相对半径系数。 */
const PROFILES: Record<ItemShape, Profile> = {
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
  // 蒸发皿：浅碗，碗壁近似球冠，半径随高度开方增长
  'evaporating-dish': (t) => Math.sqrt(Math.max(0, t)),
  // 非盛液器皿：退化为线性
  'alcohol-lamp': (t) => t,
  'glass-rod': (t) => t,
};

const SAMPLES = 128;
const curves = new Map<ItemShape, number[]>();

function buildCurve(shape: ItemShape): number[] {
  const profile = PROFILES[shape];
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
