/** Canvas 2D 场景渲染器：绘制背景、实验台、物品与选中反馈。 */

import type { Item, Scene } from '../core/scene';
import { BENCH } from '../data/bench';
import { ITEM_DEFS, type ItemDef } from '../data/items';
import { Camera, type ViewportSize } from './camera';
import { drawItemShape } from './shapes';

const FONT_STACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

export class SceneRenderer {
  hoveredId: string | null = null;
  draggingId: string | null = null;

  private readonly ctx: CanvasRenderingContext2D | null;
  private cssWidth = 0;
  private cssHeight = 0;
  private dpr = 1;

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
    const backdrop = ctx.createRadialGradient(w * 0.5, h * 0.2, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    backdrop.addColorStop(0, '#131b25');
    backdrop.addColorStop(0.55, '#0c1117');
    backdrop.addColorStop(1, '#070a0e');
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, w, h);

    this.drawBench(ctx);

    for (const item of this.scene.listItems()) {
      this.drawItem(ctx, item);
    }
  }

  private drawBench(ctx: CanvasRenderingContext2D): void {
    const { camera, viewport } = this;
    const width = BENCH.maxX - BENCH.minX;
    const height = BENCH.maxY - BENCH.minY;

    ctx.save();
    ctx.translate(viewport.width / 2, viewport.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.centerX, -camera.centerY);

    // 台面底衬
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.roundRect(BENCH.minX - 1.4, BENCH.minY - 1.2, width + 2.8, height + 3.2, 3.4);
    ctx.fill();

    // 台面
    const surface = ctx.createLinearGradient(0, BENCH.minY, 0, BENCH.maxY);
    surface.addColorStop(0, '#1b2430');
    surface.addColorStop(0.55, '#151d27');
    surface.addColorStop(1, '#101720');
    ctx.fillStyle = surface;
    ctx.beginPath();
    ctx.roundRect(BENCH.minX, BENCH.minY, width, height, 2.6);
    ctx.fill();

    // 台面内发光边缘
    ctx.strokeStyle = 'rgba(140, 170, 200, 0.16)';
    ctx.lineWidth = 1 / camera.zoom;
    ctx.stroke();

    // 网格
    ctx.save();
    ctx.clip();
    for (let x = Math.ceil(BENCH.minX / 5) * 5; x <= BENCH.maxX; x += 5) {
      const major = x % 10 === 0;
      ctx.strokeStyle = major ? 'rgba(255, 255, 255, 0.055)' : 'rgba(255, 255, 255, 0.028)';
      ctx.lineWidth = (major ? 1 : 0.8) / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(x, BENCH.minY);
      ctx.lineTo(x, BENCH.maxY);
      ctx.stroke();
    }
    for (let y = Math.ceil(BENCH.minY / 5) * 5; y <= BENCH.maxY; y += 5) {
      const major = y % 10 === 0;
      ctx.strokeStyle = major ? 'rgba(255, 255, 255, 0.055)' : 'rgba(255, 255, 255, 0.028)';
      ctx.lineWidth = (major ? 1 : 0.8) / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(BENCH.minX, y);
      ctx.lineTo(BENCH.maxX, y);
      ctx.stroke();
    }
    ctx.restore();

    // 台面角标
    const corner = 2.6;
    ctx.strokeStyle = 'rgba(242, 169, 59, 0.5)';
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
    shadow.addColorStop(0, dragging ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.4)');
    shadow.addColorStop(0.65, 'rgba(0, 0, 0, 0.16)');
    shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 选中 / 悬停外框
    if (selected || hovered) {
      const pad = 0.8;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(item.rotation);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.beginPath();
      ctx.roundRect(-halfW - pad, -halfH - pad, def.widthCm + pad * 2, def.heightCm + pad * 2, 1.1);
      if (selected) {
        ctx.fillStyle = 'rgba(242, 169, 59, 0.07)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 196, 107, 0.95)';
        ctx.lineWidth = 2 / camera.zoom;
        ctx.shadowColor = 'rgba(242, 169, 59, 0.55)';
        ctx.shadowBlur = 12;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(214, 230, 246, 0.3)';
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
    drawItemShape(ctx, def, item.state);
    ctx.restore();

    // 名称标签
    const labelY = p.y + extentY * camera.zoom + 18;
    ctx.save();
    ctx.font = `600 12px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = selected ? '#ffc46b' : hovered ? '#eef4fb' : 'rgba(196, 211, 227, 0.7)';
    ctx.fillText(def.name, p.x, labelY);
    ctx.restore();
  }
}
