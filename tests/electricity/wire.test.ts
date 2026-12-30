import { createCircuitState, Scene, type Item } from '../../src/core/scene';
import {
  MAX_WIRE_LENGTH_CM,
  MIN_WIRE_LENGTH_CM,
  WIRE_SAG_MAX_CM,
  WIRE_SAG_MIN_CM,
  WIRE_SAG_RATIO,
  applyWireEdit,
  captureWireEdit,
  connectWireEnd,
  distanceToSegment,
  dragWireEnd,
  dragWireCurve,
  findTerminalAt,
  findWireAt,
  findWireEndAt,
  getWireLength,
  getWirePath,
  getWireSpan,
  getWireVisual,
  pointAtWirePath,
  resolveWireEnd,
  WIRE_CURVE_OFFSET_LIMIT_CM,
  wireCurveOffsetFromControl,
  wireCurvePath,
  wireCurveControl,
  wirePlacement,
  wireSagCm,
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
    // 已连接的左端仍可被按住拖动（拉伸、改接或拆下）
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

  it('命中检测：接线柱取最近者，导线本体按普通弧线距离', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const wire = addLooseWire(scene, 10, 10);
    const def = DEFS.wire;
    if (!def) return;
    const terminal = findTerminalAt(scene, DEFS, { x: 3.2, y: 0.15 }, 0.7);
    expect(terminal?.item.id).toBe(battery.id);
    expect(terminal?.ref.terminal).toBe('right');
    expect(findTerminalAt(scene, DEFS, { x: 0, y: 20 }, 0.7)).toBeNull();

    // 悬空水平导线的弧线在中点下垂约半个下垂量，弦中点已不在导线上
    const path = getWirePath(scene, DEFS, wire, def);
    const sag = wireSagCm(10.9);
    const bottom = pointAtWirePath(path, path.length / 2);
    expect(bottom.x).toBeCloseTo(10, 1);
    expect(bottom.y).toBeCloseTo(10 + sag / 2, 1);
    const hit = findWireAt(scene, DEFS, { x: bottom.x, y: bottom.y + 0.3 }, 0.7);
    expect(hit?.wire.id).toBe(wire.id);
    expect(hit?.closest.x).toBeCloseTo(bottom.x, 1);
    expect(hit?.closest.y).toBeCloseTo(bottom.y, 1);
    expect(hit?.distance).toBeCloseTo(0.3, 1);
    expect(findWireAt(scene, DEFS, { x: 10, y: 10 }, 0.5)).toBeNull();
    expect(findWireAt(scene, DEFS, { x: 10, y: 14 }, 0.7)).toBeNull();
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

    // 撤销快照后导线恢复为单端连接，曲线按恢复后的端点重算
    applyWireEdit(scene, wire.id, before);
    const restored = getWireVisual(scene, DEFS, wire, def);
    expect(restored.left.x).toBeCloseTo(4.55, 8);
    expect(restored.left.y).toBeCloseTo(10, 8);
    if (wire.state.kind === 'circuit') {
      expect(wire.state.circuit.left).toBeNull();
      expect(wire.state.circuit.right).toBeNull();
    }
  });
});

