/** 场景级命令，使添加、删除、移动物品都可以撤销与重做。 */

import type { Command } from '../core/command';
import { cloneItemState, type ContainerState, type Item, type ItemInit, type Scene } from '../core/scene';
import { cloneContainerState, pourLiquid } from '../chem/pour';
import { createEmptyReactionOutcome, settleContainerReaction, type ReactionOutcome } from '../chem/reaction';
import { getItemDef } from '../data/items';
import type { CircuitParams } from '../electricity/types';
import { applyWireEdit, type WireEditSnapshot } from '../electricity/wire';
import { NUDGE_MERGE_WINDOW_MS, selectionKey } from './keyboard-nudge';

function cloneItem(item: Item): Item {
  return { ...item, state: cloneItemState(item.state) };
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

/**
 * 复制物品：按给定偏移生成副本（新 id、状态深拷贝），一次撤销移除全部副本。
 * 副本不沿用原物品与其他物品的连接关系，只保留自身的参数、开合状态与容器内容物。
 */
export class DuplicateItemsCommand implements Command {
  readonly label = '复制物品';
  readonly itemIds: string[] = [];
  private readonly inits: ItemInit[];

  constructor(
    private readonly scene: Scene,
    items: readonly Item[],
    offset: { x: number; y: number },
  ) {
    this.inits = items.map((item) => {
      const id = scene.nextId();
      this.itemIds.push(id);
      return {
        id,
        defId: item.defId,
        x: item.x + offset.x,
        y: item.y + offset.y,
        rotation: item.rotation,
        state: cloneItemState(item.state),
      };
    });
  }

  execute(): void {
    for (const init of this.inits) this.scene.addItem({ ...init, z: this.scene.size });
  }

  undo(): void {
    for (const id of this.itemIds) this.scene.removeItem(id);
  }
}

/** 清空实验台：保存全部物品快照，撤销时按原顺序与 id 恢复。 */
export class ClearSceneCommand implements Command {
  readonly label = '清空实验台';
  private readonly snapshot: Item[];

  constructor(private readonly scene: Scene) {
    this.snapshot = scene.listItems().map(cloneItem);
  }

  execute(): void {
    this.scene.clear();
  }

  undo(): void {
    for (const item of this.snapshot) this.scene.addItem(cloneItem(item));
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

function roundCm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * 键盘方向键微调一组选中物品：记录初始位置与当前位置，撤销一次即回到首次按键前的位置。
 * 合并窗口内对同一组选中物品的后续微调经 tryMerge 并入本命令，连续按键只占一步撤销。
 */
export class NudgeItemsCommand implements Command {
  readonly label = '移动物品';
  readonly itemIds: string[];
  private readonly starts: { id: string; x: number; y: number }[];
  private readonly current: { id: string; x: number; y: number }[];
  private readonly key: string;
  private lastAt: number;

  constructor(
    private readonly scene: Scene,
    items: readonly Item[],
    dx: number,
    dy: number,
    now: number,
  ) {
    this.itemIds = items.map((item) => item.id);
    this.key = selectionKey(this.itemIds);
    this.starts = items.map((item) => ({ id: item.id, x: item.x, y: item.y }));
    this.current = items.map((item) => ({ id: item.id, x: item.x, y: item.y }));
    this.lastAt = now;
    this.shift(dx, dy);
  }

  /**
   * 尝试把同一组选中物品在合并窗口内的微调并入本命令并立即生效；
   * 选中集合不同或已超过窗口（含时间回退）时返回 false 且不修改场景。
   */
  tryMerge(ids: readonly string[], dx: number, dy: number, now: number): boolean {
    if (selectionKey(ids) !== this.key) return false;
    const elapsed = now - this.lastAt;
    if (elapsed < 0 || elapsed > NUDGE_MERGE_WINDOW_MS) return false;
    this.lastAt = now;
    this.shift(dx, dy);
    this.execute();
    return true;
  }

  private shift(dx: number, dy: number): void {
    for (const entry of this.current) {
      entry.x = roundCm(entry.x + dx);
      entry.y = roundCm(entry.y + dy);
    }
  }

  execute(): void {
    for (const entry of this.current) this.scene.moveItem(entry.id, entry.x, entry.y);
  }

  undo(): void {
    for (const entry of this.starts) this.scene.moveItem(entry.id, entry.x, entry.y);
  }
}

/**
 * 倾倒液体命令：把源容器中指定体积的液体转移给目标容器，随后让混合后的溶液按化学引擎
 * 自动发现并推进反应。试剂瓶是无限取用的源（液体不减少），且不能作为被倒入的目标。
 * 命令内部保存前后状态快照（含反应后的内容物与温度），撤销/重做不依赖即时重算，结果完全确定。
 */
export class PourCommand implements Command {
  readonly label = '倾倒液体';
  readonly movedMl: number;
  /** 本次倾倒后在目标容器中发生的反应结果；未发生反应时 changed 为 false。 */
  readonly reaction: ReactionOutcome;

  private readonly sourceBefore: ContainerState;
  private readonly targetBefore: ContainerState;
  private readonly sourceAfter: ContainerState;
  private readonly targetAfter: ContainerState;

  constructor(
    private readonly scene: Scene,
    private readonly sourceId: string,
    private readonly targetId: string,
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
    const sourceDef = getItemDef(source.defId);
    const targetDef = getItemDef(target.defId);
    // 试剂瓶不能作为倒入目标；从试剂瓶倒出时源液体不减少
    const blocked = Boolean(targetDef?.reagent);
    this.movedMl = blocked
      ? 0
      : pourLiquid(this.sourceAfter, this.targetAfter, maxVolumeMl, {
          keepSource: Boolean(sourceDef?.reagent),
        }).movedMl;
    this.reaction = this.movedMl > 0 ? settleContainerReaction(this.targetAfter) : createEmptyReactionOutcome();
  }

  private apply(sourceState: ContainerState, targetState: ContainerState): void {
    const source = this.scene.getItem(this.sourceId);
    const target = this.scene.getItem(this.targetId);
    if (!source || !target) return;
    if (source.state.kind !== 'container' || target.state.kind !== 'container') return;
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

/** 切换开关开合；闭合并联电路、改变读数与亮度都由场景求解器重新计算。 */
/**
 * 点燃酒精灯：设置灯的点燃状态并消耗一根火柴；撤销时火柴回到拖动前的位置并熄灭酒精灯。
 * 一步覆盖「移过去 + 划火柴 + 消耗」，撤销与重做保持装置状态一致。
 */
export class IgniteLampCommand implements Command {
  readonly label = '点燃酒精灯';
  private readonly lampBefore: boolean;
  private readonly matchSnapshot: Item;

  constructor(
    private readonly scene: Scene,
    private readonly lampId: string,
    match: Item,
    matchFrom: { x: number; y: number },
  ) {
    const lamp = scene.getItem(lampId);
    this.lampBefore = lamp?.state.kind === 'plain' && lamp.state.lit === true;
    const snapshot = cloneItem(match);
    snapshot.x = matchFrom.x;
    snapshot.y = matchFrom.y;
    this.matchSnapshot = snapshot;
  }

  private applyLamp(lit: boolean): void {
    const lamp = this.scene.getItem(this.lampId);
    if (!lamp || lamp.state.kind !== 'plain') return;
    if (lit) lamp.state.lit = true;
    else delete lamp.state.lit;
    this.scene.notifyItemChanged(this.lampId, 'lamp-flame');
  }

  execute(): void {
    this.applyLamp(true);
    this.scene.removeItem(this.matchSnapshot.id);
  }

  undo(): void {
    this.scene.addItem(cloneItem(this.matchSnapshot));
    this.applyLamp(this.lampBefore);
  }
}

/** 盖灭酒精灯：切换点燃状态，可撤销。 */
export class SetLampLitCommand implements Command {
  readonly label = '盖灭酒精灯';
  private readonly before: boolean;
  private readonly after: boolean;

  constructor(
    private readonly scene: Scene,
    private readonly itemId: string,
  ) {
    const item = scene.getItem(itemId);
    this.before = item?.state.kind === 'plain' && item.state.lit === true;
    this.after = !this.before;
  }

  private apply(lit: boolean): void {
    const item = this.scene.getItem(this.itemId);
    if (!item || item.state.kind !== 'plain') return;
    if (lit) item.state.lit = true;
    else delete item.state.lit;
    this.scene.notifyItemChanged(this.itemId, 'lamp-flame');
  }

  execute(): void {
    this.apply(this.after);
  }

  undo(): void {
    this.apply(this.before);
  }
}

export class ToggleSwitchCommand implements Command {
  readonly label = '切换开关';
  private readonly before: boolean;
  private readonly after: boolean;

  constructor(
    private readonly scene: Scene,
    private readonly itemId: string,
  ) {
    const item = scene.getItem(itemId);
    this.before = item?.state.kind === 'circuit' && item.state.circuit.closed === true;
    this.after = !this.before;
  }

  private apply(closed: boolean): void {
    const item = this.scene.getItem(this.itemId);
    if (!item || item.state.kind !== 'circuit') return;
    item.state.circuit.closed = closed;
    this.scene.notifyItemChanged(this.itemId, 'switch');
  }

  execute(): void {
    this.apply(this.after);
  }

  undo(): void {
    this.apply(this.before);
  }
}

/** 修改电路元件的自定义参数（额定值、阻值、量程等）；撤销恢复原参数并由求解器重算读数。 */
export class SetCircuitParamsCommand implements Command {
  readonly label: string;
  private readonly before: CircuitParams | undefined;
  private readonly after: CircuitParams | undefined;

  constructor(
    private readonly scene: Scene,
    private readonly itemId: string,
    before: CircuitParams | undefined,
    after: CircuitParams | undefined,
    label = '调整元件参数',
  ) {
    this.before = before ? { ...before } : undefined;
    this.after = after ? { ...after } : undefined;
    this.label = label;
  }

  private apply(params: CircuitParams | undefined): void {
    const item = this.scene.getItem(this.itemId);
    if (!item || item.state.kind !== 'circuit') return;
    if (params && Object.keys(params).length > 0) item.state.circuit.params = { ...params };
    else delete item.state.circuit.params;
    this.scene.notifyItemChanged(this.itemId, 'params');
  }

  execute(): void {
    this.apply(this.after);
  }

  undo(): void {
    this.apply(this.before);
  }
}

/** 导线接线、端点拉伸或整线形变：保存前后快照，撤销/重做可完整恢复连接、几何与弯折形状。 */
export class EditWireCommand implements Command {
  readonly label = '调整导线';
  private readonly before: WireEditSnapshot;
  private readonly after: WireEditSnapshot;

  constructor(
    private readonly scene: Scene,
    private readonly wireId: string,
    before: WireEditSnapshot,
    after: WireEditSnapshot,
  ) {
    this.before = cloneWireSnapshot(before);
    this.after = cloneWireSnapshot(after);
  }

  execute(): void {
    applyWireEdit(this.scene, this.wireId, this.after);
  }

  undo(): void {
    applyWireEdit(this.scene, this.wireId, this.before);
  }
}

function cloneWireSnapshot(snapshot: WireEditSnapshot): WireEditSnapshot {
  return {
    x: snapshot.x,
    y: snapshot.y,
    rotation: snapshot.rotation,
    lengthCm: snapshot.lengthCm,
    left: snapshot.left ? { ...snapshot.left } : null,
    right: snapshot.right ? { ...snapshot.right } : null,
    waypoints: snapshot.waypoints.map((point) => ({ x: point.x, y: point.y })),
  };
}
