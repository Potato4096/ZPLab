/**
 * 实验器皿渲染：器皿外形来自 assets/shapes/<板块> 的独立 SVG 素材（预加载并分层），
 * 本模块只负责按容器状态动态绘制液体与组合图层，不再用代码描述器皿造型。
 */

import type { Theme } from '../core/theme';
import { createCircuitState, createContainerState, type ContainerState, type ItemState } from '../core/scene';
import {
  coloringLiquidEntries,
  fillFraction,
  reagentContents,
  reagentLabelForSpec,
  solidEntries,
  type ReagentContentsSpec,
} from '../chem/container';
import {
  MOTOR_ROTOR_CENTER,
  MOTOR_VISUAL_REV_PER_SEC,
  RESISTANCE_BOX_DIALS,
  RHEOSTAT_KNOB_TRACK,
  resistanceBoxDigits,
  rheostatKnobX,
} from '../electricity/chassis';
import { adjustableResistanceFraction, effectiveResistanceOhm } from '../electricity/params';
import type { CircuitParams, CircuitSpec } from '../electricity/types';
import type { ItemDef, ItemShape } from '../data/items';
import { getSubstanceVisual } from '../data/substances';
import { fillToLevel, tiltedLiquidLevel } from './liquid-level';
import { getShapePalette } from './palette';
import { getShapeArt, type ShapeCavity } from './shape-assets';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((ch) => ch + ch).join('') : value;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return { r: 143, g: 163, b: 184 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgba({ r, g, b }: Rgb, alpha: number): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

function shade(rgb: Rgb, factor: number): Rgb {
  return {
    r: Math.min(255, Math.max(0, rgb.r * factor)),
    g: Math.min(255, Math.max(0, rgb.g * factor)),
    b: Math.min(255, Math.max(0, rgb.b * factor)),
  };
}

interface LiquidDisplay {
  color: Rgb;
  fill: number;
}

/** 容器液面上的瞬时动效（当前用于反应生成气体的气泡动画）。 */
export interface ShapeEffect {
  /** 动画进度 0–1；达到 1 后不再绘制。 */
  bubbleProgress: number;
  /** 气泡强度 0–1，决定数量与大小。 */
  bubbleIntensity: number;
}

interface SolidDisplay {
  color: Rgb;
  thicknessCm: number;
}

/**
 * 液相显示颜色：水作为溶剂无色透明不参与混色，溶液按溶质各自的颜色以体积加权；
 * 只有水时显示水自身的颜色。液面高度由体积占容量比例决定。
 */
function getLiquidDisplay(container: ContainerState): LiquidDisplay | null {
  const entries = coloringLiquidEntries(container.contents);
  if (entries.length === 0) return null;
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (const entry of entries) {
    const visual = getSubstanceVisual(entry.substanceId);
    const volume = (entry.moles * visual.molarMass) / visual.densityGPerMl;
    if (volume <= 0) continue;
    const rgb = hexToRgb(visual.color);
    r += rgb.r * volume;
    g += rgb.g * volume;
    b += rgb.b * volume;
    total += volume;
  }
  if (total <= 0) return null;
  return {
    color: { r: r / total, g: g / total, b: b / total },
    fill: fillFraction(container),
  };
}

/** 沉淀（固相）按各固体体积加权取色，沉积厚度随固体体积增大而增厚，并保证最小可见厚度。 */
function getSolidDisplay(container: ContainerState, cavity: ShapeCavity): SolidDisplay | null {
  const entries = solidEntries(container.contents);
  if (entries.length === 0) return null;
  let r = 0;
  let g = 0;
  let b = 0;
  let solidVolumeMl = 0;
  for (const entry of entries) {
    const visual = getSubstanceVisual(entry.substanceId);
    const volume = (entry.moles * visual.molarMass) / visual.densityGPerMl;
    if (!(volume > 0)) continue;
    const rgb = hexToRgb(visual.color);
    r += rgb.r * volume;
    g += rgb.g * volume;
    b += rgb.b * volume;
    solidVolumeMl += volume;
  }
  if (!(solidVolumeMl > 0)) return null;
  const usable = Math.max(0.4, cavity.bottom - cavity.top);
  const thicknessCm = Math.min(usable * 0.32, Math.max(0.3, 0.3 + Math.sqrt(solidVolumeMl) * 0.5));
  return {
    color: { r: r / solidVolumeMl, g: g / solidVolumeMl, b: b / solidVolumeMl },
    thicknessCm,
  };
}

/** 试剂瓶瓶身标签纸区域（与 reagent-bottle.svg 中标签框坐标一致，单位 cm）。 */
const BOTTLE_LABEL = { x: -1.18, y: 0.2, width: 2.36, height: 2.5, radius: 0.22 } as const;

/** 标签文字折行：4 字以内单行，更长时均分为两行。 */
function splitLabelLines(text: string): string[] {
  const chars = [...text];
  if (chars.length <= 4) return [text];
  const half = Math.ceil(chars.length / 2);
  return [chars.slice(0, half).join(''), chars.slice(half).join('')];
}

/** 在试剂瓶标签纸上写试剂规格对应的溶液名称（添加道具时确定，之后不随瓶内状态改变）。 */
function paintBottleLabel(ctx: CanvasRenderingContext2D, spec: ReagentContentsSpec): void {
  const text = reagentLabelForSpec(spec);
  if (!text) return;
  const { x, y, width, height, radius } = BOTTLE_LABEL;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = 'rgba(250, 252, 254, 0.94)';
  ctx.fill();

  const lines = splitLabelLines(text);
  const longest = Math.max(...lines.map((line) => [...line].length));
  const usableWidth = width - 0.26;
  const usableHeight = height - 0.42;
  const fontSize = Math.min(0.62, usableWidth / longest / 1.04, usableHeight / lines.length / 1.3);
  ctx.fillStyle = 'rgba(22, 46, 78, 0.92)';
  ctx.font = `600 ${fontSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineHeight = fontSize * 1.3;
  const centerX = x + width / 2;
  const firstY = y + height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => ctx.fillText(line, centerX, firstY + index * lineHeight));
  ctx.restore();
}

/** 在容器底部绘制沉淀层（位于液体之上、玻璃轮廓之下）。 */
function paintSediment(ctx: CanvasRenderingContext2D, cavity: ShapeCavity, solid: SolidDisplay): void {
  const { xL, xR, bottom } = cavity;
  const width = xR - xL;
  const topY = bottom - solid.thicknessCm;
  ctx.save();
  ctx.clip(cavity.path);
  const gradient = ctx.createLinearGradient(0, topY, 0, bottom);
  gradient.addColorStop(0, rgba(shade(solid.color, 1.18), 0.9));
  gradient.addColorStop(0.5, rgba(solid.color, 0.94));
  gradient.addColorStop(1, rgba(shade(solid.color, 0.72), 0.97));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(xL - 0.4, bottom + 0.5);
  ctx.lineTo(xL - 0.4, topY + 0.1);
  ctx.quadraticCurveTo((xL + xR) / 2, topY - Math.min(0.22, width * 0.08), xR + 0.4, topY + 0.1);
  ctx.lineTo(xR + 0.4, bottom + 0.5);
  ctx.closePath();
  ctx.fill();
  // 沉淀表面的浅色反光与少量颗粒
  ctx.strokeStyle = rgba(shade(solid.color, 1.35), 0.5);
  ctx.lineWidth = 0.055;
  ctx.beginPath();
  ctx.moveTo(xL + width * 0.08, topY + 0.13);
  ctx.quadraticCurveTo((xL + xR) / 2, topY - Math.min(0.16, width * 0.05) + 0.13, xR - width * 0.08, topY + 0.13);
  ctx.stroke();
  ctx.fillStyle = rgba(shade(solid.color, 1.45), 0.5);
  for (let index = 0; index < 7; index += 1) {
    const fx = fract(Math.sin((index + 1) * 12.9898) * 43758.5453);
    const fy = fract(Math.sin((index + 1) * 78.233) * 12543.123);
    const radius = 0.045 + 0.055 * fract(Math.sin((index + 1) * 37.719) * 9137.13);
    ctx.beginPath();
    ctx.arc(xL + width * (0.12 + 0.76 * fx), topY + 0.18 + (solid.thicknessCm - 0.2) * fy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function fract(value: number): number {
  return value - Math.floor(value);
}

/** 在液面以下绘制上升气泡（反应生成气体时的短时动效）。 */
function paintBubbles(
  ctx: CanvasRenderingContext2D,
  cavity: ShapeCavity,
  shape: ItemShape,
  fill: number,
  effect: ShapeEffect,
): void {
  const progress = effect.bubbleProgress;
  if (!(progress >= 0) || progress >= 1) return;
  const clampedFill = Math.min(1, Math.max(0.02, fill));
  const level = fillToLevel(shape, clampedFill);
  if (level <= 0) return;
  const { xL, xR, top, bottom } = cavity;
  const surfaceY = bottom - level * (bottom - top);
  if (surfaceY >= bottom - 0.15) return;
  const width = xR - xL;
  const intensity = Math.min(1, Math.max(0, effect.bubbleIntensity));
  const count = Math.round(7 + 16 * intensity);
  ctx.save();
  ctx.clip(cavity.path);
  for (let index = 0; index < count; index += 1) {
    const seedX = fract(Math.sin((index + 1) * 12.9898) * 43758.5453);
    const seedPhase = fract(Math.sin((index + 1) * 78.233) * 12543.123);
    const seedSize = fract(Math.sin((index + 1) * 37.719) * 9137.13);
    const speed = 1.25 + 0.75 * seedSize;
    const t = fract(seedPhase + progress * speed);
    const x = xL + width * (0.12 + 0.76 * seedX) + Math.sin(progress * 14 + index) * 0.06;
    const y = bottom - 0.22 - t * (bottom - 0.22 - surfaceY - 0.12);
    const radius = 0.055 + 0.08 * seedSize * (0.75 + 0.45 * intensity);
    const fade = Math.sin(Math.PI * Math.min(1, t * 1.04)) * (0.5 + 0.35 * intensity) * (1 - 0.35 * progress);
    if (fade <= 0.01) continue;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(fade * 0.42).toFixed(3)})`;
    ctx.fill();
    ctx.lineWidth = 0.045;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(fade * 0.85).toFixed(3)})`;
    ctx.stroke();
  }
  ctx.restore();
}

/** 在素材提供的内腔轮廓内绘制动态液面、渐变与反光。 */
function paintLiquid(
  ctx: CanvasRenderingContext2D,
  cavity: ShapeCavity,
  fill: number,
  color: Rgb,
  shape: ItemShape,
): void {
  const clamped = Math.min(1, Math.max(0, fill));
  if (clamped <= 0 || cavity.bottom <= cavity.top) return;
  const level = fillToLevel(shape, clamped);
  if (level <= 0) return;
  const { xL, xR, top, bottom } = cavity;
  const levelY = bottom - level * (bottom - top);

  ctx.save();
  ctx.clip(cavity.path);

  // 液体主体
  const gradient = ctx.createLinearGradient(0, levelY, 0, bottom);
  gradient.addColorStop(0, rgba(shade(color, 1.12), 0.8));
  gradient.addColorStop(0.55, rgba(color, 0.86));
  gradient.addColorStop(1, rgba(shade(color, 0.76), 0.94));
  ctx.fillStyle = gradient;
  ctx.fillRect(xL - 0.6, levelY, xR - xL + 1.2, bottom - levelY + 0.6);

  // 液面与高光
  const width = xR - xL;
  ctx.beginPath();
  ctx.ellipse((xL + xR) / 2, levelY, width / 2, Math.min(0.22, width * 0.06), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.fillRect(xL - 0.2, levelY - 0.04, width + 0.4, 0.08);

  const height = Math.max(0, bottom - levelY - 0.35);
  if (height > 0.4) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(xL + width * 0.16, levelY + 0.24, Math.max(0.18, width * 0.08), height);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.fillRect(xR - width * 0.24, levelY + 0.24, Math.max(0.18, width * 0.1), height);
  }
  ctx.restore();
}

/** 倾斜状态下绘制液体：调用前已按内腔裁剪并旋转回世界水平坐标系，液面保持水平。 */
function paintTiltedLiquid(
  ctx: CanvasRenderingContext2D,
  cavity: ShapeCavity,
  fill: number,
  color: Rgb,
  shape: ItemShape,
  rotationRad: number,
): void {
  const level = tiltedLiquidLevel(shape, fill, rotationRad, cavity);
  if (!level) return;
  const { surfaceY, bottomY } = level;
  const span = Math.max(0.2, bottomY - surfaceY);
  const reach = Math.hypot(cavity.xR - cavity.xL, cavity.bottom - cavity.top) + 2;

  const gradient = ctx.createLinearGradient(0, surfaceY, 0, bottomY);
  gradient.addColorStop(0, rgba(shade(color, 1.12), 0.8));
  gradient.addColorStop(0.55, rgba(color, 0.86));
  gradient.addColorStop(1, rgba(shade(color, 0.76), 0.94));
  ctx.fillStyle = gradient;
  ctx.fillRect(-reach, surfaceY, reach * 2, span + reach);

  // 水平液面高光
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.fillRect(-reach, surfaceY - 0.045, reach * 2, 0.09);

  // 液面下方的柔和明暗
  if (span > 0.35) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(-reach * 0.42, surfaceY, Math.max(0.22, reach * 0.05), span);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.fillRect(reach * 0.32, surfaceY, Math.max(0.22, reach * 0.06), span);
  }
}

/** 灯泡点亮时的玻璃内发光与灯丝高亮（叠加在素材之上，随亮度增强）。 */
function drawBulbGlow(ctx: CanvasRenderingContext2D, brightness: number, theme: Theme): void {
  const level = Math.min(1, Math.max(0, brightness));
  if (level <= 0.002) return;
  const palette = getShapePalette(theme);
  ctx.save();
  const glow = ctx.createRadialGradient(0, -1.2, 0.08, 0, -1.2, 2.05);
  glow.addColorStop(0, palette.lampGlowCore);
  glow.addColorStop(0.45, palette.lampGlow);
  glow.addColorStop(1, 'rgba(255, 200, 90, 0)');
  ctx.globalAlpha = 0.2 + 0.8 * level;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -1.2, 2.05, 0, Math.PI * 2);
  ctx.fill();

  // 灯丝附近的高亮折线
  ctx.globalAlpha = level;
  ctx.strokeStyle = palette.lampGlowCore;
  ctx.lineWidth = 0.13;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.32, -0.62);
  ctx.lineTo(-0.12, -0.98);
  ctx.lineTo(0.1, -0.58);
  ctx.lineTo(0.34, -0.96);
  ctx.stroke();
  ctx.restore();
}

/** 发光二极管点亮时的透镜内发光与芯片高亮（叠加在素材之上，随亮度增强）。 */
function drawLedGlow(ctx: CanvasRenderingContext2D, brightness: number, theme: Theme): void {
  const level = Math.min(1, Math.max(0, brightness));
  if (level <= 0.002) return;
  const palette = getShapePalette(theme);
  ctx.save();
  // 透镜圆心约在 (0, -0.45)，半径约 1.45 cm
  const glow = ctx.createRadialGradient(0, -0.42, 0.04, 0, -0.42, 1.7);
  glow.addColorStop(0, palette.ledGlowCore);
  glow.addColorStop(0.42, palette.ledGlow);
  glow.addColorStop(1, 'rgba(255, 70, 60, 0)');
  ctx.globalAlpha = 0.22 + 0.78 * level;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -0.42, 1.7, 0, Math.PI * 2);
  ctx.fill();
  // 芯片发光核心
  ctx.globalAlpha = 0.35 + 0.65 * level;
  ctx.fillStyle = palette.ledGlowCore;
  ctx.beginPath();
  ctx.ellipse(-0.09, -0.45, 0.28, 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 电动机转子：按求解器给出的相对转速绕观察窗圆心持续旋转（负值反转）。 */
function drawMotorRotor(ctx: CanvasRenderingContext2D, speed: number, theme: Theme): void {
  const art = getShapeArt('motor-rotor', theme);
  if (!art) return;
  const angle = (performance.now() / 1000) * speed * MOTOR_VISUAL_REV_PER_SEC * Math.PI * 2;
  const size = 2.5;
  ctx.save();
  ctx.translate(MOTOR_ROTOR_CENTER.x, MOTOR_ROTOR_CENTER.y);
  ctx.rotate(angle);
  ctx.drawImage(art.base, -size / 2, -size / 2, size, size);
  ctx.drawImage(art.overlay, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** 滑动变阻器滑片：沿顶部导轨按当前接入阻值占比摆放。 */
function drawRheostatSlider(
  ctx: CanvasRenderingContext2D,
  spec: CircuitSpec,
  params: CircuitParams | undefined,
  theme: Theme,
): void {
  const art = getShapeArt('rheostat-slider', theme);
  if (!art) return;
  const x = rheostatKnobX(adjustableResistanceFraction(spec, params));
  const y = RHEOSTAT_KNOB_TRACK.y;
  ctx.drawImage(art.base, x - 0.95, y - 1.4, 1.9, 2.7);
  ctx.drawImage(art.overlay, x - 0.95, y - 1.4, 1.9, 2.7);
}

/** 电阻箱面板上的四个旋钮：按当前阻值数字旋转对应角度（每格 36°）。 */
function drawResistanceBoxDials(
  ctx: CanvasRenderingContext2D,
  spec: CircuitSpec,
  params: CircuitParams | undefined,
  theme: Theme,
): void {
  const art = getShapeArt('resistance-dial', theme);
  if (!art) return;
  const digits = resistanceBoxDigits(effectiveResistanceOhm(spec, params) ?? 0);
  RESISTANCE_BOX_DIALS.forEach((dial, index) => {
    const digit = digits[index] ?? 0;
    ctx.save();
    ctx.translate(dial.x, dial.y);
    ctx.rotate((digit * Math.PI) / 5);
    ctx.drawImage(art.base, -0.5, -0.5, 1, 1);
    ctx.drawImage(art.overlay, -0.5, -0.5, 1, 1);
    ctx.restore();
  });
}

/** 电流表 / 电压表指针：按读数占量程比例在 ±52° 刻度范围内偏转。 */
function drawMeterNeedle(
  ctx: CanvasRenderingContext2D,
  reading: number,
  range: number,
  overRange: boolean,
  theme: Theme,
): void {
  const palette = getShapePalette(theme);
  const ratio = range > 0 ? reading / range : 0;
  const clamped = Math.max(-1.06, Math.min(1.06, ratio));
  const angle = clamped * ((52 * Math.PI) / 180);
  ctx.save();
  // 指针转轴与素材表盘刻度圆心一致
  ctx.translate(0, 1.15);
  ctx.rotate(angle);
  ctx.strokeStyle = palette.circuitRed;
  ctx.globalAlpha = overRange ? 1 : 0.92;
  ctx.lineWidth = overRange ? 0.1 : 0.08;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0.14);
  ctx.lineTo(0, -2.2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 1.15, 0.17, 0, Math.PI * 2);
  ctx.fillStyle = palette.metalDark;
  ctx.fill();
  ctx.strokeStyle = palette.metalStroke;
  ctx.lineWidth = 0.05;
  ctx.stroke();
  ctx.restore();
}

/** 酒精灯灯芯顶端在本体局部坐标中的位置（与 alcohol-lamp.svg 的灯芯一致，单位 cm）。 */
const LAMP_WICK_TOP_Y = -5.2;

/** 点燃酒精灯的火焰：外焰 / 内焰随时间轻微摇曳，并带一圈暖色光晕。 */
function drawLampFlame(ctx: CanvasRenderingContext2D): void {
  const now = performance.now();
  const sway = Math.sin(now / 140) * 0.09 + Math.sin(now / 57) * 0.04;
  const flicker = 0.88 + 0.12 * Math.sin(now / 83 + 1.3);

  // 光晕
  ctx.save();
  const glow = ctx.createRadialGradient(0, LAMP_WICK_TOP_Y - 0.7, 0.1, 0, LAMP_WICK_TOP_Y - 0.7, 1.8);
  glow.addColorStop(0, 'rgba(255, 186, 90, 0.32)');
  glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, LAMP_WICK_TOP_Y - 0.7, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 外焰（橙）与内焰（亮黄），焰尖随 sway 摇曳
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.32, LAMP_WICK_TOP_Y + 0.05);
  ctx.bezierCurveTo(-0.4, LAMP_WICK_TOP_Y - 0.7, sway - 0.16, LAMP_WICK_TOP_Y - 1.2, sway, LAMP_WICK_TOP_Y - 1.75 * flicker);
  ctx.bezierCurveTo(sway + 0.16, LAMP_WICK_TOP_Y - 1.2, 0.4, LAMP_WICK_TOP_Y - 0.7, 0.32, LAMP_WICK_TOP_Y + 0.05);
  ctx.closePath();
  const outer = ctx.createLinearGradient(0, LAMP_WICK_TOP_Y, 0, LAMP_WICK_TOP_Y - 1.75);
  outer.addColorStop(0, 'rgba(255, 170, 60, 0.92)');
  outer.addColorStop(0.7, 'rgba(255, 140, 42, 0.85)');
  outer.addColorStop(1, 'rgba(255, 110, 40, 0.35)');
  ctx.fillStyle = outer;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-0.16, LAMP_WICK_TOP_Y + 0.05);
  ctx.bezierCurveTo(-0.2, LAMP_WICK_TOP_Y - 0.4, sway * 0.6 - 0.08, LAMP_WICK_TOP_Y - 0.7, sway * 0.6, LAMP_WICK_TOP_Y - 1.05 * flicker);
  ctx.bezierCurveTo(sway * 0.6 + 0.08, LAMP_WICK_TOP_Y - 0.7, 0.2, LAMP_WICK_TOP_Y - 0.4, 0.16, LAMP_WICK_TOP_Y + 0.05);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 236, 170, 0.95)';
  ctx.fill();

  // 灯芯根部的一圈淡蓝色焰底
  ctx.beginPath();
  ctx.ellipse(0, LAMP_WICK_TOP_Y - 0.02, 0.24, 0.12, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(140, 175, 255, 0.55)';
  ctx.fill();
  ctx.restore();
}

/** 在已变换到物品本地坐标（原点居中、单位 cm）的画布上绘制物品。 */
export function drawItemShape(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  state: ItemState,
  theme: Theme,
  rotationRad = 0,
  effect?: ShapeEffect,
): void {
  const spec = def.circuit;
  const circuit = state.kind === 'circuit' ? state.circuit : null;

  // 开关按开合状态选用断开/闭合素材
  let shapeName = def.shape;
  if (spec?.kind === 'switch' && circuit?.closed === true) {
    shapeName = 'switch-closed';
  }
  const art = getShapeArt(shapeName, theme) ?? getShapeArt(def.shape, theme);
  if (!art) return;
  const halfW = def.widthCm / 2;
  const halfH = def.heightCm / 2;

  // 导线：素材沿长度方向拉伸到当前两端点间距（默认等于标称接线柱间距）
  if (spec?.kind === 'wire') {
    const span = spec.terminalSpanCm ?? Math.max(0.8, def.widthCm - 1.2);
    const length = circuit?.lengthCm && circuit.lengthCm > 0 ? circuit.lengthCm : span;
    const drawWidth = def.widthCm * (length / span);
    ctx.drawImage(art.base, -drawWidth / 2, -halfH, drawWidth, def.heightCm);
    ctx.drawImage(art.overlay, -drawWidth / 2, -halfH, drawWidth, def.heightCm);
    return;
  }

  ctx.drawImage(art.base, -halfW, -halfH, def.widthCm, def.heightCm);

  const container = state.kind === 'container' ? state.container : null;
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid && art.cavity) {
    if (Math.abs(rotationRad) < 1e-4) {
      paintLiquid(ctx, art.cavity, liquid.fill, liquid.color, def.shape);
    } else {
      ctx.save();
      ctx.clip(art.cavity.path);
      // 裁剪区域已固定在倾斜后的器皿内腔，转回世界水平方向后液面按重力保持水平
      ctx.rotate(-rotationRad);
      paintTiltedLiquid(ctx, art.cavity, liquid.fill, liquid.color, def.shape, rotationRad);
      ctx.restore();
    }
  }
  if (container && art.cavity) {
    const solid = getSolidDisplay(container, art.cavity);
    if (solid) paintSediment(ctx, art.cavity, solid);
    if (effect && effect.bubbleProgress < 1) {
      paintBubbles(ctx, art.cavity, def.shape, liquid ? liquid.fill : 0, effect);
    }
    if (def.reagent) paintBottleLabel(ctx, def.reagent);
  }

  ctx.drawImage(art.overlay, -halfW, -halfH, def.widthCm, def.heightCm);

  // 点燃的酒精灯：在素材之上叠加摇曳的火焰
  if (def.shape === 'alcohol-lamp' && state.kind === 'plain' && state.lit === true) {
    drawLampFlame(ctx);
  }

  if (!spec || !circuit) return;
  const params = circuit.params;
  if (spec.kind === 'bulb') {
    drawBulbGlow(ctx, circuit.brightness ?? 0, theme);
  } else if (spec.kind === 'led') {
    drawLedGlow(ctx, circuit.brightness ?? 0, theme);
  } else if (spec.kind === 'motor') {
    drawMotorRotor(ctx, circuit.speed ?? 0, theme);
  } else if (spec.kind === 'rheostat') {
    drawRheostatSlider(ctx, spec, params, theme);
  } else if (spec.kind === 'resistance-box') {
    drawResistanceBoxDials(ctx, spec, params, theme);
  } else if (spec.kind === 'ammeter' || spec.kind === 'voltmeter') {
    drawMeterNeedle(ctx, circuit.reading ?? 0, spec.range ?? 1, circuit.overRange === true, theme);
  }
}

/** 在道具栏的小画布上绘制物品预览图（使用预加载的 SVG 素材）。 */
export function drawDefPreview(canvas: HTMLCanvasElement, def: ItemDef, sizeCss: number, theme: Theme): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixels = Math.round(sizeCss * dpr);
  canvas.width = pixels;
  canvas.height = pixels;
  canvas.style.width = `${sizeCss}px`;
  canvas.style.height = `${sizeCss}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, sizeCss, sizeCss);

  const scale = Math.min((sizeCss - 8) / def.widthCm, (sizeCss - 8) / def.heightCm);
  ctx.translate(sizeCss / 2, sizeCss / 2);
  ctx.scale(scale, scale);

  const state: ItemState = def.capacityMl
    ? {
        kind: 'container',
        container: createContainerState({
          capacityMl: def.capacityMl,
          contents: def.reagent ? reagentContents(def.reagent) : undefined,
        }),
      }
    : def.circuit
      ? { kind: 'circuit', circuit: createCircuitState() }
      : { kind: 'plain' };
  drawItemShape(ctx, def, state, theme);
}
