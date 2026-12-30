/**
 * 通用存档自动保存：监听场景变化，防抖后把当前场景写入本板块的通用存档。
 * 载入其他存档期间可暂停监听，载入完成后再恢复并立即写入一次。
 */

import type { Scene } from '../core/scene';
import type { SavedScene } from './scene-snapshot';
import { writeAutoSave, type SaveStore } from './save-store';

export type AutoSaveStatus = 'idle' | 'pending' | 'saved' | 'error';

export interface AutoSaveState {
  status: AutoSaveStatus;
  /** 最近一次成功保存的时间戳（毫秒）；从未保存为 null。 */
  savedAt: number | null;
}

export interface SceneAutoSaverOptions {
  scene: Scene;
  moduleId: string;
  store: SaveStore;
  /** 获取当前待保存的场景快照（由界面层结合相机视野生成）。 */
  capture: () => SavedScene;
  /** 防抖时长，默认 500 ms。 */
  debounceMs?: number;
  now?: () => number;
  initialSavedAt?: number | null;
  onState?: (state: AutoSaveState) => void;
}

export class SceneAutoSaver {
  private readonly scene: Scene;
  private readonly moduleId: string;
  private readonly store: SaveStore;
  private readonly capture: () => SavedScene;
  private readonly debounceMs: number;
  private readonly now: () => number;
  private readonly onState: ((state: AutoSaveState) => void) | undefined;

  private state: AutoSaveState;
  private readonly eventOffs: Array<() => void> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private suspended = false;
  private disposed = false;
  private started = false;

  constructor(options: SceneAutoSaverOptions) {
    this.scene = options.scene;
    this.moduleId = options.moduleId;
    this.store = options.store;
    this.capture = options.capture;
    this.debounceMs = options.debounceMs ?? 500;
    this.now = options.now ?? Date.now;
    this.onState = options.onState;
    const savedAt = options.initialSavedAt ?? null;
    this.state = { status: savedAt === null ? 'idle' : 'saved', savedAt };
  }

  getState(): AutoSaveState {
    return { ...this.state };
  }

  /** 开始监听场景变化；重复调用无效。 */
  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const schedule = (): void => this.schedule();
    this.eventOffs.push(
      this.scene.events.on('item:add', schedule),
      this.scene.events.on('item:remove', schedule),
      this.scene.events.on('item:move', schedule),
      this.scene.events.on('item:change', schedule),
      this.scene.events.on('scene:clear', schedule),
    );
  }

  /** 暂停自动保存（例如载入存档过程中），期间不安排新的保存。 */
  suspend(): void {
    this.suspended = true;
    this.cancelTimer();
  }

  resume(): void {
    this.suspended = false;
  }

  /** 安排一次防抖保存；多次连续改动只保留最后一次。 */
  schedule(): void {
    if (this.suspended || this.disposed) return;
    this.cancelTimer();
    this.setState({ status: 'pending', savedAt: this.state.savedAt });
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  /** 立即保存当前场景；多次调用按顺序串行写入，返回值在本次写入完成后兑现。 */
  flush(): Promise<void> {
    this.cancelTimer();
    const run = async (): Promise<void> => {
      try {
        const scene = this.capture();
        const savedAt = this.now();
        await writeAutoSave(this.store, this.moduleId, scene, savedAt);
        this.setState({ status: 'saved', savedAt });
      } catch (error) {
        console.warn('自动保存失败', error);
        this.setState({ status: 'error', savedAt: this.state.savedAt });
      }
    };
    this.chain = this.chain.then(run, run);
    return this.chain;
  }

  /** 停止监听并把尚未保存的改动写入存储。 */
  dispose(): Promise<void> {
    if (this.disposed) return this.chain;
    this.disposed = true;
    this.suspended = true;
    this.cancelTimer();
    for (const off of this.eventOffs.splice(0)) off();
    return this.flush();
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private setState(next: AutoSaveState): void {
    this.state = next;
    this.onState?.({ ...next });
  }
}
