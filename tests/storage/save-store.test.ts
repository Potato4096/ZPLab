import { SAVE_SCHEMA_VERSION, type SavedScene } from '../../src/storage/scene-snapshot';
import type { CloudSave } from '../../src/storage/cloud-saves';
import {
  AUTO_SAVE_NAME,
  LOCAL_SAVES_STORAGE_KEY,
  LocalStorageSaveStore,
  MemorySaveStore,
  SAVE_NAME_MAX_LENGTH,
  autoSaveId,
  createLocalSave,
  listLocalSaves,
  normalizeSaveName,
  openSaveStore,
  parseStoredSave,
  readAutoSave,
  removeLocalSave,
  saveCloudAsLocal,
  writeAutoSave,
  type StoredSave,
} from '../../src/storage/save-store';

class FakeStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

function sceneWith(_name: string): SavedScene {
  return {
    items: [
      {
        id: 'item-1',
        defId: 'glass-rod',
        x: 1,
        y: 2,
        rotation: 0,
        z: 0,
        state: { kind: 'plain' },
      },
    ],
    view: { centerX: 0, centerY: 0, zoom: 10 },
  };
}

describe('存档仓库（内存与 localStorage）', () => {
  it('通用存档按板块固定 id 覆盖写入并带 schemaVersion', async () => {
    const store = new MemorySaveStore();
    const first = await writeAutoSave(store, 'electricity', sceneWith('first'), 1000);
    expect(first.id).toBe(autoSaveId('electricity'));
    expect(first.kind).toBe('auto');
    expect(first.name).toBe(AUTO_SAVE_NAME);
    expect(first.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(first.savedAt).toBe(1000);

    const read = await readAutoSave(store, 'electricity');
    expect(read?.scene).toEqual(sceneWith('first'));

    // 再次写入覆盖同一份通用存档，不会产生第二条记录
    const second = await writeAutoSave(store, 'electricity', { items: [] }, 2000);
    expect(second.id).toBe(first.id);
    expect(await readAutoSave(store, 'electricity')).toMatchObject({ savedAt: 2000, scene: { items: [] } });
    expect(await listLocalSaves(store, 'electricity')).toEqual([]);

    // 不同板块互不影响
    expect(await readAutoSave(store, 'mechanics')).toBeNull();
  });

  it('本地存档支持命名、按时间倒序、按板块隔离与删除保护', async () => {
    const store = new MemorySaveStore();
    await writeAutoSave(store, 'electricity', sceneWith('auto'), 500);

    const older = await createLocalSave(store, 'electricity', '  我的   电路  ', sceneWith('old'), 1000);
    const newer = await createLocalSave(store, 'electricity', '   ', sceneWith('new'), 3000);
    const otherModule = await createLocalSave(store, 'mechanics', '斜面实验', sceneWith('mech'), 2000);

    expect(older.name).toBe('我的 电路');
    expect(newer.name).toBe('未命名实验');
    expect(older.id.startsWith('local:electricity:')).toBe(true);
    expect(otherModule.moduleId).toBe('mechanics');

    const list = await listLocalSaves(store, 'electricity');
    expect(list.map((record) => record.id)).toEqual([newer.id, older.id]);
    expect(await listLocalSaves(store, 'mechanics')).toHaveLength(1);
    expect(await listLocalSaves(store, 'inorganic')).toEqual([]);

    // 通用存档不能被本地存档删除入口移除
    expect(await removeLocalSave(store, autoSaveId('electricity'))).toBe(false);
    expect(await readAutoSave(store, 'electricity')).not.toBeNull();

    expect(await removeLocalSave(store, older.id)).toBe(true);
    expect((await listLocalSaves(store, 'electricity')).map((record) => record.id)).toEqual([newer.id]);
    expect(await removeLocalSave(store, 'not-local-id')).toBe(false);
  });

  it('保存名称规范化：去空白、合并空格、限制长度并回退默认值', () => {
    expect(normalizeSaveName('  欧姆定律   验证  ')).toBe('欧姆定律 验证');
    expect(normalizeSaveName('')).toBe('未命名实验');
    expect(normalizeSaveName('   ', '实验 1')).toBe('实验 1');
    expect(normalizeSaveName('长'.repeat(80))).toHaveLength(SAVE_NAME_MAX_LENGTH);
    expect(normalizeSaveName('x'.repeat(60), '回退')).toHaveLength(SAVE_NAME_MAX_LENGTH);
  });

  it('云存档转为本地存档：复制场景与名称，不改变云存档本身', async () => {
    const store = new MemorySaveStore();
    const cloudScene = sceneWith('cloud');
    const cloud: CloudSave = {
      id: 'cloud-1',
      moduleId: 'electricity',
      title: '串联电路',
      description: '按教材章节整理的同步实验',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十五章 电流和电路',
        section: '第3节 串联和并联',
      },
      scene: cloudScene,
    };
    const local = await saveCloudAsLocal(store, cloud, undefined, 4000);
    expect(local.kind).toBe('local');
    expect(local.name).toBe('串联电路');
    expect(local.moduleId).toBe('electricity');
    expect(local.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(local.scene).toEqual(cloudScene);
    expect(local.id).not.toBe(autoSaveId('electricity'));

    // 可在本地存档列表中读到；修改云存档源数据不影响已保存副本
    cloudScene.items.push({
      id: 'item-2',
      defId: 'glass-rod',
      x: 9,
      y: 9,
      rotation: 0,
      z: 0,
      state: { kind: 'plain' },
    });
    const list = await listLocalSaves(store, 'electricity');
    expect(list).toHaveLength(1);
    expect(list[0]?.scene.items).toHaveLength(1);

    const named = await saveCloudAsLocal(store, cloud, '  我的串联电路  ', 5000);
    expect(named.name).toBe('我的串联电路');
    expect((await listLocalSaves(store, 'electricity')).map((record) => record.id)).toEqual([named.id, local.id]);
  });

  it('localStorage 适配器持久化数据并校验 schemaVersion', async () => {
    const storage = new FakeStorage();
    const store = new LocalStorageSaveStore(storage);
    expect(store.persistent).toBe(true);

    const saved = await createLocalSave(store, 'inorganic', '酸碱实验', sceneWith('a'), 1000);
    await writeAutoSave(store, 'inorganic', sceneWith('auto'), 1100);

    const raw = JSON.parse(storage.getItem(LOCAL_SAVES_STORAGE_KEY) ?? '{}') as {
      schemaVersion?: number;
      records?: StoredSave[];
    };
    expect(raw.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(raw.records).toHaveLength(2);

    const reopened = new LocalStorageSaveStore(storage);
    expect((await listLocalSaves(reopened, 'inorganic')).map((record) => record.id)).toEqual([saved.id]);
    expect((await readAutoSave(reopened, 'inorganic'))?.scene).toEqual(sceneWith('auto'));
    expect(await reopenGet(reopened, saved.id)).toEqual(saved);

    await removeLocalSave(reopened, saved.id);
    expect(await listLocalSaves(new LocalStorageSaveStore(storage), 'inorganic')).toEqual([]);
    expect(await readAutoSave(new LocalStorageSaveStore(storage), 'inorganic')).not.toBeNull();
  });

  it('损坏的数据与旧版本数据被忽略，不抛异常', async () => {
    const storage = new FakeStorage();
    const store = new LocalStorageSaveStore(storage);

    storage.setItem(LOCAL_SAVES_STORAGE_KEY, '{not-json');
    expect(await listLocalSaves(store, 'electricity')).toEqual([]);
    expect(await readAutoSave(store, 'electricity')).toBeNull();

    // 外层版本不符：整批忽略
    const record = await createLocalSave(new MemorySaveStore(), 'electricity', '旧存档', sceneWith('old'), 1000);
    storage.setItem(
      LOCAL_SAVES_STORAGE_KEY,
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION + 1, records: [record] }),
    );
    expect(await listLocalSaves(store, 'electricity')).toEqual([]);
    expect(await store.get(record.id)).toBeNull();

    // 单条记录版本不符或结构缺失：跳过该条，保留合法条目
    const valid = await createLocalSave(new MemorySaveStore(), 'electricity', '新存档', sceneWith('new'), 2000);
    storage.setItem(
      LOCAL_SAVES_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        records: [{ ...valid, schemaVersion: 0 }, { ...valid, id: 'local:broken', scene: 'bad' }, record],
      }),
    );
    expect((await listLocalSaves(store, 'electricity')).map((entry) => entry.id)).toEqual([record.id]);

    expect(parseStoredSave({ ...record, schemaVersion: SAVE_SCHEMA_VERSION })).not.toBeNull();
    expect(parseStoredSave({ ...record, schemaVersion: 0 })).toBeNull();
    expect(parseStoredSave({ ...record, kind: 'cloud' })).toBeNull();
    expect(parseStoredSave({ ...record, savedAt: Number.NaN })).toBeNull();
    expect(parseStoredSave({ ...record, scene: { items: 'no' } })).toBeNull();
  });

  it('openSaveStore 在 IndexedDB 不可用时依次降级到 localStorage 与内存', async () => {
    const storage = new FakeStorage();
    const fallback = await openSaveStore({ indexedDB: null, localStorage: storage });
    expect(fallback).toBeInstanceOf(LocalStorageSaveStore);
    expect(fallback.persistent).toBe(true);

    const memory = await openSaveStore({ indexedDB: null, localStorage: null });
    expect(memory).toBeInstanceOf(MemorySaveStore);
    expect(memory.persistent).toBe(false);
    await writeAutoSave(memory, 'electricity', sceneWith('mem'), 100);
    expect((await readAutoSave(memory, 'electricity'))?.savedAt).toBe(100);
  });
});

async function reopenGet(store: LocalStorageSaveStore, id: string): Promise<StoredSave | null> {
  return store.get(id);
}
