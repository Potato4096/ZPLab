import { createCircuitState, Scene, type Item } from '../../src/core/scene';
import {
  MAX_WIRE_LENGTH_CM,
  MIN_WIRE_LENGTH_CM,
  WIRE_SHARP_TURN_MAX_RAD,
  WIRE_TRAIL_MAX_SHIFT_CM,
  WIRE_TRAIL_SMOOTH_RADIUS_CM,
  WIRE_WAYPOINT_MAX,
  WIRE_WAYPOINT_MIN_SPACING_CM,
  appendWireTrail,
  applyWireEdit,
  captureWireEdit,
  connectWireEnd,
  distanceToSegment,
  dragWireEnd,
  findTerminalAt,
  findWireAt,
  findWireEndAt,
  findWireWaypointAt,
  getWireLength,
  getWirePath,
  getWireSpan,
  getWireVisual,
  getWireWaypoints,
  insertWireWaypoint,
  isWaypointFlattened,
  moveWireWaypoint,
  pointAtWirePath,
  removeWireWaypoint,
  resamplePolyline,
  resolveWireEnd,
  sampleWirePath,
  simplifyPolyline,
  smoothPolyline,
  smoothSharpWaypoints,
  trailToWaypoints,
  trailWirePath,
  turnAngleRad,
  wirePlacement,
} from '../../src/electricity/wire';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';

const DEFS = ELECTRICITY_DEFS;

function add(scene: Scene, defId: string, x: number, y: number, rotation = 0): Item {
  const def = DEFS[defId];
  const wire = def?.circuit?.kind === 'wire' && def ? getWireSpan(def) : undefined;
  return scene.addItem({
    defId,
    x,
    y,
    rotation,
    state: { kind: 'circuit', circuit: createCircuitState(wire === undefined ? {} : { lengthCm: wire }) },
  });
}

function addLooseWire(scene: Scene, x: number, y: number, rotation = 0): Item {
  return scene.addItem({
    defId: 'wire',
    x,
    y,
    rotation,
    state: { kind: 'circuit', circuit: createCircuitState() },
  });
}

