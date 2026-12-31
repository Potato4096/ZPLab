import {
  DEFAULT_SFX_GAIN,
  DEFAULT_SFX_THROTTLE_MS,
  SFX_DEFINITIONS,
  SFX_NAMES,
  SFX_SILENCE,
  SfxPlayer,
} from '../../src/audio/sfx';
import {
  DEFAULT_SOUND_ENABLED,
  DEFAULT_SOUND_VOLUME,
  parseSoundEnabled,
  parseSoundVolume,
  volumeToPercent,
} from '../../src/audio/sfx-settings';

class FakeAudioParam {
  value = 0;
  readonly events: { method: string; value: number; time: number }[] = [];

  setValueAtTime(value: number, time: number): void {
    this.events.push({ method: 'set', value, time });
  }

  exponentialRampToValueAtTime(value: number, time: number): void {
    this.events.push({ method: 'ramp', value, time });
  }

  linearRampToValueAtTime(value: number, time: number): void {
    this.events.push({ method: 'linear', value, time });
  }
}

class FakeGainNode {
  readonly gain = new FakeAudioParam();
  readonly outputs: unknown[] = [];

  connect(destination: unknown): unknown {
    this.outputs.push(destination);
    return destination;
  }
}

class FakeOscillatorNode {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeAudioParam();
  readonly outputs: unknown[] = [];
  startTime: number | null = null;
  stopTime: number | null = null;

  connect(destination: unknown): unknown {
    this.outputs.push(destination);
    return destination;
  }

  start(time: number): void {
    this.startTime = time;
  }

  stop(time: number): void {
    this.stopTime = time;
  }
}

class FakeAudioContext {
  currentTime = 1;
  state: AudioContextState = 'suspended';
  readonly destination = { name: 'destination' };
  readonly gains: FakeGainNode[] = [];
  readonly oscillators: FakeOscillatorNode[] = [];
  resumeCalls = 0;
  closeCalls = 0;
  resumeThrows = false;
  failCreateGain = false;

  createGain(): FakeGainNode {
    if (this.failCreateGain) throw new Error('createGain failed');
    const gain = new FakeGainNode();
    this.gains.push(gain);
    return gain;
  }

  createOscillator(): FakeOscillatorNode {
    const osc = new FakeOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumeThrows) throw new Error('resume failed');
    this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}

function asContext(fake: FakeAudioContext): AudioContext {
  return fake as unknown as AudioContext;
}

interface SetupOptions {
  enabled?: boolean;
  gain?: number;
  throttleMs?: number;
  now?: () => number;
}

function setup(options: SetupOptions = {}): { fake: FakeAudioContext; player: SfxPlayer; created: () => number } {
  const fake = new FakeAudioContext();
  let created = 0;
  const player = new SfxPlayer({
    createContext: () => {
      created += 1;
      return asContext(fake);
    },
    ...options,
  });
  return { fake, player, created: () => created };
}

/** 把一次 play 之后的振荡器按音效定义的音顺序取出。 */
function oscillatorFrequencies(fake: FakeAudioContext): number[] {
  return fake.oscillators.map((osc) => osc.frequency.events[0]?.value ?? Number.NaN);
}

