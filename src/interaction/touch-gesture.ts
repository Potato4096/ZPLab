/** 触屏手势辅助：按指针类型区分拖动阈值、识别手掌等大面积误触与长按判定；纯计算，无 DOM 依赖。 */

/** 鼠标拖动阈值（像素）：超过后才算拖动，避免点击时手抖被当成拖动。 */
export const MOUSE_DRAG_THRESHOLD_PX = 4;
/** 触屏拖动阈值（像素）：比鼠标略大，手指轻点开关或物品时不会因微小抖动而把物品拖走。 */
export const TOUCH_DRAG_THRESHOLD_PX = 10;
/** 触控笔拖动阈值（像素）。 */
export const PEN_DRAG_THRESHOLD_PX = 6;
/** 触屏长按触发时长（毫秒）。 */
export const LONG_PRESS_MS = 550;
/** 长按期间允许的抖动半径（像素），超出即取消长按。 */
export const LONG_PRESS_TOLERANCE_PX = 8;
/** 触屏接触面最大边达到该像素数即视为手掌等大面积误触。 */
export const PALM_CONTACT_MIN_PX = 44;

export interface PointerContact {
  pointerType: string;
  /** 接触面宽度（像素，来自 PointerEvent.width）。 */
  width: number;
  /** 接触面高度（像素，来自 PointerEvent.height）。 */
  height: number;
}

/** 按指针类型返回拖动阈值：触屏 10 px、触控笔 6 px、鼠标 4 px。 */
export function dragThresholdFor(pointerType: string): number {
  if (pointerType === 'touch') return TOUCH_DRAG_THRESHOLD_PX;
  if (pointerType === 'pen') return PEN_DRAG_THRESHOLD_PX;
  return MOUSE_DRAG_THRESHOLD_PX;
}

/**
 * 判断一次接触是否为手掌等大面积误触。
 * 只针对触屏；部分浏览器拿不到接触面积时宽高为 0 或 1，按普通手指处理，避免误伤正常触摸。
 */
export function isPalmContact(contact: PointerContact): boolean {
  if (contact.pointerType !== 'touch') return false;
  const major = Math.max(contact.width, contact.height);
  if (!Number.isFinite(major) || major <= 1) return false;
  return major >= PALM_CONTACT_MIN_PX;
}

/**
 * 长按判定器：start 开始计时，move 在位移超出容差时取消，poll 在时间到达后只返回一次 true。
 * 时间由调用方传入，便于在指针事件或定时器中驱动，也便于单元测试。
 */
export class LongPressTracker {
  private active: { pointerId: number; x: number; y: number; startedAt: number } | null = null;

  constructor(
    private readonly durationMs: number = LONG_PRESS_MS,
    private readonly tolerancePx: number = LONG_PRESS_TOLERANCE_PX,
  ) {}

  /** 开始等待长按；同一时刻只跟踪一个指针，重复调用会覆盖之前的等待。 */
  start(pointerId: number, x: number, y: number, now: number): void {
    this.active = { pointerId, x, y, startedAt: now };
  }

  /** 记录指针移动：位移超过容差则取消等待；返回是否仍在等待长按。 */
  move(pointerId: number, x: number, y: number): boolean {
    const active = this.active;
    if (!active || active.pointerId !== pointerId) return false;
    // 浮点误差容忍：恰好等于容差不算超出
    if (Math.hypot(x - active.x, y - active.y) > this.tolerancePx + 1e-9) {
      this.active = null;
      return false;
    }
    return true;
  }

  /** 在 now 时刻检查是否达成：未到时长返回 false；达成后结束等待并只返回一次 true。 */
  poll(now: number): boolean {
    const active = this.active;
    if (!active) return false;
    if (now - active.startedAt < this.durationMs) return false;
    this.active = null;
    return true;
  }

  /** 主动取消（松手、进入双指缩放、销毁等）；不传 pointerId 时无条件取消。 */
  cancel(pointerId?: number): void {
    if (!this.active) return;
    if (pointerId === undefined || this.active.pointerId === pointerId) this.active = null;
  }

  /** 当前是否正在等待长按；可指定只关心某个指针。 */
  isPending(pointerId?: number): boolean {
    if (!this.active) return false;
    return pointerId === undefined || this.active.pointerId === pointerId;
  }
}
