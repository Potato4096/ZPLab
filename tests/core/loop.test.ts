import { FixedStepLoop } from '../../src/core/loop';

describe('FixedStepLoop', () => {
  it('累计到固定步长才执行逻辑更新', () => {
    const update = vi.fn();
    const render = vi.fn();
    const loop = new FixedStepLoop({ fixedDt: 0.1, maxFrameDt: 0.3, update, render });

    expect(loop.tick(0.05)).toBe(0);
    expect(update).not.toHaveBeenCalled();
    expect(render).toHaveBeenLastCalledWith(0.5, 0.05);

    expect(loop.tick(0.05)).toBe(1);
    expect(update).toHaveBeenCalledWith(0.1);

    expect(loop.tick(0.25)).toBe(2);
    expect(update).toHaveBeenCalledTimes(3);
    // 0.25 用掉 0.2，剩约 0.05，插值系数约 0.5
    const [alpha, frameDt] = render.mock.calls.at(-1) ?? [];
    expect(alpha).toBeCloseTo(0.5, 6);
    expect(frameDt).toBe(0.25);
  });

  it('单帧时长被上限截断', () => {
    const update = vi.fn();
    const loop = new FixedStepLoop({ fixedDt: 0.1, maxFrameDt: 0.25, maxSubSteps: 16, update });
    expect(loop.tick(5)).toBe(2);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('达到子步上限时丢弃积压时间并保证插值系数不超过 1', () => {
    const update = vi.fn();
    const render = vi.fn();
    const loop = new FixedStepLoop({ fixedDt: 0.01, maxFrameDt: 1, maxSubSteps: 3, update, render });
    expect(loop.tick(1)).toBe(3);
    const alpha = render.mock.calls[0]?.[0] ?? 0;
    expect(alpha).toBeLessThanOrEqual(1);
    expect(loop.tick(0.001)).toBe(0);
  });

  it('忽略非正数时长', () => {
    const update = vi.fn();
    const render = vi.fn();
    const loop = new FixedStepLoop({ fixedDt: 0.1, update, render });
    expect(loop.tick(0)).toBe(0);
    expect(loop.tick(-1)).toBe(0);
    expect(loop.tick(Number.NaN)).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });

  it('通过注入的调度器启动与停止', () => {
    const callbacks: FrameRequestCallback[] = [];
    const update = vi.fn();
    const loop = new FixedStepLoop({
      fixedDt: 0.1,
      update,
      raf: (cb) => {
        callbacks.push(cb);
        return callbacks.length;
      },
      caf: vi.fn(),
    });

    loop.start();
    expect(loop.isRunning).toBe(true);
    callbacks.shift()?.(1000);
    callbacks.shift()?.(1100);
    expect(update).toHaveBeenCalledTimes(1);
    loop.stop();
    expect(loop.isRunning).toBe(false);
    callbacks.shift()?.(1200);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('非法固定步长抛出错误', () => {
    expect(() => new FixedStepLoop({ fixedDt: 0, update: () => {} })).toThrow();
  });
});
