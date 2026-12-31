import {
  LONG_PRESS_MS,
  LONG_PRESS_TOLERANCE_PX,
  LongPressTracker,
  MOUSE_DRAG_THRESHOLD_PX,
  PALM_CONTACT_MIN_PX,
  PEN_DRAG_THRESHOLD_PX,
  TOUCH_DRAG_THRESHOLD_PX,
  dragThresholdFor,
  isPalmContact,
} from '../../src/interaction/touch-gesture';

describe('触屏手势辅助', () => {
  it('拖动阈值按指针类型区分，触屏大于鼠标与触控笔', () => {
    expect(dragThresholdFor('touch')).toBe(TOUCH_DRAG_THRESHOLD_PX);
    expect(dragThresholdFor('pen')).toBe(PEN_DRAG_THRESHOLD_PX);
    expect(dragThresholdFor('mouse')).toBe(MOUSE_DRAG_THRESHOLD_PX);
    expect(dragThresholdFor('unknown')).toBe(MOUSE_DRAG_THRESHOLD_PX);
    expect(TOUCH_DRAG_THRESHOLD_PX).toBeGreaterThan(MOUSE_DRAG_THRESHOLD_PX);
    expect(PEN_DRAG_THRESHOLD_PX).toBeGreaterThan(MOUSE_DRAG_THRESHOLD_PX);
    expect(PEN_DRAG_THRESHOLD_PX).toBeLessThan(TOUCH_DRAG_THRESHOLD_PX);
  });

  it('识别手掌等大面积触屏误触，正常手指、拿不到面积与鼠标不误判', () => {
    expect(isPalmContact({ pointerType: 'touch', width: 64, height: 52 })).toBe(true);
    expect(isPalmContact({ pointerType: 'touch', width: 24, height: 24 })).toBe(false);
    // 恰好达到阈值即视为手掌
    expect(isPalmContact({ pointerType: 'touch', width: PALM_CONTACT_MIN_PX, height: 20 })).toBe(true);
    expect(isPalmContact({ pointerType: 'touch', width: PALM_CONTACT_MIN_PX - 1, height: 20 })).toBe(false);
    // 部分浏览器不提供接触面积（0 或 1），按普通手指处理
    expect(isPalmContact({ pointerType: 'touch', width: 0, height: 0 })).toBe(false);
    expect(isPalmContact({ pointerType: 'touch', width: 1, height: 1 })).toBe(false);
    expect(isPalmContact({ pointerType: 'touch', width: Number.NaN, height: 10 })).toBe(false);
    // 非触屏指针不按面积判定
    expect(isPalmContact({ pointerType: 'mouse', width: 120, height: 120 })).toBe(false);
    expect(isPalmContact({ pointerType: 'pen', width: 80, height: 80 })).toBe(false);
  });

  it('长按到达时长才触发，且只触发一次', () => {
    const tracker = new LongPressTracker();
    tracker.start(7, 100, 200, 1000);
    expect(tracker.isPending()).toBe(true);
    expect(tracker.isPending(7)).toBe(true);
    expect(tracker.isPending(8)).toBe(false);
    expect(tracker.poll(1000 + LONG_PRESS_MS - 1)).toBe(false);
    expect(tracker.poll(1000 + LONG_PRESS_MS)).toBe(true);
    // 触发后不再等待，也不会二次触发
    expect(tracker.isPending()).toBe(false);
    expect(tracker.poll(1000 + LONG_PRESS_MS + 500)).toBe(false);
  });

  it('长按期间位移在容差内保持等待，超出容差即取消', () => {
    const tracker = new LongPressTracker();
    tracker.start(1, 100, 100, 0);
    expect(tracker.move(1, 100 + LONG_PRESS_TOLERANCE_PX, 100)).toBe(true);
    expect(tracker.isPending(1)).toBe(true);
    // 仅略微超过容差就取消
    expect(tracker.move(1, 100, 100 + LONG_PRESS_TOLERANCE_PX + 0.5)).toBe(false);
    expect(tracker.isPending()).toBe(false);
    // 取消后到达时长也不会触发
    expect(tracker.poll(LONG_PRESS_MS * 2)).toBe(false);
  });

  it('其他指针的移动不影响当前长按等待', () => {
    const tracker = new LongPressTracker();
    tracker.start(1, 50, 50, 0);
    expect(tracker.move(2, 300, 300)).toBe(false);
    expect(tracker.isPending(1)).toBe(true);
    expect(tracker.poll(LONG_PRESS_MS)).toBe(true);
  });

  it('cancel 可按指针取消或无条件取消，未开始与重复取消安全', () => {
    const tracker = new LongPressTracker();
    expect(tracker.poll(1000)).toBe(false);
    tracker.cancel();
    tracker.start(1, 10, 10, 0);
    tracker.cancel(2);
    expect(tracker.isPending(1)).toBe(true);
    tracker.cancel(1);
    expect(tracker.isPending()).toBe(false);
    expect(tracker.poll(LONG_PRESS_MS)).toBe(false);
    // 再次开始会覆盖旧等待，按新起点计时
    tracker.start(1, 0, 0, 0);
    tracker.start(3, 0, 0, 1000);
    expect(tracker.isPending(1)).toBe(false);
    expect(tracker.isPending(3)).toBe(true);
    expect(tracker.poll(1000 + LONG_PRESS_MS - 1)).toBe(false);
    expect(tracker.poll(1000 + LONG_PRESS_MS)).toBe(true);
  });

  it('支持自定义时长与容差', () => {
    const tracker = new LongPressTracker(300, 2);
    tracker.start(5, 0, 0, 100);
    expect(tracker.move(5, 2, 0)).toBe(true);
    expect(tracker.move(5, 0, 2.5)).toBe(false);
    tracker.start(5, 0, 0, 100);
    expect(tracker.poll(399)).toBe(false);
    expect(tracker.poll(400)).toBe(true);
  });
});
