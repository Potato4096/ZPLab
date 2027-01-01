/** 通用实验台界面：顶部工具栏、属性栏、Canvas 舞台、道具栏（桌面在右侧，手机竖屏在底部）与存档面板。 */

import { CommandStack } from '../core/command';
import { FixedStepLoop } from '../core/loop';
import { Scene } from '../core/scene';
import { kelvinToCelsius } from '../core/units';
import { describeLiquids, describeSolids, fillFraction, formatMl } from '../chem/container';
import { describeCircuitMeta, describeCircuitRuntime, describeCircuitSpec } from '../electricity/spec';
import { ITEM_DEFS, type ItemDef } from '../data/items';
import { LabController } from '../interaction/lab-controller';
import type { LabExtension } from '../modules/types';
import { adaptCameraForViewport, Camera, fitBenchView } from '../render/camera';
import { SceneRenderer } from '../render/renderer';
import { nextLowerQuality, PerformanceMonitor, pickInitialQuality, type RenderQuality } from '../render/quality';
import { drawDefPreview } from '../render/shapes';
import { SceneAutoSaver } from '../storage/auto-save';
import { listCloudSaves } from '../storage/cloud-saves';
import { presetGuideFor } from '../storage/preset-guide';
import { listLocalSaves, openSaveStore, readAutoSave } from '../storage/save-store';
import { restoreScene, serializeScene, type RestoreResult, type SavedScene } from '../storage/scene-snapshot';
import type { LabExtensionFactory } from '../modules/types';
import { createGuidePanel, type GuidePanelHandle } from './guide-panel';
import { ICON } from './icons';
import { createPresetPanel, type PresetPanelHandle } from './preset-panel';
import { createSavePanel, type SavePanelHandle, type SceneOrigin } from './save-panel';
import { disposeSfx, getSfx, installSfxUnlock, setSoundVolume, syncSoundToggle, syncSoundVolume, toggleSound } from './sfx';
import { getTheme, onThemeChange, syncPaletteToggles } from './theme';

export interface LabConfig {
  /** 板块 id，用于区分各板块的通用存档与本地存档。 */
  moduleId: string;
  title: string;
  subject: string;
  /** 道具栏展示的物品 defId 顺序。 */
  palette: readonly string[];
  /** 本模块的物品定义表；缺省使用内置化学器皿定义。 */
  defs?: Readonly<Record<string, ItemDef>>;
  /** 画布底部操作提示（[按键, 说明]），缺省为化学倾倒提示。 */
  hints?: readonly (readonly [string, string])[];
  /** 画布无障碍说明。 */
  canvasLabel?: string;
  /** 可选：为实验台挂载模块专属扩展（播放控制、属性栏读数、画布叠加层等）。 */
  extension?: LabExtensionFactory;
  onExit(): void;
}

export interface LabHandle {
  destroy(): void;
}

const DEFAULT_HINTS: readonly (readonly [string, string])[] = [
  ['拖动', '移动物品'],
  ['空白拖动', '平移'],
  ['滚轮 / 双指', '缩放'],
  ['向上拖动水滴图标', '控制倾斜与倒出量'],
];