describe('导线与接线柱几何', () => {
  it('悬空导线按标称接线柱间距给出左右端点', () => {
    const scene = new Scene();
    const wire = addLooseWire(scene, 10, 10);
    const def = DEFS.wire;
    expect(def).toBeDefined();
    if (!def) return;
    expect(getWireSpan(def)).toBeCloseTo(10.9, 8);
    expect(getWireLength(wire, def)).toBeCloseTo(10.9, 8);
    const visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(4.55, 8);
    expect(visual.left.y).toBeCloseTo(10, 8);
    expect(visual.right.x).toBeCloseTo(15.45, 8);
    expect(visual.right.y).toBeCloseTo(10, 8);
    expect(visual.length).toBeCloseTo(10.9, 8);
    expect(visual.angle).toBeCloseTo(0, 8);
  });

  it('导线接上一端后保持另一端原位，视觉端点吸附到接线柱', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const wire = addLooseWire(scene, 10, 10);
    const def = DEFS.wire;
    if (!def) return;
    expect(connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' })).toBe(true);
    // 电池右端子在世界坐标 (3.4, 0)，另一端保持在 (15.45, 10)
    const visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);
    expect(visual.left.y).toBeCloseTo(0, 8);
    expect(visual.right.x).toBeCloseTo(15.45, 8);
    expect(visual.right.y).toBeCloseTo(10, 8);
    expect(visual.length).toBeCloseTo(Math.hypot(12.05, 10), 8);
    if (wire.state.kind === 'circuit') {
      expect(wire.state.circuit.left).toEqual({ itemId: battery.id, terminal: 'right' });
      expect(wire.state.circuit.right).toBeUndefined();
    }
    expect(wire.x).toBeCloseTo((3.4 + 15.45) / 2, 8);
    expect(wire.y).toBeCloseTo(5, 8);
  });

  it('两端都连接后元件移动时导线端点跟随接线柱，无需改写导线数据', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, -10);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    let visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);
    expect(visual.right.x).toBeCloseTo(18, 8);
    expect(visual.right.y).toBeCloseTo(2.5, 8);

    scene.moveItem(battery.id, 5, 3);
    visual = getWireVisual(scene, DEFS, wire, def);
    // 电池平移 (5, 3)，接线柱随之到 (8.4, 3)
    expect(visual.left.x).toBeCloseTo(8.4, 8);
    expect(visual.left.y).toBeCloseTo(3, 8);
    expect(visual.right.x).toBeCloseTo(18, 8);
    expect(visual.right.y).toBeCloseTo(2.5, 8);
  });

  it('指向导线或不存在物品的连接视为无效，导线端头查找同时命中已接端与悬空端', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const wire = addLooseWire(scene, 10, 10);
    const otherWire = addLooseWire(scene, 30, 30);
    expect(resolveWireEnd(scene, DEFS, { itemId: 'missing', terminal: 'left' })).toBeNull();
    expect(resolveWireEnd(scene, DEFS, { itemId: otherWire.id, terminal: 'left' })).toBeNull();
    expect(resolveWireEnd(scene, DEFS, { itemId: battery.id, terminal: 'right' })?.world.x).toBeCloseTo(3.4, 8);

    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    // 已连接的左端仍可被按住拖动（拉伸或拆下）
    const left = findWireEndAt(scene, DEFS, { x: 3.4, y: 0 }, 0.5);
    expect(left?.wire.id).toBe(wire.id);
    expect(left?.end).toBe('left');
    expect(left?.connected).toBe(true);
    const right = findWireEndAt(scene, DEFS, { x: 15.45, y: 10 }, 0.3);
    expect(right?.wire.id).toBe(wire.id);
    expect(right?.end).toBe('right');
    expect(right?.connected).toBe(false);
    expect(findWireEndAt(scene, DEFS, { x: 30, y: 30 }, 0.3)).toBeNull();
  });

  it('命中检测：接线柱取最近者，导线本体按线段距离', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const wire = addLooseWire(scene, 10, 10);
    const terminal = findTerminalAt(scene, DEFS, { x: 3.2, y: 0.15 }, 0.7);
    expect(terminal?.item.id).toBe(battery.id);
    expect(terminal?.ref.terminal).toBe('right');
    expect(findTerminalAt(scene, DEFS, { x: 0, y: 20 }, 0.7)).toBeNull();

    const hit = findWireAt(scene, DEFS, { x: 10, y: 10.55 }, 0.7);
    expect(hit?.wire.id).toBe(wire.id);
    expect(findWireAt(scene, DEFS, { x: 10, y: 12 }, 0.7)).toBeNull();
    expect(distanceToSegment({ x: 0, y: 2 }, { x: 0, y: 0 }, { x: 0, y: 4 })).toBeCloseTo(0, 8);
    expect(distanceToSegment({ x: 3, y: 2 }, { x: 0, y: 0 }, { x: 0, y: 4 })).toBeCloseTo(3, 8);
  });

  it('拖动悬空端头：固定端不动，被拖端跟随指针并解除该端连接', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const wire = addLooseWire(scene, 10, 10);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    dragWireEnd(scene, DEFS, wire, def, 'right', { x: 10, y: 5 });
    const visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);
    expect(visual.left.y).toBeCloseTo(0, 8);
    expect(visual.right.x).toBeCloseTo(10, 8);
    expect(visual.right.y).toBeCloseTo(5, 8);
    expect(visual.length).toBeCloseTo(Math.hypot(6.6, 5), 8);
    if (wire.state.kind === 'circuit') {
      expect(wire.state.circuit.left).toEqual({ itemId: battery.id, terminal: 'right' });
      expect(wire.state.circuit.right).toBeNull();
    }
  });

  it('拖动端头受最小/最大长度约束，指针与固定端重合时保持原方向', () => {
    const scene = new Scene();
    const wire = addLooseWire(scene, 0, 0);
    const def = DEFS.wire;
    if (!def) return;
    // 悬空导线固定右端 (5.45, 0)，把左端拖到固定端上：长度收敛到最小值
    dragWireEnd(scene, DEFS, wire, def, 'left', { x: 5.45, y: 0 });
    let visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.length).toBeCloseTo(MIN_WIRE_LENGTH_CM, 8);
    // 拖到很远：长度钳制到最大值
    dragWireEnd(scene, DEFS, wire, def, 'left', { x: 5.45 - 500, y: 0 });
    visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.length).toBeCloseTo(MAX_WIRE_LENGTH_CM, 8);
  });

  it('导线快照可恢复位置、长度与两端连接，wirePlacement 给出中点朝向', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, 10);
    const before = captureWireEdit(wire);
    expect(before).not.toBeNull();
    if (!before) return;
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    const after = captureWireEdit(wire);
    expect(after).not.toBeNull();
    if (!after) return;
    expect(after.left).toEqual({ itemId: battery.id, terminal: 'right' });
    expect(before.left).toBeNull();

    const placement = wirePlacement({ x: 0, y: 0 }, { x: 3, y: 4 });
    expect(placement.x).toBeCloseTo(1.5, 8);
    expect(placement.y).toBeCloseTo(2, 8);
    expect(placement.lengthCm).toBeCloseTo(5, 8);
    expect(placement.rotation).toBeCloseTo(Math.atan2(4, 3), 8);
  });
});

function addShapedWire(scene: Scene, waypoints: Array<{ x: number; y: number }>): Item {
  return scene.addItem({
    defId: 'wire',
    x: 10,
    y: 10,
    state: { kind: 'circuit', circuit: createCircuitState({ waypoints }) },
  });
}

