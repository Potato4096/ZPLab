/** 存档面板：展示通用存档（自动保存）状态，管理本地存档、只读教材同步实验（云存档）与模板文件的导出 / 导入。 */

import type { AutoSaveState } from '../storage/auto-save';
import type { CloudSave } from '../storage/cloud-saves';
import {
  buildTemplateFileName,
  checkTemplateModule,
  createTemplateFile,
  normalizeTemplateTitle,
  parseTemplateFile,
  serializeTemplateFile,
  TEMPLATE_FILE_MAX_BYTES,
} from '../storage/scene-file';
import {
  createLocalSave,
  listLocalSaves,
  normalizeSaveName,
  removeLocalSave,
  SAVE_NAME_MAX_LENGTH,
  type SaveStore,
  type StoredSave,
} from '../storage/save-store';
import type { RestoreResult, SavedScene } from '../storage/scene-snapshot';
import { ICON } from './icons';

export type SceneOrigin =
  | { kind: 'auto' }
  | { kind: 'local'; id: string; name: string }
  | { kind: 'cloud'; id: string; name: string };

export interface SavePanelOptions {
  layer: HTMLElement;
  moduleId: string;
  store: SaveStore;
  cloudSaves: readonly CloudSave[];
  /** 获取当前实验台的场景快照，用于保存为本地存档。 */
  captureScene(): SavedScene;
  /** 把快照载入实验台（由界面层负责重置历史、视野与自动保存）。 */
  applyScene(scene: SavedScene): RestoreResult;
  /** 清空当前实验台（可撤销）。 */
  clearBench(): void;
  getAutoState(): AutoSaveState;
  /** 在实验台上显示一条短提示（面板关闭后使用）。 */
  notify(message: string): void;
  onOpenChange?(open: boolean): void;
}

