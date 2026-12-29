/** 实验器皿的矢量绘制。坐标系原点在物品中心，单位为厘米，可在任意缩放下保持清晰。 */

import { createContainerState, type ContainerState, type ItemState } from '../core/scene';
import { fillFraction, liquidEntries } from '../chem/container';
import type { ItemDef } from '../data/items';
import { getSubstanceVisual } from '../data/substances';
import { DEFAULT_SHAPE_PALETTE, type ShapePalette } from './palette';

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

/** 底部为圆角、顶部平直的路径。 */
function roundedBottomPath(xL: number, xR: number, yTop: number, yBottom: number, radius: number): Path2D {
  const r = Math.min(radius, (xR - xL) / 2, yBottom - yTop);
  const p = new Path2D();
  p.moveTo(xL, yTop);
  p.lineTo(xL, yBottom - r);
  p.quadraticCurveTo(xL, yBottom, xL + r, yBottom);
  p.lineTo(xR - r, yBottom);
  p.quadraticCurveTo(xR, yBottom, xR, yBottom - r);
  p.lineTo(xR, yTop);
  p.closePath();
  return p;
}

function paintLiquid(
  ctx: CanvasRenderingContext2D,
  clip: Path2D,
  xL: number,
  xR: number,
  innerTop: number,
  innerBottom: number,
  fill: number,
  color: Rgb,
): void {
  const clamped = Math.min(1, Math.max(0, fill));
  if (clamped <= 0) return;
  const levelY = innerBottom - clamped * (innerBottom - innerTop);
  ctx.save();
  ctx.clip(clip);

  const gradient = ctx.createLinearGradient(0, levelY, 0, innerBottom);
  gradient.addColorStop(0, rgba(shade(color, 1.15), 0.82));
  gradient.addColorStop(1, rgba(shade(color, 0.78), 0.92));
  ctx.fillStyle = gradient;
  ctx.fillRect(xL - 0.2, levelY, xR - xL + 0.4, innerBottom - levelY + 0.2);

  // 液面高光
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.fillRect(xL - 0.2, levelY - 0.045, xR - xL + 0.4, 0.09);
  // 竖向光泽
  const width = xR - xL;
  const height = Math.max(0, innerBottom - levelY - 0.35);
  if (height > 0.4) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fillRect(xL + width * 0.16, levelY + 0.2, Math.max(0.18, width * 0.08), height);
  }
  ctx.restore();
}

