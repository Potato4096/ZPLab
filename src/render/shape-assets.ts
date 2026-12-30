/** 实验器皿 SVG 素材加载器：素材独立存放在根目录 assets/shapes/<板块>，运行时一次性预加载并按主题上色。 */

import type { Theme } from '../core/theme';
import type { ItemShape } from '../data/items';
import { getShapePalette, type ShapePalette } from './palette';

/** 新增器皿只需在 assets/shapes/<板块> 放入同名 SVG，构建时自动收录。 */
const RAW_SHAPES = import.meta.glob(['../../assets/shapes/chemistry/*.svg', '../../assets/shapes/mechanics/*.svg', '../../assets/shapes/electricity/*.svg'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** 由素材内腔路径与液面范围得到的液体绘制区域。 */
export interface ShapeCavity {
  path: Path2D;
  xL: number;
  xR: number;
  /** 液面达到 100% 时的 y（局部坐标，cm）。 */
  top: number;
  /** 容器内腔底部的 y（局部坐标，cm）。 */
  bottom: number;
}

/** 分层后的器皿素材：base 在液体下方，overlay 在液体上方。 */
export interface ShapeArt {
  base: HTMLImageElement;
  overlay: HTMLImageElement;
  cavity: ShapeCavity | null;
}

const SHAPE_SOURCES: Partial<Record<ItemShape, string>> = {};
for (const [path, source] of Object.entries(RAW_SHAPES)) {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.svg$/, '');
  SHAPE_SOURCES[name as ItemShape] = source;
}
const SHAPES = Object.keys(SHAPE_SOURCES) as ItemShape[];
const THEMES: readonly Theme[] = ['dark', 'light'];
const COLOR_ATTRS = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color'] as const;
/** SVG 图像自然尺寸密度（px/cm），实际绘制仍由 Canvas 按目标尺寸矢量缩放。 */
const SVG_PX_PER_CM = 48;

const artCache = new Map<string, ShapeArt>();
let preloadPromise: Promise<void> | null = null;

function cacheKey(shape: ItemShape, theme: Theme): string {
  return `${theme}:${shape}`;
}

function kebabToCamel(name: string): string {
  return name.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

/** 替换配色变量 var(--glass-stroke, fallback)，支持 fallback 内嵌套括号（如 rgba()）。 */
export function resolveColorVars(text: string, palette: ShapePalette): string {
  const values = palette as unknown as Record<string, string>;
  let result = '';
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf('var(--', cursor);
    if (start === -1) {
      result += text.slice(cursor);
      break;
    }
    result += text.slice(cursor, start);
    let index = start + 'var(--'.length;
    let name = '';
    while (index < text.length && /[a-z0-9-]/i.test(text[index] ?? '')) {
      name += text[index];
      index += 1;
    }
    let depth = 1;
    while (index < text.length && depth > 0) {
      const ch = text[index];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      index += 1;
    }
    const value = values[kebabToCamel(name)];
    result += value ?? text.slice(start, index);
    cursor = index;
  }
  return result;
}

function applyPalette(root: Element, palette: ShapePalette): void {
  const elements: Element[] = [root];
  root.querySelectorAll('*').forEach((el) => elements.push(el));
  for (const el of elements) {
    for (const attr of COLOR_ATTRS) {
      const value = el.getAttribute(attr);
      if (value?.includes('var(--')) el.setAttribute(attr, resolveColorVars(value, palette));
    }
  }
}

function imageFromMarkup(markup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('器皿 SVG 素材解码失败'));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}

function parseCavity(root: Element): ShapeCavity | null {
  const cavityEl = root.querySelector('[data-cavity]');
  if (!cavityEl) return null;
  const d = cavityEl.getAttribute('d');
  const x = Number.parseFloat(cavityEl.getAttribute('data-liquid-x') ?? '');
  const width = Number.parseFloat(cavityEl.getAttribute('data-liquid-w') ?? '');
  const top = Number.parseFloat(cavityEl.getAttribute('data-liquid-top') ?? '');
  const bottom = Number.parseFloat(cavityEl.getAttribute('data-liquid-bottom') ?? '');
  if (!d || ![x, width, top, bottom].every(Number.isFinite)) {
    throw new Error('器皿 SVG 素材缺少有效的内腔数据');
  }
  return { path: new Path2D(d), xL: x, xR: x + width, top, bottom };
}

async function loadArt(shape: ItemShape, theme: Theme): Promise<ShapeArt> {
  const source = SHAPE_SOURCES[shape];
  if (!source) throw new Error(`缺少器皿 SVG 素材：${shape}`);
  const palette = getShapePalette(theme);
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error(`器皿 SVG 素材解析失败：${shape}`);
  }
  applyPalette(root, palette);

  const viewBox = root.getAttribute('viewBox');
  const baseGroup = root.querySelector('#base');
  const overlayGroup = root.querySelector('#overlay');
  if (!viewBox || !baseGroup || !overlayGroup) {
    throw new Error(`器皿 SVG 素材缺少分层或 viewBox：${shape}`);
  }
  const dimensions = viewBox.trim().split(/[\s,]+/).map(Number);
  const width = (dimensions[2] ?? 0) * SVG_PX_PER_CM;
  const height = (dimensions[3] ?? 0) * SVG_PX_PER_CM;

  const defs = Array.from(root.children).find((el) => el.tagName.toLowerCase() === 'defs');
  const serializer = new XMLSerializer();
  const defsMarkup = defs ? serializer.serializeToString(defs) : '';
  const layerMarkup = (group: Element): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}">` +
    `${defsMarkup}${serializer.serializeToString(group)}</svg>`;

  const cavity = parseCavity(root);
  const [base, overlay] = await Promise.all([
    imageFromMarkup(layerMarkup(baseGroup)),
    imageFromMarkup(layerMarkup(overlayGroup)),
  ]);
  return { base, overlay, cavity };
}

/** 预加载全部器皿的深浅两套素材；单个失败只告警，不阻塞实验台进入。 */
export function preloadShapeAssets(): Promise<void> {
  if (!preloadPromise) {
    const jobs = THEMES.flatMap((theme) =>
      SHAPES.map(async (shape) => {
        const art = await loadArt(shape, theme);
        artCache.set(cacheKey(shape, theme), art);
      }),
    );
    preloadPromise = Promise.allSettled(jobs).then((results) => {
      for (const result of results) {
        if (result.status === 'rejected') console.warn('器皿素材加载失败', result.reason);
      }
    });
  }
  return preloadPromise;
}

export function getShapeArt(shape: ItemShape, theme: Theme): ShapeArt | null {
  return artCache.get(cacheKey(shape, theme)) ?? null;
}