export interface SavePanelHandle {
  open(): Promise<void>;
  close(): void;
  setAutoState(state: AutoSaveState): void;
  readonly isOpen: boolean;
  destroy(): void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function isSameDay(date: Date, now: Date): boolean {
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function formatAutoTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  return isSameDay(date, now) ? time : `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}

function formatSavedTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return isSameDay(date, now) ? `今天 ${time}` : `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}

/** 通过临时链接触发浏览器下载文本文件（纯本地，不请求服务器）。 */
function downloadTextFile(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createSavePanel(options: SavePanelOptions): SavePanelHandle {
  const { layer, store, moduleId, cloudSaves } = options;
  let opened = false;
  let destroyed = false;
  let localSaves: StoredSave[] = [];
  let origin: SceneOrigin = { kind: 'auto' };
  let autoState: AutoSaveState = options.getAutoState();
  let busy = false;
  let pendingDeleteId: string | null = null;
  let deleteTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingClear = false;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  layer.innerHTML = `
    <div class="save-dialog" role="dialog" aria-modal="true" aria-labelledby="save-dialog-title" tabindex="-1">
      <header class="save-dialog__head">
        <div>
          <p class="save-dialog__eyebrow">实验存档</p>
          <h2 class="save-dialog__title" id="save-dialog-title">存档</h2>
        </div>
        <button class="save-dialog__close" type="button" data-save-action="close" aria-label="关闭存档面板">${ICON.close}</button>
      </header>
      <p class="save-feedback" data-save="feedback" role="status" aria-live="polite" hidden></p>
      <div class="save-dialog__scroll">
        <section class="save-card save-card--auto">
          <div class="save-card__head">
            <h3>通用存档</h3>
            <span class="save-status" data-save="auto-status" data-status="idle">改动后自动保存</span>
          </div>
          <p class="save-card__desc">当前实验台会随时自动保存到本浏览器，下次进入该板块时自动恢复，无需手动操作。</p>
          ${store.persistent ? '' : '<p class="save-warning">当前浏览器无法持久保存数据，存档只在本次打开有效。</p>'}
          <p class="save-origin" data-save="origin" hidden></p>
        </section>
        <section class="save-card">
          <h3>保存为本地存档</h3>
          <form class="save-form" data-save="form">
            <input class="save-input" data-save="name-input" type="text" maxlength="${SAVE_NAME_MAX_LENGTH}" placeholder="给当前实验起个名字" aria-label="本地存档名称" autocomplete="off">
            <button class="save-btn save-btn--primary" type="submit" data-save="submit">存为本地存档</button>
          </form>
          <p class="save-hint">本地存档保存在当前浏览器中，可以随时读取或删除。</p>
        </section>
        <section class="save-card">
          <h3>导出与导入模板</h3>
          <p class="save-card__desc">把当前实验台导出为模板文件（.zplab.json）分享给同学，或在其他设备导入；文件只在本机读写，不会上传。</p>
          <form class="save-form" data-save="template-form">
            <input class="save-input" data-save="template-title" type="text" maxlength="${SAVE_NAME_MAX_LENGTH}" placeholder="模板名称（可选）" aria-label="模板名称" autocomplete="off">
            <button class="save-btn save-btn--primary" type="submit" data-save="export">导出模板</button>
          </form>
          <div class="save-transfer">
            <button class="save-btn" type="button" data-save="import">导入模板文件…</button>
            <span class="save-hint">导入后载入实验台并另存为本地存档</span>
          </div>
          <input data-save="template-file" type="file" accept=".json,application/json" aria-label="选择模板文件" hidden>
        </section>
        <section class="save-card">
          <div class="save-card__head">
            <h3>本地存档</h3>
            <span class="save-count" data-save="local-count"></span>
          </div>
          <div class="save-list" data-save="local-list"></div>
        </section>
        <section class="save-card">
          <div class="save-card__head">
            <h3>教材同步实验</h3>
            <span class="save-count" data-save="cloud-count"></span>
          </div>
          <p class="save-card__desc">按人教版教材章节同步整理的只读实验，读取后可在实验台上动手操作，并另存为本地存档。</p>
          <div class="save-list" data-save="cloud-list"></div>
        </section>
      </div>
      <footer class="save-dialog__foot">
        <button class="save-link-danger" type="button" data-save="clear">清空当前实验台</button>
        <span class="save-foot-note">清空后可通过撤销恢复</span>
      </footer>
    </div>
  `;

  const dialog = requireEl<HTMLElement>(layer, '.save-dialog');
  const closeBtn = requireEl<HTMLButtonElement>(layer, '[data-save-action="close"]');
  const feedbackEl = requireEl<HTMLElement>(layer, '[data-save="feedback"]');
  const statusEl = requireEl<HTMLElement>(layer, '[data-save="auto-status"]');
  const originEl = requireEl<HTMLElement>(layer, '[data-save="origin"]');
  const formEl = requireEl<HTMLFormElement>(layer, '[data-save="form"]');
  const inputEl = requireEl<HTMLInputElement>(layer, '[data-save="name-input"]');
  const submitBtn = requireEl<HTMLButtonElement>(layer, '[data-save="submit"]');
  const localCountEl = requireEl<HTMLElement>(layer, '[data-save="local-count"]');
  const localListEl = requireEl<HTMLElement>(layer, '[data-save="local-list"]');
  const cloudCountEl = requireEl<HTMLElement>(layer, '[data-save="cloud-count"]');
  const cloudListEl = requireEl<HTMLElement>(layer, '[data-save="cloud-list"]');
  const clearBtn = requireEl<HTMLButtonElement>(layer, '[data-save="clear"]');
  const templateFormEl = requireEl<HTMLFormElement>(layer, '[data-save="template-form"]');
  const templateTitleEl = requireEl<HTMLInputElement>(layer, '[data-save="template-title"]');
  const exportBtn = requireEl<HTMLButtonElement>(layer, '[data-save="export"]');
  const importBtn = requireEl<HTMLButtonElement>(layer, '[data-save="import"]');
  const templateFileEl = requireEl<HTMLInputElement>(layer, '[data-save="template-file"]');

  function renderAutoStatus(): void {
    statusEl.dataset.status = autoState.status;
    if (autoState.status === 'pending') {
      statusEl.textContent = '正在保存…';
    } else if (autoState.status === 'error') {
      statusEl.textContent = '自动保存失败';
    } else if (autoState.status === 'saved' && autoState.savedAt !== null) {
      statusEl.textContent = `已自动保存 · ${formatAutoTime(autoState.savedAt)}`;
    } else {
      statusEl.textContent = '改动后自动保存';
    }
  }

  function renderOrigin(): void {
    if (origin.kind === 'auto') {
      originEl.hidden = true;
      originEl.textContent = '';
      originEl.removeAttribute('data-kind');
      return;
    }
    originEl.hidden = false;
    originEl.dataset.kind = origin.kind;
    originEl.textContent =
      origin.kind === 'cloud'
        ? `当前场景来自教材同步实验《${origin.name}》，读取后可保存为本地存档。`
        : `当前场景来自本地存档《${origin.name}》。`;
  }

  function renderLocalList(): void {
    localCountEl.textContent = localSaves.length > 0 ? `${localSaves.length} 个` : '';
    if (localSaves.length === 0) {
      localListEl.innerHTML = '<p class="save-empty">还没有本地存档。给当前实验起个名字保存，之后可随时读取。</p>';
      return;
    }
    localListEl.innerHTML = localSaves
      .map((record) => {
        const isCurrent = origin.kind === 'local' && origin.id === record.id;
        const isDeleting = pendingDeleteId === record.id;
        return `
          <div class="save-row" data-local-id="${escapeHtml(record.id)}">
            <div class="save-row__main">
              <span class="save-row__name">${escapeHtml(record.name)}${isCurrent ? '<span class="save-tag">当前</span>' : ''}</span>
              <span class="save-row__meta">${record.scene.items.length} 件物品 · ${formatSavedTime(record.savedAt)}</span>
            </div>
            <div class="save-row__actions">
              <button class="save-btn save-btn--small" type="button" data-save-action="load-local" data-save-id="${escapeHtml(record.id)}">读取</button>
              <button class="save-btn save-btn--small save-btn--danger${isDeleting ? ' is-confirming' : ''}" type="button" data-save-action="delete-local" data-save-id="${escapeHtml(record.id)}">${isDeleting ? '确认删除' : '删除'}</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderCloudList(): void {
    cloudCountEl.textContent = cloudSaves.length > 0 ? `${cloudSaves.length} 个` : '';
    if (cloudSaves.length === 0) {
      cloudListEl.innerHTML = '<p class="save-empty">该板块暂无教材同步实验。</p>';
      return;
    }
    const groups = new Map<string, { title: string; items: CloudSave[] }>();
    for (const cloud of cloudSaves) {
      const key = `${cloud.textbook.stage}|${cloud.textbook.edition}|${cloud.textbook.volume}`;
      const title = `${cloud.textbook.stage} · ${cloud.textbook.edition} · ${cloud.textbook.volume}`;
      const group = groups.get(key) ?? { title, items: [] };
      group.items.push(cloud);
      groups.set(key, group);
    }
    const html: string[] = [];
    for (const group of groups.values()) {
      html.push(
        `<div class="save-group__head"><span class="save-group__title">${escapeHtml(group.title)}</span><span class="save-group__count">${group.items.length} 个</span></div>`,
      );
      for (const cloud of group.items) {
        const isCurrent = origin.kind === 'cloud' && origin.id === cloud.id;
        html.push(`
          <div class="save-row" data-cloud-id="${escapeHtml(cloud.id)}">
            <div class="save-row__main">
              <span class="save-row__name">${escapeHtml(cloud.title)}${isCurrent ? '<span class="save-tag">当前</span>' : ''}</span>
              <span class="save-row__textbook">${escapeHtml(cloud.textbook.chapter)} · ${escapeHtml(cloud.textbook.section)}</span>
              <span class="save-row__meta">${cloud.scene.items.length} 件物品${cloud.description ? ` · ${escapeHtml(cloud.description)}` : ''}</span>
            </div>
            <div class="save-row__actions">
              <button class="save-btn save-btn--small" type="button" data-save-action="load-cloud" data-cloud-id="${escapeHtml(cloud.id)}">读取</button>
            </div>
          </div>
        `);
      }
    }
    cloudListEl.innerHTML = html.join('');
  }

  function showFeedback(message: string): void {
    feedbackEl.hidden = false;
    feedbackEl.textContent = message;
    if (feedbackTimer !== null) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedbackTimer = null;
      feedbackEl.hidden = true;
    }, 3600);
  }

  function clearDeleteTimer(): void {
    if (deleteTimer !== null) {
      clearTimeout(deleteTimer);
      deleteTimer = null;
    }
  }

  function clearRenameConfirm(): void {
    clearDeleteTimer();
    if (pendingDeleteId !== null) {
      pendingDeleteId = null;
      renderLocalList();
    }
  }

  async function refreshLocal(): Promise<void> {
    try {
      localSaves = await listLocalSaves(store, moduleId);
    } catch {
      localSaves = [];
    }
    if (!opened || destroyed) return;
    if (origin.kind === 'local') {
      const currentId = origin.id;
      if (!localSaves.some((record) => record.id === currentId)) origin = { kind: 'auto' };
    }
    renderLocalList();
    renderOrigin();
  }

  async function handleSaveLocal(): Promise<void> {
    if (busy) return;
    busy = true;
    submitBtn.disabled = true;
    try {
      const fallback = `实验 ${localSaves.length + 1}`;
      const name = normalizeSaveName(inputEl.value, fallback);
      const record = await createLocalSave(store, moduleId, name, options.captureScene());
      localSaves = [record, ...localSaves.filter((entry) => entry.id !== record.id)];
      inputEl.value = '';
      origin = { kind: 'local', id: record.id, name: record.name };
      pendingDeleteId = null;
      clearDeleteTimer();
      renderLocalList();
      renderOrigin();
      renderCloudList();
      showFeedback(`已保存为本地存档《${record.name}》`);
    } catch {
      showFeedback('保存失败：浏览器存储不可用或空间不足');
    } finally {
      busy = false;
      submitBtn.disabled = false;
    }
  }

  function handleLoadLocal(id: string): void {
    const record = localSaves.find((entry) => entry.id === id);
    if (!record) return;
    const result = options.applyScene(record.scene);
    origin = { kind: 'local', id: record.id, name: record.name };
    close();
    const skipped = result.skipped > 0 ? `（跳过 ${result.skipped} 件未知物品）` : '';
    options.notify(`已读取本地存档《${record.name}》${skipped}`);
  }

  function handleLoadCloud(id: string): void {
    const cloud = cloudSaves.find((entry) => entry.id === id);
    if (!cloud) return;
    const result = options.applyScene(cloud.scene);
    origin = { kind: 'cloud', id: cloud.id, name: cloud.title };
    inputEl.value = cloud.title.slice(0, SAVE_NAME_MAX_LENGTH);
    renderOrigin();
    renderLocalList();
    renderCloudList();
    const skipped = result.skipped > 0 ? `（跳过 ${result.skipped} 件未知物品）` : '';
    showFeedback(`已读取教材同步实验《${cloud.title}》${skipped}，可点击「存为本地存档」保存到本地`);
  }

  async function handleDeleteLocal(id: string): Promise<void> {
    if (pendingDeleteId !== id) {
      pendingDeleteId = id;
      renderLocalList();
      clearDeleteTimer();
      deleteTimer = setTimeout(() => {
        deleteTimer = null;
        if (pendingDeleteId === id) {
          pendingDeleteId = null;
          renderLocalList();
        }
      }, 3500);
      return;
    }
    clearDeleteTimer();
    pendingDeleteId = null;
    const target = localSaves.find((entry) => entry.id === id);
    try {
      const removed = await removeLocalSave(store, id);
      if (!removed) return;
      localSaves = localSaves.filter((entry) => entry.id !== id);
      if (origin.kind === 'local' && origin.id === id) origin = { kind: 'auto' };
      renderLocalList();
      renderOrigin();
      showFeedback(target ? `已删除本地存档《${target.name}》` : '已删除本地存档');
    } catch {
      renderLocalList();
      showFeedback('删除失败：浏览器存储不可用');
    }
  }

  function resetClearConfirm(): void {
    pendingClear = false;
    if (clearTimer !== null) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
    clearBtn.textContent = '清空当前实验台';
    clearBtn.classList.remove('is-confirming');
  }

  function handleClear(): void {
    if (!pendingClear) {
      pendingClear = true;
      clearBtn.textContent = '确认清空实验台？';
      clearBtn.classList.add('is-confirming');
      clearTimer = setTimeout(resetClearConfirm, 3500);
      return;
    }
    resetClearConfirm();
    if (options.captureScene().items.length === 0) {
      showFeedback('实验台已经是空的');
      return;
    }
    options.clearBench();
    origin = { kind: 'auto' };
    inputEl.value = '';
    renderOrigin();
    renderLocalList();
    renderCloudList();
    showFeedback('已清空实验台，关闭面板后可撤销恢复');
  }

  function setTransferDisabled(disabled: boolean): void {
    exportBtn.disabled = disabled;
    importBtn.disabled = disabled;
  }

  function handleExport(): void {
    if (busy) return;
    const scene = options.captureScene();
    if (scene.items.length === 0) {
      showFeedback('实验台是空的，没有可导出的内容');
      return;
    }
    const title = normalizeTemplateTitle(templateTitleEl.value);
    const template = createTemplateFile(moduleId, title, scene);
    const text = serializeTemplateFile(template);
    const limitKb = Math.round(TEMPLATE_FILE_MAX_BYTES / 1024);
    if (text.length > TEMPLATE_FILE_MAX_BYTES) {
      showFeedback(`实验内容超过 ${limitKb} KB，无法导出为模板文件`);
      return;
    }
    downloadTextFile(buildTemplateFileName(moduleId, title), text);
    showFeedback(`已导出模板《${template.title}》（${template.scene.items.length} 件物品）`);
  }

  async function handleImportFile(file: File): Promise<void> {
    if (busy) return;
    const limitKb = Math.round(TEMPLATE_FILE_MAX_BYTES / 1024);
    if (file.size > TEMPLATE_FILE_MAX_BYTES) {
      showFeedback(`模板文件过大（超过 ${limitKb} KB），无法导入`);
      return;
    }
    busy = true;
    setTransferDisabled(true);
    try {
      let text: string;
      try {
        text = await file.text();
      } catch {
        showFeedback('导入失败：无法读取所选文件');
        return;
      }
      const parsed = parseTemplateFile(text);
      if (!parsed.ok) {
        showFeedback(parsed.error);
        return;
      }
      const mismatch = checkTemplateModule(parsed.template, moduleId);
      if (mismatch) {
        showFeedback(mismatch);
        return;
      }
      const record = await createLocalSave(store, moduleId, parsed.template.title, parsed.template.scene);
      localSaves = [record, ...localSaves.filter((entry) => entry.id !== record.id)];
      const result = options.applyScene(record.scene);
      origin = { kind: 'local', id: record.id, name: record.name };
      inputEl.value = record.name;
      pendingDeleteId = null;
      clearDeleteTimer();
      close();
      const skipped = result.skipped > 0 ? `（跳过 ${result.skipped} 件本板块不支持的物品）` : '';
      options.notify(`已导入模板《${record.name}》：${result.added} 件物品${skipped}`);
    } catch {
      showFeedback('导入失败：浏览器存储不可用或空间不足');
    } finally {
      busy = false;
      setTransferDisabled(false);
    }
  }

  function handleTemplateSubmit(event: SubmitEvent): void {
    event.preventDefault();
    handleExport();
  }

  function handleImportClick(): void {
    if (busy) return;
    templateFileEl.value = '';
    templateFileEl.click();
  }

  function handleTemplateFileChange(): void {
    const file = templateFileEl.files?.[0];
    if (file) void handleImportFile(file);
  }

  function handleClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target === layer) {
      close();
      return;
    }
    const actionEl = target.closest<HTMLElement>('[data-save-action]');
    if (!actionEl || !layer.contains(actionEl)) return;
    const action = actionEl.dataset.saveAction;
    if (action === 'close') {
      close();
    } else if (action === 'load-local') {
      const id = actionEl.dataset.saveId;
      if (id) handleLoadLocal(id);
    } else if (action === 'delete-local') {
      const id = actionEl.dataset.saveId;
      if (id) void handleDeleteLocal(id);
    } else if (action === 'load-cloud') {
      const id = actionEl.dataset.cloudId;
      if (id) handleLoadCloud(id);
    }
  }

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    void handleSaveLocal();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(
      (element) => !element.hidden && element.offsetParent !== null,
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleClearClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-save="clear"]')) handleClear();
  }

  layer.addEventListener('click', handleClick);
  clearBtn.addEventListener('click', handleClearClick);
  formEl.addEventListener('submit', handleSubmit);
  templateFormEl.addEventListener('submit', handleTemplateSubmit);
  importBtn.addEventListener('click', handleImportClick);
  templateFileEl.addEventListener('change', handleTemplateFileChange);
  layer.addEventListener('keydown', handleKeyDown);

  function close(): void {
    if (!opened) return;
    opened = false;
    layer.hidden = true;
    resetClearConfirm();
    clearRenameConfirm();
    feedbackEl.hidden = true;
    if (feedbackTimer !== null) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    options.onOpenChange?.(false);
  }

  async function open(): Promise<void> {
    if (opened || destroyed) return;
    opened = true;
    pendingDeleteId = null;
    resetClearConfirm();
    feedbackEl.hidden = true;
    layer.hidden = false;
    renderAutoStatus();
    renderOrigin();
    renderLocalList();
    renderCloudList();
    options.onOpenChange?.(true);
    await refreshLocal();
    if (opened && !destroyed) closeBtn.focus({ preventScroll: true });
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    opened = false;
    clearDeleteTimer();
    if (clearTimer !== null) clearTimeout(clearTimer);
    if (feedbackTimer !== null) clearTimeout(feedbackTimer);
    layer.removeEventListener('click', handleClick);
    clearBtn.removeEventListener('click', handleClearClick);
    formEl.removeEventListener('submit', handleSubmit);
    templateFormEl.removeEventListener('submit', handleTemplateSubmit);
    importBtn.removeEventListener('click', handleImportClick);
    templateFileEl.removeEventListener('change', handleTemplateFileChange);
    layer.removeEventListener('keydown', handleKeyDown);
    layer.hidden = true;
    layer.replaceChildren();
  }

  return {
    open,
    close,
    setAutoState(state: AutoSaveState): void {
      autoState = { ...state };
      renderAutoStatus();
    },
    get isOpen(): boolean {
      return opened;
    },
    destroy,
  };
}

function requireEl<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`存档面板缺少元素：${selector}`);
  return el;
}
