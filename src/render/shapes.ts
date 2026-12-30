/**
 * 实验器皿渲染：器皿外形来自 assets/shapes/<板块> 的独立 SVG 素材（预加载并分层），
 * 本模块只负责按容器状态动态绘制液体与组合图层，不再用代码描述器皿造型。
 */

import type { Theme } from '../core/theme';
import { createCircuitState, createContainerState, type ContainerState, type ItemState } from '../core/scene';
import { fillFraction, liquidEntries } from '../chem/container';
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

/** 液相混合颜色按体积加权，液面高度由体积占容量比例决定。 */
function getLiquidDisplay(container: ContainerState): LiquidDisplay | null {
  const entries = liquidEntries(container.contents);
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

/** 在已变换到物品本地坐标（原点居中、单位 cm）的画布上绘制物品。 */
export function drawItemShape(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  state: ItemState,
  theme: Theme,
  rotationRad = 0,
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

  ctx.drawImage(art.overlay, -halfW, -halfH, def.widthCm, def.heightCm);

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
    ? { kind: 'container', container: createContainerState({ capacityMl: def.capacityMl }) }
    : def.circuit
      ? { kind: 'circuit', circuit: createCircuitState() }
      : { kind: 'plain' };
  drawItemShape(ctx, def, state, theme);
}
