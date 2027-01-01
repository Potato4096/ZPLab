import { describe, expect, it } from 'vitest';

import { Scene } from '../../src/core/scene';
import { Camera } from '../../src/render/camera';
import { SceneRenderer } from '../../src/render/renderer';
import type { PourControl } from '../../src/interaction/pour-badge';
import type { TerminalRef, WireDraft } from '../../src/electricity/types';

/** 测试环境没有真实 Canvas 上下文，注入只含 getContext 的桩即可覆盖状态判定逻辑。 */
function makeRenderer(): SceneRenderer {
  const canvas = {
    getContext: () => ({}),
    clientWidth: 0,
    clientHeight: 0,
  } as unknown as HTMLCanvasElement;
  return new SceneRenderer(canvas, new Scene(), new Camera());
}

const control = (amountMl: number | null): PourControl => ({
  sourceId: 'a',
  targetId: 'b',
  maxMl: 40,
  amountMl,
  direction: 1,
  tiltRad: 0.2,
  pullPx: 20,
});

const terminal: TerminalRef = { itemId: 'a', terminal: 'left' as TerminalRef['terminal'] };

describe('SceneRenderer 画质档位', () => {
  it('默认 high 且开启特效，切到 low 关闭特效并可切回', () => {
    const renderer = makeRenderer();
    expect(renderer.currentQuality).toBe('high');
    expect(renderer.effectsEnabled).toBe(true);
    renderer.setQuality('low');
    expect(renderer.currentQuality).toBe('low');
    expect(renderer.effectsEnabled).toBe(false);
    renderer.setQuality('medium');
    expect(renderer.effectsEnabled).toBe(true);
  });
});

describe('SceneRenderer.hasDynamicContent', () => {
  it('默认没有任何动态内容', () => {
    const renderer = makeRenderer();
    expect(renderer.hasDynamicContent(performance.now())).toBe(false);
  });

  it('倾倒液流动效期间视为动态', () => {
    const renderer = makeRenderer();
    renderer.addPourEffect({ x: 0, y: 0 }, { x: 4, y: 4 }, '#3aa0ff');
    expect(renderer.hasDynamicContent(performance.now())).toBe(true);
  });

  it('吸附缓动偏移与接线预览期间视为动态', () => {
    const renderer = makeRenderer();
    renderer.snapOffset = { itemId: 'a', dx: 1, dy: 0 };
    expect(renderer.hasDynamicContent(performance.now())).toBe(true);
    renderer.snapOffset = null;
    expect(renderer.hasDynamicContent(performance.now())).toBe(false);

    const draft: WireDraft = { from: terminal, trail: [], pointer: { x: 2, y: 3 }, target: null };
    renderer.wireDraft = draft;
    expect(renderer.hasDynamicContent(performance.now())).toBe(true);
    renderer.wireDraft = null;
  });

  it('倾倒图标仅在拖动选量（amountMl 非空）时视为动态', () => {
    const renderer = makeRenderer();
    renderer.pourControl = control(null);
    expect(renderer.hasDynamicContent(performance.now())).toBe(false);
    renderer.pourControl = control(12);
    expect(renderer.hasDynamicContent(performance.now())).toBe(true);
  });
});
