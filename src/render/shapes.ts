/**
 * 实验器皿渲染：器皿外形来自 src/assets/shapes 的独立 SVG 素材（预加载并分层），
 * 本模块只负责按容器状态动态绘制液体与组合图层，不再用代码描述器皿造型。
 */

import type { Theme } from '../core/theme';
import { createCircuitState, createContainerState, type ContainerState, type ItemState } from '../core/scene';
import { fillFraction, liquidEntries } from '../chem/container';
import type { ItemDef, ItemShape } from '../data/items';
import { getSubstanceVisual } from '../data/substances';
import { fillToLevel, tiltedLiquidLevel } from './liquid-level';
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

/** 在已变换到物品本地坐标（原点居中、单位 cm）的画布上绘制物品。 */
export function drawItemShape(
  ctx: CanvasRenderingContext2D,
  def: ItemDef,
  state: ItemState,
  theme: Theme,
  rotationRad = 0,
): void {
  const art = getShapeArt(def.shape, theme);
  if (!art) return;
  const halfW = def.widthCm / 2;
  const halfH = def.heightCm / 2;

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
