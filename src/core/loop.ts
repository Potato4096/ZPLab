/** 固定时间步循环：逻辑按固定步长推进，渲染每帧一次并携带插值系数。 */

export interface LoopOptions {
  /** 逻辑固定步长（秒），默认 1/60。 */
  fixedDt?: number;
  /** 单帧最大计入时间（秒），防止切后台回来后一次补太多步，默认 0.1。 */
  maxFrameDt?: number;
  /** 单帧最多执行的逻辑步数，默认 8。 */
  maxSubSteps?: number;
  update: (dt: number) => void;
  render?: (alpha: number, frameDt: number) => void;
  /** 以下调度器与时钟可在测试中注入。 */
  now?: () => number;
  raf?: (callback: FrameRequestCallback) => number;
  caf?: (handle: number) => void;
}

export class FixedStepLoop {
  readonly fixedDt: number;
  readonly maxFrameDt: number;
  readonly maxSubSteps: number;

  private readonly update: (dt: number) => void;
  private readonly render?: (alpha: number, frameDt: number) => void;
  private readonly now: () => number;
  private readonly raf: (callback: FrameRequestCallback) => number;
  private readonly caf: (handle: number) => void;

  private accumulator = 0;
  private lastTime: number | null = null;
  private handle: number | null = null;
  private running = false;

  constructor(options: LoopOptions) {
    this.fixedDt = options.fixedDt ?? 1 / 60;
    this.maxFrameDt = options.maxFrameDt ?? 0.1;
    this.maxSubSteps = options.maxSubSteps ?? 8;
    this.update = options.update;
    this.render = options.render;
    this.now = options.now ?? (() => performance.now());
    this.raf =
      options.raf ??
      ((callback) => {
        if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
        return setTimeout(() => callback(this.now()), 16) as unknown as number;
      });
    this.caf =
      options.caf ??
      ((handle) => {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
        else clearTimeout(handle);
      });
    if (this.fixedDt <= 0) throw new Error('fixedDt 必须大于 0');
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = null;
    const frame = (time: number) => {
      if (!this.running) return;
      const last = this.lastTime ?? time;
      this.lastTime = time;
      this.tick((time - last) / 1000);
      if (this.running) this.handle = this.raf(frame);
    };
    this.handle = this.raf(frame);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.handle !== null) this.caf(this.handle);
    this.handle = null;
    this.lastTime = null;
  }

  /** 推进一帧：累加时间、执行逻辑步、渲染一次，返回本帧执行的逻辑步数。 */
  tick(frameDt: number): number {
    if (!Number.isFinite(frameDt) || frameDt <= 0) {
      this.render?.(this.accumulator / this.fixedDt, 0);
      return 0;
    }
    const clamped = Math.min(frameDt, this.maxFrameDt);
    this.accumulator += clamped;

    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
      this.update(this.fixedDt);
      this.accumulator -= this.fixedDt;
      steps += 1;
    }
    // 步数达到上限说明设备卡顿，丢弃积压时间，避免螺旋式掉帧。
    if (steps === this.maxSubSteps) this.accumulator = 0;

    this.render?.(this.accumulator / this.fixedDt, clamped);
    return steps;
  }

  /** 清空累加时间，用于暂停后恢复。 */
  resetAccumulator(): void {
    this.accumulator = 0;
    this.lastTime = null;
  }
}
