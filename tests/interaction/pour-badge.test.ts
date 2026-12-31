import {
  POUR_BADGE_HIT_RADIUS_PX,
  POUR_BADGE_OFFSET_X_PX,
  POUR_DRAG_DEADZONE_PX,
  POUR_DRAG_RANGE_PX,
  POUR_MAX_TILT_RAD,
  getPourBadgeLayout,
  isInPourBadge,
  pourAmountForDrag,
  pourDirectionFor,
  pourFractionForDrag,
  pourPullForDrag,
  pourTiltForDrag,
} from '../../src/interaction/pour-badge';

describe('倾倒图标与向右拖动换算', () => {
  it('图标位于容器右侧外侧，命中范围覆盖图标及外圈', () => {
    const layout = getPourBadgeLayout({ x: 200, y: 100 });
    expect(layout.x).toBe(200 + POUR_BADGE_OFFSET_X_PX);
    expect(layout.y).toBe(100);
    expect(isInPourBadge({ x: layout.x, y: 100 }, layout)).toBe(true);
    expect(isInPourBadge({ x: layout.x, y: 100 + POUR_BADGE_HIT_RADIUS_PX - 1 }, layout)).toBe(true);
    expect(isInPourBadge({ x: layout.x, y: 100 + POUR_BADGE_HIT_RADIUS_PX + 2 }, layout)).toBe(false);
  });

  it('向右拉得越远，图标向右跟随的距离越大', () => {
    const side = { x: 200, y: 100 };
    const pulled = getPourBadgeLayout(side, 60);
    expect(pulled.y).toBe(100);
    expect(pulled.x).toBe(200 + POUR_BADGE_OFFSET_X_PX + 60);
    expect(getPourBadgeLayout(side, -40).x).toBe(200 + POUR_BADGE_OFFSET_X_PX);
    expect(getPourBadgeLayout(side, 300).x).toBe(200 + POUR_BADGE_OFFSET_X_PX + 300);

    expect(pourPullForDrag(0)).toBe(0);
    expect(pourPullForDrag(POUR_DRAG_DEADZONE_PX)).toBe(0);
    expect(pourPullForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX / 2)).toBeCloseTo(
      POUR_DRAG_RANGE_PX / 2,
      6,
    );
    expect(pourPullForDrag(10000)).toBe(POUR_DRAG_RANGE_PX);
  });

  it('死区内不倾倒，向右拖过死区后线性增加，拖满范围对应全部可倒体积', () => {
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX)).toBe(0);
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX - 10)).toBe(0);
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX / 2)).toBeCloseTo(0.5, 6);
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX)).toBe(1);
    expect(pourFractionForDrag(10000)).toBe(1);
    expect(pourAmountForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX / 2, 100)).toBeCloseTo(50, 6);
    expect(pourAmountForDrag(10000, 37.5)).toBe(37.5);
    expect(pourAmountForDrag(50, 0)).toBe(0);
    expect(pourAmountForDrag(Number.NaN, 100)).toBe(0);
  });

  it('向右拖动同时驱动倾斜：方向随目标所在左右侧变化，拉得越远倾角越大', () => {
    expect(pourDirectionFor(10, 0)).toBe(1);
    expect(pourDirectionFor(-10, 0)).toBe(-1);
    expect(pourDirectionFor(0, 0)).toBe(1);

    const half = POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX / 2;
    expect(pourTiltForDrag(POUR_DRAG_DEADZONE_PX, 1)).toBe(0);
    expect(pourTiltForDrag(-50, -1)).toBe(0);
    expect(pourTiltForDrag(half, 1)).toBeCloseTo(POUR_MAX_TILT_RAD / 2, 6);
    expect(pourTiltForDrag(half, -1)).toBeCloseTo(-POUR_MAX_TILT_RAD / 2, 6);
    expect(pourTiltForDrag(10000, 1)).toBeCloseTo(POUR_MAX_TILT_RAD, 6);
    expect(Math.abs(pourTiltForDrag(half, 1))).toBeLessThan(Math.abs(pourTiltForDrag(half + 20, 1)));
  });

  it('倒出量保留一位小数且不超过上限', () => {
    const amount = pourAmountForDrag(POUR_DRAG_DEADZONE_PX + 13, 30);
    expect(amount).toBeGreaterThan(0);
    expect(Number.isInteger(amount * 10)).toBe(true);
    expect(amount).toBeLessThanOrEqual(30);
  });
});
