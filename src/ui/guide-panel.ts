/**
 * 预设实验引导卡片：载入教材同步实验后浮在画布左上角，逐步提示操作顺序。
 * 引导只做提示，不阻挡任何操作，可随时上一步 / 下一步 / 跳过。
 */

import type { PresetGuide } from '../storage/preset-guide';
import { ICON } from './icons';

export interface GuidePanelOptions {
  /** 引导卡片挂载的容器（实验台画布舞台内）。 */
  layer: HTMLElement;
  onOpenChange?(open: boolean): void;
}

export interface GuidePanelHandle {
  /** 显示一份引导（重新从第 1 步开始）；步骤为空时关闭。 */
  show(guide: PresetGuide): void;
  close(): void;
  readonly isOpen: boolean;
  /** 当前步骤下标（从 0 开始）。 */
  readonly stepIndex: number;
  readonly stepCount: number;
  destroy(): void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createGuidePanel(options: GuidePanelOptions): GuidePanelHandle {
  const { layer } = options;
  let open = false;
  let destroyed = false;
  let title = '';
  let steps: string[] = [];
  let index = 0;

  layer.hidden = true;
  layer.innerHTML = '';

  function render(): void {
    if (!open || steps.length === 0) {
      layer.hidden = true;
      layer.innerHTML = '';
      return;
    }
    const isLast = index === steps.length - 1;
    const items = steps
      .map((step, i) => {
        const classes = ['guide-card__step'];
        if (i === index) classes.push('is-current');
        else if (i < index) classes.push('is-done');
        const current = i === index ? ' aria-current="step"' : '';
        return `<li class="${classes.join(' ')}" data-guide-step="${i}"${current}><span class="guide-card__num">${i + 1}</span><span class="guide-card__text">${escapeHtml(step)}</span></li>`;
      })
      .join('');
    layer.hidden = false;
    layer.innerHTML = `
      <section class="guide-card" aria-label="实验引导：${escapeHtml(title)}">
        <header class="guide-card__head">
          <span class="guide-card__eyebrow">实验引导</span>
          <span class="guide-card__count" data-guide="count">第 ${index + 1} / ${steps.length} 步</span>
          <button class="guide-card__close" type="button" data-guide-action="skip" aria-label="跳过引导" title="跳过引导">${ICON.close}</button>
        </header>
        <p class="guide-card__title" data-guide="title">${escapeHtml(title)}</p>
        <ol class="guide-card__steps" data-guide="steps" aria-live="polite">${items}</ol>
        <footer class="guide-card__foot">
          <button class="save-btn save-btn--small guide-card__btn" type="button" data-guide-action="prev"${index === 0 ? ' disabled' : ''}>上一步</button>
          <button class="save-btn save-btn--small guide-card__btn" type="button" data-guide-action="next">${isLast ? '完成引导' : '下一步'}</button>
          <button class="guide-card__link" type="button" data-guide-action="skip">跳过引导</button>
        </footer>
      </section>
    `;
  }

  function setOpen(next: boolean): void {
    if (open === next) return;
    open = next;
    options.onOpenChange?.(open);
  }

  function close(): void {
    if (!open && layer.hidden) return;
    setOpen(false);
    index = 0;
    render();
  }

  function show(guide: PresetGuide): void {
    if (destroyed) return;
    const cleaned = guide.steps.map((step) => step.trim()).filter((step) => step.length > 0);
    if (cleaned.length === 0) {
      close();
      return;
    }
    title = guide.title;
    steps = cleaned;
    index = 0;
    setOpen(true);
    render();
  }

  function advance(): void {
    if (!open) return;
    if (index >= steps.length - 1) {
      close();
      return;
    }
    index += 1;
    render();
  }

  function handleClick(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-guide-action]') : null;
    if (!target || target.hasAttribute('disabled')) return;
    const action = target.dataset.guideAction;
    if (action === 'next') advance();
    else if (action === 'prev') {
      if (index > 0) {
        index -= 1;
        render();
      }
    } else if (action === 'skip') {
      close();
    }
  }

  layer.addEventListener('click', handleClick);

  return {
    show,
    close,
    get isOpen() {
      return open;
    },
    get stepIndex() {
      return index;
    },
    get stepCount() {
      return steps.length;
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      open = false;
      layer.removeEventListener('click', handleClick);
      layer.hidden = true;
      layer.innerHTML = '';
    },
  };
}
