/** 命令模式与撤销/重做栈。所有会改变场景且需要撤销的操作都封装为命令。 */

export interface Command {
  /** 用于界面提示的命令名称。 */
  readonly label: string;
  execute(): void;
  undo(): void;
}

export class CommandStack {
  private readonly undoStack: Command[] = [];
  private readonly redoStack: Command[] = [];
  private readonly limit: number;

  constructor(limit = 100) {
    if (limit < 1) throw new Error('撤销栈上限必须大于 0');
    this.limit = limit;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  /** 撤销栈顶命令（没有则为 undefined）；调用方可据此判断连续操作能否并入上一条命令。 */
  get top(): Command | undefined {
    return this.undoStack[this.undoStack.length - 1];
  }

  /** 执行命令并压入撤销栈；执行抛错时不会入栈。 */
  execute(command: Command): void {
    command.execute();
    this.undoStack.push(command);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo(): boolean {
    const command = this.undoStack.pop();
    if (!command) return false;
    command.undo();
    this.redoStack.push(command);
    return true;
  }

  redo(): boolean {
    const command = this.redoStack.pop();
    if (!command) return false;
    command.execute();
    this.undoStack.push(command);
    return true;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
