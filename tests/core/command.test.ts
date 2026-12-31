
import { CommandStack, type Command } from '../../src/core/command';

function makeCommand(name: string, log: string[]): Command {
  return {
    label: name,
    execute: () => log.push(`do:${name}`),
    undo: () => log.push(`undo:${name}`),
  };
}

describe('CommandStack', () => {
  it('执行、撤销、重做按栈顺序工作', () => {
    const log: string[] = [];
    const stack = new CommandStack();
    stack.execute(makeCommand('a', log));
    stack.execute(makeCommand('b', log));
    expect(log).toEqual(['do:a', 'do:b']);
    expect(stack.canUndo).toBe(true);
    expect(stack.canRedo).toBe(false);

    expect(stack.undo()).toBe(true);
    expect(stack.undo()).toBe(true);
    expect(stack.undo()).toBe(false);
    expect(log).toEqual(['do:a', 'do:b', 'undo:b', 'undo:a']);
    expect(stack.canRedo).toBe(true);

    expect(stack.redo()).toBe(true);
    expect(log.at(-1)).toBe('do:a');
  });

  it('执行新命令后清空重做栈', () => {
    const log: string[] = [];
    const stack = new CommandStack();
    stack.execute(makeCommand('a', log));
    stack.undo();
    stack.execute(makeCommand('b', log));
    expect(stack.canRedo).toBe(false);
    expect(stack.redoCount).toBe(0);
  });

  it('超过上限时丢弃最早的撤销记录', () => {
    const log: string[] = [];
    const stack = new CommandStack(2);
    stack.execute(makeCommand('a', log));
    stack.execute(makeCommand('b', log));
    stack.execute(makeCommand('c', log));
    expect(stack.undoCount).toBe(2);
    stack.undo();
    stack.undo();
    expect(stack.canUndo).toBe(false);
    expect(log).toEqual(['do:a', 'do:b', 'do:c', 'undo:c', 'undo:b']);
  });

  it('命令执行抛错时不入栈', () => {
    const stack = new CommandStack();
    const broken: Command = {
      label: 'broken',
      execute: () => {
        throw new Error('boom');
      },
      undo: vi.fn(),
    };
    expect(() => stack.execute(broken)).toThrow('boom');
    expect(stack.canUndo).toBe(false);
  });

  it('top 指向撤销栈顶命令，栈空或全部撤销后为 undefined', () => {
    const stack = new CommandStack();
    expect(stack.top).toBeUndefined();
    const a = makeCommand('a', []);
    const b = makeCommand('b', []);
    stack.execute(a);
    expect(stack.top).toBe(a);
    stack.execute(b);
    expect(stack.top).toBe(b);
    stack.undo();
    expect(stack.top).toBe(a);
    stack.undo();
    expect(stack.top).toBeUndefined();
  });

  it('clear 清空两个栈', () => {
    const stack = new CommandStack();
    stack.execute(makeCommand('a', []));
    stack.undo();
    stack.clear();
    expect(stack.canUndo).toBe(false);
    expect(stack.canRedo).toBe(false);
  });
});