describe('导线普通弧线路径', () => {
  it('水平导线自然下垂：端点固定，弧线中点下垂约半个下垂量，方向与左右顺序无关', () => {
    const forward = wireCurvePath({ x: 0, y: 0 }, { x: 10, y: 0 });
    expect(forward.control[0]).toEqual({ x: 0, y: 0 });
    expect(forward.control[2]).toEqual({ x: 10, y: 0 });
    expect(forward.control[1]?.x).toBeCloseTo(5, 8);
    expect(forward.control[1]?.y).toBeCloseTo(10 * WIRE_SAG_RATIO, 8);
    expect(forward.samples[0]).toEqual({ x: 0, y: 0 });
    expect(forward.samples[forward.samples.length - 1]).toEqual({ x: 10, y: 0 });
    for (const point of forward.samples) expect(point.y).toBeGreaterThanOrEqual(-1e-9);
    expect(forward.length).toBeGreaterThan(10);
    expect(forward.cumulative[forward.cumulative.length - 1]).toBeCloseTo(forward.length, 9);

    const mid = pointAtWirePath(forward, forward.length / 2);
    expect(mid.x).toBeCloseTo(5, 1);
    expect(mid.y).toBeCloseTo((10 * WIRE_SAG_RATIO) / 2, 1);
    expect(pointAtWirePath(forward, -3)).toEqual({ x: 0, y: 0 });
    expect(pointAtWirePath(forward, forward.length + 3)).toEqual({ x: 10, y: 0 });

    // 反向连接（右端在左）仍然向下垂，只是沿路径前进方向相反
    const reversed = wireCurvePath({ x: 10, y: 0 }, { x: 0, y: 0 });
    expect(reversed.control[1]?.x).toBeCloseTo(5, 8);
    expect(reversed.control[1]?.y).toBeCloseTo(forward.control[1]?.y ?? 0, 8);
    for (const point of reversed.samples) expect(point.y).toBeGreaterThanOrEqual(-1e-9);
    expect(reversed.length).toBeCloseTo(forward.length, 8);
  });

  it('竖直导线固定向右侧鼓出，下垂量随距离增大并受上下限约束', () => {
    const down = wireCurvePath({ x: 0, y: 0 }, { x: 0, y: 10 });
    expect(down.control[1]?.x).toBeCloseTo(10 * WIRE_SAG_RATIO, 8);
    expect(down.control[1]?.y).toBeCloseTo(5, 8);
    for (const point of down.samples) expect(point.x).toBeGreaterThanOrEqual(-1e-9);
    const mid = pointAtWirePath(down, down.length / 2);
    expect(mid.x).toBeCloseTo((10 * WIRE_SAG_RATIO) / 2, 1);
    expect(mid.y).toBeCloseTo(5, 1);
    // 从下往上连也是同一侧鼓出
    const up = wireCurvePath({ x: 0, y: 10 }, { x: 0, y: 0 });
    expect(up.control[1]?.x).toBeCloseTo(down.control[1]?.x ?? 0, 8);
    expect(up.length).toBeGreaterThan(10);

    expect(wireSagCm(0)).toBe(0);
    expect(wireSagCm(1)).toBe(WIRE_SAG_MIN_CM);
    expect(wireSagCm(10)).toBeCloseTo(10 * WIRE_SAG_RATIO, 8);
    expect(wireSagCm(200)).toBe(WIRE_SAG_MAX_CM);
    // 退化情况：两端重合时控制点落在中点，长度为 0
    expect(wireCurveControl({ x: 2, y: 3 }, { x: 2, y: 3 })).toEqual({ x: 2, y: 3 });
    const degenerate = wireCurvePath({ x: 2, y: 3 }, { x: 2, y: 3 });
    expect(degenerate.length).toBeCloseTo(0, 9);
    expect(degenerate.samples.every((point) => point.x === 2 && point.y === 3)).toBe(true);
  });

  it('导线路径由当前两端点实时决定：接线柱移动后弧线端点与长度随之变化', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, -10);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });

    let path = getWirePath(scene, DEFS, wire, def);
    expect(path.samples[0]?.x).toBeCloseTo(3.4, 8);
    expect(path.samples[0]?.y).toBeCloseTo(0, 8);
    expect(path.samples[path.samples.length - 1]?.x).toBeCloseTo(18, 8);
    expect(path.samples[path.samples.length - 1]?.y).toBeCloseTo(2.5, 8);
    // 曲线中部向屏幕下方（+y 方向）垂
    const midBefore = pointAtWirePath(path, path.length / 2);
    expect(midBefore.y).toBeGreaterThan(1.25);
    const lengthBefore = path.length;
    expect(lengthBefore).toBeGreaterThan(Math.hypot(18 - 3.4, 2.5));

    // 灯泡下移 10 cm：右端跟随接线柱，弧线重算、路径变长
    scene.moveItem(bulb.id, 20, 10);
    path = getWirePath(scene, DEFS, wire, def);
    expect(path.samples[path.samples.length - 1]?.x).toBeCloseTo(18, 8);
    expect(path.samples[path.samples.length - 1]?.y).toBeCloseTo(12.5, 8);
    expect(path.control[1]).toEqual(wireCurveControl({ x: 3.4, y: 0 }, { x: 18, y: 12.5 }));
    expect(path.length).toBeGreaterThan(lengthBefore);
  });

  it('接线预览与最终成品共用同一条普通弧线', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, -10);
    const def = DEFS.wire;
    if (!def) return;
    const from = resolveWireEnd(scene, DEFS, { itemId: battery.id, terminal: 'right' });
    const to = resolveWireEnd(scene, DEFS, { itemId: bulb.id, terminal: 'left' });
    expect(from && to).toBeTruthy();
    if (!from || !to) return;
    const preview = wireCurvePath(from.world, to.world);
    connectWireEnd(scene, DEFS, wire, def, 'left', from.ref);
    connectWireEnd(scene, DEFS, wire, def, 'right', to.ref);
    const finalPath = getWirePath(scene, DEFS, wire, def);
    expect(finalPath.control).toEqual(preview.control);
    expect(finalPath.samples).toEqual(preview.samples);
    expect(finalPath.length).toBeCloseTo(preview.length, 9);
  });

  it('拖动已连接端头会断开该端并拉伸弧线，重新连接后弧线恢复为两端点之间的普通曲线', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, -10);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });

    dragWireEnd(scene, DEFS, wire, def, 'left', { x: 0, y: -12 });
    if (wire.state.kind !== 'circuit') return;
    expect(wire.state.circuit.left).toBeNull();
    expect(wire.state.circuit.right).toEqual({ itemId: bulb.id, terminal: 'left' });
    let visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(0, 6);
    expect(visual.left.y).toBeCloseTo(-12, 6);
    expect(visual.right.x).toBeCloseTo(18, 8);
    let path = getWirePath(scene, DEFS, wire, def);
    expect(path.control[0]?.x).toBeCloseTo(0, 8);
    expect(path.control[0]?.y).toBeCloseTo(-12, 8);
    expect(path.control[2]?.x).toBeCloseTo(18, 8);
    expect(path.control[2]?.y).toBeCloseTo(2.5, 8);

    expect(connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' })).toBe(true);
    visual = getWireVisual(scene, DEFS, wire, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);
    expect(visual.left.y).toBeCloseTo(0, 8);
    path = getWirePath(scene, DEFS, wire, def);
    expect(path).toEqual(wireCurvePath({ x: 3.4, y: 0 }, { x: 18, y: 2.5 }));
  });
});

