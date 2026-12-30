/**
 * 电学元件的可动部件几何（局部坐标，cm，无 DOM）：
 * 滑动变阻器滑片行程、电阻箱旋钮位置与电动机转子中心，供交互命中与渲染共用。
 */

/** 滑动变阻器滑片：沿顶部导轨在 minX–maxX 之间移动，y 为导轨局部高度。 */

import type { CircuitSpec } from './types';

export const RHEOSTAT_KNOB_TRACK = {
  minX: -3.55,
  maxX: 3.55,
  y: -1.1,
  /** 滑片可抓取区域的半宽与相对导轨的上下边界。 */
  hitHalfWidth: 1.0,
  hitOffsetTop: -1.45,
  hitOffsetBottom: 0.65,
} as const;

export function rheostatKnobX(fraction: number): number {
  const t = Math.min(1, Math.max(0, fraction));
  return RHEOSTAT_KNOB_TRACK.minX + t * (RHEOSTAT_KNOB_TRACK.maxX - RHEOSTAT_KNOB_TRACK.minX);
}

/** 指针是否落在滑动变阻器滑片（含手柄与压杆）的命中区域内；pad 为额外容差（cm）。 */
export function hitRheostatKnob(knobX: number, localX: number, localY: number, pad = 0): boolean {
  const track = RHEOSTAT_KNOB_TRACK;
  if (Math.abs(localX - knobX) > track.hitHalfWidth + pad) return false;
  return localY >= track.y + track.hitOffsetTop - pad && localY <= track.y + track.hitOffsetBottom + pad;
}

/** 由指针在滑片导轨上的局部 x 坐标换算接入阻值（按 0.1 Ω 取整并钳制在量程内）。 */
export function rheostatValueAtLocalX(spec: CircuitSpec, localX: number): number {
  const min = Math.max(0, spec.minResistanceOhm ?? 0);
  const max = Math.max(min, spec.maxResistanceOhm ?? spec.resistanceOhm ?? min);
  const span = RHEOSTAT_KNOB_TRACK.maxX - RHEOSTAT_KNOB_TRACK.minX;
  const fraction = Math.min(1, Math.max(0, (localX - RHEOSTAT_KNOB_TRACK.minX) / span));
  return Math.round((min + fraction * (max - min)) * 10) / 10;
}

/** 把接入阻值换算为滑片在导轨上的局部 x 坐标。 */
export function rheostatLocalXForValue(spec: CircuitSpec, value: number): number {
  const min = Math.max(0, spec.minResistanceOhm ?? 0);
  const max = Math.max(min, spec.maxResistanceOhm ?? spec.resistanceOhm ?? min);
  const fraction = max > min ? (Math.min(max, Math.max(min, value)) - min) / (max - min) : 0;
  return rheostatKnobX(fraction);
}

/** 指针命中的电阻箱旋钮序号（0–3，对应 ×1000…×1）；未命中返回 -1。 */
export function hitResistanceBoxDial(localX: number, localY: number, pad = 0): number {
  for (let i = 0; i < RESISTANCE_BOX_DIALS.length; i += 1) {
    const dial = RESISTANCE_BOX_DIALS[i];
    if (!dial) continue;
    if (Math.hypot(localX - dial.x, localY - dial.y) <= 0.78 + pad) return i;
  }
  return -1;
}

/** 电阻箱面板上四个十进制旋钮的局部坐标（与 resistance-box.svg 表盘圆心一致），place 为位权。 */
export const RESISTANCE_BOX_DIALS = [
  { x: -3.0, y: -0.95, place: 1000 },
  { x: -1.0, y: -0.95, place: 100 },
  { x: 1.0, y: -0.95, place: 10 },
  { x: 3.0, y: -0.95, place: 1 },
] as const;

/** 把电阻箱设定阻值拆成四位数字（与 RESISTANCE_BOX_DIALS 顺序一致）。 */
export function resistanceBoxDigits(value: number): number[] {
  const clamped = Math.min(9999, Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));
  return [
    Math.floor(clamped / 1000) % 10,
    Math.floor(clamped / 100) % 10,
    Math.floor(clamped / 10) % 10,
    clamped % 10,
  ];
}

/** 电动机转子中心（局部坐标，与 motor.svg 转子窗口圆心一致）。 */
export const MOTOR_ROTOR_CENTER = { x: 0, y: -0.85 } as const;

/** 电动机额定转速对应的视觉转动角速度（圈/秒），仅用于动画表现。 */
export const MOTOR_VISUAL_REV_PER_SEC = 3.2;