describe('导线自由路径与弯折编辑', () => {
  it('轨迹采样按最小间距记录，直线轨迹不产生弯折点，曲线轨迹保留主要转折并裁掉靠近端点的点', () => {
    const trail: Array<{ x: number; y: number }> = [];
    expect(appendWireTrail(trail, { x: 0.1, y: 0 })).toBe(true);
    expect(appendWireTrail(trail, { x: 0.2, y: 0 })).toBe(false);
    expect(appendWireTrail(trail, { x: 0.6, y: 0 })).toBe(true);
    expect(trail).toEqual([
      { x: 0.1, y: 0 },
      { x: 0.6, y: 0 },
    ]);

    expect(
      trailToWaypoints(
        { x: 0, y: 0 },
        [
          { x: 2, y: 0 },
          { x: 5, y: 0 },
          { x: 8, y: 0 },
        ],
        { x: 10, y: 0 },
      ),
    ).toEqual([]);

    const curved = trailToWaypoints(
      { x: 0, y: 0 },
      [
        { x: 2, y: -2 },
        { x: 4, y: -4 },
        { x: 6, y: -4 },
        { x: 8, y: -2 },
      ],
      { x: 10, y: 0 },
    );
    expect(curved.length).toBeGreaterThanOrEqual(1);
    expect(curved.length).toBeLessThanOrEqual(3);
    for (const point of curved) expect(point.y).toBeLessThan(-2.5);

    // 明显转折被保留在靠近原轨迹的位置（平滑修整后仍在原轨迹附近）
    const trimmed = trailToWaypoints(
      { x: 0, y: 0 },
      [
        { x: 0.4, y: 0.3 },
        { x: 5, y: -2 },
        { x: 9.7, y: 0.3 },
      ],
      { x: 10, y: 0 },
    );
    const apex = trimmed.reduce((lowest, point) => (point.y < lowest.y ? point : lowest), trimmed[0] as { x: number; y: number });
    expect(apex.x).toBeCloseTo(5, 1);
    expect(apex.y).toBeGreaterThan(-2);
    expect(apex.y).toBeLessThan(-1.5);

    // 折线简化：共线中点被删除，拐点保留
    expect(
      simplifyPolyline(
        [
          { x: 0, y: 0 },
          { x: 5, y: 0 },
          { x: 10, y: 0 },
        ],
        0.1,
      ),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
    expect(
      simplifyPolyline(
        [
          { x: 0, y: 0 },
          { x: 5, y: 3 },
          { x: 10, y: 0 },
        ],
        0.1,
      ),
    ).toHaveLength(3);
  });

  it('路径采样穿过每个控制点，弧长与路径取点正确', () => {
    const straight = sampleWirePath([
      { x: 0, y: 0 },
      { x: 3, y: 4 },
    ]);
    expect(straight.samples[0]).toEqual({ x: 0, y: 0 });
    expect(straight.samples[straight.samples.length - 1]).toEqual({ x: 3, y: 4 });
    expect(straight.length).toBeCloseTo(5, 6);
    for (const point of straight.samples) expect(point.x * 4 - point.y * 3).toBeCloseTo(0, 6);
    const mid = pointAtWirePath(straight, 2.5);
    expect(mid.x).toBeCloseTo(1.5, 6);
    expect(mid.y).toBeCloseTo(2, 6);
    expect(pointAtWirePath(straight, -5)).toEqual({ x: 0, y: 0 });
    expect(pointAtWirePath(straight, 99)).toEqual({ x: 3, y: 4 });

    const bent = sampleWirePath([
      { x: 0, y: 0 },
      { x: 5, y: -4 },
      { x: 10, y: 0 },
    ]);
    expect(bent.length).toBeGreaterThan(10);
    expect(bent.spans).toHaveLength(bent.samples.length - 1);
    expect(bent.cumulative[bent.cumulative.length - 1]).toBeCloseTo(bent.length, 9);
    expect(bent.samples.some((point) => Math.hypot(point.x - 5, point.y + 4) < 1e-6)).toBe(true);
  });

  it('弯折导线两端吸附接线柱并随元件移动拉伸，中间弯折点保持原位', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addShapedWire(scene, []);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    // 接线完成后在最终两端点之间设置弯折点，后续只观察元件移动时弯折点是否原位不动
    insertWireWaypoint(wire, 0, { x: 10, y: -8 });

    let path = getWirePath(scene, DEFS, wire, def);
    expect(path.control).toHaveLength(3);
    expect(path.control[0]?.x).toBeCloseTo(3.4, 8);
    expect(path.control[0]?.y).toBeCloseTo(0, 8);
    expect(path.control[1]).toEqual({ x: 10, y: -8 });
    expect(path.control[2]?.x).toBeCloseTo(18, 8);
    expect(path.control[2]?.y).toBeCloseTo(2.5, 8);
    expect(path.samples.some((point) => Math.hypot(point.x - 10, point.y + 8) < 1e-6)).toBe(true);
    const lengthBefore = path.length;

    // 灯泡向下移动 10 cm：右端跟随接线柱，弯折点不动，路径被拉伸
    scene.moveItem(bulb.id, 20, 10);
    path = getWirePath(scene, DEFS, wire, def);
    expect(path.control[2]?.x).toBeCloseTo(18, 8);
    expect(path.control[2]?.y).toBeCloseTo(12.5, 8);
    expect(path.control[1]).toEqual({ x: 10, y: -8 });
    expect(path.length).toBeGreaterThan(lengthBefore);
    expect(getWireWaypoints(wire)).toEqual([{ x: 10, y: -8 }]);
  });

  it('弯折后按曲线命中导线，可在最近控制段插入新弯折点', () => {
    const scene = new Scene();
    const wire = addShapedWire(scene, [{ x: 10, y: 0 }]);
    const def = DEFS.wire;
    if (!def) return;
    // 原先直线中点 (10, 10) 已经不在导线上
    expect(findWireAt(scene, DEFS, { x: 10, y: 10 }, 0.5)).toBeNull();

    const bend = findWireAt(scene, DEFS, { x: 10, y: 0.1 }, 0.5);
    expect(bend?.wire.id).toBe(wire.id);
    expect(bend?.closest.x).toBeCloseTo(10, 1);
    expect(bend?.closest.y).toBeCloseTo(0, 1);

    const path = getWirePath(scene, DEFS, wire, def);
    const secondHalf = path.samples[Math.floor(path.samples.length * 0.8)];
    expect(secondHalf).toBeDefined();
    if (!secondHalf) return;
    const hit = findWireAt(scene, DEFS, secondHalf, 0.2);
    expect(hit).not.toBeNull();
    if (!hit) return;
    expect(hit.spanIndex).toBe(1);
    const insertIndex = insertWireWaypoint(wire, hit.spanIndex, hit.closest);
    expect(insertIndex).toBe(1);
    expect(getWireWaypoints(wire)).toHaveLength(2);
    expect(getWireWaypoints(wire)[1]?.x).toBeCloseTo(hit.closest.x, 8);
    expect(getWireWaypoints(wire)[1]?.y).toBeCloseTo(hit.closest.y, 8);
  });

  it('弯折点可查找与插入，读取返回副本', () => {
    const scene = new Scene();
    const wire = addShapedWire(scene, [{ x: 10, y: 0 }]);
    const def = DEFS.wire;
    if (!def) return;
    const found = findWireWaypointAt(scene, DEFS, { x: 10.2, y: 0.1 }, 0.5);
    expect(found?.wire.id).toBe(wire.id);
    expect(found?.index).toBe(0);
    expect(findWireWaypointAt(scene, DEFS, { x: 12, y: 6 }, 0.5)).toBeNull();

    const copy = getWireWaypoints(wire);
    copy[0] = { x: 99, y: 99 };
    expect(getWireWaypoints(wire)[0]).toEqual({ x: 10, y: 0 });

    const inserted = insertWireWaypoint(wire, 0, { x: 7, y: 2 });
    expect(inserted).toBe(0);
    expect(getWireWaypoints(wire)).toEqual([
      { x: 7, y: 2 },
      { x: 10, y: 0 },
    ]);
    const path = getWirePath(scene, DEFS, wire, def);
    expect(path.control).toHaveLength(4);
    expect(path.samples.some((point) => Math.hypot(point.x - 7, point.y - 2) < 1e-6)).toBe(true);
    // 越界插入位置钳制到两端
    expect(insertWireWaypoint(wire, 99, { x: 12, y: -2 })).toBe(2);
    expect(getWireWaypoints(wire)).toHaveLength(3);
  });

  it('拖动已连接端头：断开该端并自由跟随指针，中间弯折点保持原位', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addShapedWire(scene, []);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    insertWireWaypoint(wire, 0, { x: 10, y: -8 });
    const originalPoint = getWireWaypoints(wire)[0] as { x: number; y: number };
    const beforeLength = getWirePath(scene, DEFS, wire, def).length;
    const spanBefore = getWireVisual(scene, DEFS, wire, def).length;

    // 远端为右端 (18, 2.5)，把左端从 (3.4, 0) 自由拉到 (0, -12)：端点跨度变长，弯折点不随端点等比缩放
    dragWireEnd(scene, DEFS, wire, def, 'left', { x: 0, y: -12 });
    if (wire.state.kind !== 'circuit') return;
    expect(wire.state.circuit.left).toBeNull();
    expect(wire.state.circuit.right).toEqual({ itemId: bulb.id, terminal: 'left' });
    let visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(0, 6);
    expect(visual.left.y).toBeCloseTo(-12, 6);
    expect(visual.right.x).toBeCloseTo(18, 8);
    expect(visual.length).toBeGreaterThan(spanBefore * 1.4);
    // 弯折点不随端点等比缩放，仍停在原处
    expect(getWireWaypoints(wire)).toEqual([originalPoint]);

    // 往回拉：端头自由跟随缩短，弯折点仍不动
    dragWireEnd(scene, DEFS, wire, def, 'left', { x: 3.4, y: 0 });
    visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);
    expect(visual.left.y).toBeCloseTo(0, 8);
    expect(getWireWaypoints(wire)).toEqual([originalPoint]);
    expect(getWirePath(scene, DEFS, wire, def).length).toBeCloseTo(beforeLength, 3);

    // 重新接回原接线柱：弯折点形状保持不变
    expect(connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' })).toBe(true);
    expect(getWireWaypoints(wire)).toEqual([originalPoint]);
    expect(getWirePath(scene, DEFS, wire, def).control).toHaveLength(3);
  });

  it('改接端头到其他接线柱：端点移动到新接线柱，弯折点世界坐标保持不动', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addShapedWire(scene, []);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    insertWireWaypoint(wire, 0, { x: 10, y: -8 });
    const originalPoint = getWireWaypoints(wire)[0] as { x: number; y: number };
    const beforeLength = getWirePath(scene, DEFS, wire, def).length;

    // 把右端拖开后改接到电池左端 (-3.4, 0)
    dragWireEnd(scene, DEFS, wire, def, 'right', { x: 12, y: -6 });
    expect(getWireWaypoints(wire)).toEqual([originalPoint]);
    expect(connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: battery.id, terminal: 'left' })).toBe(true);
    const visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);
    expect(visual.right.x).toBeCloseTo(-3.4, 8);
    // 弯折点不缩放：仍停在原来的世界坐标
    expect(getWireWaypoints(wire)).toEqual([originalPoint]);
    const path = getWirePath(scene, DEFS, wire, def);
    expect(path.control[1]).toEqual(originalPoint);
    expect(path.length).not.toBeCloseTo(beforeLength, 1);
  });

  it('moveWireWaypoint 只移动指定弯折点，其余弯折点与两端保持不动', () => {
    const scene = new Scene();
    const wire = addShapedWire(scene, [
      { x: 2, y: 4 },
      { x: 6, y: -4 },
      { x: 10, y: 4 },
    ]);
    const def = DEFS.wire;
    if (!def) return;
    const visualBefore = getWireVisual(scene, DEFS, wire, def);
    const lengthBefore = getWirePath(scene, DEFS, wire, def).length;
    expect(moveWireWaypoint(wire, 1, { x: 7, y: 6 })).toBe(true);
    expect(getWireWaypoints(wire)).toEqual([
      { x: 2, y: 4 },
      { x: 7, y: 6 },
      { x: 10, y: 4 },
    ]);
    const visualAfter = getWireVisual(scene, DEFS, wire, def);
    expect(visualAfter.left).toEqual(visualBefore.left);
    expect(visualAfter.right).toEqual(visualBefore.right);
    const path = getWirePath(scene, DEFS, wire, def);
    expect(path.control[2]).toEqual({ x: 7, y: 6 });
    expect(path.samples.some((point) => Math.hypot(point.x - 7, point.y - 6) < 1e-6)).toBe(true);
    expect(path.length).not.toBeCloseTo(lengthBefore, 2);
    // 越界索引不改动导线
    expect(moveWireWaypoint(wire, -1, { x: 0, y: 0 })).toBe(false);
    expect(moveWireWaypoint(wire, 3, { x: 0, y: 0 })).toBe(false);
    expect(getWireWaypoints(wire)).toHaveLength(3);
  });

  it('导线快照深拷贝弯折点，撤销可恢复弯折形状', () => {
    const scene = new Scene();
    const wire = addShapedWire(scene, [{ x: 10, y: 0 }]);
    const def = DEFS.wire;
    if (!def) return;
    const before = captureWireEdit(wire);
    expect(before?.waypoints).toEqual([{ x: 10, y: 0 }]);
    if (!before) return;
    expect(moveWireWaypoint(wire, 0, { x: 10, y: 6 })).toBe(true);
    expect(before.waypoints[0]).toEqual({ x: 10, y: 0 });
    expect(getWireWaypoints(wire)[0]).toEqual({ x: 10, y: 6 });
    insertWireWaypoint(wire, 1, { x: 13, y: 2 });
    expect(getWireWaypoints(wire)).toHaveLength(2);
    applyWireEdit(scene, wire.id, before);
    expect(getWireWaypoints(wire)).toEqual([{ x: 10, y: 0 }]);
    expect(getWirePath(scene, DEFS, wire, def).control).toHaveLength(3);
  });

  it('绘制轨迹预览路径与最终导线使用同一简化规则', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 10, y: 0 };
    const trail = [
      { x: 2, y: 2 },
      { x: 5, y: 4 },
      { x: 8, y: 2 },
    ];
    const preview = trailWirePath(start, trail, end);
    const waypoints = trailToWaypoints(start, trail, end);
    expect(waypoints.length).toBeGreaterThan(0);
    expect(preview.waypoints).toEqual(waypoints);
    expect(preview.control).toHaveLength(waypoints.length + 2);
    expect(preview.samples[0]).toEqual(start);
    expect(preview.samples[preview.samples.length - 1]).toEqual(end);
    expect(preview.length).toBeGreaterThan(10);
  });

  it('长曲线轨迹的弯折点数量受控，相邻弯折点不小于最小间距', () => {
    // 半径 16 cm 的半圆弧，按 0.4 cm 步长采样，模拟一次长距离画线
    const radius = 16;
    const start = { x: -radius, y: 0 };
    const end = { x: radius, y: 0 };
    const trail: Array<{ x: number; y: number }> = [];
    const total = Math.PI * radius;
    for (let d = 0.4; d < total - 0.4; d += 0.4) {
      const angle = Math.PI - d / radius;
      trail.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    const waypoints = trailToWaypoints(start, trail, end);
    expect(waypoints.length).toBeGreaterThanOrEqual(2);
    expect(waypoints.length).toBeLessThanOrEqual(WIRE_WAYPOINT_MAX);
    for (let i = 1; i < waypoints.length; i += 1) {
      const prev = waypoints[i - 1];
      const cur = waypoints[i];
      if (!prev || !cur) return;
      expect(Math.hypot(cur.x - prev.x, cur.y - prev.y)).toBeGreaterThanOrEqual(WIRE_WAYPOINT_MIN_SPACING_CM - 1e-6);
    }
    // 弯折点取自平滑修整后的轨迹，仍靠近真实圆弧（偏移不超过修整上限）且位于上半侧
    for (const point of waypoints) {
      expect(Math.abs(Math.hypot(point.x, point.y) - radius)).toBeLessThanOrEqual(WIRE_TRAIL_MAX_SHIFT_CM + 1e-6);
      expect(point.y).toBeGreaterThan(0);
    }
  });

  it('轨迹重采样等弧长、首尾不变；平滑修整固定端点且单点偏移受限', () => {
    const dense = resamplePolyline(
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 10, y: 0 },
      ],
      0.4,
    );
    expect(dense[0]).toEqual({ x: 0, y: 0 });
    expect(dense[dense.length - 1]).toEqual({ x: 10, y: 0 });
    // 折线总长 10 cm，应当采样出 25 段等弧长（每段 0.4 cm）
    expect(dense).toHaveLength(26);
    for (let i = 1; i < dense.length; i += 1) {
      const a = dense[i - 1];
      const b = dense[i];
      if (!a || !b) return;
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(0.4, 6);
    }
    // 直角折线：采样点沿弧长均匀分布，拐角前后仍在两臂上，首尾保持原样
    const bent = resamplePolyline(
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 5 },
      ],
      0.4,
    );
    expect(bent).toHaveLength(26);
    expect(bent[0]).toEqual({ x: 0, y: 0 });
    expect(bent[bent.length - 1]).toEqual({ x: 5, y: 5 });
    expect(bent[12]?.y).toBeCloseTo(0, 6);
    expect(bent[13]?.x).toBeCloseTo(5, 6);
    // 零长度或退化的输入不产生重复点
    expect(resamplePolyline([{ x: 1, y: 1 }, { x: 1, y: 1 }], 0.4)).toEqual([{ x: 1, y: 1 }]);

    const jitter: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 50; i += 1) jitter.push({ x: i * 0.4, y: i % 2 === 0 ? 0.12 : -0.12 });
    const smoothed = smoothPolyline(jitter, WIRE_TRAIL_SMOOTH_RADIUS_CM, WIRE_TRAIL_MAX_SHIFT_CM);
    expect(smoothed).toHaveLength(jitter.length);
    expect(smoothed[0]).toEqual(jitter[0]);
    expect(smoothed[smoothed.length - 1]).toEqual(jitter[jitter.length - 1]);
    for (let i = 0; i < smoothed.length; i += 1) {
      const src = jitter[i];
      const dst = smoothed[i];
      if (!src || !dst) return;
      expect(Math.hypot(dst.x - src.x, dst.y - src.y)).toBeLessThanOrEqual(WIRE_TRAIL_MAX_SHIFT_CM + 1e-9);
    }
    // 高频抖动被大幅抹平：远离固定端点的内部点几乎回到中线
    let maxJitter = 0;
    for (let i = 4; i < smoothed.length - 4; i += 1) maxJitter = Math.max(maxJitter, Math.abs(smoothed[i]?.y ?? 0));
    expect(maxJitter).toBeLessThan(0.03);
    // 不平滑（窗口为 0）时返回原样副本
    expect(smoothPolyline(jitter, 0, WIRE_TRAIL_MAX_SHIFT_CM)).toEqual(jitter);
  });

  it('绘制轨迹自动修整：小抖动被拉直成直线，明显转折圆缓但偏移受限且走向一致', () => {
    // 近似直线的手绘抖动：修整为无弯折的直线，偏离原抖动轨迹但不改变整体方向
    const jitterTrail: Array<{ x: number; y: number }> = [];
    for (let i = 1; i < 25; i += 1) jitterTrail.push({ x: i * 0.4, y: i % 2 === 0 ? 0.22 : -0.22 });
    const straight = trailWirePath({ x: 0, y: 0 }, jitterTrail, { x: 10, y: 0 });
    expect(straight.waypoints).toEqual([]);
    expect(straight.control).toHaveLength(2);
    for (const point of straight.samples) expect(Math.abs(point.y)).toBeLessThan(1e-9);

    // 明显向下的 V 形转折：保留转弯且弯向不变，圆缓后顶点略变浅，但每个弯折点都贴近原轨迹
    const vTrail = [
      { x: 2.5, y: -2 },
      { x: 5, y: -4 },
      { x: 7.5, y: -2 },
    ];
    const waypoints = trailToWaypoints({ x: 0, y: 0 }, vTrail, { x: 10, y: 0 });
    expect(waypoints).toHaveLength(1);
    const apex = waypoints[0];
    expect(apex).toBeDefined();
    if (!apex) return;
    expect(apex.x).toBeCloseTo(5, 1);
    expect(apex.y).toBeLessThan(-3.2);
    expect(apex.y).toBeGreaterThan(-4);
    const raw = [{ x: 0, y: 0 }, ...vTrail, { x: 10, y: 0 }];
    let nearest = Number.POSITIVE_INFINITY;
    for (let i = 1; i < raw.length; i += 1) {
      const a = raw[i - 1];
      const b = raw[i];
      if (!a || !b) continue;
      nearest = Math.min(nearest, distanceToSegment(apex, a, b));
    }
    expect(nearest).toBeLessThanOrEqual(WIRE_TRAIL_MAX_SHIFT_CM + 1e-9);
    const path = trailWirePath({ x: 0, y: 0 }, vTrail, { x: 10, y: 0 });
    expect(path.waypoints).toEqual(waypoints);
    // 修整后的路径仍向原方向下弯，且越过了原轨迹的转折位置
    expect(Math.min(...path.samples.map((point) => point.y))).toBeLessThan(-3.2);
  });

  it('轨迹极端曲折时弯折点数量仍不超过上限', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 40, y: 0 };
    const trail: Array<{ x: number; y: number }> = [];
    for (let i = 1; i < 100; i += 1) {
      trail.push({ x: i * 0.4, y: i % 2 === 0 ? 6 : -6 });
    }
    const waypoints = trailToWaypoints(start, trail, end);
    expect(waypoints.length).toBeGreaterThan(0);
    expect(waypoints.length).toBeLessThanOrEqual(WIRE_WAYPOINT_MAX);
  });

  it('自由拖动单个弯折点可改变该处形状与导线长度，两端保持不动', () => {
    const scene = new Scene();
    const wire = addShapedWire(scene, [{ x: 10, y: -6 }]);
    const def = DEFS.wire;
    if (!def) return;
    const visualBefore = getWireVisual(scene, DEFS, wire, def);
    const baseLength = getWirePath(scene, DEFS, wire, def).length;
    // 把弯折点向外拉得更远：导线鼓起，总弧长变长
    expect(moveWireWaypoint(wire, 0, { x: 10, y: -16 })).toBe(true);
    const stretchedLength = getWirePath(scene, DEFS, wire, def).length;
    expect(stretchedLength).toBeGreaterThan(baseLength * 1.25);
    // 再把它拖回靠近两端连线处：弧长缩短，形状变平
    expect(moveWireWaypoint(wire, 0, { x: 10, y: 6 })).toBe(true);
    const flattenedLength = getWirePath(scene, DEFS, wire, def).length;
    expect(flattenedLength).toBeLessThan(baseLength);
    expect(getWireWaypoints(wire)).toEqual([{ x: 10, y: 6 }]);
    const visualAfter = getWireVisual(scene, DEFS, wire, def);
    expect(visualAfter.left).toEqual(visualBefore.left);
    expect(visualAfter.right).toEqual(visualBefore.right);
  });

  it('按鼠标轨迹绘制的导线忠实保留曲折形状：弯折点贴近原轨迹并保留起伏', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 12, y: 0 };
    const corners = [
      { x: 0, y: 0 },
      { x: 3, y: -4 },
      { x: 6, y: 4 },
      { x: 9, y: -4 },
      { x: 12, y: 0 },
    ];
    const trail: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < corners.length - 1; i += 1) {
      const a = corners[i] as { x: number; y: number };
      const b = corners[i + 1] as { x: number; y: number };
      for (let k = 0; k < 15; k += 1) {
        const t = k / 15;
        trail.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    trail.push({ x: end.x, y: end.y });
    const waypoints = trailToWaypoints(start, trail, end);
    expect(waypoints.length).toBeGreaterThanOrEqual(3);
    expect(waypoints.length).toBeLessThanOrEqual(WIRE_WAYPOINT_MAX);
    for (const wp of waypoints) {
      let nearest = Number.POSITIVE_INFINITY;
      for (let i = 0; i < corners.length - 1; i += 1) {
        nearest = Math.min(nearest, distanceToSegment(wp, corners[i] as { x: number; y: number }, corners[i + 1] as { x: number; y: number }));
      }
      expect(nearest).toBeLessThanOrEqual(WIRE_TRAIL_MAX_SHIFT_CM + 0.35);
    }
    // W 形的上下起伏被保留下来，而不是被简化成一条直线或单一弧线
    expect(waypoints.some((point) => point.y < -2)).toBe(true);
    expect(waypoints.some((point) => point.y > 2)).toBe(true);
  });

  it('急转折与回钩形成的锐角会被抹平，正常转折与直角保留', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 10, y: 12 };
    // 控制点 a → b → c 在 b 处的偏转角
    expect(turnAngleRad({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(0, 8);
    expect(turnAngleRad({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(Math.PI / 2, 8);
    expect(turnAngleRad({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 })).toBeCloseTo(Math.PI, 8);

    // 向下急折后立刻折返：偏转超过 150° 的尖刺被移除，只留下平缓过渡（正常折角与直角保留）
    const hook = [
      { x: 0, y: 8 },
      { x: 0.2, y: 11.2 },
      { x: 0.1, y: 8.2 },
      { x: 6, y: 11 },
    ];
    const cleaned = smoothSharpWaypoints(start, hook, end);
    expect(cleaned.length).toBeLessThan(hook.length);
    const control = [start, ...cleaned, end];
    for (let i = 1; i < control.length - 1; i += 1) {
      expect(turnAngleRad(control[i - 1] as any, control[i] as any, control[i + 1] as any)).toBeLessThanOrEqual(
        WIRE_SHARP_TURN_MAX_RAD + 1e-9,
      );
    }
    // 正常的直角弯（偏转 90°）与单顶点 V 形保持不动
    const rightAngle = [
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 8, y: 4 },
    ];
    expect(smoothSharpWaypoints({ x: 0, y: 0 }, rightAngle, { x: 12, y: 4 })).toEqual(rightAngle);
    const single = [{ x: 5, y: -4 }];
    expect(smoothSharpWaypoints({ x: 0, y: 0 }, single, { x: 10, y: 0 })).toEqual(single);

    // 轨迹生成时同样会清除急转尖点：回钩轨迹不再留下偏转超限的弯折点
    const trail = [
      { x: 0, y: 4 },
      { x: 0, y: 8 },
      { x: 0.1, y: 10.5 },
      { x: 0.4, y: 11.2 },
      { x: 0.8, y: 10.6 },
      { x: 0.9, y: 9 },
      { x: 1.5, y: 8.5 },
      { x: 3, y: 9 },
    ];
    const waypoints = trailToWaypoints({ x: 0, y: 0 }, trail, { x: 10, y: 12 });
    const all = [{ x: 0, y: 0 }, ...waypoints, { x: 10, y: 12 }];
    for (let i = 1; i < all.length - 1; i += 1) {
      expect(turnAngleRad(all[i - 1] as any, all[i] as any, all[i + 1] as any)).toBeLessThanOrEqual(
        WIRE_SHARP_TURN_MAX_RAD + 1e-9,
      );
    }
  });

  it('可移除弯折点，拖动时按目标位置到弦线与邻点的距离判断是否已拉平', () => {
    const scene = new Scene();
    const wire = addShapedWire(scene, [
      { x: 4, y: 4 },
      { x: 8, y: -4 },
      { x: 12, y: 4 },
    ]);
    expect(removeWireWaypoint(wire, 1)).toBe(true);
    expect(getWireWaypoints(wire)).toEqual([
      { x: 4, y: 4 },
      { x: 12, y: 4 },
    ]);
    expect(removeWireWaypoint(wire, 5)).toBe(false);
    expect(getWireWaypoints(wire)).toHaveLength(2);
    expect(removeWireWaypoint(wire, 0)).toBe(true);
    expect(removeWireWaypoint(wire, 0)).toBe(true);
    expect(wire.state.kind === 'circuit' && wire.state.circuit.waypoints).toBeUndefined();

    // 点贴到两侧连线上（≤ 1 cm）或贴到相邻点上（≤ 1.4 cm）视为拉平
    expect(isWaypointFlattened({ x: 6, y: 0.9 }, { x: 4, y: 0 }, { x: 8, y: 0 })).toBe(true);
    expect(isWaypointFlattened({ x: 6, y: -2 }, { x: 4, y: 0 }, { x: 8, y: 0 })).toBe(false);
    expect(isWaypointFlattened({ x: 5, y: 1 }, { x: 4, y: 0 }, { x: 8, y: 0 })).toBe(true);
    expect(isWaypointFlattened({ x: 6, y: 3 }, { x: 4, y: 0 }, { x: 8, y: 0 })).toBe(false);
  });
});
