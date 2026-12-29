import { EventBus } from '../../src/core/events';

type TestEvents = {
  ping: number;
  message: string;
  empty: undefined;
};

describe('EventBus', () => {
  it('按事件类型分发载荷', () => {
    const bus = new EventBus<TestEvents>();
    const a = vi.fn();
    const b = vi.fn();
    bus.on('ping', a);
    bus.on('message', b);

    bus.emit('ping', 1);
    bus.emit('ping', 2);
    bus.emit('message', 'hi');

    expect(a.mock.calls).toEqual([[1], [2]]);
    expect(b.mock.calls).toEqual([['hi']]);
  });

  it('支持取消订阅与 once', () => {
    const bus = new EventBus<TestEvents>();
    const handler = vi.fn();
    const off = bus.on('ping', handler);
    off();
    bus.emit('ping', 1);
    expect(handler).not.toHaveBeenCalled();

    const onceHandler = vi.fn();
    bus.once('ping', onceHandler);
    bus.emit('ping', 2);
    bus.emit('ping', 3);
    expect(onceHandler).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount('ping')).toBe(0);
  });

  it('回调中取消订阅不会影响本轮其他监听器', () => {
    const bus = new EventBus<TestEvents>();
    const second = vi.fn();
    const first = vi.fn(() => {
      bus.off('ping', second);
    });
    bus.on('ping', first);
    bus.on('ping', second);
    bus.emit('ping', 1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    bus.emit('ping', 2);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('clear 清空全部订阅', () => {
    const bus = new EventBus<TestEvents>();
    const handler = vi.fn();
    bus.on('empty', handler);
    bus.on('ping', handler);
    bus.clear();
    expect(bus.listenerCount('empty')).toBe(0);
    bus.emit('ping', 1);
    expect(handler).not.toHaveBeenCalled();
  });
});