describe('SfxPlayer', () => {
  it('关闭音效时不创建音频上下文，也不播放任何音', () => {
    const { fake, player, created } = setup({ enabled: false });
    player.unlock();
    player.play('add');
    expect(player.enabled).toBe(false);
    expect(player.unlocked).toBe(false);
    expect(created()).toBe(0);
    expect(fake.gains).toHaveLength(0);
    expect(fake.oscillators).toHaveLength(0);
  });

  it('解锁时创建主增益并唤醒被挂起的上下文，重复解锁不会重复创建', () => {
    const { fake, player, created } = setup();
    player.unlock();
    expect(created()).toBe(1);
    expect(player.unlocked).toBe(true);
    expect(fake.gains).toHaveLength(1);
    const master = fake.gains[0];
    expect(master?.gain.value).toBe(DEFAULT_SFX_GAIN);
    expect(master?.outputs).toEqual([fake.destination]);
    expect(fake.resumeCalls).toBe(1);
    expect(fake.state).toBe('running');

    player.unlock();
    expect(created()).toBe(1);
    expect(fake.gains).toHaveLength(1);
    expect(fake.resumeCalls).toBe(1);
  });

  it('主音量会被钳制在 0–1 之间', () => {
    const loud = setup({ gain: 3 });
    loud.player.unlock();
    expect(loud.fake.gains[0]?.gain.value).toBe(1);
    const quiet = setup({ gain: -1 });
    quiet.player.unlock();
    expect(quiet.fake.gains[0]?.gain.value).toBe(0);
  });

  it('setVolume 实时更新主增益并钳制越界值，未解锁时在创建上下文时生效', () => {
    const { fake, player } = setup();
    expect(player.volume).toBe(DEFAULT_SFX_GAIN);
    // 尚未解锁时只记录音量，不创建上下文
    player.setVolume(0.3);
    expect(player.volume).toBe(0.3);
    expect(fake.gains).toHaveLength(0);

    player.unlock();
    const master = fake.gains[0];
    expect(master?.gain.value).toBe(0.3);

    player.setVolume(0.85);
    expect(player.volume).toBe(0.85);
    expect(master?.gain.value).toBe(0.85);

    player.setVolume(2);
    expect(player.volume).toBe(1);
    expect(master?.gain.value).toBe(1);
    player.setVolume(-0.5);
    expect(player.volume).toBe(0);
    expect(master?.gain.value).toBe(0);
    // 非数字回落到 0，不抛出
    expect(() => player.setVolume(Number.NaN)).not.toThrow();
    expect(player.volume).toBe(0);
    expect(master?.gain.value).toBe(0);
  });

  it('尚未经过用户手势解锁时 play 静默跳过，不会主动创建上下文', () => {
    const { fake, player, created } = setup();
    player.play('add');
    expect(created()).toBe(0);
    expect(fake.oscillators).toHaveLength(0);

    player.unlock();
    player.play('add');
    expect(fake.oscillators.length).toBe(SFX_DEFINITIONS.add.tones.length);
  });

  it('add 音效按定义合成振荡器、滑音与指数包络，并接入主增益', () => {
    const { fake, player } = setup();
    player.unlock();
    player.play('add');

    const tones = SFX_DEFINITIONS.add.tones;
    expect(fake.oscillators).toHaveLength(tones.length);
    const base = 1 + 0.001;
    const master = fake.gains[0];
    expect(master).toBeDefined();
    // 主增益之外，每个音各有一个包络增益
    expect(fake.gains).toHaveLength(1 + tones.length);

    tones.forEach((tone, index) => {
      const osc = fake.oscillators[index];
      const env = fake.gains[1 + index];
      expect(osc).toBeDefined();
      expect(env).toBeDefined();
      if (!osc || !env) return;
      expect(osc.type).toBe(tone.type);
      const start = base + tone.start;
      const end = start + tone.duration;
      expect(osc.frequency.events[0]).toEqual({ method: 'set', value: tone.freq, time: start });
      expect(osc.frequency.events[1]?.method).toBe('ramp');
      expect(osc.frequency.events[1]?.value).toBe(tone.to);
      expect(osc.frequency.events[1]?.time).toBeCloseTo(end, 9);
      expect(osc.startTime).toBeCloseTo(start, 9);
      expect(osc.stopTime).toBeCloseTo(end + 0.02, 9);
      expect(osc.outputs).toEqual([env]);
      expect(env.outputs).toEqual([master]);

      expect(env.gain.events).toHaveLength(3);
      expect(env.gain.events[0]).toEqual({ method: 'set', value: SFX_SILENCE, time: start });
      expect(env.gain.events[1]?.method).toBe('ramp');
      expect(env.gain.events[1]?.value).toBeCloseTo(tone.peak, 9);
      expect(env.gain.events[1]?.time).toBeGreaterThan(start);
      expect(env.gain.events[1]?.time).toBeLessThan(end);
      expect(env.gain.events[2]?.method).toBe('ramp');
      expect(env.gain.events[2]?.value).toBe(SFX_SILENCE);
      expect(env.gain.events[2]?.time).toBeCloseTo(end, 9);
    });
  });

  it('pour 音效是一串起始时间递增、音高起伏的气泡声', () => {
    const { fake, player } = setup();
    player.unlock();
    player.play('pour');

    const tones = SFX_DEFINITIONS.pour.tones;
    expect(tones.length).toBeGreaterThanOrEqual(5);
    expect(fake.oscillators).toHaveLength(tones.length);
    const starts = fake.oscillators.map((osc) => osc.startTime ?? Number.NaN);
    for (let i = 1; i < starts.length; i += 1) {
      expect(starts[i] ?? 0).toBeGreaterThan(starts[i - 1] ?? 0);
    }
    const freqs = oscillatorFrequencies(fake);
    expect(new Set(freqs).size).toBeGreaterThan(1);
  });

  it('所有音效定义都合法，并且每个音效都能合成出对应数量的音', () => {
    expect(SFX_NAMES.length).toBeGreaterThanOrEqual(5);
    for (const name of SFX_NAMES) {
      const def = SFX_DEFINITIONS[name];
      expect(def.tones.length).toBeGreaterThan(0);
      for (const tone of def.tones) {
        expect(Number.isFinite(tone.freq) && tone.freq > 0).toBe(true);
        if (tone.to !== undefined) expect(Number.isFinite(tone.to) && tone.to > 0).toBe(true);
        expect(tone.start).toBeGreaterThanOrEqual(0);
        expect(tone.duration).toBeGreaterThan(0);
        expect(tone.peak).toBeGreaterThan(0);
        expect(tone.peak).toBeLessThanOrEqual(1);
      }
    }

    const { fake, player } = setup({ throttleMs: 0 });
    player.unlock();
    player.play('add');
    let expected = 0;
    for (const name of SFX_NAMES) {
      fake.oscillators.length = 0;
      player.play(name);
      expected = SFX_DEFINITIONS[name].tones.length;
      expect(fake.oscillators, name).toHaveLength(expected);
    }
  });

  it('同一音效在节流窗口内只触发一次，不同音效互不影响，窗口过后恢复', () => {
    let now = 1000;
    const { fake, player } = setup({ throttleMs: DEFAULT_SFX_THROTTLE_MS, now: () => now });
    player.unlock();
    const addCount = SFX_DEFINITIONS.add.tones.length;
    const removeCount = SFX_DEFINITIONS.remove.tones.length;

    player.play('add');
    expect(fake.oscillators).toHaveLength(addCount);
    now += DEFAULT_SFX_THROTTLE_MS - 1;
    player.play('add');
    expect(fake.oscillators).toHaveLength(addCount);

    player.play('remove');
    expect(fake.oscillators).toHaveLength(addCount + removeCount);

    now += 1;
    player.play('add');
    expect(fake.oscillators).toHaveLength(addCount * 2 + removeCount);
  });

  it('关闭后再开启会清空节流记录，重新开启后可以立即发声', () => {
    let now = 500;
    const { fake, player } = setup({ now: () => now });
    player.unlock();
    const addCount = SFX_DEFINITIONS.add.tones.length;

    player.play('add');
    expect(fake.oscillators).toHaveLength(addCount);

    player.setEnabled(false);
    player.play('add');
    expect(fake.oscillators).toHaveLength(addCount);

    player.setEnabled(true);
    player.play('add');
    expect(fake.oscillators).toHaveLength(addCount * 2);
  });

  it('运行环境不支持或创建失败时静默降级，不向调用方抛错', () => {
    const unsupported = new SfxPlayer({ createContext: () => null });
    expect(() => unsupported.unlock()).not.toThrow();
    expect(() => unsupported.play('pour')).not.toThrow();
    expect(unsupported.unlocked).toBe(false);

    const throwing = new SfxPlayer({
      createContext: () => {
        throw new Error('no audio');
      },
    });
    expect(() => throwing.unlock()).not.toThrow();
    expect(() => throwing.play('switch')).not.toThrow();
    expect(throwing.unlocked).toBe(false);

    const fake = new FakeAudioContext();
    fake.resumeThrows = true;
    const resumeFail = new SfxPlayer({ createContext: () => asContext(fake) });
    expect(() => resumeFail.unlock()).not.toThrow();
    expect(resumeFail.unlocked).toBe(true);
    expect(() => resumeFail.play('play')).not.toThrow();
    expect(fake.oscillators).toHaveLength(SFX_DEFINITIONS.play.tones.length);

    const broken = new FakeAudioContext();
    broken.failCreateGain = true;
    const gainFail = new SfxPlayer({ createContext: () => asContext(broken) });
    expect(() => gainFail.unlock()).not.toThrow();
    expect(gainFail.unlocked).toBe(false);
    expect(() => gainFail.play('reset')).not.toThrow();
    expect(broken.oscillators).toHaveLength(0);
  });

  it('dispose 关闭音频上下文，之后不再发声', () => {
    const { fake, player } = setup();
    player.unlock();
    player.dispose();
    expect(fake.closeCalls).toBe(1);
    expect(player.unlocked).toBe(false);
    player.play('add');
    expect(fake.oscillators).toHaveLength(0);
    // 重复释放安全
    expect(() => player.dispose()).not.toThrow();
    expect(fake.closeCalls).toBe(1);
  });

  it('播放时若上下文重新变为挂起状态会尝试唤醒', () => {
    const { fake, player } = setup();
    player.unlock();
    expect(fake.resumeCalls).toBe(1);
    fake.state = 'suspended';
    player.play('switch');
    expect(fake.resumeCalls).toBe(2);
  });
});