function strokeTicks(
  ctx: CanvasRenderingContext2D,
  xR: number,
  innerTop: number,
  innerBottom: number,
  fractions: readonly number[],
  length: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.055;
  ctx.lineCap = 'round';
  for (const fraction of fractions) {
    const y = innerBottom - fraction * (innerBottom - innerTop);
    ctx.beginPath();
    ctx.moveTo(xR - length, y);
    ctx.lineTo(xR - 0.12, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBeaker(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const xL = -w / 2 + 0.08;
  const xR = w / 2 - 0.08;
  const yTop = -h / 2 + 0.5;
  const yBottom = h / 2 - 0.12;
  const r = Math.min(0.9, w * 0.12);

  // 杯身外轮廓（带左侧倾倒口）
  const body = new Path2D();
  body.moveTo(xL + 0.55, yTop);
  body.lineTo(xL, yTop + 0.12);
  body.lineTo(xL + 0.05, yBottom - r);
  body.quadraticCurveTo(xL + 0.05, yBottom, xL + 0.05 + r, yBottom);
  body.lineTo(xR - r, yBottom);
  body.quadraticCurveTo(xR, yBottom, xR, yBottom - r);
  body.lineTo(xR - 0.02, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  const inner = roundedBottomPath(xL + 0.26, xR - 0.26, yTop + 0.12, yBottom - 0.3, r - 0.2);
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, xL + 0.26, xR - 0.26, yTop + 0.3, yBottom - 0.3, liquid.fill, liquid.color);
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.17;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(body);

  // 倾倒口
  ctx.beginPath();
  ctx.moveTo(xL + 0.55, yTop);
  ctx.quadraticCurveTo(xL + 0.05, yTop - 0.05, xL - 0.28, yTop - 0.34);
  ctx.lineTo(xL + 0.02, yTop + 0.22);
  ctx.stroke();

  // 杯口
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(xL + 0.55, yTop);
  ctx.lineTo(xR - 0.02, yTop);
  ctx.stroke();

  // 高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(xL + 0.5, yTop + 1.1);
  ctx.lineTo(xL + 0.52, yBottom - 2.2);
  ctx.stroke();

  strokeTicks(ctx, xR - 0.26, yTop + 0.4, yBottom - 0.3, [0.25, 0.5, 0.75, 1], 0.95, palette.tickStroke);
  ctx.restore();
}

function drawFlask(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const xL = -w / 2 + 0.08;
  const xR = w / 2 - 0.08;
  const yTop = -h / 2 + 0.28;
  const yBottom = h / 2 - 0.12;
  const neckHalf = w * 0.15;
  const neckBottom = yTop + h * 0.34;
  const shoulderY = yTop + h * 0.46;
  const r = 1.05;

  const body = new Path2D();
  body.moveTo(-neckHalf, yTop);
  body.lineTo(-neckHalf, neckBottom);
  body.lineTo(xL, shoulderY);
  body.lineTo(xL, yBottom - r);
  body.quadraticCurveTo(xL, yBottom, xL + r, yBottom);
  body.lineTo(xR - r, yBottom);
  body.quadraticCurveTo(xR, yBottom, xR, yBottom - r);
  body.lineTo(xR, shoulderY);
  body.lineTo(neckHalf, neckBottom);
  body.lineTo(neckHalf, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  const inset = 0.26;
  const inner = new Path2D();
  inner.moveTo(-neckHalf + inset, yTop + 0.2);
  inner.lineTo(-neckHalf + inset, neckBottom);
  inner.lineTo(xL + inset + 0.05, shoulderY);
  inner.lineTo(xL + inset, yBottom - r + 0.05);
  inner.quadraticCurveTo(xL + inset, yBottom - inset, xL + inset + (r - 0.15), yBottom - inset);
  inner.lineTo(xR - inset - (r - 0.15), yBottom - inset);
  inner.quadraticCurveTo(xR - inset, yBottom - inset, xR - inset, yBottom - r + 0.05);
  inner.lineTo(xR - inset - 0.05, shoulderY);
  inner.lineTo(neckHalf - inset, neckBottom);
  inner.lineTo(neckHalf - inset, yTop + 0.2);
  inner.closePath();

  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, xL + inset, xR - inset, shoulderY - 0.35, yBottom - inset, liquid.fill, liquid.color);
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.17;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(body);

  // 瓶口卷边
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.moveTo(-neckHalf - 0.22, yTop + 0.02);
  ctx.lineTo(neckHalf + 0.22, yTop + 0.02);
  ctx.stroke();

  // 高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(xL + 0.6, shoulderY + 0.7);
  ctx.lineTo(xL + 0.6, yBottom - r - 0.2);
  ctx.stroke();

  // 刻度
  ctx.strokeStyle = palette.tickStroke;
  ctx.lineWidth = 0.055;
  ctx.lineCap = 'round';
  for (const fraction of [0.25, 0.5, 0.75]) {
    const y = yBottom - inset - fraction * (yBottom - inset - (shoulderY - 0.35));
    ctx.beginPath();
    ctx.moveTo(xR - inset - 0.75, y);
    ctx.lineTo(xR - inset - 0.14, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTestTube(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const xL = -w / 2 + 0.06;
  const xR = w / 2 - 0.06;
  const yTop = -h / 2 + 0.32;
  const yBottom = h / 2 - 0.1;
  const r = (xR - xL) / 2;

  const body = new Path2D();
  body.moveTo(xL, yTop);
  body.lineTo(xL, yBottom - r);
  body.arc(0, yBottom - r, r, Math.PI, 0, true);
  body.lineTo(xR, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  const inner = new Path2D();
  const inset = 0.22;
  const ixL = xL + inset;
  const ixR = xR - inset;
  const ir = (ixR - ixL) / 2;
  const iBottom = yBottom - inset;
  inner.moveTo(ixL, yTop + 0.15);
  inner.lineTo(ixL, iBottom - ir);
  inner.arc(0, iBottom - ir, ir, Math.PI, 0, true);
  inner.lineTo(ixR, yTop + 0.15);
  inner.closePath();

  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, ixL, ixR, yTop + 0.4, iBottom, liquid.fill, liquid.color);
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.16;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(body);

  // 管口卷边
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.19;
  ctx.beginPath();
  ctx.moveTo(xL - 0.16, yTop + 0.04);
  ctx.lineTo(xR + 0.16, yTop + 0.04);
  ctx.stroke();

  // 高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.moveTo(xL + 0.33, yTop + 1.2);
  ctx.lineTo(xL + 0.33, yBottom - 1.3);
  ctx.stroke();

  // 刻度
  ctx.strokeStyle = palette.tickStroke;
  ctx.lineWidth = 0.055;
  for (const fraction of [1 / 3, 2 / 3]) {
    const y = yBottom - inset - fraction * (yBottom - inset - (yTop + 0.4));
    ctx.beginPath();
    ctx.moveTo(xR - 0.5, y);
    ctx.lineTo(ixR - 0.05, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAlcoholLamp(ctx: CanvasRenderingContext2D, def: ItemDef, palette: ShapePalette): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const yTop = -h / 2;
  const yBottom = h / 2 - 0.1;
  const neckHalf = 1.08;
  const bodyHalf = w / 2 - 0.14;
  const collarTop = yTop + 1.05;
  const collarBottom = yTop + 2.45;
  const neckBottom = yTop + 4.9;
  const r = 1.15;

  // 灯芯
  ctx.save();
  ctx.fillStyle = '#d9c9a6';
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.55)';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.roundRect(-0.34, yTop - 0.05, 0.68, 1.35, 0.22);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 灯体
  const body = new Path2D();
  body.moveTo(-neckHalf, collarBottom + 0.05);
  body.lineTo(-neckHalf, neckBottom - 1.1);
  body.bezierCurveTo(-neckHalf, neckBottom - 0.2, -bodyHalf, neckBottom + 0.45, -bodyHalf, neckBottom + 1.55);
  body.lineTo(-bodyHalf, yBottom - r);
  body.quadraticCurveTo(-bodyHalf, yBottom, -bodyHalf + r, yBottom);
  body.lineTo(bodyHalf - r, yBottom);
  body.quadraticCurveTo(bodyHalf, yBottom, bodyHalf, yBottom - r);
  body.lineTo(bodyHalf, neckBottom + 1.55);
  body.bezierCurveTo(bodyHalf, neckBottom + 0.45, neckHalf, neckBottom - 0.2, neckHalf, neckBottom - 1.1);
  body.lineTo(neckHalf, collarBottom + 0.05);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  // 灯内酒精（展示用，燃料消耗后续由热学引擎接管）
  ctx.save();
  ctx.clip(body);
  const fuelTop = neckBottom + 1.75;
  const fuelGrad = ctx.createLinearGradient(0, fuelTop, 0, yBottom);
  fuelGrad.addColorStop(0, 'rgba(244, 184, 92, 0.42)');
  fuelGrad.addColorStop(1, 'rgba(214, 140, 48, 0.55)');
  ctx.fillStyle = fuelGrad;
  ctx.fillRect(-bodyHalf, fuelTop, bodyHalf * 2, yBottom - fuelTop);
  ctx.fillStyle = 'rgba(255, 232, 188, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, fuelTop, bodyHalf, 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 灯体轮廓
  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.17;
  ctx.lineJoin = 'round';
  ctx.stroke(body);

  // 高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-bodyHalf + 0.55, fuelTop + 0.6);
  ctx.lineTo(-bodyHalf + 0.55, yBottom - r - 0.3);
  ctx.stroke();

  // 金属灯领
  const metal = ctx.createLinearGradient(-1.45, 0, 1.45, 0);
  metal.addColorStop(0, '#5a6672');
  metal.addColorStop(0.35, '#b7c4d0');
  metal.addColorStop(0.65, '#8b98a5');
  metal.addColorStop(1, '#4b5662');
  ctx.fillStyle = metal;
  ctx.strokeStyle = 'rgba(230, 238, 245, 0.55)';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.roundRect(-1.42, collarTop, 2.84, collarBottom - collarTop, 0.28);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGlassRod(ctx: CanvasRenderingContext2D, def: ItemDef, palette: ShapePalette): void {
  const halfW = 0.6;
  const top = -def.heightCm / 2 + 0.1;
  const bottom = def.heightCm / 2 - 0.1;
  const path = new Path2D();
  path.moveTo(-halfW, top + halfW);
  path.arc(0, top + halfW, halfW, Math.PI, 0, false);
  path.lineTo(halfW, bottom - halfW);
  path.arc(0, bottom - halfW, halfW, 0, Math.PI, false);
  path.closePath();

  ctx.save();
  ctx.fillStyle = palette.glassFill;
  ctx.fill(path);
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.14;
  ctx.lineJoin = 'round';
  ctx.stroke(path);

  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.2, top + 1.2);
  ctx.lineTo(-0.2, bottom - 1.4);
  ctx.stroke();
  ctx.restore();
}

/** 在已变换到物品本地坐标（原点居中、单位 cm）的画布上绘制物品。 */
export function drawItemShape(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  state: ItemState,
  palette: ShapePalette = DEFAULT_SHAPE_PALETTE,
): void {
  const container = state.kind === 'container' ? state.container : null;
  switch (def.shape) {
    case 'beaker':
      drawBeaker(ctx, def, container, palette);
      break;
    case 'flask':
      drawFlask(ctx, def, container, palette);
      break;
    case 'test-tube':
      drawTestTube(ctx, def, container, palette);
      break;
    case 'alcohol-lamp':
      drawAlcoholLamp(ctx, def, palette);
      break;
    case 'glass-rod':
      drawGlassRod(ctx, def, palette);
      break;
  }
}

/** 在道具栏的小画布上绘制物品预览图。 */
export function drawDefPreview(
  canvas: HTMLCanvasElement,
  def: ItemDef,
  sizeCss = 44,
  palette: ShapePalette = DEFAULT_SHAPE_PALETTE,
): void {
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
    : { kind: 'plain' };
  drawItemShape(ctx, def, state, palette);
}
