/**
 * 选择实验面板：打开实验台或点击工具栏「教材实验」时，按教材册别选择教材同步实验，
 * 同时列出用户保存在本地的「我的实验」（自定义模板，可再次载入继续编辑），或从空白实验台开始。
 */

import type { CloudSave } from '../storage/cloud-saves';
import { groupPresetsByVolume } from '../storage/cloud-saves';
import type { StoredSave } from '../storage/save-store';
import { ICON } from './icons';

export interface PresetPanelOptions {
  layer: HTMLElement;
  presets: readonly CloudSave[];
  /** 当前已载入的教材同步实验 id（用于「当前」标记）。 */
  getCurrentId(): string | null;
  /** 当前已载入的本地实验 id（用于「我的实验」的「当前」标记）；缺省不标记。 */
  getCurrentTemplateId?(): string | null;
  /** 列出「我的实验」（本地存档），每次打开面板时刷新；缺省不展示该分组。 */
  listTemplates?(): Promise<readonly StoredSave[]>;
  /** 载入某个「我的实验」（由界面层负责重置历史、视野、自动保存与来源）。 */
  loadTemplate?(template: StoredSave): void;
  /** 实验台是否已有物品（决定「从空白开始」是否清空与底部说明）。 */
  hasItems(): boolean;
  /** 载入某个教材同步实验（由界面层负责重置历史、视野、自动保存与来源）。 */
  loadPreset(preset: CloudSave): void;
  /** 从空白实验台开始（由界面层负责清空实验台与来源）。 */
  startBlank(): void;
  onOpenChange?(open: boolean): void;
}