describe('导线自由拉伸弧线', () => {
  it('自定义弧线偏移沿弦方向与自然法线叠加，超出上限被钳制', () => {
    const left = { x: 0, y: 0 };
    const right = { x: 10, y: 0 };
    const control = wireCurveControl(left, right, { along: 2, across: -3 });
    expect(control.x).toBeCloseTo(7, 8);
    expect(control.y).toBeCloseTo(-3, 8);

    // 斜向弦：法线始终取自然下垂侧，与左右顺序无关
    const a = { x: 0, y: 0 };
    const b = { x: 6, y: 8 };
    const offset = { along: 1, across: 2 };
    const reversed = wireCurveControl(b, a, offset);
    expect(reversed.x).toBeCloseTo(3 - 0.6 - 1.6, 8);
    expect(reversed.y).toBeCloseTo(4 - 0.8 + 1.2, 8);

    // 反算偏移与正算互逆
    const round = wireCurveOffsetFromControl(left, right, control);
    expect(round?.along).toBeCloseTo(2, 8);
    expect(round?.across).toBeCloseTo(-3, 8);

    // 极端偏移被限制在允许范围内
    const far = wireCurveControl(left, right, { along: 500, across: -900 });
    expect(far.x).toBeCloseTo(5 + WIRE_CURVE_OFFSET_LIMIT_CM, 8);
    expect(far.y).toBeCloseTo(-WIRE_CURVE_OFFSET_LIMIT_CM, 8);
    expect(wireCurveOffsetFromControl({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
  });

  it('命中导线弧线时给出最近点参数，中点附近约 0.5', () => {
    const scene = new Scene();
    const wire = addLooseWire(scene, 0, 0);
    const def = DEFS.wire;
    if (!def) return;
    const path = getWirePath(scene, DEFS, wire, def);
    const mid = pointAtWirePath(path, path.length / 2);
    const hit = findWireAt(scene, DEFS, { x: mid.x, y: mid.y + 2 }, 3);
    expect(hit?.wire.id).toBe(wire.id);
    expect(hit?.param).toBeCloseTo(0.5, 1);
    expect(hit?.closest.x).toBeCloseTo(mid.x, 1);
  });

  it('拖动弧线可自由拉伸：抓取点跟随指针、两端与连接保持不变、快照可恢复形状', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', -10, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, 0);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    const before = captureWireEdit(wire);
    const visualBefore = getWireVisual(scene, DEFS, wire, def);

    // 抓住弧线中点向上拉：参数 t = 0.5 处的曲线点应到达指针位置，两端仍在接线柱上
    dragWireCurve(scene, DEFS, wire, def, 0.5, { x: 10, y: -6 });
    const path = getWirePath(scene, DEFS, wire, def);
    const curveAt = (p: typeof path, t: number) => {
      const l = p.samples[0] as { x: number; y: number };
      const r = p.samples[p.samples.length - 1] as { x: number; y: number };
      const c = p.control[1] as { x: number; y: number };
      const u = 1 - t;
      return { x: u * u * l.x + 2 * u * t * c.x + t * t * r.x, y: u * u * l.y + 2 * u * t * c.y + t * t * r.y };
    };
    const pulled = curveAt(path, 0.5);
    expect(pulled.x).toBeCloseTo(10, 6);
    expect(pulled.y).toBeCloseTo(-6, 6);
    expect(path.samples[0]).toEqual(visualBefore.left);
    expect(path.samples[path.samples.length - 1]).toEqual(visualBefore.right);
    if (wire.state.kind === 'circuit') {
      expect(wire.state.circuit.left).toEqual({ itemId: battery.id, terminal: 'right' });
      expect(wire.state.circuit.right).toEqual({ itemId: bulb.id, terminal: 'left' });
      expect(wire.state.circuit.curve).toBeDefined();
    }
    // 再次拖动可继续改变形状，而不是锁死在第一次的位置
    dragWireCurve(scene, DEFS, wire, def, 0.5, { x: 10, y: 9 });
    const second = getWirePath(scene, DEFS, wire, def);
    expect(curveAt(second, 0.5).y).toBeCloseTo(9, 6);
    const after = captureWireEdit(wire);
    expect(after?.curve).not.toBeNull();

    // 应用快照恢复原有形状（撤销/重做）
    if (before) applyWireEdit(scene, wire.id, before);
    expect(getWirePath(scene, DEFS, wire, def)).toEqual(wireCurvePath(visualBefore.left, visualBefore.right));
    if (after) applyWireEdit(scene, wire.id, after);
    expect(curveAt(getWirePath(scene, DEFS, wire, def), 0.5).y).toBeCloseTo(9, 6);
  });

  it('拉伸导线端头或重新接线后，先前的自由拉伸形状被清除并回到自然下垂曲线', () => {
    const scene = new Scene();
    const battery = add(scene, 'battery', 0, 0);
    const bulb = add(scene, 'bulb', 20, 0);
    const wire = addLooseWire(scene, 10, -10);
    const def = DEFS.wire;
    if (!def) return;
    connectWireEnd(scene, DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    connectWireEnd(scene, DEFS, wire, def, 'right', { itemId: bulb.id, terminal: 'left' });
    dragWireCurve(scene, DEFS, wire, def, 0.5, { x: 10, y: 14 });
    if (wire.state.kind === 'circuit') expect(wire.state.circuit.curve).toBeDefined();

    dragWireEnd(scene, DEFS, wire, def, 'left', { x: 0, y: -12 });
    if (wire.state.kind === 'circuit') expect(wire.state.circuit.curve).toBeUndefined();
    const visual = getWireVisual(scene, DEFS, wire, def);
    expect(getWirePath(scene, DEFS, wire, def)).toEqual(wireCurvePath(visual.left, visual.right));
  });
});

