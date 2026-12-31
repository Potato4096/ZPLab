/** 教材同步实验选择面板：打开实验台或点击工具栏「教材实验」时，按教材册别选择预设实验，或从空白实验台开始。 */

import type { CloudSave } from '../storage/cloud-saves';
import { groupPresetsByVolume } from '../storage/cloud-saves';
import { ICON } from './icons';

export interface PresetPanelOptions {
  layer: HTMLElement;
  presets: readonly CloudSave[];
  /** 当前已载入的教材同步实验 id（用于「当前」标记）。 */
  getCurrentId(): string | null;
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

export function createPresetPanel(options: PresetPanelOptions): PresetPanelHandle {
  const { layer, presets } = options;
  let opened = false;
  let destroyed = false;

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
    descEl.textContent =
      presets.length > 0
        ? `共 ${presets.length} 个按人教版教材章节同步整理的实验。选择一个载入实验台动手操作，或从空白实验台开始自由发挥。`
        : '该板块暂无教材同步实验，可从空白实验台开始。';
  }

  function renderList(): void {
    const groups = groupPresetsByVolume(presets);
    if (groups.length === 0) {
      listEl.innerHTML = '<p class="save-empty">该板块暂无教材同步实验，可从空白实验台开始。</p>';
      return;
    }
    const currentId = options.getCurrentId();
    const html: string[] = [];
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
    renderDesc();
    renderList();
    renderBlankNote();
    options.onOpenChange?.(true);
    closeBtn.focus({ preventScroll: true });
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
