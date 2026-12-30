import { CommandStack } from '../../src/core/command';
import { createCircuitState, createContainerState, Scene, type Item } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';
import {
  AddItemCommand,
  ClearSceneCommand,
  DuplicateItemsCommand,
  EditWireCommand,
  MoveItemCommand,
  PourCommand,
  RemoveItemCommand,
  SetCircuitParamsCommand,
  ToggleSwitchCommand,
} from '../../src/interaction/commands';
import { liquidVolumeMl } from '../../src/chem/container';
import { captureWireEdit, connectWireEnd, getWireVisual, insertWireWaypoint } from '../../src/electricity/wire';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';

describe('场景命令', () => {
  it('AddItemCommand 使用确定 id，可撤销与重做', () => {
    const scene = new Scene();
    const stack = new CommandStack();
    const command = new AddItemCommand(scene, {
      defId: 'beaker',
      x: 1,
      y: 2,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 500,
          contents: [{ substanceId: 'water', moles: liquidMolesForVolume('water', 100), phase: 'liquid' }],
        }),
      },
    });
    stack.execute(command);
    expect(scene.size).toBe(1);
    const added = scene.getItem(command.itemId);
    expect(added).toBeDefined();
    expect(added?.x).toBe(1);

    stack.undo();
    expect(scene.size).toBe(0);
    stack.redo();
    expect(scene.getItem(command.itemId)).toBeDefined();
    expect(scene.size).toBe(1);
  });

  it('DuplicateItemsCommand 复制物品并按偏移摆放，副本状态独立，一次撤销移除全部副本', () => {
    const scene = new Scene();
    const stack = new CommandStack();
    const beaker = scene.addItem({
      defId: 'beaker',
      x: 2,
      y: 4,
      rotation: 0.5,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 500,
          contents: [{ substanceId: 'water', moles: liquidMolesForVolume('water', 100), phase: 'liquid' }],
        }),
      },
    });
    const resistor = scene.addItem({
      defId: 'resistor',
      x: -6,
      y: 8,
      state: { kind: 'circuit', circuit: createCircuitState({ params: { resistanceOhm: 20 } }) },
    });

    const command = new DuplicateItemsCommand(scene, [beaker, resistor], { x: 4, y: 4 });
    expect(command.label).toBe('复制物品');
    expect(command.itemIds).toHaveLength(2);
    expect(command.itemIds).not.toContain(beaker.id);
    // 构造命令后再修改源物品，副本仍保留复制时的参数
    if (resistor.state.kind === 'circuit' && resistor.state.circuit.params) {
      resistor.state.circuit.params.resistanceOhm = 999;
    }

    stack.execute(command);
    expect(scene.size).toBe(4);
    const copyBeaker = scene.getItem(command.itemIds[0] as string);
    const copyResistor = scene.getItem(command.itemIds[1] as string);
    expect(copyBeaker?.defId).toBe('beaker');
    expect(copyBeaker?.x).toBe(6);
    expect(copyBeaker?.y).toBe(8);
    expect(copyBeaker?.rotation).toBe(0.5);
    expect(copyResistor?.defId).toBe('resistor');
    expect(copyResistor?.x).toBe(-2);
    expect(copyResistor?.y).toBe(12);
    expect(copyResistor?.state.kind === 'circuit' && copyResistor.state.circuit.params).toEqual({ resistanceOhm: 20 });
    // 副本叠放在现有物品之上
    expect(copyResistor?.z).toBeGreaterThan(beaker.z);

    // 副本内容物为独立深拷贝，修改副本不影响原容器
    const copyContents = copyBeaker?.state.kind === 'container' ? copyBeaker.state.container.contents : [];
    expect(copyContents).toHaveLength(1);
    expect(copyContents[0]?.substanceId).toBe('water');
    expect(copyContents[0]?.moles).toBeCloseTo(liquidMolesForVolume('water', 100), 12);
    if (copyContents[0]) copyContents[0].moles = 99;
    const original = scene.getItem(beaker.id);
    expect(original?.state.kind === 'container' && original.state.container.contents[0]?.moles).toBeCloseTo(
      liquidMolesForVolume('water', 100),
      12,
    );

    stack.undo();
    expect(scene.size).toBe(2);
    expect(scene.getItem(command.itemIds[0] as string)).toBeUndefined();
    expect(scene.getItem(command.itemIds[1] as string)).toBeUndefined();
    expect(scene.getItem(beaker.id)).toBeDefined();
    expect(scene.getItem(resistor.id)).toBeDefined();

    stack.redo();
    expect(scene.size).toBe(4);
    const redone = scene.getItem(command.itemIds[1] as string);
    expect(redone?.x).toBe(-2);
    expect(redone?.y).toBe(12);
    expect(redone?.state.kind === 'circuit' && redone.state.circuit.params).toEqual({ resistanceOhm: 20 });
  });

  it('DuplicateItemsCommand 空列表不产生物品', () => {
    const scene = new Scene();
    const command = new DuplicateItemsCommand(scene, [], { x: 4, y: 4 });
    command.execute();
    expect(scene.size).toBe(0);
    expect(command.itemIds).toEqual([]);
    command.undo();
    expect(scene.size).toBe(0);
  });

  it('AddItemCommand 重复执行同一 id 不会产生重复物品', () => {
    const scene = new Scene();
    const command = new AddItemCommand(scene, { id: 'fixed', defId: 'test-tube', x: 0, y: 0 });
    command.execute();
    command.undo();
    command.execute();
    expect(scene.size).toBe(1);
    expect(scene.listItems().map((item) => item.id)).toEqual(['fixed']);
  });

  it('RemoveItemCommand 撤销后恢复原物品及内容物副本', () => {
    const scene = new Scene();
    const item = scene.addItem({
      defId: 'beaker',
      x: 3,
      y: 4,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 250,
          contents: [{ substanceId: 'water', moles: 1, phase: 'liquid' }],
        }),
      },
    });
    scene.setSelection([item.id]);
    const stack = new CommandStack();
    const snapshot: Item = item;
    stack.execute(new RemoveItemCommand(scene, snapshot));
    expect(scene.size).toBe(0);
    expect(scene.getSelectedIds()).toEqual([]);

    // 修改原对象不应影响命令内部快照
    if (snapshot.state.kind === 'container') {
      snapshot.state.container.contents.push({ substanceId: 'fake', moles: 1, phase: 'liquid' });
    }
    stack.undo();
    const restored = scene.getItem(item.id);
    expect(restored).toBeDefined();
    expect(restored?.x).toBe(3);
    if (restored?.state.kind === 'container') {
      expect(restored.state.container.contents).toHaveLength(1);
    }
  });

  it('RemoveItemCommand 撤销后恢复开关的闭合状态副本', () => {
    const scene = new Scene();
    const item = scene.addItem({
      defId: 'switch',
      x: 2,
      y: -1,
      state: { kind: 'circuit', circuit: createCircuitState({ closed: true, reading: 0.3 }) },
    });
    const stack = new CommandStack();
    stack.execute(new RemoveItemCommand(scene, item));
    if (item.state.kind === 'circuit') item.state.circuit.closed = false;
    stack.undo();
    const restored = scene.getItem(item.id);
    expect(restored?.state).toEqual({ kind: 'circuit', circuit: { closed: true, reading: 0.3 } });
  });

  it('ClearSceneCommand 清空全部物品，撤销按原 id 与状态恢复，重做再次清空', () => {
    const scene = new Scene();
    const beaker = scene.addItem({
      defId: 'beaker',
      x: 1,
      y: 2,
      z: 1,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 500,
          contents: [{ substanceId: 'water', moles: liquidMolesForVolume('water', 120), phase: 'liquid' }],
        }),
      },
    });
    const wire = scene.addItem({
      defId: 'wire',
      x: 8,
      y: 3,
      state: { kind: 'circuit', circuit: createCircuitState({ lengthCm: 12, left: { itemId: beaker.id, terminal: 'right' } }) },
    });
    scene.setSelection([beaker.id, wire.id]);
    const stack = new CommandStack();
    stack.execute(new ClearSceneCommand(scene));
    expect(scene.size).toBe(0);
    expect(scene.getSelectedIds()).toEqual([]);

    stack.undo();
    expect(scene.size).toBe(2);
    expect(scene.getItem(beaker.id)).toMatchObject({ x: 1, y: 2, z: 1 });
    const beakerState = scene.getItem(beaker.id)?.state;
    if (beakerState?.kind === 'container') expect(liquidVolumeMl(beakerState.container)).toBeCloseTo(120, 6);
    const wireState = scene.getItem(wire.id)?.state;
    expect(wireState).toEqual({
      kind: 'circuit',
      circuit: { lengthCm: 12, left: { itemId: beaker.id, terminal: 'right' } },
    });

    stack.redo();
    expect(scene.size).toBe(0);
  });

  it('MoveItemCommand 执行与撤销恢复坐标', () => {
    const scene = new Scene();
    const item = scene.addItem({ defId: 'glass-rod', x: 0, y: 0 });
    const stack = new CommandStack();
    stack.execute(new MoveItemCommand(scene, item.id, { x: 0, y: 0 }, { x: 12, y: -4 }));
    expect(scene.getItem(item.id)).toMatchObject({ x: 12, y: -4 });
    stack.undo();
    expect(scene.getItem(item.id)).toMatchObject({ x: 0, y: 0 });
    stack.redo();
    expect(scene.getItem(item.id)).toMatchObject({ x: 12, y: -4 });
  });

  it('PourCommand 按指定体积转移液体，不改变源容器位置，并可撤销重做', () => {
    const scene = new Scene();
    const water = (ml: number) => [{ substanceId: 'water', moles: liquidMolesForVolume('water', ml), phase: 'liquid' as const }];
    const source = scene.addItem({
      defId: 'beaker',
      x: -10,
      y: 0,
      state: { kind: 'container', container: createContainerState({ capacityMl: 500, contents: water(100) }) },
    });
    const target = scene.addItem({
      defId: 'flask',
      x: 0,
      y: 0,
      state: { kind: 'container', container: createContainerState({ capacityMl: 250, contents: water(20) }) },
    });

    const changed = vi.fn();
    scene.events.on('item:change', changed);
    const stack = new CommandStack();
    const command = new PourCommand(scene, source.id, target.id, 40);
    expect(command.movedMl).toBeCloseTo(40, 6);
    stack.execute(command);

    expect(scene.getItem(source.id)).toMatchObject({ x: -10, y: 0 });
    const sourceAfterPour = scene.getItem(source.id)?.state;
    expect(sourceAfterPour?.kind).toBe('container');
    if (sourceAfterPour?.kind === 'container') {
      expect(liquidVolumeMl(sourceAfterPour.container)).toBeCloseTo(60, 6);
    }
    const targetState = scene.getItem(target.id)?.state;
    expect(targetState?.kind).toBe('container');
    if (targetState?.kind === 'container') {
      expect(liquidVolumeMl(targetState.container)).toBeCloseTo(60, 6);
    }
    expect(changed).toHaveBeenCalledTimes(2);

    stack.undo();
    const sourceAfterUndo = scene.getItem(source.id)?.state;
    const targetAfterUndo = scene.getItem(target.id)?.state;
    if (sourceAfterUndo?.kind === 'container') expect(liquidVolumeMl(sourceAfterUndo.container)).toBeCloseTo(100, 6);
    if (targetAfterUndo?.kind === 'container') expect(liquidVolumeMl(targetAfterUndo.container)).toBeCloseTo(20, 6);

    stack.redo();
    const targetAfterRedo = scene.getItem(target.id)?.state;
    if (targetAfterRedo?.kind === 'container') expect(liquidVolumeMl(targetAfterRedo.container)).toBeCloseTo(60, 6);
  });

  it('PourCommand 受目标容量限制', () => {
    const scene = new Scene();
    const source = scene.addItem({
      defId: 'beaker',
      x: 0,
      y: 0,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 500,
          contents: [{ substanceId: 'water', moles: liquidMolesForVolume('water', 100), phase: 'liquid' }],
        }),
      },
    });
    const target = scene.addItem({
      defId: 'test-tube',
      x: 5,
      y: 0,
      state: { kind: 'container', container: createContainerState({ capacityMl: 30 }) },
    });
    const stack = new CommandStack();
    const command = new PourCommand(scene, source.id, target.id);
    expect(command.movedMl).toBeCloseTo(30, 6);
    stack.execute(command);
    const sourceState = scene.getItem(source.id)?.state;
    const targetState = scene.getItem(target.id)?.state;
    if (sourceState?.kind === 'container') expect(liquidVolumeMl(sourceState.container)).toBeCloseTo(70, 6);
    if (targetState?.kind === 'container') expect(liquidVolumeMl(targetState.container)).toBeCloseTo(30, 6);
  });
});

