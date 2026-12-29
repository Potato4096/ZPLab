/** 场景级命令，使添加、删除、移动物品都可以撤销与重做。 */

import type { Command } from '../core/command';
import type { ContainerState, Item, ItemInit, ItemState, Scene } from '../core/scene';
import { cloneContainerState, pourLiquid } from '../chem/pour';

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

/**
 * 倾倒液体命令：把源容器中的液体转移给目标容器，并把源容器放回倾倒前的位置。
 * 命令内部保存前后状态快照，撤销/重做不依赖即时重算，结果完全确定。
 */
export class PourCommand implements Command {
  readonly label = '倾倒液体';
  readonly movedMl: number;

  private readonly sourceBefore: ContainerState;
  private readonly targetBefore: ContainerState;
  private readonly sourceAfter: ContainerState;
  private readonly targetAfter: ContainerState;
  private readonly sourcePosition: { x: number; y: number };

  constructor(
    private readonly scene: Scene,
    private readonly sourceId: string,
    private readonly targetId: string,
    sourcePosition: { x: number; y: number },
    maxVolumeMl = Number.POSITIVE_INFINITY,
  ) {
    const source = scene.getItem(sourceId);
    const target = scene.getItem(targetId);
    if (!source || !target || source.state.kind !== 'container' || target.state.kind !== 'container') {
      throw new Error('倾倒命令需要两个有效的容器');
    }
    this.sourceBefore = cloneContainerState(source.state.container);
    this.targetBefore = cloneContainerState(target.state.container);
    this.sourceAfter = cloneContainerState(this.sourceBefore);
    this.targetAfter = cloneContainerState(this.targetBefore);
    this.sourcePosition = { ...sourcePosition };
    this.movedMl = pourLiquid(this.sourceAfter, this.targetAfter, maxVolumeMl).movedMl;
  }

  private apply(sourceState: ContainerState, targetState: ContainerState): void {
    const source = this.scene.getItem(this.sourceId);
    const target = this.scene.getItem(this.targetId);
    if (!source || !target) return;
    this.scene.moveItem(this.sourceId, this.sourcePosition.x, this.sourcePosition.y);
    source.state = { kind: 'container', container: cloneContainerState(sourceState) };
    target.state = { kind: 'container', container: cloneContainerState(targetState) };
    this.scene.notifyItemChanged(this.sourceId, 'pour');
    this.scene.notifyItemChanged(this.targetId, 'pour');
  }

  execute(): void {
    this.apply(this.sourceAfter, this.targetAfter);
  }

  undo(): void {
    this.apply(this.sourceBefore, this.targetBefore);
  }
}
