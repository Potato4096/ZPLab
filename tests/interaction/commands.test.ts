import { CommandStack } from '../../src/core/command';
import { createContainerState, Scene, type Item } from '../../src/core/scene';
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

  it('PourCommand 转移液体、把源容器放回起点，并可撤销重做', () => {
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
    // 模拟拖拽过程中源容器被移到目标旁边
    scene.moveItem(source.id, 1, 0);

    const changed = vi.fn();
    scene.events.on('item:change', changed);
    const stack = new CommandStack();
    const command = new PourCommand(scene, source.id, target.id, { x: -10, y: 0 });
    expect(command.movedMl).toBeCloseTo(100, 6);
    stack.execute(command);

    expect(scene.getItem(source.id)).toMatchObject({ x: -10, y: 0 });
    const sourceAfterPour = scene.getItem(source.id)?.state;
    expect(sourceAfterPour?.kind).toBe('container');
    if (sourceAfterPour?.kind === 'container') {
      expect(liquidVolumeMl(sourceAfterPour.container)).toBeCloseTo(0, 6);
    }
    const targetState = scene.getItem(target.id)?.state;
    expect(targetState?.kind).toBe('container');
    if (targetState?.kind === 'container') {
      expect(liquidVolumeMl(targetState.container)).toBeCloseTo(120, 6);
    }
    expect(changed).toHaveBeenCalledTimes(2);

    stack.undo();
    const sourceAfterUndo = scene.getItem(source.id)?.state;
    const targetAfterUndo = scene.getItem(target.id)?.state;
    if (sourceAfterUndo?.kind === 'container') expect(liquidVolumeMl(sourceAfterUndo.container)).toBeCloseTo(100, 6);
    if (targetAfterUndo?.kind === 'container') expect(liquidVolumeMl(targetAfterUndo.container)).toBeCloseTo(20, 6);
    expect(scene.getItem(source.id)).toMatchObject({ x: -10, y: 0 });

    stack.redo();
    const targetAfterRedo = scene.getItem(target.id)?.state;
    if (targetAfterRedo?.kind === 'container') expect(liquidVolumeMl(targetAfterRedo.container)).toBeCloseTo(120, 6);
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
    const command = new PourCommand(scene, source.id, target.id, { x: 0, y: 0 });
    expect(command.movedMl).toBeCloseTo(30, 6);
    stack.execute(command);
    const sourceState = scene.getItem(source.id)?.state;
    const targetState = scene.getItem(target.id)?.state;
    if (sourceState?.kind === 'container') expect(liquidVolumeMl(sourceState.container)).toBeCloseTo(70, 6);
    if (targetState?.kind === 'container') expect(liquidVolumeMl(targetState.container)).toBeCloseTo(30, 6);
  });
});
