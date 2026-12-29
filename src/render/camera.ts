/** 2D 相机：世界坐标（cm）与屏幕坐标（CSS px）互转，支持以指针为中心缩放。 */

import { clamp } from '../core/math';
import { BENCH, type Bounds } from '../data/bench';

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export const DEFAULT_PX_PER_CM = 10;
export const MIN_PX_PER_CM = 2.5;
export const MAX_PX_PER_CM = 48;

export class Camera {
  /** 屏幕中心对应的世界坐标（cm）。 */
  centerX = 0;
  centerY = 0;
  /** 缩放：每厘米对应多少 CSS 像素。 */
  zoom = DEFAULT_PX_PER_CM;

  worldToScreen(wx: number, wy: number, viewport: ViewportSize): ScreenPoint {
    return {
      x: (wx - this.centerX) * this.zoom + viewport.width / 2,
      y: (wy - this.centerY) * this.zoom + viewport.height / 2,
    };
  }

  screenToWorld(sx: number, sy: number, viewport: ViewportSize): { x: number; y: number } {
    return {
      x: (sx - viewport.width / 2) / this.zoom + this.centerX,
      y: (sy - viewport.height / 2) / this.zoom + this.centerY,
    };
  }

  /** 以屏幕上的锚点为中心缩放，锚点下的世界坐标保持不动。 */
  zoomAt(factor: number, sx: number, sy: number, viewport: ViewportSize): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const before = this.screenToWorld(sx, sy, viewport);
    this.zoom = clamp(this.zoom * factor, MIN_PX_PER_CM, MAX_PX_PER_CM);
    this.centerX = before.x - (sx - viewport.width / 2) / this.zoom;
    this.centerY = before.y - (sy - viewport.height / 2) / this.zoom;
  }

  /** 设置绝对缩放，以屏幕锚点为中心。 */
  setZoom(zoom: number, sx: number, sy: number, viewport: ViewportSize): void {
    if (!Number.isFinite(zoom) || zoom <= 0 || this.zoom <= 0) return;
    this.zoomAt(zoom / this.zoom, sx, sy, viewport);
  }

  /** 按屏幕像素平移视图（内容跟随指针移动）。 */
  panBy(dxPx: number, dyPx: number): void {
    this.centerX -= dxPx / this.zoom;
    this.centerY -= dyPx / this.zoom;
  }

  /** 让给定的世界区域完整显示在视口中。 */
  fit(bounds: Bounds, viewport: ViewportSize, paddingPx = 40): void {
    const width = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const height = Math.max(bounds.maxY - bounds.minY, 1e-6);
    const availableW = Math.max(viewport.width - paddingPx * 2, 60);
    const availableH = Math.max(viewport.height - paddingPx * 2, 60);
    this.zoom = clamp(Math.min(availableW / width, availableH / height), MIN_PX_PER_CM, MAX_PX_PER_CM);
    this.centerX = (bounds.minX + bounds.maxX) / 2;
    this.centerY = (bounds.minY + bounds.maxY) / 2;
  }
}

/** 让整个实验台适应视口；底部物品栏会遮挡少量画面，因此把视野略微上移。 */
export function fitBenchView(camera: Camera, viewport: ViewportSize): void {
  camera.fit(BENCH, viewport, 36);
  camera.centerY += 22 / camera.zoom;
}
