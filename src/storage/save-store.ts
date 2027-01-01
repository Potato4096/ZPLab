/**
 * 存档仓库：通用存档（自动保存）与本地存档的读写，按板块隔离。
 * 底层优先 IndexedDB；不可用时退回 localStorage；都不可用时使用内存存储（仅本次会话有效）。
 * 所有持久化记录都带 schemaVersion，读取时版本不符或损坏的记录会被忽略。
 */

import { SAVE_SCHEMA_VERSION, cloneSavedScene, parseSavedScene, type SavedScene } from './scene-snapshot';
import type { CloudSave } from './cloud-saves';

export type SaveKind = 'auto' | 'local';

export const AUTO_SAVE_NAME = '通用存档';
export const SAVE_NAME_MAX_LENGTH = 40;
/** 本地实验说明的最大长度。 */
export const SAVE_NOTE_MAX_LENGTH = 60;
export const LOCAL_SAVES_STORAGE_KEY = 'zplab:saves:v1';

export interface StoredSave {
  id: string;
  moduleId: string;
  kind: SaveKind;
  name: string;
  /** 可选的一句话说明（模板用途等），旧存档没有该字段。 */
  note?: string;
  schemaVersion: number;
  savedAt: number;
  scene: SavedScene;
}

export interface SaveStore {
  /** 数据是否能跨刷新保留（IndexedDB / localStorage 为 true，内存降级为 false）。 */
  readonly persistent: boolean;
  get(id: string): Promise<StoredSave | null>;
  put(save: StoredSave): Promise<void>;
  remove(id: string): Promise<void>;
  /** 列出某板块某种类型的存档，按保存时间倒序。 */
  list(moduleId: string, kind: SaveKind): Promise<StoredSave[]>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 校验持久化记录；版本不符或关键字段缺失时返回 null。 */
export function parseStoredSave(raw: unknown): StoredSave | null {
  if (!isRecord(raw)) return null;
  if (raw.schemaVersion !== SAVE_SCHEMA_VERSION) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (typeof raw.moduleId !== 'string' || raw.moduleId.length === 0) return null;
  if (raw.kind !== 'auto' && raw.kind !== 'local') return null;
  const savedAt = typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : null;
  if (savedAt === null) return null;
  const scene = parseSavedScene(raw.scene);
  if (!scene) return null;
  const name = typeof raw.name === 'string' ? raw.name : '';
  const note = typeof raw.note === 'string' ? normalizeSaveNote(raw.note) : '';
  return {
    id: raw.id,
    moduleId: raw.moduleId,
    kind: raw.kind,
    name,
    ...(note.length > 0 ? { note } : {}),
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt,
    scene,
  };
}

function cloneStored(save: StoredSave): StoredSave {
  const note = normalizeSaveNote(save.note ?? '');
  return {
    id: save.id,
    moduleId: save.moduleId,
    kind: save.kind,
    name: save.name,
    ...(note.length > 0 ? { note } : {}),
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: save.savedAt,
    scene: cloneSavedScene(save.scene),
  };
}

function newestFirst(a: StoredSave, b: StoredSave): number {
  return b.savedAt - a.savedAt;
}

/** 内存存储：用于单元测试与浏览器存储均不可用时的降级。 */
export class MemorySaveStore implements SaveStore {
  readonly persistent = false;
  private readonly records = new Map<string, StoredSave>();

  constructor(initial: readonly StoredSave[] = []) {
    for (const record of initial) this.records.set(record.id, cloneStored(record));
  }

  async get(id: string): Promise<StoredSave | null> {
    const record = this.records.get(id);
    return record ? cloneStored(record) : null;
  }

  async put(save: StoredSave): Promise<void> {
    const record = cloneStored({ ...save, schemaVersion: SAVE_SCHEMA_VERSION });
    this.records.set(record.id, record);
  }

  async remove(id: string): Promise<void> {
    this.records.delete(id);
  }

  async list(moduleId: string, kind: SaveKind): Promise<StoredSave[]> {
    return [...this.records.values()]
      .filter((record) => record.moduleId === moduleId && record.kind === kind)
      .sort(newestFirst)
      .map(cloneStored);
  }
}

interface SaveEnvelope {
  schemaVersion: number;
  records: StoredSave[];
}

/** localStorage 适配器：数据结构为 `{ schemaVersion, records }`。 */
export class LocalStorageSaveStore implements SaveStore {
  readonly persistent = true;

  constructor(
    private readonly storage: Storage,
    private readonly key = LOCAL_SAVES_STORAGE_KEY,
  ) {}

