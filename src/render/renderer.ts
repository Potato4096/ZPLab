/** Canvas 2D 场景渲染器：绘制背景、实验台、物品与选中反馈。 */

import type { Vec2 } from '../core/math';
import type { ContainerState, Item, ItemState, Scene } from '../core/scene';
import type { Theme } from '../core/theme';
import { formatMl } from '../chem/container';
import { cloneContainerState, pourLiquid } from '../chem/pour';
import type { ReactionOutcome } from '../chem/reaction';
import { ITEM_DEFS, type ItemDef } from '../data/items';
import { formatMeterReading } from '../electricity/format';
import type { TerminalRef, WireDraft } from '../electricity/types';
import { getWirePath } from '../electricity/wire';
import { getPourBadgeLayout, type PourControl } from '../interaction/pour-badge';
import {
  getPourBadgeAnchorWorld,
  getPourMouthLocal,
  getPourMouthWorld,
  getPourOpeningWorld,
  localPointToWorld,
} from '../interaction/pour-geometry';
import { Camera, type ViewportSize } from './camera';
import { getScenePalette, type ScenePalette } from './palette';
import { effectiveDpr, type RenderQuality } from './quality';
import { getShapeArt } from './shape-assets';
import { drawItemShape, type ShapeEffect } from './shapes';

const FONT_STACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

