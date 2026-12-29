/** 实验器皿的矢量绘制。坐标系原点在物品中心，单位为厘米，可在任意缩放下保持清晰。 */

import { createContainerState, type ContainerState, type ItemState } from '../core/scene';
import { fillFraction, liquidEntries } from '../chem/container';
import type { ItemDef, ItemShape } from '../data/items';
import { getSubstanceVisual } from '../data/substances';
import { fillToLevel } from './liquid-level';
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
  shape: ItemShape,
): void {
  const clamped = Math.min(1, Math.max(0, fill));
  if (clamped <= 0 || innerBottom <= innerTop) return;
  const level = fillToLevel(shape, clamped);
  if (level <= 0) return;
  const levelY = innerBottom - level * (innerBottom - innerTop);

  ctx.save();
  ctx.clip(clip);

  // 液体主体
  const gradient = ctx.createLinearGradient(0, levelY, 0, innerBottom);
  gradient.addColorStop(0, rgba(shade(color, 1.12), 0.8));
  gradient.addColorStop(0.55, rgba(color, 0.86));
  gradient.addColorStop(1, rgba(shade(color, 0.76), 0.94));
  ctx.fillStyle = gradient;
  ctx.fillRect(xL - 0.6, levelY, xR - xL + 1.2, innerBottom - levelY + 0.6);

  // 液面与高光
  const width = xR - xL;
  ctx.beginPath();
  ctx.ellipse((xL + xR) / 2, levelY, width / 2, Math.min(0.22, width * 0.06), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.fillRect(xL - 0.2, levelY - 0.04, width + 0.4, 0.08);

  const height = Math.max(0, innerBottom - levelY - 0.35);
  if (height > 0.4) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(xL + width * 0.16, levelY + 0.24, Math.max(0.18, width * 0.08), height);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.fillRect(xR - width * 0.24, levelY + 0.24, Math.max(0.18, width * 0.1), height);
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
    paintLiquid(ctx, inner, xL + 0.26, xR - 0.26, yTop + 0.3, yBottom - 0.3, liquid.fill, liquid.color, 'beaker');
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
  const neckHalf = w * 0.16;
  const neckBottom = yTop + h * 0.26;
  const r = 1.05;

  // 锥形瓶身：瓶颈下方线性外扩至瓶底
  const body = new Path2D();
  body.moveTo(-neckHalf, yTop);
  body.lineTo(-neckHalf, neckBottom);
  body.lineTo(xL, yBottom - r);
  body.quadraticCurveTo(xL + 0.04, yBottom, xL + r, yBottom);
  body.lineTo(xR - r, yBottom);
  body.quadraticCurveTo(xR - 0.04, yBottom, xR, yBottom - r);
  body.lineTo(neckHalf, neckBottom);
  body.lineTo(neckHalf, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  // 内腔
  const inset = 0.26;
  const iNeck = neckHalf - inset * 0.72;
  const ixL = xL + inset + 0.04;
  const ixR = xR - inset - 0.04;
  const iBottom = yBottom - inset;
  const ir = Math.max(0.4, r - inset * 0.7);
  const inner = new Path2D();
  inner.moveTo(-iNeck, yTop + 0.22);
  inner.lineTo(-iNeck, neckBottom - 0.08);
  inner.lineTo(ixL, iBottom - ir);
  inner.quadraticCurveTo(ixL + 0.02, iBottom, ixL + ir, iBottom);
  inner.lineTo(ixR - ir, iBottom);
  inner.quadraticCurveTo(ixR - 0.02, iBottom, ixR, iBottom - ir);
  inner.lineTo(iNeck, neckBottom - 0.08);
  inner.lineTo(iNeck, yTop + 0.22);
  inner.closePath();

  const innerTop = neckBottom + 0.18;
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, ixL, ixR, innerTop, iBottom, liquid.fill, liquid.color, 'flask');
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
  ctx.moveTo(xL + 0.75, yBottom - r - 1.15);
  ctx.lineTo(xL + 1.0, yBottom - r + 0.65);
  ctx.stroke();

  // 刻度沿锥壁由下向上变短
  ctx.strokeStyle = palette.tickStroke;
  ctx.lineWidth = 0.055;
  ctx.lineCap = 'round';
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    const level = fillToLevel('flask', fraction);
    const y = iBottom - level * (iBottom - innerTop);
    const t = Math.min(1, Math.max(0, (y - (neckBottom - 0.08)) / (iBottom - ir - (neckBottom - 0.08))));
    const edgeX = iNeck + (ixR - iNeck) * t;
    ctx.beginPath();
    ctx.moveTo(edgeX - 0.85, y);
    ctx.lineTo(edgeX - 0.12, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGraduatedCylinder(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const tubeHalf = 1.12;
  const baseHalf = w / 2 - 0.08;
  const yTop = -h / 2 + 0.42;
  const yBottom = h / 2 - 0.12;
  const baseTop = yBottom - 0.85;

  const body = new Path2D();
  body.moveTo(-tubeHalf - 0.32, yTop);
  body.lineTo(-tubeHalf, yTop + 0.1);
  body.lineTo(-tubeHalf, baseTop);
  body.lineTo(-baseHalf, yBottom - 0.25);
  body.quadraticCurveTo(-baseHalf, yBottom, -baseHalf + 0.28, yBottom);
  body.lineTo(baseHalf - 0.28, yBottom);
  body.quadraticCurveTo(baseHalf, yBottom, baseHalf, yBottom - 0.25);
  body.lineTo(tubeHalf, baseTop);
  body.lineTo(tubeHalf, yTop + 0.1);
  body.lineTo(tubeHalf + 0.32, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  const innerTop = yTop + 0.28;
  const innerBottom = baseTop - 0.12;
  const ixL = -tubeHalf + 0.22;
  const ixR = tubeHalf - 0.22;
  const inner = roundedBottomPath(ixL, ixR, yTop + 0.16, innerBottom, 0.3);
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, ixL, ixR, innerTop, innerBottom, liquid.fill, liquid.color, 'graduated-cylinder');
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.16;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(body);

  // 筒口与底座
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.moveTo(-tubeHalf - 0.32, yTop);
  ctx.lineTo(tubeHalf + 0.32, yTop);
  ctx.stroke();

  // 高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.085;
  ctx.beginPath();
  ctx.moveTo(-tubeHalf + 0.42, yTop + 1.3);
  ctx.lineTo(-tubeHalf + 0.42, baseTop - 0.6);
  ctx.stroke();

  // 刻度：每 10% 一小格，每 25% 加长
  ctx.strokeStyle = palette.tickStroke;
  ctx.lineWidth = 0.05;
  ctx.lineCap = 'round';
  for (let i = 1; i <= 10; i += 1) {
    const fraction = i / 10;
    const y = innerBottom - fraction * (innerBottom - innerTop);
    const long = i % 5 === 0 || i === 1 || i === 3 || i === 7 || i === 9;
    const length = long ? 0.72 : 0.42;
    ctx.beginPath();
    ctx.moveTo(tubeHalf - 0.14 - length, y);
    ctx.lineTo(tubeHalf - 0.14, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoundFlask(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const neckHalf = 1.18;
  const yTop = -h / 2 + 0.34;
  const yBottom = h / 2 - 0.16;
  const radius = w / 2 - 0.34;
  const centerY = yBottom - radius;
  const phi = Math.asin(Math.min(1, neckHalf / radius));
  const joinY = centerY - Math.sqrt(radius * radius - neckHalf * neckHalf);
  const neckBottom = joinY + 0.55;

  const body = new Path2D();
  body.moveTo(-neckHalf, yTop);
  body.lineTo(-neckHalf, neckBottom);
  body.lineTo(-Math.sqrt(Math.max(0, radius * radius - (neckBottom - centerY) ** 2)), neckBottom);
  body.arc(0, centerY, radius, -Math.PI + phi, -2 * Math.PI - phi, true);
  body.lineTo(Math.sqrt(Math.max(0, radius * radius - (neckBottom - centerY) ** 2)), neckBottom);
  body.lineTo(neckHalf, neckBottom);
  body.lineTo(neckHalf, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  // 球形内腔
  const inset = 0.28;
  const innerR = radius - inset;
  const clip = new Path2D();
  clip.arc(0, centerY, innerR, 0, Math.PI * 2);
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(
      ctx,
      clip,
      -innerR,
      innerR,
      centerY - innerR,
      centerY + innerR,
      liquid.fill,
      liquid.color,
      'round-flask',
    );
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.17;
  ctx.lineJoin = 'round';
  ctx.stroke(body);

  // 瓶口卷边
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-neckHalf - 0.22, yTop + 0.02);
  ctx.lineTo(neckHalf + 0.22, yTop + 0.02);
  ctx.stroke();

  // 瓶颈与球身高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.095;
  ctx.beginPath();
  ctx.moveTo(-neckHalf + 0.42, yTop + 0.9);
  ctx.lineTo(-neckHalf + 0.42, neckBottom - 0.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, centerY, radius - 0.62, 2.42, 3.02);
  ctx.stroke();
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
    paintLiquid(ctx, inner, ixL, ixR, yTop + 0.4, iBottom, liquid.fill, liquid.color, 'test-tube');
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

function drawGasJar(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const xL = -w / 2 + 0.16;
  const xR = w / 2 - 0.16;
  const yTop = -h / 2 + 0.42;
  const yBottom = h / 2 - 0.12;
  const r = 0.85;

  const body = roundedBottomPath(xL, xR, yTop, yBottom, r);
  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  const inner = roundedBottomPath(xL + 0.28, xR - 0.28, yTop + 0.14, yBottom - 0.3, r - 0.18);
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, xL + 0.28, xR - 0.28, yTop + 0.34, yBottom - 0.3, liquid.fill, liquid.color, 'gas-jar');
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.21;
  ctx.lineJoin = 'round';
  ctx.stroke(body);

  // 加厚瓶口
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(xL - 0.14, yTop + 0.02);
  ctx.lineTo(xR + 0.14, yTop + 0.02);
  ctx.stroke();

  // 高光与瓶壁反光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(xL + 0.55, yTop + 1.2);
  ctx.lineTo(xL + 0.55, yBottom - 2.4);
  ctx.stroke();
  ctx.strokeStyle = palette.tickStroke;
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(xR - 0.6, yTop + 1.6);
  ctx.lineTo(xR - 0.6, yBottom - 1.8);
  ctx.stroke();
  ctx.restore();
}

function drawWideMouthBottle(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const xL = -w / 2 + 0.08;
  const xR = w / 2 - 0.08;
  const yTop = -h / 2 + 0.3;
  const yBottom = h / 2 - 0.12;
  const mouthHalf = w * 0.28;
  const neckBottom = yTop + h * 0.18;
  const shoulderY = yTop + h * 0.34;
  const r = 0.9;

  const body = new Path2D();
  body.moveTo(-mouthHalf, yTop);
  body.lineTo(-mouthHalf, neckBottom);
  body.quadraticCurveTo(-mouthHalf, shoulderY - 0.35, xL, shoulderY);
  body.lineTo(xL, yBottom - r);
  body.quadraticCurveTo(xL, yBottom, xL + r, yBottom);
  body.lineTo(xR - r, yBottom);
  body.quadraticCurveTo(xR, yBottom, xR, yBottom - r);
  body.lineTo(xR, shoulderY);
  body.quadraticCurveTo(mouthHalf, shoulderY - 0.35, mouthHalf, neckBottom);
  body.lineTo(mouthHalf, yTop);
  body.closePath();

  ctx.fillStyle = palette.glassFill;
  ctx.fill(body);

  const inset = 0.26;
  const iMouth = mouthHalf - inset;
  const ixL = xL + inset;
  const ixR = xR - inset;
  const iBottom = yBottom - inset * 1.1;
  const inner = new Path2D();
  inner.moveTo(-iMouth, yTop + 0.2);
  inner.lineTo(-iMouth, neckBottom);
  inner.quadraticCurveTo(-iMouth, shoulderY - 0.2, ixL, shoulderY + 0.05);
  inner.lineTo(ixL, iBottom - r);
  inner.quadraticCurveTo(ixL, iBottom, ixL + r, iBottom);
  inner.lineTo(ixR - r, iBottom);
  inner.quadraticCurveTo(ixR, iBottom, ixR, iBottom - r);
  inner.lineTo(ixR, shoulderY + 0.05);
  inner.quadraticCurveTo(iMouth, shoulderY - 0.2, iMouth, neckBottom);
  inner.lineTo(iMouth, yTop + 0.2);
  inner.closePath();

  const innerTop = yTop + 0.38;
  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, ixL, ixR, innerTop, iBottom, liquid.fill, liquid.color, 'wide-mouth-bottle');
  }

  ctx.save();
  ctx.strokeStyle = palette.glassStroke;
  ctx.lineWidth = 0.17;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(body);

  // 加宽瓶口
  ctx.strokeStyle = palette.glassRim;
  ctx.lineWidth = 0.24;
  ctx.beginPath();
  ctx.moveTo(-mouthHalf - 0.24, yTop + 0.02);
  ctx.lineTo(mouthHalf + 0.24, yTop + 0.02);
  ctx.stroke();

  // 高光
  ctx.strokeStyle = palette.glassHighlight;
  ctx.lineWidth = 0.095;
  ctx.beginPath();
  ctx.moveTo(xL + 0.62, shoulderY + 0.9);
  ctx.lineTo(xL + 0.62, yBottom - 2.4);
  ctx.stroke();

  // 刻度
  strokeTicks(ctx, ixR - 0.22, shoulderY + 0.4, iBottom - 0.1, [0.25, 0.5, 0.75], 0.95, palette.tickStroke);
  ctx.restore();
}

function drawEvaporatingDish(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  container: ContainerState | null,
  palette: ShapePalette,
): void {
  const w = def.widthCm;
  const h = def.heightCm;
  const xL = -w / 2 + 0.16;
  const xR = w / 2 - 0.16;
  const yTop = -h / 2 + 0.55;
  const yBottom = h / 2 - 0.18;
  const rimRy = 0.62;

  const bowl = new Path2D();
  bowl.moveTo(xL, yTop);
  bowl.bezierCurveTo(xL + 0.35, yTop + (yBottom - yTop) * 0.55, -w * 0.25, yBottom, 0, yBottom);
  bowl.bezierCurveTo(w * 0.25, yBottom, xR - 0.35, yTop + (yBottom - yTop) * 0.55, xR, yTop);
  bowl.closePath();

  const gradient = ctx.createLinearGradient(xL, yTop, xR, yBottom);
  gradient.addColorStop(0, palette.porcelainLight);
  gradient.addColorStop(0.6, palette.porcelainLight);
  gradient.addColorStop(1, palette.porcelainDark);
  ctx.fillStyle = gradient;
  ctx.fill(bowl);

  // 内腔
  const inset = 0.34;
  const ixL = xL + inset;
  const ixR = xR - inset;
  const iTop = yTop + 0.12;
  const iBottom = yBottom - inset;
  const inner = new Path2D();
  inner.moveTo(ixL, iTop);
  inner.bezierCurveTo(ixL + 0.3, iTop + (iBottom - iTop) * 0.55, -w * 0.22, iBottom, 0, iBottom);
  inner.bezierCurveTo(w * 0.22, iBottom, ixR - 0.3, iTop + (iBottom - iTop) * 0.55, ixR, iTop);
  inner.closePath();
  ctx.fillStyle = palette.porcelainDark;
  ctx.globalAlpha = 0.35;
  ctx.fill(inner);
  ctx.globalAlpha = 1;

  const liquid = container ? getLiquidDisplay(container) : null;
  if (liquid) {
    paintLiquid(ctx, inner, ixL, ixR, iTop + 0.1, iBottom, liquid.fill, liquid.color, 'evaporating-dish');
  }

  ctx.save();
  // 碗沿
  ctx.strokeStyle = palette.porcelainStroke;
  ctx.lineWidth = 0.16;
  ctx.lineJoin = 'round';
  ctx.stroke(bowl);
  ctx.beginPath();
  ctx.ellipse(0, yTop, (xR - xL) / 2, rimRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = palette.porcelainStroke;
  ctx.lineWidth = 0.14;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, yTop, (xR - xL) / 2 - 0.3, rimRy - 0.16, 0, 0, Math.PI * 2);
  ctx.strokeStyle = palette.porcelainDark;
  ctx.lineWidth = 0.1;
  ctx.stroke();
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
    case 'graduated-cylinder':
      drawGraduatedCylinder(ctx, def, container, palette);
      break;
    case 'round-flask':
      drawRoundFlask(ctx, def, container, palette);
      break;
    case 'test-tube':
      drawTestTube(ctx, def, container, palette);
      break;
    case 'gas-jar':
      drawGasJar(ctx, def, container, palette);
      break;
    case 'wide-mouth-bottle':
      drawWideMouthBottle(ctx, def, container, palette);
      break;
    case 'evaporating-dish':
      drawEvaporatingDish(ctx, def, container, palette);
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
