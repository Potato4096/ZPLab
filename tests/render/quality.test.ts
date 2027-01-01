import { describe, expect, it } from 'vitest';

import {
  effectiveDpr,
  nextLowerQuality,
  PerformanceMonitor,
  pickInitialQuality,
  QUALITY_PARAMS,
  type RenderQuality,
} from '../../src/render/quality';

describe('pickInitialQuality', () => {
  it('低端信号（内存 ≤ 2GB 或 ≤ 4 核）直接选 low', () => {
    expect(pickInitialQuality({ coarsePointer: true, deviceMemory: 2 })).toBe('low');
    expect(pickInitialQuality({ coarsePointer: false, hardwareConcurrency: 4 })).toBe('low');
    expect(pickInitialQuality({ coarsePointer: true, hardwareConcurrency: 2 })).toBe('low');
  });

  it('触屏设备默认 medium，桌面设备 high', () => {
    expect(pickInitialQuality({ coarsePointer: true, hardwareConcurrency: 8 })).toBe('medium');
    expect(pickInitialQuality({ coarsePointer: false, hardwareConcurrency: 8 })).toBe('high');
    expect(pickInitialQuality({ coarsePointer: false })).toBe('high');
    expect(pickInitialQuality({ coarsePointer: true })).toBe('medium');
  });

  it('缺失的信号不参与判定', () => {
    expect(pickInitialQuality({ coarsePointer: false, deviceMemory: undefined, hardwareConcurrency: undefined })).toBe(
      'high',
    );
    expect(pickInitialQuality({ coarsePointer: false, deviceMemory: 8 })).toBe('high');
  });
});

describe('画质阶梯', () => {
  it('三档参数从高到低递减：像素比上限递减，low 关闭特效', () => {
    const order: RenderQuality[] = ['high', 'medium', 'low'];
    expect(QUALITY_PARAMS.high.effects).toBe(true);
    expect(QUALITY_PARAMS.medium.effects).toBe(true);
    expect(QUALITY_PARAMS.low.effects).toBe(false);
    for (let i = 1; i < order.length; i += 1) {
      expect(QUALITY_PARAMS[order[i] as RenderQuality].maxDpr).toBeLessThan(
        QUALITY_PARAMS[order[i - 1] as RenderQuality].maxDpr,
      );
    }
  });

  it('nextLowerQuality 单向降档，low 已是最低', () => {
    expect(nextLowerQuality('high')).toBe('medium');
    expect(nextLowerQuality('medium')).toBe('low');
    expect(nextLowerQuality('low')).toBeNull();
  });
});

describe('effectiveDpr', () => {
  it('按档位限制渲染缓冲像素比', () => {
    expect(effectiveDpr(3, 'high')).toBe(2);
    expect(effectiveDpr(3, 'medium')).toBe(1.75);
    expect(effectiveDpr(3, 'low')).toBeCloseTo(1.35);
    expect(effectiveDpr(1, 'low')).toBe(1);
  });

  it('低于上限时保持设备像素比，且不低于 1', () => {
    expect(effectiveDpr(1.5, 'high')).toBe(1.5);
    expect(effectiveDpr(0.75, 'low')).toBe(1);
  });
});

describe('PerformanceMonitor', () => {
  it('60fps 稳定帧率不建议降级', () => {
    let time = 0;
    const monitor = new PerformanceMonitor({ now: () => time });
    // 3 秒内每帧 16.7ms
    for (let i = 0; i < 190; i += 1) {
      monitor.recordFrame(1 / 60);
      time += 1000 / 60;
    }
    expect(monitor.averageFps).not.toBeNull();
    expect(monitor.averageFps as number).toBeGreaterThan(55);
    expect(monitor.shouldDegrade()).toBe(false);
  });

  it('持续低帧率触发一次降级建议，reset 之前不再重复触发', () => {
    let time = 0;
    const monitor = new PerformanceMonitor({
      now: () => time,
      windowMs: 3000,
      minDurationMs: 2000,
    });
    // 2.5 秒内每帧 40ms（25fps）
    for (let i = 0; i < 63; i += 1) {
      monitor.recordFrame(0.04);
      time += 40;
    }
    expect(monitor.averageFps).not.toBeNull();
    expect(monitor.shouldDegrade()).toBe(true);
    expect(monitor.shouldDegrade()).toBe(false);
    monitor.recordFrame(0.04);
    expect(monitor.shouldDegrade()).toBe(false);
  });

  it('reset 清空窗口并允许下一轮判定', () => {
    let time = 0;
    const monitor = new PerformanceMonitor({ now: () => time });
    for (let i = 0; i < 63; i += 1) {
      monitor.recordFrame(0.04);
      time += 40;
    }
    expect(monitor.shouldDegrade()).toBe(true);
    monitor.reset();
    expect(monitor.averageFps).toBeNull();
    expect(monitor.shouldDegrade()).toBe(false);
    for (let i = 0; i < 63; i += 1) {
      monitor.recordFrame(0.04);
      time += 40;
    }
    expect(monitor.shouldDegrade()).toBe(true);
  });

  it('样本覆盖时长不足时不判定，避免短暂卡顿误判', () => {
    let time = 0;
    const monitor = new PerformanceMonitor({ now: () => time, minDurationMs: 2000 });
    // 只有 1 秒的低帧率样本
    for (let i = 0; i < 25; i += 1) {
      monitor.recordFrame(0.04);
      time += 40;
    }
    expect(monitor.averageFps).toBeNull();
    expect(monitor.shouldDegrade()).toBe(false);
  });

  it('超过 0.5s 的异常帧（如切后台）丢弃不统计', () => {
    let time = 0;
    const monitor = new PerformanceMonitor({ now: () => time });
    for (let i = 0; i < 63; i += 1) {
      monitor.recordFrame(0.04);
      time += 40;
    }
    monitor.recordFrame(5); // 切后台回来的一帧
    monitor.recordFrame(0.04);
    time += 40;
    // 窗口仍按正常帧计算，平均帧率仍低于目标
    expect(monitor.averageFps as number).toBeLessThan(45);
  });

  it('非有限与非正帧耗时不进入样本', () => {
    let time = 0;
    const monitor = new PerformanceMonitor({ now: () => time });
    monitor.recordFrame(Number.NaN);
    monitor.recordFrame(0);
    monitor.recordFrame(-0.01);
    expect(monitor.averageFps).toBeNull();
    monitor.recordFrame(1 / 60);
    time += 16;
    monitor.recordFrame(1 / 60);
    expect(monitor.averageFps).toBeNull(); // 覆盖时长不足
  });
});
