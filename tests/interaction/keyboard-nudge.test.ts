import { CommandStack } from '../../src/core/command';
import { Scene } from '../../src/core/scene';
import { NudgeItemsCommand } from '../../src/interaction/commands';
import {
  NUDGE_FAST_MULTIPLIER,
  NUDGE_MERGE_WINDOW_MS,
  NUDGE_STEP_CM,
  cycleSelection,
  nudgeDeltaForKey,
  revealCenter,
  selectionKey,
} from '../../src/interaction/keyboard-nudge';

describe('键盘微调与循环选中辅助', () => {
  it('方向键映射为网格步长位移，Shift 为 5 倍，非方向键返回 null', () => {
    expect(NUDGE_STEP_CM).toBe(0.5);
    expect(NUDGE_FAST_MULTIPLIER).toBe(5);
    expect(nudgeDeltaForKey('ArrowLeft')).toEqual({ dx: -0.5, dy: 0 });
    expect(nudgeDeltaForKey('ArrowRight')).toEqual({ dx: 0.5, dy: 0 });
    expect(nudgeDeltaForKey('ArrowUp')).toEqual({ dx: 0, dy: -0.5 });
    expect(nudgeDeltaForKey('ArrowDown')).toEqual({ dx: 0, dy: 0.5 });
    expect(nudgeDeltaForKey('ArrowRight', true)).toEqual({ dx: 2.5, dy: 0 });
    expect(nudgeDeltaForKey('ArrowUp', true)).toEqual({ dx: 0, dy: -2.5 });
    expect(nudgeDeltaForKey('Enter')).toBeNull();
    expect(nudgeDeltaForKey('a', true)).toBeNull();
  });

  it('循环选中按顺序前进 / 后退并环绕，未选中时从首尾开始', () => {
    const ids = ['a', 'b', 'c'];
    expect(cycleSelection([], null, 1)).toBeNull();
    expect(cycleSelection(ids, null, 1)).toBe('a');
    expect(cycleSelection(ids, null, -1)).toBe('c');
    expect(cycleSelection(ids, 'a', 1)).toBe('b');
    expect(cycleSelection(ids, 'c', 1)).toBe('a');
    expect(cycleSelection(ids, 'a', -1)).toBe('c');
    expect(cycleSelection(ids, 'b', -1)).toBe('a');
    // 当前项已不在场景中时按未选中处理
    expect(cycleSelection(ids, 'gone', 1)).toBe('a');
    expect(cycleSelection(ids, 'gone', -1)).toBe('c');
  });

  it('选中集合标识与顺序无关且去重', () => {
    expect(selectionKey(['b', 'a'])).toBe(selectionKey(['a', 'b']));
    expect(selectionKey(['a', 'a'])).toBe(selectionKey(['a']));
    expect(selectionKey(['a'])).not.toBe(selectionKey(['a', 'b']));
  });

  it('视野修正：已在视野内不动，超出时以最小幅度移入并保留边距', () => {
    const view = { widthCm: 100, heightCm: 60 };
    const target = { x: 10, y: 5, halfWidth: 4, halfHeight: 5 };
    // 居中位置完全在视野内
    expect(revealCenter({ x: 0, y: 0 }, target, view)).toEqual({ x: 0, y: 0 });
    // 目标在右侧视野外：右边缘恰好离视野右缘 2 cm 边距
    const right = revealCenter({ x: 0, y: 0 }, { ...target, x: 80 }, view);
    expect(right.x).toBeCloseTo(80 - (50 - 2 - 4), 6);
    expect(right.y).toBe(0);
    // 目标在左上方视野外
    const topLeft = revealCenter({ x: 0, y: 0 }, { ...target, x: -70, y: -40 }, view);
    expect(topLeft.x).toBeCloseTo(-70 + (50 - 2 - 4), 6);
    expect(topLeft.y).toBeCloseTo(-40 + (30 - 2 - 5), 6);
    // 仅纵向越界时横向不动
    const bottom = revealCenter({ x: 3, y: 0 }, { ...target, y: 45 }, view);
    expect(bottom.x).toBe(3);
    expect(bottom.y).toBeCloseTo(45 - (30 - 2 - 5), 6);
    // 物品比视野更大时直接居中
    const huge = revealCenter({ x: 0, y: 0 }, { x: 20, y: -15, halfWidth: 60, halfHeight: 40 }, view);
    expect(huge).toEqual({ x: 20, y: -15 });
    // 视口无效时保持原中心
    expect(revealCenter({ x: 1, y: 2 }, target, { widthCm: 0, heightCm: 0 })).toEqual({ x: 1, y: 2 });
  });
});