  private readAll(): StoredSave[] {
    const raw = this.storage.getItem(this.key);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed) || parsed.schemaVersion !== SAVE_SCHEMA_VERSION || !Array.isArray(parsed.records)) {
        return [];
      }
      const records: StoredSave[] = [];
      for (const entry of parsed.records) {
        const record = parseStoredSave(entry);
        if (record) records.push(record);
      }
      return records;
    } catch {
      return [];
    }
  }

  private writeAll(records: StoredSave[]): void {
    const envelope: SaveEnvelope = { schemaVersion: SAVE_SCHEMA_VERSION, records };
    this.storage.setItem(this.key, JSON.stringify(envelope));
  }

  async get(id: string): Promise<StoredSave | null> {
    return this.readAll().find((record) => record.id === id) ?? null;
  }

  async put(save: StoredSave): Promise<void> {
    const record = cloneStored(save);
    const records = this.readAll().filter((entry) => entry.id !== record.id);
    records.push(record);
    this.writeAll(records);
  }

  async remove(id: string): Promise<void> {
    const records = this.readAll();
    const next = records.filter((record) => record.id !== id);
    if (next.length !== records.length) this.writeAll(next);
  }

  async list(moduleId: string, kind: SaveKind): Promise<StoredSave[]> {
    return this.readAll()
      .filter((record) => record.moduleId === moduleId && record.kind === kind)
      .sort(newestFirst);
  }
}

const IDB_NAME = 'zplab-saves';
const IDB_VERSION = 1;
const IDB_STORE = 'saves';

/** IndexedDB 适配器：单对象仓库 `saves`，按 id 主键，附 moduleId 索引。 */
export class IndexedDbSaveStore implements SaveStore {
  readonly persistent = true;
  private db: IDBDatabase | null = null;
  private opening: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly factory: IDBFactory,
    private readonly dbName = IDB_NAME,
  ) {}

  private open(): Promise<IDBDatabase> {
    if (this.db) return Promise.resolve(this.db);
    if (this.opening) return this.opening;
    this.opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = this.factory.open(this.dbName, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          store.createIndex('moduleId', 'moduleId', { unique: false });
        }
      };
      request.onsuccess = () => {
        this.db = request.result;
        resolve(request.result);
      };
      request.onerror = () => {
        this.opening = null;
        reject(request.error ?? new Error('打开 IndexedDB 失败'));
      };
      request.onblocked = () => {
        this.opening = null;
        reject(new Error('IndexedDB 被阻塞'));
      };
    });
    return this.opening;
  }

  /** 预先打开数据库，供启动时探测可用性。 */
  async ready(): Promise<void> {
    await this.open();
  }

  async get(id: string): Promise<StoredSave | null> {
    const db = await this.open();
    return new Promise<StoredSave | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const request = tx.objectStore(IDB_STORE).get(id);
      request.onsuccess = () => resolve(parseStoredSave(request.result));
      request.onerror = () => reject(request.error ?? new Error('读取存档失败'));
    });
  }

  async put(save: StoredSave): Promise<void> {
    const db = await this.open();
    const payload = cloneStored(save);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('保存存档失败'));
      tx.onabort = () => reject(tx.error ?? new Error('保存存档被中止'));
      tx.objectStore(IDB_STORE).put(payload);
    });
  }

  async remove(id: string): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除存档失败'));
      tx.onabort = () => reject(tx.error ?? new Error('删除存档被中止'));
      tx.objectStore(IDB_STORE).delete(id);
    });
  }

  async list(moduleId: string, kind: SaveKind): Promise<StoredSave[]> {
    const db = await this.open();
    return new Promise<StoredSave[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const request = tx.objectStore(IDB_STORE).index('moduleId').getAll(moduleId);
      request.onsuccess = () => {
        const rows: unknown[] = Array.isArray(request.result) ? request.result : [];
        const records: StoredSave[] = [];
        for (const row of rows) {
          const record = parseStoredSave(row);
          if (record && record.kind === kind) records.push(record);
        }
        resolve(records.sort(newestFirst));
      };
      request.onerror = () => reject(request.error ?? new Error('读取存档列表失败'));
    });
  }
}

export interface OpenSaveStoreOptions {
  /** 传入 null 可强制跳过 IndexedDB（测试降级路径）。 */
  indexedDB?: IDBFactory | null;
  /** 传入 null 可强制跳过 localStorage；缺省自动探测。 */
  localStorage?: Storage | null;
}

function probeLocalStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const probeKey = 'zplab:storage-probe';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return localStorage;
  } catch {
    return null;
  }
}

/** 打开可用的存档仓库：IndexedDB → localStorage → 内存。 */
export async function openSaveStore(options: OpenSaveStoreOptions = {}): Promise<SaveStore> {
  const factory =
    options.indexedDB !== undefined
      ? options.indexedDB
      : typeof indexedDB === 'undefined'
        ? null
        : indexedDB;
  if (factory) {
    try {
      const store = new IndexedDbSaveStore(factory);
      await store.ready();
      return store;
    } catch {
      // 隐私模式或被禁用时继续尝试 localStorage
    }
  }
  const storage = options.localStorage !== undefined ? options.localStorage : probeLocalStorage();
  if (storage) return new LocalStorageSaveStore(storage);
  return new MemorySaveStore();
}

