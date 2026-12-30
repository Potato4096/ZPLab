import { Scene, cloneItemState, createCircuitState, createContainerState, type ItemState } from '../../src/core/scene';

const containerState: ItemState = {
  kind: 'container',
  container: createContainerState({
    capacityMl: 500,
    contents: [{ substanceId: 'water', moles: 1, phase: 'liquid' }],
  }),
};

describe('Scene', () => {
  it('添加物品并生成唯一 id', () => {
    const scene = new Scene();
    const a = scene.addItem({ defId: 'beaker', x: 1, y: 2 });
    const b = scene.addItem({ defId: 'beaker', x: 3, y: 4 });
    expect(a.id).not.toBe(b.id);
    expect(scene.size).toBe(2);
    expect(scene.getItem(a.id)).toBe(a);
    expect(() => scene.addItem({ id: a.id, defId: 'beaker', x: 0, y: 0 })).toThrow();
  });

  it('复制容器状态，避免外部修改绕过通知', () => {
    const scene = new Scene();
    const item = scene.addItem({ defId: 'beaker', x: 0, y: 0, state: containerState });
    containerState.kind === 'container' && containerState.container.contents.push({ substanceId: 'x', moles: 1, phase: 'solid' });
    expect(item.state.kind).toBe('container');
    if (item.state.kind === 'container') {
      expect(item.state.container.contents).toHaveLength(1);
    }
  });

  it('复制电路状态，避免外部修改开关与读数', () => {
    const scene = new Scene();
    const state: ItemState = { kind: 'circuit', circuit: createCircuitState({ closed: true, reading: 0.2 }) };
    const item = scene.addItem({ defId: 'switch', x: 0, y: 0, state });
    if (state.kind === 'circuit') state.circuit.closed = false;
    expect(item.state).toEqual({ kind: 'circuit', circuit: { closed: true, reading: 0.2 } });
  });

  it('cloneItemState 深拷贝电路状态，互不影响', () => {
    const original: ItemState = { kind: 'circuit', circuit: { closed: false, brightness: 0.5 } };
    const copy = cloneItemState(original);
    if (copy.kind === 'circuit') {
      copy.circuit.closed = true;
      copy.circuit.brightness = 1;
    }
    expect(original).toEqual({ kind: 'circuit', circuit: { closed: false, brightness: 0.5 } });
  });

  it('cloneItemState 深拷贝导线两端的连接引用', () => {
    const original: ItemState = {
      kind: 'circuit',
      circuit: createCircuitState({ left: { itemId: 'a', terminal: 'right' }, right: null }),
    };
    const copy = cloneItemState(original);
    if (copy.kind === 'circuit' && copy.circuit.left) copy.circuit.left.itemId = 'changed';
    expect(original).toEqual({
      kind: 'circuit',
      circuit: { left: { itemId: 'a', terminal: 'right' }, right: null },
    });
    if (copy.kind === 'circuit') expect(copy.circuit.right).toBeNull();
  });

  it('cloneItemState 深拷贝导线的中间弯折点', () => {
    const original: ItemState = {
      kind: 'circuit',
      circuit: createCircuitState({ waypoints: [{ x: 1.5, y: -3 }] }),
    };
    const copy = cloneItemState(original);
    if (copy.kind === 'circuit' && copy.circuit.waypoints?.[0]) {
      copy.circuit.waypoints[0].x = 7;
      copy.circuit.waypoints.push({ x: 9, y: 9 });
    }
    expect(original).toEqual({ kind: 'circuit', circuit: { waypoints: [{ x: 1.5, y: -3 }] } });
    if (copy.kind === 'circuit') expect(copy.circuit.waypoints).toEqual([{ x: 7, y: -3 }, { x: 9, y: 9 }]);
  });

  it('移动物品会发出事件，位置未变或参数非法时不发', () => {
    const scene = new Scene();
    const item = scene.addItem({ defId: 'beaker', x: 0, y: 0 });
    const moves = vi.fn();
    scene.events.on('item:move', moves);

    expect(scene.moveItem(item.id, 5, 6)).toBe(true);
    expect(moves).toHaveBeenCalledTimes(1);
    expect(moves.mock.calls[0]?.[0]).toMatchObject({ from: { x: 0, y: 0 }, to: { x: 5, y: 6 } });

    expect(scene.moveItem(item.id, 5, 6)).toBe(false);
    expect(scene.moveItem(item.id, Number.NaN, 1)).toBe(false);
    expect(moves).toHaveBeenCalledTimes(1);
  });

  it('按层级排序返回物品', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'a', x: 0, y: 0, z: 5 });
    scene.addItem({ defId: 'b', x: 0, y: 0, z: 1 });
    scene.addItem({ defId: 'c', x: 0, y: 0, z: 3 });
    expect(scene.listItems().map((item) => item.defId)).toEqual(['b', 'c', 'a']);
  });

  it('选择只接受存在的物品并去重', () => {
    const scene = new Scene();
    const a = scene.addItem({ defId: 'a', x: 0, y: 0 });
    const b = scene.addItem({ defId: 'b', x: 0, y: 0 });
    const changes = vi.fn();
    scene.events.on('selection:change', changes);

    scene.setSelection([a.id, 'missing', a.id]);
    expect(scene.getSelectedIds()).toEqual([a.id]);
    expect(changes).toHaveBeenCalledTimes(1);

    // 相同集合不重复触发
    scene.setSelection([a.id]);
    expect(changes).toHaveBeenCalledTimes(1);

    scene.setSelection([a.id, b.id]);
    scene.removeItem(a.id);
    expect(scene.getSelectedIds()).toEqual([b.id]);
    expect(changes).toHaveBeenCalledTimes(3);
  });

  it('clear 清空物品并重置选择', () => {
    const scene = new Scene();
    const item = scene.addItem({ defId: 'a', x: 0, y: 0 });
    scene.setSelection([item.id]);
    const cleared = vi.fn();
    scene.events.on('scene:clear', cleared);
    scene.clear();
    expect(scene.size).toBe(0);
    expect(scene.getSelectedIds()).toEqual([]);
    expect(cleared).toHaveBeenCalledTimes(1);
  });

  it('notifyItemChanged 转发状态更新通知', () => {
    const scene = new Scene();
    const item = scene.addItem({ defId: 'a', x: 0, y: 0 });
    const changed = vi.fn();
    scene.events.on('item:change', changed);
    scene.notifyItemChanged(item.id, 'pour');
    expect(changed).toHaveBeenCalledWith({ item, reason: 'pour' });
    scene.notifyItemChanged('missing');
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
