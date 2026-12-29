import { CommandStack } from '../../src/core/command';
import { createContainerState, Scene, type Item } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';
import { AddItemCommand, MoveItemCommand, RemoveItemCommand } from '../../src/interaction/commands';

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
});
