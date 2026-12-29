import {
  POUR_BADGE_HIT_RADIUS_PX,
  POUR_BADGE_OFFSET_Y_PX,
  POUR_DRAG_DEADZONE_PX,
  POUR_DRAG_RANGE_PX,
  getPourBadgeLayout,
  isInPourBadge,
  pourAmountForDrag,
  pourFractionForDrag,
} from '../../src/interaction/pour-badge';

describe('倾倒图标与拖动换算', () => {
  it('图标位于容器顶部上方，命中范围覆盖图标及外圈', () => {
    const layout = getPourBadgeLayout({ x: 200, y: 100 });
    expect(layout.y).toBe(100 - POUR_BADGE_OFFSET_Y_PX);
    expect(isInPourBadge({ x: 200, y: layout.y }, layout)).toBe(true);
    expect(isInPourBadge({ x: 200 + POUR_BADGE_HIT_RADIUS_PX - 1, y: layout.y }, layout)).toBe(true);
    expect(isInPourBadge({ x: 200 + POUR_BADGE_HIT_RADIUS_PX + 2, y: layout.y }, layout)).toBe(false);
  });

  it('死区内不倾倒，拖过死区后线性增加，拖满范围为全部可倒体积', () => {
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX)).toBe(0);
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX / 2)).toBeCloseTo(0.5, 6);
    expect(pourFractionForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX)).toBe(1);
    expect(pourFractionForDrag(10000)).toBe(1);
    expect(pourAmountForDrag(POUR_DRAG_DEADZONE_PX + POUR_DRAG_RANGE_PX / 2, 100)).toBeCloseTo(50, 6);
    expect(pourAmountForDrag(10000, 37.5)).toBe(37.5);
    expect(pourAmountForDrag(50, 0)).toBe(0);
    expect(pourAmountForDrag(Number.NaN, 100)).toBe(0);
  });

  it('倒出量保留一位小数且不超过上限', () => {
    const amount = pourAmountForDrag(POUR_DRAG_DEADZONE_PX + 13, 30);
    expect(amount).toBeGreaterThan(0);
    expect(Number.isInteger(amount * 10)).toBe(true);
    expect(amount).toBeLessThanOrEqual(30);
  });
});