/** 通用存档（自动保存）的固定 id：每个板块仅一份。 */
export function autoSaveId(moduleId: string): string {
  return `auto:${moduleId}`;
}

/** 规范化存档名：去首尾空白、合并连续空白、限制长度，空名使用回退值。 */
export function normalizeSaveName(raw: string, fallback = '未命名实验'): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, SAVE_NAME_MAX_LENGTH);
  return cleaned.length > 0 ? cleaned : fallback;
}

/** 规范化本地实验说明：去首尾空白、合并连续空白、限制长度；空说明返回空串（即不保存说明）。 */
export function normalizeSaveNote(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, SAVE_NOTE_MAX_LENGTH);
}

export async function readAutoSave(store: SaveStore, moduleId: string): Promise<StoredSave | null> {
  return store.get(autoSaveId(moduleId));
}

export async function writeAutoSave(
  store: SaveStore,
  moduleId: string,
  scene: SavedScene,
  savedAt = Date.now(),
): Promise<StoredSave> {
  const record: StoredSave = {
    id: autoSaveId(moduleId),
    moduleId,
    kind: 'auto',
    name: AUTO_SAVE_NAME,
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt,
    scene: cloneSavedScene(scene),
  };
  await store.put(record);
  return record;
}

export async function listLocalSaves(store: SaveStore, moduleId: string): Promise<StoredSave[]> {
  return store.list(moduleId, 'local');
}

let localIdCounter = 0;

function nextLocalId(moduleId: string, savedAt: number): string {
  localIdCounter += 1;
  return `local:${moduleId}:${savedAt}:${localIdCounter.toString(36)}`;
}

export async function createLocalSave(
  store: SaveStore,
  moduleId: string,
  name: string,
  scene: SavedScene,
  savedAt = Date.now(),
  note = '',
): Promise<StoredSave> {
  const cleanedNote = normalizeSaveNote(note);
  const record: StoredSave = {
    id: nextLocalId(moduleId, savedAt),
    moduleId,
    kind: 'local',
    name: normalizeSaveName(name),
    ...(cleanedNote.length > 0 ? { note: cleanedNote } : {}),
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt,
    scene: cloneSavedScene(scene),
  };
  await store.put(record);
  return record;
}

/**
 * 重命名本地存档并可选更新说明；不改变场景内容与保存时间（列表排序不变）。
 * 非本地存档、记录不存在或板块不符时返回 null。
 */
export async function renameLocalSave(
  store: SaveStore,
  id: string,
  name: string,
  note?: string,
): Promise<StoredSave | null> {
  if (!id.startsWith('local:')) return null;
  const current = await store.get(id);
  if (!current || current.kind !== 'local') return null;
  const cleanedName = normalizeSaveName(name, current.name);
  const cleanedNote = normalizeSaveNote(note ?? current.note ?? '');
  const record: StoredSave = {
    ...current,
    name: cleanedName,
    ...(cleanedNote.length > 0 ? { note: cleanedNote } : {}),
  };
  if (cleanedNote.length === 0) delete record.note;
  await store.put(record);
  return cloneStored(record);
}

/**
 * 用新的场景内容覆盖更新本地存档（保留名称、说明与 id），保存时间更新为当前时间。
 * 非本地存档或记录不存在时返回 null。
 */
export async function overwriteLocalSave(
  store: SaveStore,
  id: string,
  scene: SavedScene,
  savedAt = Date.now(),
): Promise<StoredSave | null> {
  if (!id.startsWith('local:')) return null;
  const current = await store.get(id);
  if (!current || current.kind !== 'local') return null;
  const record: StoredSave = {
    ...current,
    savedAt,
    schemaVersion: SAVE_SCHEMA_VERSION,
    scene: cloneSavedScene(scene),
  };
  await store.put(record);
  return cloneStored(record);
}

/** 删除本地存档；通用存档（auto）不允许通过此入口删除。 */
export async function removeLocalSave(store: SaveStore, id: string): Promise<boolean> {
  if (!id.startsWith('local:')) return false;
  await store.remove(id);
  return true;
}

/** 把云存档转为本地存档（复制一份场景，云端数据保持不变）。 */
export async function saveCloudAsLocal(
  store: SaveStore,
  cloud: CloudSave,
  name?: string,
  savedAt = Date.now(),
): Promise<StoredSave> {
  return createLocalSave(store, cloud.moduleId, name ?? cloud.title, cloud.scene, savedAt);
}
