/** WebAudio 程序化音效：按交互事件实时合成短音，不加载任何音频文件，也不依赖 DOM 全局对象。 */

export type SfxName = 'add' | 'remove' | 'pour' | 'switch' | 'play' | 'pause' | 'reset';

/** 单个音：振荡器波形、起止频率、相对开始时间、时长与相对主音量的峰值。 */
export interface SfxTone {
  readonly type: OscillatorType;
  readonly freq: number;
  /** 结束频率（指数滑音）；缺省为不滑音。 */
  readonly to?: number;
  /** 相对本次音效开始的延迟（秒）。 */
  readonly start: number;
  /** 持续时间（秒）。 */
  readonly duration: number;
  /** 相对主音量的峰值（0–1）。 */
  readonly peak: number;
}

export interface SfxDefinition {
  readonly tones: readonly SfxTone[];
}

/** 倾倒：一串音高起伏、逐渐减弱的气泡声。 */
function pourTones(): SfxTone[] {
  const freqs = [340, 420, 500, 590, 660, 540, 470];
  return freqs.map((freq, index) => ({
    type: 'sine',
    freq,
    to: Math.round(freq * 1.18),
    start: index * 0.055,
    duration: 0.075,
    peak: Number((0.11 - index * 0.008).toFixed(3)),
  }));
}

/** 各交互事件对应的合成音定义：短促、轻量，不掩盖界面反馈。 */
export const SFX_DEFINITIONS: Readonly<Record<SfxName, SfxDefinition>> = {
  add: {
    tones: [
      { type: 'triangle', freq: 620, to: 784, start: 0, duration: 0.08, peak: 0.15 },
      { type: 'triangle', freq: 932, to: 1175, start: 0.06, duration: 0.1, peak: 0.12 },
    ],
  },
  remove: {
    tones: [{ type: 'sine', freq: 520, to: 294, start: 0, duration: 0.13, peak: 0.16 }],
  },
  pour: { tones: pourTones() },
  switch: {
    tones: [
      { type: 'square', freq: 1500, to: 1100, start: 0, duration: 0.022, peak: 0.05 },
      { type: 'sine', freq: 230, to: 160, start: 0.012, duration: 0.07, peak: 0.15 },
    ],
  },
  play: {
    tones: [{ type: 'sine', freq: 523, to: 784, start: 0, duration: 0.1, peak: 0.14 }],
  },
  pause: {
    tones: [{ type: 'sine', freq: 659, to: 415, start: 0, duration: 0.1, peak: 0.12 }],
  },
  reset: {
    tones: [{ type: 'triangle', freq: 784, to: 523, start: 0, duration: 0.13, peak: 0.12 }],
  },
};

export const SFX_NAMES: readonly SfxName[] = Object.keys(SFX_DEFINITIONS) as SfxName[];

/** 默认主音量（0–1）。 */
export const DEFAULT_SFX_GAIN = 0.7;
/** 同一音效的最小触发间隔（毫秒），避免一次操作叠放多声。 */
export const DEFAULT_SFX_THROTTLE_MS = 70;
/** 包络静默值：指数包络不能到 0，用极小值近似静音。 */
export const SFX_SILENCE = 0.0001;
/** 起音时间上限（秒）。 */
const ATTACK_S = 0.012;
/** 振荡器停止时间比包络结束多留一点余量（秒）。 */
const STOP_PADDING_S = 0.02;

export type SfxContextFactory = () => AudioContext | null;