describe('parseSoundEnabled', () => {
  it('默认开启', () => {
    expect(DEFAULT_SOUND_ENABLED).toBe(true);
    expect(parseSoundEnabled(undefined)).toBe(true);
    expect(parseSoundEnabled(null)).toBe(true);
    expect(parseSoundEnabled({})).toBe(true);
    expect(parseSoundEnabled({ schemaVersion: 1, theme: 'light' })).toBe(true);
  });

  it('读取布尔开关，忽略非法类型', () => {
    expect(parseSoundEnabled({ sound: false })).toBe(false);
    expect(parseSoundEnabled({ schemaVersion: 1, theme: 'dark', sound: false })).toBe(false);
    expect(parseSoundEnabled({ sound: true })).toBe(true);
    expect(parseSoundEnabled({ sound: 'off' })).toBe(true);
    expect(parseSoundEnabled({ sound: 0 })).toBe(true);
    expect(parseSoundEnabled('light')).toBe(true);
  });
});

describe('parseSoundVolume 与 volumeToPercent', () => {
  it('默认音量为 0.7，缺失或非法值回落默认', () => {
    expect(DEFAULT_SOUND_VOLUME).toBe(DEFAULT_SFX_GAIN);
    expect(parseSoundVolume(undefined)).toBe(0.7);
    expect(parseSoundVolume(null)).toBe(0.7);
    expect(parseSoundVolume({})).toBe(0.7);
    expect(parseSoundVolume({ schemaVersion: 1, theme: 'light', sound: false })).toBe(0.7);
    expect(parseSoundVolume({ volume: '0.5' })).toBe(0.7);
    expect(parseSoundVolume({ volume: Number.NaN })).toBe(0.7);
    expect(parseSoundVolume({ volume: Number.POSITIVE_INFINITY })).toBe(0.7);
  });

  it('读取 0–1 之间的音量，0 表示静音，越界钳制', () => {
    expect(parseSoundVolume({ schemaVersion: 1, volume: 0 })).toBe(0);
    expect(parseSoundVolume({ volume: 0.35 })).toBe(0.35);
    expect(parseSoundVolume({ volume: 1 })).toBe(1);
    expect(parseSoundVolume({ volume: 2.5 })).toBe(1);
    expect(parseSoundVolume({ volume: -1 })).toBe(0);
  });

  it('百分比换算四舍五入并在 0–100 内钳制', () => {
    expect(volumeToPercent(0)).toBe(0);
    expect(volumeToPercent(0.7)).toBe(70);
    expect(volumeToPercent(0.304)).toBe(30);
    expect(volumeToPercent(0.305)).toBe(31);
    expect(volumeToPercent(3)).toBe(100);
    expect(volumeToPercent(-1)).toBe(0);
    expect(volumeToPercent(Number.NaN)).toBe(70);
  });
});
