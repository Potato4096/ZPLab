import { createCircuitState, Scene, type Item } from '../../src/core/scene';
import {
  MAX_WIRE_LENGTH_CM,
  MIN_WIRE_LENGTH_CM,
  captureWireEdit,
  connectWireEnd,
  distanceToSegment,
  dragWireEnd,
  findFreeWireEndAt,
  findTerminalAt,
  findWireAt,
  getWireLength,
  getWireSpan,
  getWireVisual,
  resolveWireEnd,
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

  it('指向导线或不存在物品的连接视为无效，导线悬空端查找会跳过已连接端', () => {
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
    // 已连接的左端不再作为悬空端被命中
    expect(findFreeWireEndAt(scene, DEFS, { x: 3.4, y: 0 }, 0.5)).toBeNull();
    const right = findFreeWireEndAt(scene, DEFS, { x: 15.45, y: 10 }, 0.3);
    expect(right?.wire.id).toBe(wire.id);
    expect(right?.end).toBe('right');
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