export interface SfxPlayerOptions {
  /** 创建音频上下文；返回 null 或抛错表示当前环境不支持，此时所有操作静默降级。 */
  createContext: SfxContextFactory;
  /** 初始开关，默认开启。 */
  enabled?: boolean;
  /** 主音量（0–1），默认 `DEFAULT_SFX_GAIN`，越界会被钳制。 */
  gain?: number;
  /** 同一音效的最小触发间隔（毫秒），默认 `DEFAULT_SFX_THROTTLE_MS`。 */
  throttleMs?: number;
  /** 时间源（毫秒），默认 `Date.now`；测试可注入。 */
  now?: () => number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** 按定义把单个音排入音频上下文：振荡器 → 指数包络增益 → 主增益。 */
function scheduleTone(ctx: AudioContext, output: AudioNode, baseTime: number, tone: SfxTone): void {
  const start = baseTime + tone.start;
  const end = start + tone.duration;
  const peak = Math.max(SFX_SILENCE * 2, Math.min(1, tone.peak));
  const attackEnd = start + Math.min(ATTACK_S, tone.duration * 0.3);

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = tone.type;
  osc.frequency.setValueAtTime(tone.freq, start);
  if (tone.to !== undefined) osc.frequency.exponentialRampToValueAtTime(tone.to, end);
  env.gain.setValueAtTime(SFX_SILENCE, start);
  env.gain.exponentialRampToValueAtTime(peak, attackEnd);
  env.gain.exponentialRampToValueAtTime(SFX_SILENCE, end);
  osc.connect(env);
  env.connect(output);
  osc.start(start);
  osc.stop(end + STOP_PADDING_S);
}

function swallow(promise: Promise<void> | void): void {
  if (promise && typeof promise.catch === 'function') promise.catch(() => undefined);
}

/**
 * 音效播放器：在用户手势中解锁音频上下文，按名称播放程序化合成音。
 * 关闭、尚未解锁、节流中或运行环境不支持 WebAudio 时静默跳过，从不向调用方抛错。
 */
export class SfxPlayer {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabledState: boolean;
  private gainState: number;
  private readonly throttleMs: number;
  private readonly now: () => number;
  private readonly lastPlayed = new Map<SfxName, number>();

  constructor(private readonly options: SfxPlayerOptions) {
    this.enabledState = options.enabled ?? true;
    this.gainState = options.gain === undefined ? DEFAULT_SFX_GAIN : clamp01(options.gain);
    this.throttleMs = Math.max(0, options.throttleMs ?? DEFAULT_SFX_THROTTLE_MS);
    this.now = options.now ?? (() => Date.now());
  }

  get enabled(): boolean {
    return this.enabledState;
  }

  get volume(): number {
    return this.gainState;
  }

  /** 设置主音量（0–1，越界钳制）；音频上下文已创建时立即生效，尚未解锁时在下次创建时使用。 */
  setVolume(volume: number): void {
    this.gainState = clamp01(volume);
    if (this.master) {
      try {
        this.master.gain.value = this.gainState;
      } catch {
        // 增益参数不可写时保持原值，不影响后续播放。
      }
    }
  }

  /** 音频上下文是否已创建（不代表已经发出过声音）。 */
  get unlocked(): boolean {
    return this.context !== null;
  }

  setEnabled(enabled: boolean): void {
    this.enabledState = enabled;
    if (!enabled) this.lastPlayed.clear();
  }

  /** 在首次用户手势（点击、触摸、按键）中调用：创建音频上下文并在被挂起时唤醒；关闭音效时不创建。 */
  unlock(): void {
    if (!this.enabledState) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') this.tryResume(ctx);
  }

  /** 播放音效；尚未解锁时不会主动创建上下文（浏览器要求用户手势后才能发声）。 */
  play(name: SfxName): void {
    if (!this.enabledState) return;
    const now = this.now();
    const last = this.lastPlayed.get(name);
    if (last !== undefined && now - last < this.throttleMs) return;
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    this.lastPlayed.set(name, now);
    if (ctx.state === 'suspended') this.tryResume(ctx);
    const base = ctx.currentTime + 0.001;
    for (const tone of SFX_DEFINITIONS[name].tones) {
      try {
        scheduleTone(ctx, master, base, tone);
      } catch {
        // 单个音调度失败不影响其余音与后续播放。
      }
    }
  }

  dispose(): void {
    const ctx = this.context;
    this.context = null;
    this.master = null;
    this.lastPlayed.clear();
    if (!ctx) return;
    try {
      swallow(ctx.close());
    } catch {
      // 上下文已关闭或环境不支持时忽略。
    }
  }

  private tryResume(ctx: AudioContext): void {
    try {
      swallow(ctx.resume());
    } catch {
      // 无法唤醒时保持静默。
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    let ctx: AudioContext | null = null;
    try {
      ctx = this.options.createContext();
    } catch {
      ctx = null;
    }
    if (!ctx) return null;
    try {
      const master = ctx.createGain();
      master.gain.value = this.gainState;
      master.connect(ctx.destination);
      this.context = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }
}
