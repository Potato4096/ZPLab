import { CommandStack } from '../../src/core/command';
import { createCircuitState, createContainerState, Scene, type Item } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';
import { AddItemCommand, MoveItemCommand, PourCommand, RemoveItemCommand } from '../../src/interaction/commands';
import { liquidVolumeMl } from '../../src/chem/container';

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
