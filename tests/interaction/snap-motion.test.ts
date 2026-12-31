import { easeOutCubic, snapMoveDurationSeconds, snapMoveOffset, SNAP_MOVE_BASE_SECONDS, SNAP_MOVE_MAX_SECONDS } from '../../src/interaction/snap-motion';

describe('松手吸附的平滑移动', () => {
  it('位移越长持续时间越长，并限制在最短与最长之间', () => {
    const same = snapMoveDurationSeconds({ x: 0, y: 0 }, { x: 0, y: 0 });
    expect(same).toBeCloseTo(SNAP_MOVE_BASE_SECONDS, 6);
    const short = snapMoveDurationSeconds({ x: 0, y: 0 }, { x: 2, y: 0 });
    const long = snapMoveDurationSeconds({ x: 0, y: 0 }, { x: 6, y: 0 });
    expect(long).toBeGreaterThan(short);
    expect(snapMoveDurationSeconds({ x: 0, y: 0 }, { x: 500, y: 0 })).toBeCloseTo(SNAP_MOVE_MAX_SECONDS, 6);
  });

  it('缓出曲线从 0 到 1 单调递增，前段移动更快，末尾减速', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.2)).toBeLessThan(easeOutCubic(0.6));
  });

  it('偏移从松手位置线性起算，结束时回到吸附位 (0, 0)', () => {
    const from = { x: 8.5, y: 1 };
    const to = { x: 6.8, y: -0.5 };
    const start = snapMoveOffset(from, to, 0, 0.25);
    expect(start.dx).toBeCloseTo(1.7, 6);
    expect(start.dy).toBeCloseTo(1.5, 6);
    expect(start.done).toBe(false);

    const mid = snapMoveOffset(from, to, 0.125, 0.25);
    expect(mid.dx).toBeGreaterThan(0);
    expect(mid.dx).toBeLessThan(1.7);
    expect(mid.done).toBe(false);

    const end = snapMoveOffset(from, to, 0.25, 0.25);
    expect(end.dx).toBeCloseTo(0, 6);
    expect(end.dy).toBeCloseTo(0, 6);
    expect(end.done).toBe(true);

    // 超出时长后仍停在吸附位
    const past = snapMoveOffset(from, to, 1, 0.25);
    expect(past.dx).toBe(0);
    expect(past.dy).toBe(0);
    expect(past.done).toBe(true);
  });
});
