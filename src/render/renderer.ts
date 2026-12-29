/** Canvas 2D 场景渲染器：绘制背景、实验台、物品与选中反馈。 */

import type { Vec2 } from '../core/math';
import type { Item, Scene } from '../core/scene';
import type { Theme } from '../core/theme';
import { BENCH } from '../data/bench';
import { ITEM_DEFS, type ItemDef } from '../data/items';
import { Camera, type ViewportSize } from './camera';
import { getScenePalette, type ScenePalette } from './palette';
import { drawItemShape } from './shapes';

const FONT_STACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

interface PourEffect {
  from: Vec2;
  to: Vec2;
  color: string;
  start: number;
  duration: number;
}

export class SceneRenderer {
  hoveredId: string | null = null;
  draggingId: string | null = null;
  /** 拖拽中源容器靠近可倾倒目标时的提示。 */
  pourHint: { sourceId: string; targetId: string } | null = null;

  private readonly ctx: CanvasRenderingContext2D | null;
  private cssWidth = 0;
  private cssHeight = 0;
  private dpr = 1;
  private readonly pourEffects: PourEffect[] = [];
  private theme: Theme = 'dark';

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: Scene,
    readonly camera: Camera = new Camera(),
    private readonly defs: Readonly<Record<string, ItemDef>> = ITEM_DEFS,
  ) {
    this.ctx = canvas.getContext('2d');
  }

  get viewport(): ViewportSize {
    return { width: this.cssWidth, height: this.cssHeight };
  }

  /** 切换画布配色（深色 / 亮色）。 */
  setTheme(theme: Theme): void {
    this.theme = theme;
  }

  private get palette(): ScenePalette {
    return getScenePalette(this.theme);
  }

  /** 播放一次倾倒液流动效（起止点为世界坐标中的容器口部）。 */
  addPourEffect(from: Vec2, to: Vec2, color: string, durationMs = 700): void {
    this.pourEffects.push({
      from: { ...from },
      to: { ...to },
      color,
      start: performance.now(),
      duration: durationMs,
    });
    if (this.pourEffects.length > 8) this.pourEffects.shift();
  }

  private syncSize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === 0 || height === 0) {
      this.cssWidth = 0;
      this.cssHeight = 0;
      return;
    }
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    this.cssWidth = width;
    this.cssHeight = height;
    this.dpr = dpr;
  }

  render(): void {
    this.syncSize();
    const ctx = this.ctx;
    const w = this.cssWidth;
    const h = this.cssHeight;
    if (!ctx || w === 0 || h === 0) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 桌面背景
    const palette = this.palette;
    const backdrop = ctx.createRadialGradient(w * 0.5, h * 0.2, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    backdrop.addColorStop(0, palette.backdrop[0]);
    backdrop.addColorStop(0.55, palette.backdrop[1]);
    backdrop.addColorStop(1, palette.backdrop[2]);
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, w, h);

    this.drawBench(ctx);

    for (const item of this.scene.listItems()) {
      this.drawItem(ctx, item);
    }

    const now = performance.now();
    this.drawPourArrow(ctx);
    this.drawPourEffects(ctx, now);
  }

  private drawBench(ctx: CanvasRenderingContext2D): void {
    const { camera, viewport } = this;
    const palette = this.palette;
    const width = BENCH.maxX - BENCH.minX;
    const height = BENCH.maxY - BENCH.minY;

    ctx.save();
    ctx.translate(viewport.width / 2, viewport.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.centerX, -camera.centerY);

    // 台面底衬
    ctx.fillStyle = palette.benchUnderlay;
    ctx.beginPath();
    ctx.roundRect(BENCH.minX - 1.4, BENCH.minY - 1.2, width + 2.8, height + 3.2, 3.4);
    ctx.fill();

    // 台面
    const surface = ctx.createLinearGradient(0, BENCH.minY, 0, BENCH.maxY);
    surface.addColorStop(0, palette.benchSurface[0]);
    surface.addColorStop(0.55, palette.benchSurface[1]);
    surface.addColorStop(1, palette.benchSurface[2]);
    ctx.fillStyle = surface;
    ctx.beginPath();
    ctx.roundRect(BENCH.minX, BENCH.minY, width, height, 2.6);
    ctx.fill();

    // 台面内发光边缘
    ctx.strokeStyle = palette.benchEdge;
    ctx.lineWidth = 1 / camera.zoom;
    ctx.stroke();

    // 网格
    ctx.save();
    ctx.clip();
    for (let x = Math.ceil(BENCH.minX / 5) * 5; x <= BENCH.maxX; x += 5) {
      const major = x % 10 === 0;
      ctx.strokeStyle = major ? palette.gridMajor : palette.gridMinor;
      ctx.lineWidth = (major ? 1 : 0.8) / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(x, BENCH.minY);
      ctx.lineTo(x, BENCH.maxY);
      ctx.stroke();
    }
    for (let y = Math.ceil(BENCH.minY / 5) * 5; y <= BENCH.maxY; y += 5) {
      const major = y % 10 === 0;
      ctx.strokeStyle = major ? palette.gridMajor : palette.gridMinor;
      ctx.lineWidth = (major ? 1 : 0.8) / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(BENCH.minX, y);
      ctx.lineTo(BENCH.maxX, y);
      ctx.stroke();
    }
    ctx.restore();

    // 台面角标
    const corner = 2.6;
    ctx.strokeStyle = palette.benchCorner;
    ctx.lineWidth = 2 / camera.zoom;
    ctx.lineCap = 'round';
    const corners: Array<[number, number, number, number]> = [
      [BENCH.minX + 1.3, BENCH.minY + 1.3, 1, 1],
      [BENCH.maxX - 1.3, BENCH.minY + 1.3, -1, 1],
      [BENCH.minX + 1.3, BENCH.maxY - 1.3, 1, -1],
      [BENCH.maxX - 1.3, BENCH.maxY - 1.3, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + corner * sx, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + corner * sy);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawItem(ctx: CanvasRenderingContext2D, item: Item): void {
    const def = this.defs[item.defId];
    if (!def) return;
    const { camera, viewport } = this;
    const p = camera.worldToScreen(item.x, item.y, viewport);
    const selected = this.scene.isSelected(item.id);
    const hovered = this.hoveredId === item.id;
    const dragging = this.draggingId === item.id;
    const pourTarget = this.pourHint?.targetId === item.id;
    const palette = this.palette;
    const cos = Math.cos(item.rotation);
    const sin = Math.sin(item.rotation);
    const halfW = def.widthCm / 2;
    const halfH = def.heightCm / 2;
    const extentY = Math.abs(sin) * halfW + Math.abs(cos) * halfH;
    const extentX = Math.abs(cos) * halfW + Math.abs(sin) * halfH;

    // 接触阴影
    const shadowX = p.x;
    const shadowY = p.y + (extentY * 0.86 + 0.35) * camera.zoom;
    const radiusX = Math.max(extentX * 0.72, 1.1) * camera.zoom;
    const radiusY = Math.max(0.8, extentX * 0.2) * camera.zoom;
    ctx.save();
    ctx.translate(shadowX, shadowY);
    ctx.scale(1, radiusY / radiusX);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, radiusX);
    shadow.addColorStop(0, dragging ? palette.shadowCoreDragging : palette.shadowCore);
    shadow.addColorStop(0.65, palette.shadowMid);
    shadow.addColorStop(1, palette.shadowFade);
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 选中 / 悬停 / 倾倒目标外框
    if (selected || hovered || pourTarget) {
      const pad = 0.8;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(item.rotation);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.beginPath();
      ctx.roundRect(-halfW - pad, -halfH - pad, def.widthCm + pad * 2, def.heightCm + pad * 2, 1.1);
      if (pourTarget) {
        ctx.fillStyle = palette.pourFill;
        ctx.fill();
        ctx.strokeStyle = palette.pourFrame;
        ctx.lineWidth = 2.4 / camera.zoom;
        ctx.setLineDash([7 / camera.zoom, 5 / camera.zoom]);
        ctx.shadowColor = palette.pourGlow;
        ctx.shadowBlur = 16;
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (selected) {
        ctx.fillStyle = palette.selectFill;
        ctx.fill();
        ctx.strokeStyle = palette.selectFrame;
        ctx.lineWidth = 2 / camera.zoom;
        ctx.shadowColor = palette.selectGlow;
        ctx.shadowBlur = 12;
        ctx.stroke();
      } else {
        ctx.strokeStyle = palette.hoverFrame;
        ctx.lineWidth = 1.5 / camera.zoom;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 物品本体
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(item.rotation);
    const lift = dragging ? 1.025 : 1;
    ctx.scale(camera.zoom * lift, camera.zoom * lift);
    drawItemShape(ctx, def, item.state, palette);
    ctx.restore();

    // 名称标签
    const labelY = p.y + extentY * camera.zoom + 18;
    ctx.save();
    ctx.font = `600 12px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = palette.labelShadow;
    ctx.shadowBlur = 6;
    ctx.fillStyle = selected
      ? palette.labelSelected
      : pourTarget
        ? palette.labelTarget
        : hovered
          ? palette.labelHover
          : palette.labelNormal;
    ctx.fillText(def.name, p.x, labelY);
    ctx.restore();
  }

  /** 拖拽时从源容器口部指向目标容器的虚线箭头。 */
  private drawPourArrow(ctx: CanvasRenderingContext2D): void {
    const hint = this.pourHint;
    if (!hint) return;
    const source = this.scene.getItem(hint.sourceId);
    const target = this.scene.getItem(hint.targetId);
    if (!source || !target) return;
    const sourceDef = this.defs[source.defId];
    const targetDef = this.defs[target.defId];
    if (!sourceDef || !targetDef) return;

    const from = this.camera.worldToScreen(source.x, source.y - sourceDef.heightCm / 2, this.viewport);
    const to = this.camera.worldToScreen(target.x, target.y - targetDef.heightCm / 2, this.viewport);
    const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 42 };

    ctx.save();
    ctx.strokeStyle = this.palette.arrow;
    ctx.fillStyle = this.palette.arrow;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 箭头
    const angle = Math.atan2(to.y - control.y, to.x - control.x);
    const size = 8;
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - size * Math.cos(angle - 0.45), to.y - size * Math.sin(angle - 0.45));
    ctx.lineTo(to.x - size * Math.cos(angle + 0.45), to.y - size * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fill();

    // 起点小圆
    ctx.beginPath();
    ctx.arc(from.x, from.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 倾倒完成后的短暂液流动效。 */
  private drawPourEffects(ctx: CanvasRenderingContext2D, now: number): void {
    for (let i = this.pourEffects.length - 1; i >= 0; i -= 1) {
      const effect = this.pourEffects[i];
      if (!effect) continue;
      const t = (now - effect.start) / effect.duration;
      if (t >= 1) {
        this.pourEffects.splice(i, 1);
        continue;
      }
      const from = this.camera.worldToScreen(effect.from.x, effect.from.y, this.viewport);
      const to = this.camera.worldToScreen(effect.to.x, effect.to.y, this.viewport);
      const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 34 };
      const fade = Math.min(1, t * 8) * (1 - t);

      ctx.save();
      ctx.globalAlpha = Math.max(0, fade) * 0.8;
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
      ctx.stroke();

      ctx.fillStyle = effect.color;
      for (let k = 0; k < 3; k += 1) {
        const p = (t * 1.5 + k * 0.28) % 1;
        const inv = 1 - p;
        const x = inv * inv * from.x + 2 * inv * p * control.x + p * p * to.x;
        const y = inv * inv * from.y + 2 * inv * p * control.y + p * p * to.y;
        ctx.beginPath();
        ctx.arc(x, y, 2.8 - p * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