/** 场景叠加层：在物品绘制之后、界面控件之前调用，用于绘制力/速度箭头等世界相关标注。 */
export type SceneOverlay = (ctx: CanvasRenderingContext2D, renderer: SceneRenderer) => void;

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
  /** 选中容器靠近可倾倒目标时的倾倒控件；amountMl 非空表示正在拖动选量。 */
  pourControl: PourControl | null = null;
  /** 指针悬停在倾倒图标上。 */
  hoveredPourBadge = false;
  /** 松手吸附缓动的瞬时绘制偏移（世界坐标 cm）：逻辑位置已在吸附位，绘制时叠加该偏移使其从松手处滑过来。 */
  snapOffset: { itemId: string; dx: number; dy: number } | null = null;
  /** 玻璃棒搅拌动画的瞬时绘制偏移（世界坐标 cm）：棒绕容器内画小圈。 */
  stirOffset: { itemId: string; dx: number; dy: number } | null = null;
  /** 指针悬停的元件接线柱（鼠标未按下时）。 */
  hoveredTerminal: TerminalRef | null = null;
  /** 拖拽接线或导线端头时命中的有效目标接线柱。 */
  connectTarget: TerminalRef | null = null;
  /** 从接线柱起拖新导线时的预览线；为 null 表示未在接线。 */
  wireDraft: WireDraft | null = null;

  private readonly ctx: CanvasRenderingContext2D | null;
  private cssWidth = 0;
  private cssHeight = 0;
  private dpr = 1;
  private readonly pourEffects: PourEffect[] = [];
  /** 倾倒混合后短时播放的气泡动效（按容器物品 id 记录）。 */
  private readonly reactionEffects: Array<{ itemId: string; start: number; duration: number; intensity: number }> = [];
  private readonly overlays: SceneOverlay[] = [];
  private pourPreview: { control: PourControl; source: ContainerState; target: ContainerState } | null = null;
  private theme: Theme = 'dark';
  private quality: RenderQuality = 'high';
  private frameCount = 0;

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

  /** 设置画质档位：限制渲染缓冲像素比并决定是否绘制高开销辉光特效。 */
  setQuality(quality: RenderQuality): void {
    this.quality = quality;
  }

  get currentQuality(): RenderQuality {
    return this.quality;
  }

  /** 是否绘制 shadowBlur / 光晕类高开销特效（低档位关闭）。 */
  get effectsEnabled(): boolean {
    return this.quality !== 'low';
  }

  /** 已执行的渲染帧数（性能观测与端到端测试用）。 */
  get renderCount(): number {
    return this.frameCount;
  }

  /**
   * 是否存在需要逐帧重绘的动态内容（倾倒液流 / 反应气泡动效、吸附缓动偏移、
   * 搅拌动画、点燃的酒精灯火焰、接线预览、正在拖动倾倒图标选量）。
   * 空闲场景返回 false，调用方可跳过重绘。
   */
  hasDynamicContent(_now: number): boolean {
    if (this.pourEffects.length > 0 || this.reactionEffects.length > 0) return true;
    if (this.snapOffset !== null || this.stirOffset !== null || this.wireDraft !== null) return true;
    if (this.pourControl !== null && this.pourControl.amountMl !== null) return true;
    if (this.scene.listItems().some((item) => item.state.kind === 'plain' && item.state.lit === true)) return true;
    return false;
  }

  get palette(): ScenePalette {
    return getScenePalette(this.theme);
  }

  /** 注册持续绘制的叠加层，返回注销函数。 */
  addOverlay(overlay: SceneOverlay): () => void {
    this.overlays.push(overlay);
    return () => {
      const index = this.overlays.indexOf(overlay);
      if (index >= 0) this.overlays.splice(index, 1);
    };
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

  /** 混合后若生成气体，在目标容器内播放一段上升气泡动效。 */
  addReactionEffect(itemId: string, outcome: ReactionOutcome): void {
    let gasMoles = 0;
    for (const value of Object.values(outcome.gasProducedMoles)) gasMoles += value;
    if (!(gasMoles > 1e-5)) return;
    const intensity = Math.min(1, Math.max(0.35, Math.sqrt(gasMoles / 0.02)));
    this.reactionEffects.push({
      itemId,
      start: performance.now(),
      duration: 2200 + 2000 * intensity,
      intensity,
    });
    if (this.reactionEffects.length > 8) this.reactionEffects.shift();
  }

  /** 取某容器当前应绘制的气泡动效进度；动画结束或不存在时返回 undefined。 */
  private reactionEffectFor(itemId: string, now: number): ShapeEffect | undefined {
    for (let index = this.reactionEffects.length - 1; index >= 0; index -= 1) {
      const effect = this.reactionEffects[index];
      if (!effect) continue;
      const progress = (now - effect.start) / effect.duration;
      if (progress >= 1) {
        this.reactionEffects.splice(index, 1);
        continue;
      }
      if (effect.itemId === itemId && progress >= 0) {
        return { bubbleProgress: progress, bubbleIntensity: effect.intensity };
      }
    }
    return undefined;
  }

  private syncSize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const dpr = effectiveDpr(window.devicePixelRatio || 1, this.quality);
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
    this.frameCount += 1;
    this.syncSize();
    const ctx = this.ctx;
    const w = this.cssWidth;
    const h = this.cssHeight;
    if (!ctx || w === 0 || h === 0) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    this.drawBench(ctx);

    const now = performance.now();
    for (const item of this.scene.listItems()) {
      this.drawItem(ctx, item, now);
    }

    for (const overlay of this.overlays) overlay(ctx, this);

    this.drawPourArrow(ctx);
    this.drawPourControl(ctx);
    this.drawPourEffects(ctx, now);
  }

  /** 无限台面：铺满视口的渐变底色与按当前视野动态生成的网格。 */
  private drawBench(ctx: CanvasRenderingContext2D): void {
    const { camera, viewport } = this;
    const palette = this.palette;
    const w = viewport.width;
    const h = viewport.height;

    // 台面色：随屏幕纵向渐变，随视野无限延伸
    const surface = ctx.createLinearGradient(0, 0, 0, h);
    surface.addColorStop(0, palette.benchSurface[0]);
    surface.addColorStop(0.55, palette.benchSurface[1]);
    surface.addColorStop(1, palette.benchSurface[2]);
    ctx.fillStyle = surface;
    ctx.fillRect(0, 0, w, h);

    // 当前视野覆盖的世界范围（略放宽，保证平移时网格不会出现缝隙）
    const halfW = w / 2 / camera.zoom;
    const halfH = h / 2 / camera.zoom;
    const left = camera.centerX - halfW;
    const right = camera.centerX + halfW;
    const top = camera.centerY - halfH;
    const bottom = camera.centerY + halfH;

    // 网格间距自适应：网格线在屏幕上过密时逐级放大间隔
    let step = 5;
    while (step * camera.zoom < 9) step *= 2;
    const majorStep = step * 2;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.centerX, -camera.centerY);

    ctx.lineWidth = 1 / camera.zoom;
    for (let x = Math.ceil(left / step) * step; x <= right; x += step) {
      const major = Math.abs(Math.round(x / majorStep) * majorStep - x) < 1e-6;
      ctx.strokeStyle = major ? palette.gridMajor : palette.gridMinor;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    for (let y = Math.ceil(top / step) * step; y <= bottom; y += step) {
      const major = Math.abs(Math.round(y / majorStep) * majorStep - y) < 1e-6;
      ctx.strokeStyle = major ? palette.gridMajor : palette.gridMinor;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawItem(ctx: CanvasRenderingContext2D, item: Item, now: number): void {
    const def = this.defs[item.defId];
    if (!def) return;
    const { camera, viewport } = this;
    if (def.circuit?.kind === 'wire') {
      this.drawWireItem(ctx, item, def);
      return;
    }
    const snap = this.snapOffset && this.snapOffset.itemId === item.id ? this.snapOffset : null;
    const stir = this.stirOffset && this.stirOffset.itemId === item.id ? this.stirOffset : null;
    const p = camera.worldToScreen(
      item.x + (snap?.dx ?? 0) + (stir?.dx ?? 0),
      item.y + (snap?.dy ?? 0) + (stir?.dy ?? 0),
      viewport,
    );
    const dragging = this.draggingId === item.id;
    const control = this.pourControl;
    const pourTarget = control?.targetId === item.id;
    const palette = this.palette;
    // 拖动倾倒图标时，源容器绕口部朝目标一侧实时倾斜
    const tiltRad = control && control.sourceId === item.id && control.amountMl !== null ? control.tiltRad : 0;
    const rotation = item.rotation + tiltRad;
    const tiltActive = Math.abs(tiltRad) > 1e-6;
    const mouthLocal = getPourMouthLocal(def);
    const pivotWorld = localPointToWorld(item, mouthLocal);
    if (snap) {
      pivotWorld.x += snap.dx;
      pivotWorld.y += snap.dy;
    }
    const halfW = def.widthCm / 2;
    const halfH = def.heightCm / 2;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const extentY = Math.abs(sin) * halfW + Math.abs(cos) * halfH;
    const extentX = Math.abs(cos) * halfW + Math.abs(sin) * halfH;

    // 接触阴影：倾斜时跟随绕口旋转后的容器中心
    let bodyCenter = p;
    if (tiltActive) {
      const dx = -mouthLocal.x;
      const dy = -mouthLocal.y;
      bodyCenter = camera.worldToScreen(
        pivotWorld.x + dx * cos - dy * sin,
        pivotWorld.y + dx * sin + dy * cos,
        viewport,
      );
    }
    const shadowX = bodyCenter.x;
    const shadowY = bodyCenter.y + (extentY * 0.86 + 0.35) * camera.zoom;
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

    // 点亮灯泡与发光二极管的外发光（画在本体下方，避免遮住玻璃、灯丝与透镜；低档位关闭）
    const circuitState = item.state.kind === 'circuit' ? item.state.circuit : null;
    const effects = this.effectsEnabled;
    if (effects && def.circuit?.kind === 'bulb' && circuitState && (circuitState.brightness ?? 0) > 0.002) {
      this.drawBulbHalo(ctx, item, circuitState.brightness ?? 0);
    } else if (effects && def.circuit?.kind === 'led' && circuitState && (circuitState.brightness ?? 0) > 0.002) {
      this.drawLedHalo(ctx, item, circuitState.brightness ?? 0);
    }

    // 倾倒目标外框（选中与悬停不再绘制外框）
    if (pourTarget) {
      const pad = 0.8;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(item.rotation);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.beginPath();
      ctx.roundRect(-halfW - pad, -halfH - pad, def.widthCm + pad * 2, def.heightCm + pad * 2, 1.1);
      ctx.fillStyle = palette.pourFill;
      ctx.fill();
      ctx.strokeStyle = palette.pourFrame;
      ctx.lineWidth = 2.4 / camera.zoom;
      ctx.setLineDash([7 / camera.zoom, 5 / camera.zoom]);
      if (this.effectsEnabled) {
        ctx.shadowColor = palette.pourGlow;
        ctx.shadowBlur = 16;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 物品本体（拖动倾倒图标时，源与目标的液量按当前选定体积实时预览）
    const preview = this.getPourPreview();
    let state: ItemState = item.state;
    if (preview && control) {
      if (item.id === control.sourceId) state = { kind: 'container', container: preview.source };
      else if (item.id === control.targetId) state = { kind: 'container', container: preview.target };
    }
    const lift = dragging ? 1.025 : 1;
    ctx.save();
    if (tiltActive) {
      // 旋转轴放在容器口（瓶口或烧杯豁口），倾斜时口部位置保持不动
      const pivot = camera.worldToScreen(pivotWorld.x, pivotWorld.y, viewport);
      ctx.translate(pivot.x, pivot.y);
      ctx.rotate(rotation);
      ctx.scale(camera.zoom * lift, camera.zoom * lift);
      ctx.translate(-mouthLocal.x, -mouthLocal.y);
    } else {
      ctx.translate(p.x, p.y);
      ctx.rotate(rotation);
      ctx.scale(camera.zoom * lift, camera.zoom * lift);
    }
    const effect = state.kind === 'container' ? this.reactionEffectFor(item.id, now) : undefined;
    drawItemShape(ctx, def, state, this.theme, rotation, effect);
    ctx.restore();

    if ((def.circuit?.kind === 'ammeter' || def.circuit?.kind === 'voltmeter') && circuitState) {
      this.drawMeterReadout(ctx, p, def, circuitState.reading ?? 0, circuitState.overRange === true);
    }
  }

  /** 导线：沿两端点与中间弯折点构成的平滑轨迹绘制绝缘皮、高光、接触阴影与两端接线夹。 */
  private drawWireItem(ctx: CanvasRenderingContext2D, item: Item, def: ItemDef): void {
    const { camera, viewport, palette } = this;
    const path = getWirePath(this.scene, this.defs, item, def);
    if (path.samples.length < 2) return;
    const points = path.samples.map((point) => camera.worldToScreen(point.x, point.y, viewport));
    const first = points[0];
    if (!first) return;

    const trace = (offsetY: number): void => {
      ctx.beginPath();
      ctx.moveTo(first.x, first.y + offsetY);
      for (let i = 1; i < points.length; i += 1) {
        const point = points[i];
        if (point) ctx.lineTo(point.x, point.y + offsetY);
      }
    };

    // 接触阴影：沿导线下方偏移的柔和暗线
    ctx.save();
    ctx.strokeStyle = palette.shadowMid;
    ctx.lineWidth = Math.max(3, 0.42 * camera.zoom);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    trace(0.32 * camera.zoom);
    ctx.stroke();
    ctx.restore();

    // 导线绝缘层与上缘高光
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.circuitRed;
    ctx.lineWidth = Math.max(1.8, 0.42 * camera.zoom);
    trace(0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = Math.max(0.8, 0.09 * camera.zoom);
    trace(-0.11 * camera.zoom);
    ctx.stroke();
    ctx.restore();

    // 两端接线夹：独立 SVG 素材，沿端点处的路径切线摆放
    const art = getShapeArt('wire-clip', this.theme);
    if (!art) return;
    const drawClip = (tip: Vec2, neighbor: Vec2): void => {
      const angle = Math.atan2(tip.y - neighbor.y, tip.x - neighbor.x);
      ctx.save();
      ctx.translate(tip.x, tip.y);
      ctx.rotate(angle);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.drawImage(art.base, -0.5, -0.5, 1.5, 1.0);
      ctx.drawImage(art.overlay, -0.5, -0.5, 1.5, 1.0);
      ctx.restore();
    };
    const second = points[1];
    const last = points[points.length - 1];
    const previous = points[points.length - 2];
    if (second) drawClip(first, second);
    if (last && previous) drawClip(last, previous);
  }

  /** 小灯泡外发光：随亮度增强的径向光晕。 */
  private drawBulbHalo(ctx: CanvasRenderingContext2D, item: Item, brightness: number): void {
    const level = Math.min(1, Math.max(0, brightness));
    const { camera, viewport, palette } = this;
    const localY = -1.2;
    const cos = Math.cos(item.rotation);
    const sin = Math.sin(item.rotation);
    const center = camera.worldToScreen(item.x - localY * sin, item.y + localY * cos, viewport);
    const radius = (2.7 + 2.4 * level) * camera.zoom;
    ctx.save();
    ctx.globalAlpha = 0.15 + 0.7 * level;
    const glow = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
    glow.addColorStop(0, palette.lampGlowCore);
    glow.addColorStop(0.38, palette.lampGlow);
    glow.addColorStop(1, 'rgba(255, 190, 80, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 发光二极管外发光：透镜中心 (0, -0.42) 处随亮度增强的红色光晕。 */
  private drawLedHalo(ctx: CanvasRenderingContext2D, item: Item, brightness: number): void {
    const level = Math.min(1, Math.max(0, brightness));
    const { camera, viewport, palette } = this;
    const localY = -0.42;
    const cos = Math.cos(item.rotation);
    const sin = Math.sin(item.rotation);
    const center = camera.worldToScreen(item.x - localY * sin, item.y + localY * cos, viewport);
    const radius = (2.1 + 1.9 * level) * camera.zoom;
    ctx.save();
    ctx.globalAlpha = 0.16 + 0.66 * level;
    const glow = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
    glow.addColorStop(0, palette.ledGlowCore);
    glow.addColorStop(0.4, palette.ledGlow);
    glow.addColorStop(1, 'rgba(255, 70, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 电表下方的读数标签（屏幕像素尺寸，缩放时保持可读）。 */
  private drawMeterReadout(
    ctx: CanvasRenderingContext2D,
    center: { x: number; y: number },
    def: ItemDef,
    reading: number,
    overRange: boolean,
  ): void {
    const kind = def.circuit?.kind;
    if (kind !== 'ammeter' && kind !== 'voltmeter') return;
    const text = formatMeterReading(kind, reading, overRange);
    const palette = this.palette;
    const vp = this.viewport;
    ctx.save();
    ctx.font = `600 11px ${FONT_STACK}`;
    const textWidth = ctx.measureText(text).width;
    const pillWidth = Math.max(48, textWidth + 16);
    const pillHeight = 21;
    const offsetY = (def.heightCm / 2 + 0.85) * this.camera.zoom;
    const cx = Math.min(vp.width - pillWidth / 2 - 6, Math.max(pillWidth / 2 + 6, center.x));
    const cy = Math.min(vp.height - 14, Math.max(14, center.y + offsetY));
    ctx.beginPath();
    ctx.roundRect(cx - pillWidth / 2, cy - pillHeight / 2, pillWidth, pillHeight, 10.5);
    ctx.fillStyle = palette.pourBadgeLabelBg;
    ctx.fill();
    ctx.strokeStyle = overRange ? palette.circuitRed : palette.pourBadgeLabelBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = overRange ? palette.circuitRed : palette.pourBadgeLabelText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  /** 倾倒预览结果：按当前选定的倒出量克隆出源与目标容器的新状态，不修改场景。 */
  private getPourPreview(): { source: ContainerState; target: ContainerState } | null {
    const control = this.pourControl;
    if (!control || control.amountMl === null || control.amountMl <= 0.05) return null;
    if (this.pourPreview?.control === control) return this.pourPreview;
    const source = this.scene.getItem(control.sourceId);
    const target = this.scene.getItem(control.targetId);
    if (!source || !target || source.state.kind !== 'container' || target.state.kind !== 'container') {
      return null;
    }
    const sourceAfter = cloneContainerState(source.state.container);
    const targetAfter = cloneContainerState(target.state.container);
    // 试剂瓶是无限取用的源：拖动预览时瓶内液面也保持不降
    pourLiquid(sourceAfter, targetAfter, control.amountMl, {
      keepSource: Boolean(this.defs[source.defId]?.reagent),
    });
    this.pourPreview = { control, source: sourceAfter, target: targetAfter };
    return this.pourPreview;
  }

  /** 拖动图标选量时，从源容器口部指向目标容器的虚线箭头。 */
  private drawPourArrow(ctx: CanvasRenderingContext2D): void {
    const control = this.pourControl;
    if (!control || control.amountMl === null) return;
    const source = this.scene.getItem(control.sourceId);
    const target = this.scene.getItem(control.targetId);
    if (!source || !target) return;
    const sourceDef = this.defs[source.defId];
    const targetDef = this.defs[target.defId];
    if (!sourceDef || !targetDef) return;

    // 从源容器口部（旋转轴）指向目标容器接收口
    const fromWorld = getPourMouthWorld(source, sourceDef);
    const toWorld = getPourOpeningWorld(target, targetDef);
    const from = this.camera.worldToScreen(fromWorld.x, fromWorld.y, this.viewport);
    const to = this.camera.worldToScreen(toWorld.x, toWorld.y, this.viewport);
    const bend = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 42 };

    ctx.save();
    ctx.strokeStyle = this.palette.arrow;
    ctx.fillStyle = this.palette.arrow;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(bend.x, bend.y, to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 箭头
    const angle = Math.atan2(to.y - bend.y, to.x - bend.x);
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

  /** 选中容器右侧的倾倒图标：待操作时显示水滴，向上拖动时显示进度环与倒出量。 */
  private drawPourControl(ctx: CanvasRenderingContext2D): void {
    const control = this.pourControl;
    if (!control) return;
    const source = this.scene.getItem(control.sourceId);
    if (!source) return;
    const sourceDef = this.defs[source.defId];
    if (!sourceDef) return;
    const palette = this.palette;
    // 图标位于容器右侧中点外侧，随向上拖动而升高，但不拖出画布
    const anchorWorld = getPourBadgeAnchorWorld(source, sourceDef);
    const side = this.camera.worldToScreen(anchorWorld.x, anchorWorld.y, this.viewport);
    const layout = getPourBadgeLayout(side, control.pullPx);
    const dragging = control.amountMl !== null;
    const amount = control.amountMl ?? 0;
    const fraction = control.maxMl > 0 ? Math.min(1, Math.max(0, amount / control.maxMl)) : 0;
    const active = dragging || this.hoveredPourBadge;
    const radius = layout.radius;
    layout.x = Math.min(this.cssWidth - radius - 6, Math.max(radius + 6, layout.x));
    layout.y = Math.min(this.cssHeight - radius - 6, Math.max(radius + 6, layout.y));

    // 进度环（仅拖动时显示）
    if (dragging) {
      const ringRadius = radius + 6;
      ctx.save();
      ctx.translate(layout.x, layout.y);
      ctx.lineCap = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = palette.pourBadgeRingTrack;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      if (fraction > 0.002) {
        ctx.strokeStyle = palette.pourBadgeRingFill;
        if (this.effectsEnabled) {
          ctx.shadowColor = palette.pourBadgeHalo;
          ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, -Math.PI / 2, -Math.PI / 2 + fraction * Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 圆形图标
    ctx.save();
    ctx.translate(layout.x, layout.y);
    ctx.scale(active ? 1.07 : 1, active ? 1.07 : 1);
    if (this.effectsEnabled) {
      ctx.shadowColor = palette.pourBadgeHalo;
      ctx.shadowBlur = active ? 20 : 12;
      ctx.shadowOffsetY = 3;
    }
    const badgeGradient = ctx.createLinearGradient(0, -radius, 0, radius);
    badgeGradient.addColorStop(0, palette.pourBadgeFillLight);
    badgeGradient.addColorStop(1, palette.pourBadgeFill);
    ctx.fillStyle = badgeGradient;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = palette.pourBadgeRingFill;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 1.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 水滴图标
    ctx.save();
    ctx.scale(1.16, 1.16);
    ctx.beginPath();
    ctx.moveTo(0, -6.7);
    ctx.bezierCurveTo(1.6, -3.5, 4.5, -1.1, 4.5, 1.7);
    ctx.bezierCurveTo(4.5, 4.3, 2.5, 6.1, 0, 6.1);
    ctx.bezierCurveTo(-2.5, 6.1, -4.5, 4.3, -4.5, 1.7);
    ctx.bezierCurveTo(-4.5, -1.1, -1.6, -3.5, 0, -6.7);
    ctx.closePath();
    ctx.fillStyle = palette.pourBadgeGlyph;
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // 倒出量读数
    if (dragging) {
      const label = `${formatMl(amount)} / ${formatMl(control.maxMl)} mL`;
      ctx.save();
      ctx.font = `600 12px ${FONT_STACK}`;
      const textWidth = ctx.measureText(label).width;
      const pillWidth = Math.max(74, textWidth + 24);
      const pillHeight = 25;
      const above = layout.y - radius - 36;
      const centerY = Math.min(
        this.cssHeight - 18,
        Math.max(18, above < 16 ? layout.y + radius + 36 : above),
      );
      const centerX = Math.max(pillWidth / 2 + 6, Math.min(this.cssWidth - pillWidth / 2 - 6, layout.x));
      ctx.beginPath();
      ctx.roundRect(centerX - pillWidth / 2, centerY - pillHeight / 2, pillWidth, pillHeight, 12.5);
      ctx.fillStyle = palette.pourBadgeLabelBg;
      ctx.fill();
      ctx.strokeStyle = palette.pourBadgeLabelBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = palette.pourBadgeLabelText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, centerX, centerY + 0.5);
      ctx.restore();
    }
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
