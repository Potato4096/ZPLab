import { Scene } from '../../src/core/scene';
import {
  MemorySaveStore,
  readAutoSave,
  type SaveStore,
  type StoredSave,
} from '../../src/storage/save-store';
import { SceneAutoSaver, type AutoSaveState } from '../../src/storage/auto-save';
import { serializeScene } from '../../src/storage/scene-snapshot';

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('通用存档自动保存', () => {
  it('场景变化后防抖保存，连续改动合并为一次写入并记录保存时间', async () => {
    vi.useFakeTimers();
    try {
      const scene = new Scene();
      const base = new MemorySaveStore();
      const puts: StoredSave[] = [];
      const store: SaveStore = {
        persistent: false,
        get: (id) => base.get(id),
        put: async (save) => {
          puts.push(save);
          await base.put(save);
        },
        remove: (id) => base.remove(id),
        list: (moduleId, kind) => base.list(moduleId, kind),
      };
      const states: AutoSaveState[] = [];
      const saver = new SceneAutoSaver({
        scene,
        moduleId: 'inorganic',
        store,
        capture: () => serializeScene(scene),
        debounceMs: 50,
        now: () => 5000,
        onState: (state) => states.push(state),
      });
      expect(saver.getState()).toEqual({ status: 'idle', savedAt: null });

      saver.start();
      scene.addItem({ defId: 'glass-rod', x: 0, y: 0 });
      expect(saver.getState()).toEqual({ status: 'pending', savedAt: null });
      await vi.advanceTimersByTimeAsync(30);
      scene.addItem({ defId: 'beaker', x: 5, y: 0 });
      await vi.advanceTimersByTimeAsync(30);
      // 第二次改动把防抖计时重置，此时还未写入
      expect(puts).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(25);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(puts).toHaveLength(1);
      expect(puts[0]?.id).toBe('auto:inorganic');
      expect(puts[0]?.savedAt).toBe(5000);
      expect(puts[0]?.scene.items).toHaveLength(2);
      expect(saver.getState()).toEqual({ status: 'saved', savedAt: 5000 });
      expect(states.at(-1)).toEqual({ status: 'saved', savedAt: 5000 });
      expect((await base.get('auto:inorganic'))?.scene.items).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('暂停期间不安排保存，恢复后可立即写入当前场景', async () => {
    const scene = new Scene();
    const store = new MemorySaveStore();
    const saver = new SceneAutoSaver({
      scene,
      moduleId: 'electricity',
      store,
      capture: () => serializeScene(scene),
      debounceMs: 5,
    });
    saver.start();
    saver.suspend();
    scene.addItem({ defId: 'battery', x: 0, y: 0, state: { kind: 'circuit', circuit: {} } });
    await wait(25);
    expect(saver.getState().status).toBe('idle');
    expect(await readAutoSave(store, 'electricity')).toBeNull();

    saver.resume();
    await saver.flush();
    const restored = await readAutoSave(store, 'electricity');
    expect(restored?.scene.items.map((item) => item.defId)).toEqual(['battery']);
    expect(saver.getState().status).toBe('saved');
  });

  it('dispose 会先写入未保存的改动，之后不再响应场景事件', async () => {
    const scene = new Scene();
    const store = new MemorySaveStore();
    const saver = new SceneAutoSaver({
      scene,
      moduleId: 'mechanics',
      store,
      capture: () => serializeScene(scene),
      debounceMs: 30,
    });
    saver.start();
    scene.addItem({ defId: 'cart', x: 0, y: 0 });
    expect(saver.getState().status).toBe('pending');

    await saver.dispose();
    expect((await readAutoSave(store, 'mechanics'))?.scene.items.map((item) => item.defId)).toEqual(['cart']);

    scene.addItem({ defId: 'block', x: 4, y: 0 });
    await wait(50);
    expect((await readAutoSave(store, 'mechanics'))?.scene.items).toHaveLength(1);
  });

  it('已有通用存档时初始状态显示上次保存时间；写入失败时标记错误而不抛出', async () => {
    const scene = new Scene();
    const failing: SaveStore = {
      persistent: false,
      get: async () => null,
      put: async () => {
        throw new Error('quota');
      },
      remove: async () => undefined,
      list: async () => [],
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const saver = new SceneAutoSaver({
        scene,
        moduleId: 'electricity',
        store: failing,
        capture: () => serializeScene(scene),
        initialSavedAt: 1234,
      });
      expect(saver.getState()).toEqual({ status: 'saved', savedAt: 1234 });
      await expect(saver.flush()).resolves.toBeUndefined();
      expect(saver.getState()).toEqual({ status: 'error', savedAt: 1234 });
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
