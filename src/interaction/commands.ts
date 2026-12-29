/** 场景级命令，使添加、删除、移动物品都可以撤销与重做。 */

import type { Command } from '../core/command';
import type { Item, ItemInit, ItemState, Scene } from '../core/scene';

function cloneState(state: ItemState): ItemState {
  if (state.kind !== 'container') return { kind: 'plain' };
  return {
    kind: 'container',
    container: {
      ...state.container,
      contents: state.container.contents.map((entry) => ({ ...entry })),
    },
  };
}

function cloneItem(item: Item): Item {
  return { ...item, state: cloneState(item.state) };
}

export class AddItemCommand implements Command {
  readonly label: string;
  readonly itemId: string;

  constructor(
    private readonly scene: Scene,
    private readonly init: ItemInit,
    label = '添加物品',
  ) {
    this.itemId = init.id ?? scene.nextId();
    this.label = label;
  }

  execute(): void {
    this.scene.addItem({ ...this.init, id: this.itemId });
  }

  undo(): void {
    this.scene.removeItem(this.itemId);
  }
}

export class RemoveItemCommand implements Command {
  readonly label = '移除物品';
  private readonly snapshot: Item;

  constructor(
    private readonly scene: Scene,
    item: Item,
  ) {
    this.snapshot = cloneItem(item);
  }

  execute(): void {
    this.scene.removeItem(this.snapshot.id);
  }

  undo(): void {
    this.scene.addItem(cloneItem(this.snapshot));
  }
}

export class MoveItemCommand implements Command {
  readonly label = '移动物品';

  constructor(
    private readonly scene: Scene,
    private readonly itemId: string,
    private readonly from: { x: number; y: number },
    private readonly to: { x: number; y: number },
  ) {}

  execute(): void {
    this.scene.moveItem(this.itemId, this.to.x, this.to.y);
  }

  undo(): void {
    this.scene.moveItem(this.itemId, this.from.x, this.from.y);
  }
}