describe('NudgeItemsCommand', () => {
  it('移动多个选中物品并可一步撤销 / 重做', () => {
    const scene = new Scene();
    const stack = new CommandStack();
    const a = scene.addItem({ defId: 'beaker', x: 1, y: 2 });
    const b = scene.addItem({ defId: 'flask', x: -3.5, y: 0.5 });
    const command = new NudgeItemsCommand(scene, [a, b], 0.5, -0.5, 1000);
    stack.execute(command);
    expect([a.x, a.y, b.x, b.y]).toEqual([1.5, 1.5, -3, 0]);

    expect(stack.top).toBe(command);
    stack.undo();
    expect([a.x, a.y, b.x, b.y]).toEqual([1, 2, -3.5, 0.5]);
    stack.redo();
    expect([a.x, a.y, b.x, b.y]).toEqual([1.5, 1.5, -3, 0]);
  });

  it('合并窗口内对同一组物品的连续微调并入同一条命令，撤销回到首次按键前', () => {
    const scene = new Scene();
    const stack = new CommandStack();
    const a = scene.addItem({ defId: 'beaker', x: 0, y: 0 });
    const b = scene.addItem({ defId: 'flask', x: 4, y: 0 });
    const command = new NudgeItemsCommand(scene, [a, b], 0.5, 0, 1000);
    stack.execute(command);

    // 顺序不同但集合相同也算同一组选中
    expect(command.tryMerge([b.id, a.id], 0.5, 0, 1100)).toBe(true);
    expect(command.tryMerge([a.id, b.id], 0, 2.5, 1100 + NUDGE_MERGE_WINDOW_MS)).toBe(true);
    expect([a.x, a.y, b.x, b.y]).toEqual([1, 2.5, 5, 2.5]);
    expect(stack.undoCount).toBe(1);

    stack.undo();
    expect([a.x, a.y, b.x, b.y]).toEqual([0, 0, 4, 0]);
    expect(stack.canUndo).toBe(false);
    expect(stack.canRedo).toBe(true);
  });

  it('超出合并窗口、时间回退或选中集合不同时不合并也不修改场景', () => {
    const scene = new Scene();
    const stack = new CommandStack();
    const a = scene.addItem({ defId: 'beaker', x: 0, y: 0 });
    const b = scene.addItem({ defId: 'flask', x: 4, y: 0 });
    const command = new NudgeItemsCommand(scene, [a], 0.5, 0, 2000);
    stack.execute(command);

    expect(command.tryMerge([a.id], 0.5, 0, 2000 + NUDGE_MERGE_WINDOW_MS + 1)).toBe(false);
    expect(command.tryMerge([a.id], 0.5, 0, 1999)).toBe(false);
    expect(command.tryMerge([a.id, b.id], 0.5, 0, 2100)).toBe(false);
    expect(command.tryMerge([b.id], 0.5, 0, 2100)).toBe(false);
    expect([a.x, b.x]).toEqual([0.5, 4]);
    // 恰好等于窗口边界仍可合并
    expect(command.tryMerge([a.id], 0.5, 0, 2000 + NUDGE_MERGE_WINDOW_MS)).toBe(true);
    expect(a.x).toBe(1);
  });
});