const DEFAULT_CANVAS_LABEL =
  '实验台画布：从道具栏添加物品，拖动摆放；空白处拖动平移，滚轮或双指缩放，触屏长按物品可复制一份；拖动盛液容器到另一容器上或靠近后松手，会平滑吸附到其右侧，向上拖动右侧图标控制倾斜角度与倒出量（绕容器口倾斜）；键盘可用方向键移动选中物品（按住 Shift 加速），[ 与 ] 切换选中物品，Delete 移除，Ctrl+Z 撤销；场景会自动保存为通用存档';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function mountLab(host: HTMLElement, config: LabConfig): Promise<LabHandle> {
  const defs = config.defs ?? ITEM_DEFS;
  const paletteDefs = config.palette
    .map((id) => defs[id])
    .filter((def): def is ItemDef => def !== undefined);
  // 触屏设备在操作提示末尾追加长按提示（鼠标设备不显示，避免误导）；桌面端追加键盘操作提示
  const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const baseHints = config.hints ?? DEFAULT_HINTS;
  const hints = coarsePointer
    ? [...baseHints, ['长按物品', '复制一份'] as const]
    : [...baseHints, ['方向键', '移动选中（Shift 加速，[ ] 切换）'] as const];

  host.innerHTML = `
    <div class="lab">
      <header class="lab-top">
        <div class="lab-top__left">
          <button class="tool-btn tool-btn--ghost" type="button" data-action="exit" aria-label="返回板块选择" title="返回板块选择">
            ${ICON.back}<span class="tool-label">板块</span>
          </button>
          <div class="lab-title">
            <span class="lab-title__subject">${escapeHtml(config.subject)}</span>
            <h1 class="lab-title__name">${escapeHtml(config.title)}</h1>
          </div>
        </div>
        <div class="lab-actions" role="toolbar" aria-label="实验台工具">
          <button class="tool-btn" type="button" data-action="undo" title="撤销 (Ctrl+Z)" aria-label="撤销">
            ${ICON.undo}<span class="tool-label">撤销</span>
          </button>
          <button class="tool-btn" type="button" data-action="redo" title="重做 (Ctrl+Shift+Z)" aria-label="重做">
            ${ICON.redo}<span class="tool-label">重做</span>
          </button>
          <span class="tool-divider" aria-hidden="true"></span>
          <button class="tool-btn tool-btn--icon" type="button" data-action="zoom-out" title="缩小 (-)" aria-label="缩小">
            ${ICON.minus}
          </button>
          <button class="tool-btn tool-btn--zoom" type="button" data-action="zoom-reset" title="恢复 100% 缩放">100%</button>
          <button class="tool-btn tool-btn--icon" type="button" data-action="zoom-in" title="放大 (+)" aria-label="放大">
            ${ICON.plus}
          </button>
          <button class="tool-btn" type="button" data-action="fit" title="适应屏幕 (0)" aria-label="适应屏幕">
            ${ICON.fit}<span class="tool-label">适应</span>
          </button>
          <button class="tool-btn" type="button" data-action="presets" title="教材同步实验" aria-label="教材同步实验">
            ${ICON.textbook}<span class="tool-label">教材实验</span>
          </button>
          <button class="tool-btn" type="button" data-action="saves" title="存档（自动保存）" aria-label="打开存档">
            ${ICON.save}<span class="tool-label">存档</span>
          </button>
          <span class="lab-ext-toolbar"></span>
          <span class="tool-divider" aria-hidden="true"></span>
          <button class="tool-btn tool-btn--icon" type="button" data-action="sound-toggle" aria-pressed="true" title="关闭音效" aria-label="关闭音效">${ICON.soundOn}</button>
          <label class="tool-volume" title="音效音量">
            <input class="tool-volume__range" type="range" min="0" max="100" step="5" value="70" aria-label="音效音量" aria-valuetext="70%" data-sound-volume />
          </label>
          <button class="tool-btn tool-btn--icon" type="button" data-action="colorblind-toggle" aria-pressed="false" title="开启色弱友好配色" aria-label="开启色弱友好配色">${ICON.colorblind}</button>
          <button class="tool-btn tool-btn--icon" type="button" data-action="theme-toggle" title="切换亮暗主题" aria-label="切换亮暗主题">${ICON.sun}</button>
        </div>
      </header>
      <div class="lab-body">
        <aside class="lab-props is-empty" aria-label="选中物品属性">
          <div class="lab-panel__title">属性</div>
          <div class="lab-props__body" aria-live="polite"></div>
          <div class="lab-props__extra" hidden></div>
        </aside>
        <main class="lab-stage">
          <canvas class="lab-canvas" tabindex="0" aria-label="${escapeHtml(config.canvasLabel ?? DEFAULT_CANVAS_LABEL)}"></canvas>
          <div class="lab-empty" data-empty-hint role="note" hidden>
            <p class="lab-empty__title">实验台是空的</p>
            <p class="lab-empty__text">从道具栏选择器材添加到实验台，自由开始实验；也可以点击顶部「教材实验」选择教材同步实验。改动会自动保存为通用存档。</p>
          </div>
          <div class="lab-guide" data-guide-layer hidden></div>
          <div class="lab-hint" aria-hidden="true">
            ${hints
              .map(([key, text]) => `<span><kbd>${escapeHtml(key)}</kbd> ${escapeHtml(text)}</span>`)
              .join('')}
          </div>
          <div class="lab-pour-hint" hidden role="status" aria-live="polite"></div>
          <div class="lab-toast" data-toast role="status" aria-live="polite" hidden></div>
        </main>
        <aside class="lab-palette-panel" aria-label="实验道具">
          <div class="lab-palette__head">
            <span class="lab-palette__label">实验道具</span>
            <span class="lab-palette__count">${paletteDefs.length}</span>
          </div>
          <div class="lab-palette__items" role="toolbar" aria-label="添加道具" aria-orientation="vertical">
            ${paletteDefs
              .map(
                (def) => `
              <button class="palette-item" type="button" data-def="${escapeHtml(def.id)}" title="${escapeHtml(def.description)}" aria-label="添加${escapeHtml(def.name)}">
                <canvas class="palette-item__icon" aria-hidden="true"></canvas>
                <span class="palette-item__text">
                  <span class="palette-item__name">${escapeHtml(def.name)}</span>
                  <span class="palette-item__meta">${escapeHtml(def.meta ?? (def.capacityMl ? `${def.capacityMl} mL` : def.categoryLabel))}</span>
                </span>
              </button>`,
              )
              .join('')}
          </div>
        </aside>
      </div>
      <div class="save-layer" data-save-layer hidden></div>
      <div class="preset-layer" data-preset-layer hidden></div>
    </div>
  `;

  const root = host.querySelector<HTMLElement>('.lab');
  const canvas = host.querySelector<HTMLCanvasElement>('.lab-canvas');
  const props = host.querySelector<HTMLElement>('.lab-props');
  const propsBody = host.querySelector<HTMLElement>('.lab-props__body');
  const saveLayer = host.querySelector<HTMLElement>('.save-layer');
  const presetLayer = host.querySelector<HTMLElement>('.preset-layer');
  const emptyHint = host.querySelector<HTMLElement>('[data-empty-hint]');
  const guideLayer = host.querySelector<HTMLElement>('[data-guide-layer]');
  const toastEl = host.querySelector<HTMLElement>('[data-toast]');
  if (!root || !canvas || !props || !propsBody || !saveLayer || !presetLayer || !emptyHint || !guideLayer || !toastEl) {
    throw new Error('实验台界面初始化失败');
  }
  let guidePanel: GuidePanelHandle | null = null;

  // 所有板块的实验台都从空场景开始；若存在通用存档，稍后自动恢复。
  const scene = new Scene();

  const camera = new Camera();
  const renderer = new SceneRenderer(canvas, scene, camera, defs);
  renderer.setTheme(getTheme());
  // 性能：按设备能力选初始画质档位；帧率持续过低时由主循环自动降级
  const perfMonitor = new PerformanceMonitor();
  let quality: RenderQuality = pickInitialQuality({
    coarsePointer,
    hardwareConcurrency: window.navigator?.hardwareConcurrency ?? undefined,
    deviceMemory: (window.navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  });
  renderer.setQuality(quality);
  const commandStack = new CommandStack(120);
  // showToast 在下方定义，这里先经可变引用转发，保证控制器构造早于提示函数时也能调用
  let notice: (message: string) => void = () => {};
  const controller = new LabController({
    canvas,
    renderer,
    scene,
    camera,
    commandStack,
    defs,
    onNotice: (message) => notice(message),
  });
  const toolbarExtra = host.querySelector<HTMLElement>('.lab-ext-toolbar');
  const propsExtra = host.querySelector<HTMLElement>('.lab-props__extra');
  const extension = config.extension && toolbarExtra && propsExtra
    ? config.extension({ root, scene, defs, renderer, toolbar: toolbarExtra, propsExtra, commandStack })
    : null;
  guidePanel = createGuidePanel({ layer: guideLayer });

  // 道具栏预览图（来自已预加载的器皿素材，随主题切换重绘）
  const drawPalettePreviews = (): void => {
    const theme = getTheme();
    for (const button of host.querySelectorAll<HTMLButtonElement>('.palette-item')) {
      const def = defs[button.dataset.def ?? ''];
      const preview = button.querySelector<HTMLCanvasElement>('canvas');
      if (def && preview) drawDefPreview(preview, def, 36, theme);
    }
  };
  drawPalettePreviews();
  const offTheme = onThemeChange(() => {
    renderer.setTheme(getTheme());
    drawPalettePreviews();
    syncPaletteToggles(root);
    markDirty();
  });
  syncPaletteToggles(root);

  // 初次布局后让实验台适应视口
  renderer.render();
  fitBenchView(camera, renderer.viewport);

  // 左侧属性栏：展示当前选中物品的属性，未选中时给出占位提示
  const updatePropsPanel = (): void => {
    const selected = scene.getSelectedItems();
    const item = selected.length === 1 ? selected[0] : undefined;
    const def = item ? defs[item.defId] : undefined;
    if (!item || !def) {
      props.classList.add('is-empty');
      propsBody.innerHTML = `
        <div class="props-empty">
          <p class="props-empty__title">${selected.length > 1 ? `已选中 ${selected.length} 个物品` : '未选中物品'}</p>
          <p class="props-empty__text">点击实验台上的物品，在这里查看它的属性。</p>
        </div>
      `;
      return;
    }
    props.classList.remove('is-empty');
    const container = item.state.kind === 'container' ? item.state.container : null;
    const circuitParams = item.state.kind === 'circuit' ? (item.state.circuit.params ?? null) : null;
    const specMeta = def.circuit ? describeCircuitMeta(def, circuitParams) || (def.meta ?? '') : (def.meta ?? '');
    propsBody.innerHTML = `
      <div class="info-head">
        <span class="info-chip">${escapeHtml(def.categoryLabel)}</span>
        <span class="info-capacity">${
          container ? `${container.capacityMl} mL` : def.circuit ? specMeta || '电路元件' : '工具'
        }</span>
      </div>
      <h2 class="info-name">${escapeHtml(def.name)}</h2>
      <p class="info-desc">${escapeHtml(def.description)}</p>
      <dl class="info-stats">
        <div><dt>类别</dt><dd>${escapeHtml(def.categoryLabel)}</dd></div>
        <div><dt>尺寸</dt><dd>${def.widthCm} × ${def.heightCm} cm</dd></div>
        ${specMeta ? `<div><dt>规格</dt><dd>${escapeHtml(specMeta)}</dd></div>` : ''}
        ${
          def.circuit
            ? describeCircuitSpec(def, circuitParams)
                .map((row) => `<div><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`)
                .join('')
            : ''
        }
        ${
          def.circuit
            ? describeCircuitRuntime(item, scene, defs)
                .map((row) => `<div><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`)
                .join('')
            : ''
        }
        ${
          container
            ? `<div><dt>当前液体</dt><dd>${escapeHtml(describeLiquids(container))}</dd></div>
              ${describeSolids(container) ? `<div><dt>沉淀</dt><dd>${escapeHtml(describeSolids(container))}</dd></div>` : ''}
              <div><dt>液面</dt><dd>${Math.round(fillFraction(container) * 100)}%</dd></div>
              <div><dt>温度</dt><dd>${kelvinToCelsius(container.tempK).toFixed(1)} ℃</dd></div>`
            : ''
        }
      </dl>
      <div class="info-actions">
        ${
          def.circuit?.kind === 'wire'
            ? ''
            : `<button class="info-copy" type="button" data-action="duplicate-selected" title="复制物品 (Ctrl+D)" aria-label="复制物品">
          ${ICON.copy}<span>复制物品</span>
        </button>`
        }
        <button class="info-remove" type="button" data-action="remove-selected" aria-label="移除物品">
          ${ICON.trash}<span>移除物品</span>
        </button>
      </div>
    `;
  };

  const updateEmptyState = (): void => {
    emptyHint.hidden = scene.size > 0;
  };

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const showToast = (message: string): void => {
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      toastEl.hidden = true;
    }, 2800);
  };
  notice = showToast;

  scene.events.on('selection:change', updatePropsPanel);
  scene.events.on('item:add', updatePropsPanel);
  scene.events.on('item:remove', updatePropsPanel);
  scene.events.on('item:change', updatePropsPanel);
  scene.events.on('item:add', updateEmptyState);
  scene.events.on('item:remove', updateEmptyState);
  scene.events.on('scene:clear', updateEmptyState);
  updatePropsPanel();
  updateEmptyState();

  // 按需渲染：场景变化置脏，指针 / 滚轮 / 键盘交互后短时间内持续重绘，
  // 完全空闲时主循环跳过重绘（画面静止，省电省 CPU），见 T65
  let renderDirty = true;
  const markDirty = (): void => {
    renderDirty = true;
  };
  scene.events.on('item:add', markDirty);
  scene.events.on('item:remove', markDirty);
  scene.events.on('item:move', markDirty);
  scene.events.on('item:change', markDirty);
  scene.events.on('selection:change', markDirty);
  scene.events.on('scene:clear', markDirty);

  const INTERACTION_KEEP_ALIVE_MS = 250;
  let lastInteractionAt = performance.now();
  const markInteraction = (): void => {
    lastInteractionAt = performance.now();
    renderDirty = true;
  };
  const interactionEventTypes = [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'pointerleave',
    'wheel',
    'keydown',
  ] as const;
  for (const type of interactionEventTypes) {
    canvas.addEventListener(type, markInteraction, type === 'wheel' ? { passive: true } : undefined);
  }

  // 音效：首次用户手势后解锁音频上下文；添加 / 移除物品、倾倒与开关切换播放对应合成音
  const sfx = getSfx();
  const soundButton = host.querySelector<HTMLButtonElement>('[data-action="sound-toggle"]');
  const volumeInput = host.querySelector<HTMLInputElement>('[data-sound-volume]');
  syncSoundToggle(soundButton, sfx.enabled);
  syncSoundVolume(volumeInput, sfx.enabled, sfx.volume);
  const removeSfxUnlock = installSfxUnlock(document);
  let sfxSuppressed = false;
  /** 恢复存档等批量还原场景时静默，避免一次冒出许多音效；返回回调结果。 */
  const withoutSfx = <T,>(run: () => T): T => {
    const previous = sfxSuppressed;
    sfxSuppressed = true;
    try {
      return run();
    } finally {
      sfxSuppressed = previous;
    }
  };
  scene.events.on('item:add', () => {
    if (!sfxSuppressed) sfx.play('add');
  });
  scene.events.on('item:remove', () => {
    if (!sfxSuppressed) sfx.play('remove');
  });
  scene.events.on('item:change', ({ reason }) => {
    if (sfxSuppressed) return;
    if (reason === 'pour') sfx.play('pour');
    else if (reason === 'switch') sfx.play('switch');
  });

  let savePanel: SavePanelHandle | null = null;
  let presetPanel: PresetPanelHandle | null = null;
  let saver: SceneAutoSaver | null = null;
  /** 当前场景来源：自动保存、本地存档或教材同步实验（存档面板与教材实验面板共用）。 */
  let sceneOrigin: SceneOrigin = { kind: 'auto' };

  const onClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const paletteButton = target.closest<HTMLElement>('.palette-item');
    if (paletteButton && root.contains(paletteButton)) {
      const defId = paletteButton.dataset.def;
      if (defId) controller.addItem(defId);
      return;
    }

    const actionButton = target.closest<HTMLElement>('[data-action]');
    if (!actionButton || !root.contains(actionButton)) return;
    switch (actionButton.dataset.action) {
      case 'exit':
        config.onExit();
        break;
      case 'undo':
        controller.undo();
        break;
      case 'redo':
        controller.redo();
        break;
      case 'zoom-in':
        controller.zoomBy(1.2);
        break;
      case 'zoom-out':
        controller.zoomBy(1 / 1.2);
        break;
      case 'zoom-reset':
        controller.resetZoom();
        break;
      case 'fit':
        controller.fitView();
        break;
      case 'saves':
        void savePanel?.open();
        break;
      case 'presets':
        presetPanel?.open();
        break;
      case 'remove-selected':
        controller.removeSelected();
        break;
      case 'duplicate-selected':
        controller.duplicateSelected();
        break;
      case 'sound-toggle':
        syncSoundToggle(soundButton, toggleSound());
        syncSoundVolume(volumeInput, sfx.enabled, sfx.volume);
        break;
    }
  };
  root.addEventListener('click', onClick);

  // 音量滑杆：拖动时实时调整主音量并保存；松手后按当前音量轻响一声，方便感知大小
  const onVolumeInput = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-sound-volume')) return;
    const volume = setSoundVolume(Number(target.value) / 100);
    syncSoundVolume(target, sfx.enabled, volume);
  };
  const onVolumeChange = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-sound-volume')) return;
    if (!sfx.enabled || sfx.volume <= 0) return;
    sfx.unlock();
    sfx.play('switch');
  };
  root.addEventListener('input', onVolumeInput);
  root.addEventListener('change', onVolumeChange);

  // 工具栏状态（撤销/重做可用性、缩放读数）
  const undoButton = host.querySelector<HTMLButtonElement>('[data-action="undo"]');
  const redoButton = host.querySelector<HTMLButtonElement>('[data-action="redo"]');
  const zoomButton = host.querySelector<HTMLButtonElement>('[data-action="zoom-reset"]');
  const pourHintEl = host.querySelector<HTMLElement>('.lab-pour-hint');
  let lastUndoDisabled = false;
  let lastRedoDisabled = false;
  let lastZoomText = '';
  let lastPourKey = '';
  const updateChrome = (): void => {
    const pour = controller.pourControl;
    const pourKey = pour
      ? `${pour.sourceId}:${pour.targetId}:${pour.maxMl.toFixed(3)}:${
          pour.amountMl === null
            ? 'idle'
            : `${pour.amountMl.toFixed(2)}:${Math.round((Math.abs(pour.tiltRad) * 180) / Math.PI)}`
        }`
      : '';
    if (pourHintEl && pourKey !== lastPourKey) {
      lastPourKey = pourKey;
      if (!pour) {
        pourHintEl.hidden = true;
        pourHintEl.innerHTML = '';
      } else {
        const target = scene.getItem(pour.targetId);
        const targetDef = target ? defs[target.defId] : undefined;
        const targetName = escapeHtml(targetDef?.name ?? '容器');
        if (pour.amountMl === null) {
          pourHintEl.innerHTML = `按住右侧图标向上拖动，向 <strong>${targetName}</strong> 倾倒（最多 ${escapeHtml(formatMl(pour.maxMl))} mL；拉得越高，倾斜越大、倒得越多）`;
        } else {
          const tiltDeg = Math.round((Math.abs(pour.tiltRad) * 180) / Math.PI);
          pourHintEl.innerHTML = `向 <strong>${targetName}</strong> 倒入 <strong>${escapeHtml(formatMl(pour.amountMl))}</strong> / ${escapeHtml(formatMl(pour.maxMl))} mL · 倾斜 ${tiltDeg}°`;
        }
        pourHintEl.hidden = false;
      }
    }
    const undoDisabled = !commandStack.canUndo;
    if (undoButton && undoDisabled !== lastUndoDisabled) {
      undoButton.disabled = undoDisabled;
      lastUndoDisabled = undoDisabled;
    }
    const redoDisabled = !commandStack.canRedo;
    if (redoButton && redoDisabled !== lastRedoDisabled) {
      redoButton.disabled = redoDisabled;
      lastRedoDisabled = redoDisabled;
    }
    // 100% 对应 10 px/cm
    const zoomText = `${Math.round(camera.zoom * 10)}%`;
    if (zoomButton && zoomText !== lastZoomText) {
      zoomButton.textContent = zoomText;
      lastZoomText = zoomText;
    }
  };

  // 存档系统：打开仓库并恢复本板块的通用存档（没有通用存档时保持空实验台）
  const store = await openSaveStore();
  const autoRecord = await readAutoSave(store, config.moduleId);
  if (autoRecord) {
    const restored = withoutSfx(() => restoreScene(scene, autoRecord.scene, defs));
    if (autoRecord.scene.view) controller.setView(autoRecord.scene.view);
    else fitBenchView(camera, renderer.viewport);
    scene.setSelection([]);
    commandStack.clear();
    renderer.render();
    updatePropsPanel();
    updateEmptyState();
    if (restored.skipped > 0) showToast(`已恢复通用存档，跳过 ${restored.skipped} 件未知物品`);
  }
  updateChrome();

  // 屏幕旋转或窗口比例变化时按新视口重算缩放：保持画面中心与相对默认视野的缩放倍数，避免实验内容被裁切
  const portraitQuery = window.matchMedia('(orientation: portrait)');
  let syncedPortrait = portraitQuery.matches;
  let syncedViewport = renderer.viewport;
  let resizeFrame = 0;
  const syncViewport = (): void => {
    resizeFrame = 0;
    renderer.render();
    const next = renderer.viewport;
    if (next.width <= 0 || next.height <= 0) return;
    const portrait = portraitQuery.matches;
    if (portrait !== syncedPortrait) {
      if (syncedViewport.width > 0 && syncedViewport.height > 0 && adaptCameraForViewport(camera, syncedViewport, next)) {
        renderer.render();
      }
      syncedPortrait = portrait;
    }
    syncedViewport = next;
  };
  const onViewportResize = (): void => {
    if (resizeFrame !== 0) return;
    resizeFrame = requestAnimationFrame(syncViewport);
  };
  window.addEventListener('resize', onViewportResize);
  window.addEventListener('orientationchange', onViewportResize);

  const applySceneData = (saved: SavedScene): RestoreResult => {
    saver?.suspend();
    controller.cancelSnapMove();
    let result: RestoreResult;
    try {
      result = withoutSfx(() => restoreScene(scene, saved, defs));
      scene.setSelection([]);
      commandStack.clear();
      renderer.hoveredId = null;
      renderer.draggingId = null;
      renderer.hoveredTerminal = null;
      renderer.connectTarget = null;
      renderer.wireDraft = null;
      if (saved.view) controller.setView(saved.view);
      else fitBenchView(camera, renderer.viewport);
      updatePropsPanel();
      updateEmptyState();
      renderer.render();
    } finally {
      saver?.resume();
    }
    void saver?.flush();
    return result;
  };

  const presets = listCloudSaves(config.moduleId);
  savePanel = createSavePanel({
    layer: saveLayer,
    moduleId: config.moduleId,
    store,
    getOrigin: () => sceneOrigin,
    setOrigin: (next) => {
      sceneOrigin = next;
    },
    captureScene: () => serializeScene(scene, controller.getView()),
    applyScene: (saved) => {
      // 读取本地存档或导入模板时收起当前预设的引导
      guidePanel?.close();
      return applySceneData(saved);
    },
    clearBench: () => {
      guidePanel?.close();
      return controller.clearAll();
    },
    getAutoState: () => saver?.getState() ?? { status: 'idle', savedAt: null },
    notify: showToast,
    onOpenChange: (open) => {
      if (open) presetPanel?.close();
      controller.setKeyboardEnabled(!open);
      if (!open) canvas.focus({ preventScroll: true });
    },
  });

  // 教材同步实验选择面板：载入预设或从空白开始；打开面板时关闭存档面板，反之亦然
  presetPanel = createPresetPanel({
    layer: presetLayer,
    presets,
    getCurrentId: () => (sceneOrigin.kind === 'cloud' ? sceneOrigin.id : null),
    getCurrentTemplateId: () => (sceneOrigin.kind === 'local' ? sceneOrigin.id : null),
    listTemplates: () => listLocalSaves(store, config.moduleId),
    loadTemplate: (template) => {
      const result = applySceneData(template.scene);
      sceneOrigin = { kind: 'local', id: template.id, name: template.name };
      guidePanel?.close();
      const skipped = result.skipped > 0 ? `（跳过 ${result.skipped} 件本板块不支持的物品）` : '';
      showToast(`已载入我的实验《${template.name}》${skipped}`);
    },
    hasItems: () => scene.size > 0,
    loadPreset: (preset) => {
      const result = applySceneData(preset.scene);
      sceneOrigin = { kind: 'cloud', id: preset.id, name: preset.title };
      const skipped = result.skipped > 0 ? `（跳过 ${result.skipped} 件本板块不支持的物品）` : '';
      showToast(`已载入教材同步实验《${preset.title}》${skipped}`);
      guidePanel?.show(presetGuideFor(preset));
    },
    startBlank: () => {
      guidePanel?.close();
      if (scene.size > 0) {
        controller.clearAll();
        sceneOrigin = { kind: 'auto' };
        showToast('已清空实验台，从空白开始（可撤销）');
      } else {
        sceneOrigin = { kind: 'auto' };
        showToast('已从空白实验台开始');
      }
    },
    onOpenChange: (open) => {
      if (open) savePanel?.close();
      controller.setKeyboardEnabled(!open);
      if (!open) canvas.focus({ preventScroll: true });
    },
  });

  saver = new SceneAutoSaver({
    scene,
    moduleId: config.moduleId,
    store,
    capture: () => serializeScene(scene, controller.getView()),
    initialSavedAt: autoRecord?.savedAt ?? null,
    onState: (state) => savePanel?.setAutoState(state),
  });
  saver.start();
  // 面板创建时自动保存器尚未就绪，这里把恢复自存档的初始保存状态同步给面板
  savePanel.setAutoState(saver.getState());

  // 打开实验台时若没有可恢复的自动保存内容（首次进入或上次停留在空白实验台），
  // 先弹出教材实验选择面板：选择同步实验载入，或从空白实验台开始；已有内容时直接恢复不打断
  if (presets.length > 0 && scene.size === 0) presetPanel.open();

  // 页面隐藏或离开前立即保存一次，缩小最后一次改动丢失的窗口
  const onPageHide = (): void => {
    void saver?.flush();
  };
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') void saver?.flush();
  };
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);

  // 按需渲染的状态：置脏标记、最近交互时间、上一次循环回调时间与看门狗定时器
  let lastRenderAt = performance.now();
  let lastLoopCallbackAt = performance.now();
  let idleWakeTimer: ReturnType<typeof setTimeout> | null = null;
  const isRenderActive = (now: number): boolean =>
    renderDirty ||
    now - lastInteractionAt < INTERACTION_KEEP_ALIVE_MS ||
    renderer.hasDynamicContent(now) ||
    controller.isActive() ||
    (extension?.isActive?.() ?? false);
  const renderFrame = (now: number): void => {
    renderDirty = false;
    renderer.render();
    updateChrome();
    // 帧率监测：只用真实渲染帧统计，持续低于目标时降一档画质（本会话不回升）
    perfMonitor.recordFrame((now - lastRenderAt) / 1000);
    lastRenderAt = now;
    if (!perfMonitor.shouldDegrade()) return;
    const lower = nextLowerQuality(quality);
    perfMonitor.reset();
    if (!lower) return;
    quality = lower;
    renderer.setQuality(lower);
    renderDirty = true;
    showToast('已降低画面特效以保持流畅');
  };
  const maybeRender = (now: number): void => {
    if (!isRenderActive(now)) return;
    renderFrame(now);
  };
  // 看门狗：部分浏览器（无头模式、省电节流）在画面长时间无合成更新时会暂停 rAF 派发，
  // 循环的活跃度检查随之停摆。定时器常驻自续：rAF 正常时它空转，停滞时由它兜底驱动渲染
  // （渲染会让合成器恢复派帧），销毁时清除
  const watchdog = (): void => {
    idleWakeTimer = null;
    const now = performance.now();
    if (now - lastLoopCallbackAt > 400) maybeRender(now);
    idleWakeTimer = setTimeout(watchdog, 300);
  };
  idleWakeTimer = setTimeout(watchdog, 300);

  const loop = new FixedStepLoop({
    fixedDt: 1 / 60,
    update: (dt) => {
      // 先推进交互层动画（如松手吸附的平滑移动），再推进模块扩展（力学、化学等）。
      controller.update(dt);
      extension?.update(dt);
    },
    render: () => {
      lastLoopCallbackAt = performance.now();
      maybeRender(lastLoopCallbackAt);
    },
  });
  loop.start();

  // 供端到端性能测试观测渲染次数与画质档位（无其他副作用）
  (window as unknown as { __zplabPerf?: { renderer: SceneRenderer; controller: LabController; extension: LabExtension | null; quality(): RenderQuality } }).__zplabPerf = {
    renderer,
    controller,
    extension,
    quality: () => quality,
  };

  let destroyed = false;
  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      offTheme();
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onViewportResize);
      window.removeEventListener('orientationchange', onViewportResize);
      if (resizeFrame !== 0) cancelAnimationFrame(resizeFrame);
      if (idleWakeTimer !== null) clearTimeout(idleWakeTimer);
      for (const type of interactionEventTypes) {
        canvas.removeEventListener(type, markInteraction);
      }
      delete (window as unknown as { __zplabPerf?: unknown }).__zplabPerf;
      presetPanel?.destroy();
      guidePanel?.destroy();
      presetPanel = null;
      savePanel?.destroy();
      savePanel = null;
      void saver?.dispose();
      saver = null;
      if (toastTimer !== null) clearTimeout(toastTimer);
      extension?.destroy();
      loop.stop();
      controller.destroy();
      removeSfxUnlock();
      disposeSfx();
      root.removeEventListener('click', onClick);
      root.removeEventListener('input', onVolumeInput);
      root.removeEventListener('change', onVolumeChange);
      host.replaceChildren();
    },
  };
}
