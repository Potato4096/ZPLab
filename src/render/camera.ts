/** 2D 相机：世界坐标（cm）与屏幕坐标（CSS px）互转，支持以指针为中心缩放。 */

import { clamp } from '../core/math';
import { INITIAL_VIEW, type Bounds } from '../data/bench';

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/** 相机视图快照：用于存档保存与恢复实验台视野。 */
export interface CameraView {
  centerX: number;
  centerY: number;
  zoom: number;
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

  /** 导出当前视图快照。 */
  snapshot(): CameraView {
    return { centerX: this.centerX, centerY: this.centerY, zoom: this.zoom };
  }

  /** 恢复视图快照；非法数值被忽略，缩放会钳制在允许范围内。 */
  restore(view: CameraView): void {
    if (!Number.isFinite(view.centerX) || !Number.isFinite(view.centerY) || !Number.isFinite(view.zoom) || view.zoom <= 0) {
      return;
    }
    this.centerX = view.centerX;
    this.centerY = view.centerY;
    this.zoom = clamp(view.zoom, MIN_PX_PER_CM, MAX_PX_PER_CM);
  }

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
    this.zoom = fitZoom(bounds, viewport, paddingPx);
    this.centerX = (bounds.minX + bounds.maxX) / 2;
    this.centerY = (bounds.minY + bounds.maxY) / 2;
  }
}

/** 某个世界区域在给定视口与留白下的适配缩放；视口过小时仍保证最小可视区。 */
function fitZoom(bounds: Bounds, viewport: ViewportSize, paddingPx: number): number {
  const width = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const height = Math.max(bounds.maxY - bounds.minY, 1e-6);
  const availableW = Math.max(viewport.width - paddingPx * 2, 60);
  const availableH = Math.max(viewport.height - paddingPx * 2, 60);
  return clamp(Math.min(availableW / width, availableH / height), MIN_PX_PER_CM, MAX_PX_PER_CM);
}

/** 初始视野（实验台）在当前视口下的适配缩放。 */
export function benchFitZoom(viewport: ViewportSize): number {
  return fitZoom(INITIAL_VIEW, viewport, 36);
}

/**
 * 屏幕方向或比例变化（如手机旋转、窗口跨越正方形）后重算缩放：
 * 画面中心保持不变，并保留「相对默认适配视野」的缩放倍数，
 * 使旋转后实验内容仍按新视口以合适比例居中显示，而不会沿用旧方向的缩放导致被裁切或过小。
 */
export function adaptCameraForViewport(camera: Camera, previous: ViewportSize, next: ViewportSize): boolean {
  const valid = (size: ViewportSize): boolean =>
    Number.isFinite(size.width) && Number.isFinite(size.height) && size.width > 0 && size.height > 0;
  if (!valid(previous) || !valid(next)) return false;
  const before = benchFitZoom(previous);
  const after = benchFitZoom(next);
  camera.zoom = clamp(camera.zoom * (after / before), MIN_PX_PER_CM, MAX_PX_PER_CM);
  return true;
}

/** 让初始视野框适应视口并居中（实验台本身无边界，此后可自由平移）。 */
export function fitBenchView(camera: Camera, viewport: ViewportSize): void {
  camera.fit(INITIAL_VIEW, viewport, 36);
}