describe('电路命令', () => {
  it('ToggleSwitchCommand 切换开关并支持撤销重做', () => {
    const scene = new Scene();
    const sw = scene.addItem({
      defId: 'switch',
      x: 0,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState({ closed: false }) },
    });
    const reasons: string[] = [];
    scene.events.on('item:change', ({ reason }) => reasons.push(reason));
    const stack = new CommandStack();
    stack.execute(new ToggleSwitchCommand(scene, sw.id));
    expect(scene.getItem(sw.id)?.state.kind === 'circuit' && scene.getItem(sw.id)?.state).toMatchObject({
      kind: 'circuit',
      circuit: { closed: true },
    });
    stack.undo();
    expect(scene.getItem(sw.id)?.state.kind === 'circuit' && scene.getItem(sw.id)?.state).toMatchObject({
      kind: 'circuit',
      circuit: { closed: false },
    });
    stack.redo();
    expect(scene.getItem(sw.id)?.state.kind === 'circuit' && scene.getItem(sw.id)?.state).toMatchObject({
      kind: 'circuit',
      circuit: { closed: true },
    });
    expect(reasons).toEqual(['switch', 'switch', 'switch']);
  });

  it('EditWireCommand 记录接线前后快照，撤销重做恢复位置、长度与两端连接', () => {
    const scene = new Scene();
    const battery = scene.addItem({
      defId: 'battery',
      x: 0,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    const wire = scene.addItem({
      defId: 'wire',
      x: 10,
      y: 10,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    const def = ELECTRICITY_DEFS.wire;
    expect(def).toBeDefined();
    if (!def) return;
    const before = captureWireEdit(wire);
    expect(before).not.toBeNull();
    if (!before) return;
    connectWireEnd(scene, ELECTRICITY_DEFS, wire, def, 'left', { itemId: battery.id, terminal: 'right' });
    const after = captureWireEdit(wire);
    expect(after).not.toBeNull();
    if (!after) return;

    // 命令执行时应用接线后的状态（模拟交互松手时提交），撤销时恢复接线前快照
    const stack = new CommandStack();
    stack.execute(new EditWireCommand(scene, wire.id, before, after));
    const wired = scene.getItem(wire.id);
    expect(wired).toBeDefined();
    if (!wired) return;
    expect(wired.state.kind === 'circuit' && wired.state.circuit.left).toEqual({
      itemId: battery.id,
      terminal: 'right',
    });
    let visual = getWireVisual(scene, ELECTRICITY_DEFS, wired, def);
    expect(visual.left.x).toBeCloseTo(3.4, 8);

    stack.undo();
    const undone = scene.getItem(wire.id);
    expect(undone).toBeDefined();
    if (!undone) return;
    expect(undone.x).toBe(10);
    expect(undone.y).toBe(10);
    expect(undone.state.kind === 'circuit' && undone.state.circuit.left).toBeNull();
    visual = getWireVisual(scene, ELECTRICITY_DEFS, undone, def);
    expect(visual.left.x).toBeCloseTo(4.55, 8);

    // 修改命令快照的外部对象不应影响重做结果
    if (after.left) after.left.itemId = 'tampered';
    stack.redo();
    const redone = scene.getItem(wire.id);
    expect(redone?.state.kind === 'circuit' && redone.state.kind === 'circuit' && redone.state.circuit.left).toEqual({
      itemId: battery.id,
      terminal: 'right',
    });
  });
  it('EditWireCommand 保存并恢复导线弯折点，快照深拷贝不受外部修改影响', () => {
    const scene = new Scene();
    const wire = scene.addItem({
      defId: 'wire',
      x: 10,
      y: 10,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    const before = captureWireEdit(wire);
    if (!before) return;
    expect(before.waypoints).toEqual([]);

    insertWireWaypoint(wire, 0, { x: 10, y: 5 });
    const after = captureWireEdit(wire);
    if (!after) return;
    expect(after.waypoints).toEqual([{ x: 10, y: 5 }]);

    const stack = new CommandStack();
    stack.execute(new EditWireCommand(scene, wire.id, before, after));
    let current = scene.getItem(wire.id);
    expect(current?.state.kind === 'circuit' && current.state.circuit.waypoints).toEqual([{ x: 10, y: 5 }]);

    stack.undo();
    current = scene.getItem(wire.id);
    expect(current?.state.kind === 'circuit' && current.state.circuit.waypoints).toBeUndefined();

    // 修改命令快照的外部对象不应影响重做结果
    after.waypoints[0] = { x: 99, y: 99 };
    stack.redo();
    current = scene.getItem(wire.id);
    expect(current?.state.kind === 'circuit' && current.state.circuit.waypoints).toEqual([{ x: 10, y: 5 }]);
  });
  it('SetCircuitParamsCommand 修改或清除元件自定义参数，撤销重做恢复原值', () => {
    const scene = new Scene();
    const bulb = scene.addItem({
      defId: 'bulb',
      x: 0,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    const reasons: string[] = [];
    scene.events.on('item:change', (payload) => reasons.push(payload.reason));
    const stack = new CommandStack();
    const params = { ratedVoltageV: 3.8, ratedPowerW: 1.14 };
    stack.execute(new SetCircuitParamsCommand(scene, bulb.id, undefined, params, '切换元件预设'));
    expect(bulb.state.kind === 'circuit' && bulb.state.circuit.params).toEqual(params);

    // 命令保存快照副本：修改外部对象不影响撤销结果
    params.ratedVoltageV = 99;
    stack.undo();
    expect(bulb.state.kind === 'circuit' && bulb.state.circuit.params).toBeUndefined();
    expect(bulb.state.kind === 'circuit' && 'params' in bulb.state.circuit).toBe(false);
    stack.redo();
    expect(bulb.state.kind === 'circuit' && bulb.state.circuit.params).toEqual({
      ratedVoltageV: 3.8,
      ratedPowerW: 1.14,
    });

    // 清除参数（恢复默认）：after 为 undefined 时删除 params 字段
    const current = bulb.state.kind === 'circuit' ? bulb.state.circuit.params : undefined;
    stack.execute(new SetCircuitParamsCommand(scene, bulb.id, current, undefined, '恢复默认参数'));
    expect(bulb.state.kind === 'circuit' && bulb.state.circuit.params).toBeUndefined();
    stack.undo();
    expect(bulb.state.kind === 'circuit' && bulb.state.circuit.params).toEqual({
      ratedVoltageV: 3.8,
      ratedPowerW: 1.14,
    });
    expect(reasons).toEqual(['params', 'params', 'params', 'params', 'params']);
  });
});