export interface PresetPanelHandle {
  open(): void;
  close(): void;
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

function formatTemplateTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay ? `今天 ${time}` : `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}

export function createPresetPanel(options: PresetPanelOptions): PresetPanelHandle {
  const { layer, presets } = options;
  let opened = false;
  let destroyed = false;
  let templates: readonly StoredSave[] = [];
  let templatesRequest = 0;

  layer.innerHTML = `
    <div class="save-dialog preset-dialog" role="dialog" aria-modal="true" aria-labelledby="preset-dialog-title" tabindex="-1">
      <header class="save-dialog__head">
        <div>
          <p class="save-dialog__eyebrow">教材同步</p>
          <h2 class="save-dialog__title" id="preset-dialog-title">选择实验</h2>
        </div>
        <button class="save-dialog__close" type="button" data-preset-action="close" aria-label="关闭教材实验面板">${ICON.close}</button>
      </header>
      <p class="preset-desc" data-preset="desc"></p>
      <div class="save-dialog__scroll">
        <div class="save-list" data-preset="list"></div>
      </div>
      <footer class="save-dialog__foot">
        <button class="save-btn" type="button" data-preset-action="blank">从空白开始</button>
        <span class="save-foot-note" data-preset="blank-note"></span>
      </footer>
    </div>
  `;

  const dialog = requireEl<HTMLElement>(layer, '.preset-dialog');
  const closeBtn = requireEl<HTMLButtonElement>(layer, '[data-preset-action="close"]');
  const descEl = requireEl<HTMLElement>(layer, '[data-preset="desc"]');
  const listEl = requireEl<HTMLElement>(layer, '[data-preset="list"]');
  const blankNoteEl = requireEl<HTMLElement>(layer, '[data-preset="blank-note"]');

  function renderDesc(): void {
    const tail = '选择一个载入实验台动手操作，或从空白实验台开始自由发挥。';
    if (presets.length > 0 && templates.length > 0) {
      descEl.textContent = `共 ${presets.length} 个按人教版教材章节同步整理的实验，以及 ${templates.length} 个我保存的实验。${tail}`;
    } else if (presets.length > 0) {
      descEl.textContent = `共 ${presets.length} 个按人教版教材章节同步整理的实验。${tail}`;
    } else if (templates.length > 0) {
      descEl.textContent = `有 ${templates.length} 个我保存的实验。${tail}`;
    } else {
      descEl.textContent = '该板块暂无教材同步实验，可从空白实验台开始；在存档面板可以把当前实验台保存为「我的实验」。';
    }
  }

  function renderList(): void {
    const groups = groupPresetsByVolume(presets);
    if (groups.length === 0 && templates.length === 0) {
      listEl.innerHTML =
        '<p class="save-empty">该板块暂无教材同步实验，可从空白实验台开始；在存档面板可以把当前实验台保存为「我的实验」。</p>';
      return;
    }
    const currentId = options.getCurrentId();
    const currentTemplateId = options.getCurrentTemplateId?.() ?? null;
    const html: string[] = [];
    if (templates.length > 0) {
      html.push(
        `<div class="save-group__head"><span class="save-group__title">我的实验</span><span class="save-group__count">${templates.length} 个</span></div>`,
      );
      for (const template of templates) {
        const isCurrent = template.id === currentTemplateId;
        const note = template.note ? `<span class="save-row__note">${escapeHtml(template.note)}</span>` : '';
        html.push(`
          <div class="save-row preset-row" data-template-id="${escapeHtml(template.id)}">
            <div class="save-row__main">
              <span class="save-row__name">${escapeHtml(template.name)}${isCurrent ? '<span class="save-tag">当前</span>' : ''}</span>
              <span class="save-row__meta">${template.scene.items.length} 件物品 · ${formatTemplateTime(template.savedAt)}</span>
              ${note}
            </div>
            <div class="save-row__actions">
              <button class="save-btn save-btn--small" type="button" data-preset-action="load-template" data-template-id="${escapeHtml(template.id)}">${isCurrent ? '重新载入' : '载入'}</button>
            </div>
          </div>
        `);
      }
    }
    for (const group of groups) {
      html.push(
        `<div class="save-group__head"><span class="save-group__title">${escapeHtml(group.title)}</span><span class="save-group__count">${group.presets.length} 个</span></div>`,
      );
      for (const preset of group.presets) {
        const isCurrent = preset.id === currentId;
        html.push(`
          <div class="save-row preset-row" data-preset-id="${escapeHtml(preset.id)}">
            <div class="save-row__main">
              <span class="save-row__name">${escapeHtml(preset.title)}${isCurrent ? '<span class="save-tag">当前</span>' : ''}</span>
              <span class="save-row__textbook">${escapeHtml(preset.textbook.chapter)} · ${escapeHtml(preset.textbook.section)}</span>
              <span class="save-row__meta">${preset.scene.items.length} 件物品${preset.description ? ` · ${escapeHtml(preset.description)}` : ''}</span>
            </div>
            <div class="save-row__actions">
              <button class="save-btn save-btn--small" type="button" data-preset-action="load" data-preset-id="${escapeHtml(preset.id)}">${isCurrent ? '重新载入' : '载入'}</button>
            </div>
          </div>
        `);
      }
    }
    listEl.innerHTML = html.join('');
  }

  function renderBlankNote(): void {
    blankNoteEl.textContent = options.hasItems()
      ? '从空白开始会清空当前实验台（可撤销）'
      : '不载入预设，直接使用空白实验台';
  }

  function handleBlank(): void {
    close();
    options.startBlank();
  }

  function handleLoad(id: string): void {
    const preset = presets.find((entry) => entry.id === id);
    if (!preset) return;
    close();
    options.loadPreset(preset);
  }

  function handleLoadTemplate(id: string): void {
    const template = templates.find((entry) => entry.id === id);
    if (!template || !options.loadTemplate) return;
    close();
    options.loadTemplate(template);
  }

  async function refreshTemplates(): Promise<void> {
    if (!options.listTemplates) return;
    const token = ++templatesRequest;
    let list: readonly StoredSave[] = [];
    try {
      list = await options.listTemplates();
    } catch {
      list = [];
    }
    if (token !== templatesRequest || destroyed || !opened) return;
    templates = list;
    renderDesc();
    renderList();
  }

  function handleClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target === layer) {
      close();
      return;
    }
    const actionEl = target.closest<HTMLElement>('[data-preset-action]');
    if (!actionEl || !layer.contains(actionEl)) return;
    const action = actionEl.dataset.presetAction;
    if (action === 'close') {
      close();
    } else if (action === 'blank') {
      handleBlank();
    } else if (action === 'load') {
      const id = actionEl.dataset.presetId;
      if (id) handleLoad(id);
    } else if (action === 'load-template') {
      const id = actionEl.dataset.templateId;
      if (id) handleLoadTemplate(id);
    }
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(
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

  layer.addEventListener('click', handleClick);
  layer.addEventListener('keydown', handleKeyDown);

  function open(): void {
    if (opened || destroyed) return;
    opened = true;
    layer.hidden = false;
    templates = [];
    renderDesc();
    renderList();
    renderBlankNote();
    options.onOpenChange?.(true);
    closeBtn.focus({ preventScroll: true });
    void refreshTemplates();
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    layer.hidden = true;
    options.onOpenChange?.(false);
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    opened = false;
    layer.removeEventListener('click', handleClick);
    layer.removeEventListener('keydown', handleKeyDown);
    layer.hidden = true;
    layer.replaceChildren();
  }

  return {
    open,
    close,
    get isOpen(): boolean {
      return opened;
    },
    destroy,
  };
}

function requireEl<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`教材实验面板缺少元素：${selector}`);
  return el;
}
