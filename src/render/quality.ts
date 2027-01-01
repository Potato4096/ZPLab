/**
 * 渲染画质分级与帧率监测。
 *
 * - 按设备能力把渲染分三档：high（桌面）/ medium（触屏默认）/ low（低端或降级）。
 * - `PerformanceMonitor` 用滚动窗口统计实际渲染帧率，持续低于目标时建议降一档；
 *   只统计真实发生的渲染帧，空闲不渲染时不产生样本，也不会误判。
 */

export type RenderQuality = 'high' | 'medium' | 'low';

export interface QualityParams {
  /** 渲染缓冲的最大设备像素比（实际取 min(设备 dpr, maxDpr)）。 */
  maxDpr: number;
  /** 是否绘制 shadowBlur / 光晕类高开销特效。 */
  effects: boolean;
}

/** 各档位渲染参数：从高到低逐步减小缓冲、关闭辉光特效。 */
export const QUALITY_PARAMS: Readonly<Record<RenderQuality, QualityParams>> = {
  high: { maxDpr: 2, effects: true },
  medium: { maxDpr: 1.75, effects: true },
  low: { maxDpr: 1.35, effects: false },
};

/** 初始档位判定可用的设备信号（均可能缺失）。 */
export interface DeviceSignals {
  /** 触屏 / 触控笔等粗指针（`matchMedia('(pointer: coarse)')`）。 */
  coarsePointer: boolean;
  /** `navigator.hardwareConcurrency`，逻辑核心数。 */
  hardwareConcurrency?: number;
  /** `navigator.deviceMemory`（Chromium，GB），缺失时忽略。 */
  deviceMemory?: number;
}

/**
 * 选择初始画质档位：
 * 低端信号（≤2GB 内存或 ≤4 核）直接 low；触屏设备默认 medium；其余 high。
 */
export function pickInitialQuality(signals: DeviceSignals): RenderQuality {
  if (signals.deviceMemory !== undefined && signals.deviceMemory <= 2) return 'low';
  if (signals.hardwareConcurrency !== undefined && signals.hardwareConcurrency <= 4) return 'low';
  if (signals.coarsePointer) return 'medium';
  return 'high';
}

/** 降一档；已到 low 时返回 null。降级阶梯单向，本会话内不回升，避免帧率在阈值附近来回抖动。 */
export function nextLowerQuality(quality: RenderQuality): RenderQuality | null {
  if (quality === 'high') return 'medium';
  if (quality === 'medium') return 'low';
  return null;
}

/** 实际渲染缓冲像素比：限制在 [1, 该档位 maxDpr]。 */
export function effectiveDpr(deviceDpr: number, quality: RenderQuality): number {
  const capped = Math.min(deviceDpr, QUALITY_PARAMS[quality].maxDpr);
  return Math.max(1, capped);
}

export interface PerformanceMonitorOptions {
  /** 目标帧率，滚动窗口平均低于它时建议降级，默认 45。 */
  targetFps?: number;
  /** 滚动窗口长度（毫秒），默认 3000。 */
  windowMs?: number;
  /** 窗口内样本至少覆盖的时长（毫秒），避免短暂卡顿误判，默认 2000。 */
  minDurationMs?: number;
  /** 时钟注入（测试用）。 */
  now?: () => number;
}

/**
 * 帧率监测：记录最近一段窗口内的渲染帧耗时，平均帧率持续低于目标时建议降级一次。
 * 由调用方在应用降级后调用 `reset()` 进入新一轮观察。
 */
export class PerformanceMonitor {
  readonly targetFps: number;
  readonly windowMs: number;
  readonly minDurationMs: number;

  private readonly now: () => number;
  /** 窗口内的帧时间戳（毫秒）。 */
  private readonly frames: number[] = [];
  private fired = false;

  constructor(options: PerformanceMonitorOptions = {}) {
    this.targetFps = options.targetFps ?? 45;
    this.windowMs = options.windowMs ?? 3000;
    this.minDurationMs = options.minDurationMs ?? 2000;
    this.now = options.now ?? (() => performance.now());
  }

  /** 记录一次真实渲染的帧耗时（秒）。超过 0.5 s 的样本（如切后台回来）丢弃不统计。 */
  recordFrame(frameDt: number): void {
    if (!Number.isFinite(frameDt) || frameDt <= 0 || frameDt > 0.5) return;
    const at = this.now();
    this.frames.push(at);
    const earliest = at - this.windowMs;
    while (this.frames.length > 0 && (this.frames[0] ?? at) < earliest) this.frames.shift();
  }

  /** 窗口内的平均帧率；样本不足（覆盖时长小于 minDurationMs）时返回 null。 */
  get averageFps(): number | null {
    if (this.frames.length < 2) return null;
    const span = (this.frames[this.frames.length - 1] ?? 0) - (this.frames[0] ?? 0);
    if (span < this.minDurationMs) return null;
    return ((this.frames.length - 1) / span) * 1000;
  }

  /**
   * 是否应当降级一档。只在平均帧率首次跌破目标时返回一次 true，
   * 之后一直返回 false，直到调用 `reset()`。
   */
  shouldDegrade(): boolean {
    if (this.fired) return false;
    const fps = this.averageFps;
    if (fps === null || fps >= this.targetFps) return false;
    this.fired = true;
    return true;
  }

  /** 清空窗口并允许下一次降级判定（应用降级后调用）。 */
  reset(): void {
    this.frames.length = 0;
    this.fired = false;
  }
}
