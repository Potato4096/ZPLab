/** 力学实验台扩展：播放/暂停/重置工具栏、属性栏参数调节与实时读数、画布上的受力与速度箭头。 */

import type { Item } from '../../core/scene';
import type { ItemDef } from '../../data/items';
import type { TrackBinding } from '../../mechanics/binding';
import { MechanicsSimulation, type BodyReadout, type BodyVectors } from '../../mechanics/simulation';
import type { SceneRenderer } from '../../render/renderer';
import { ICON } from '../../ui/icons';
import { getSfx } from '../../ui/sfx';
import type { LabExtension, LabExtensionContext } from '../types';

const FONT_STACK =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

/** 力的箭头比例：每牛顿对应屏幕像素。 */
const FORCE_PX_PER_N = 5;
/** 速度的箭头比例：每 (m/s) 对应屏幕像素。 */
const VELOCITY_PX_PER_MPS = 18;
/** 沿轨道方向多条箭头之间的泳道间距（px）。 */
const LANE_GAP_PX = 14;
const ZERO_EPS = 0.02;
/** 屏幕长度小于该值的箭头与标注不绘制，避免微小力造成的视觉干扰。 */
const MIN_ARROW_PX = 5;
const VELOCITY_EPS = 0.005;

function fmt(value: number, digits: number): string {
  const rounded = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value;
  return rounded.toFixed(digits);
}

function fmtMu(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function trackLabel(binding: TrackBinding): string {
  switch (binding.kind) {
    case 'incline':
      return `斜面 ${Math.round((binding.angleRad * 180) / Math.PI)}°`;
    case 'horizontal-spring':
      return '弹簧连接';
    case 'vertical-spring':
      return '竖直悬挂';
    default:
      return '水平面';
  }
}

function directionLabel(binding: TrackBinding): string {
  switch (binding.kind) {
    case 'incline':
      return '沿斜面向上为正';
    case 'vertical-spring':
      return '向上为正';
    default:
      return '向右为正';
  }
}

function bindingKey(binding: TrackBinding): string {
  const spring = binding.spring ? `${binding.spring.itemId}:${binding.spring.stiffnessNPerM}` : '';
  return `${binding.kind}|${binding.angleRad.toFixed(4)}|${binding.friction.staticFriction}|${binding.friction.kineticFriction}|${spring}`;
}

const INSPECTOR_HTML = `
  <section class="sim-panel" aria-label="力学模拟">
    <div class="sim-panel__head">
      <span class="sim-panel__title">力学模拟</span>
      <span class="sim-track" data-sim="track"></span>
    </div>
    <div class="sim-stats">
      <div class="sim-stat"><span>速度 v</span><strong data-sim="velocity">0.00 m/s</strong></div>
      <div class="sim-stat"><span>加速度 a</span><strong data-sim="acceleration">0.00 m/s²</strong></div>
      <div class="sim-stat"><span>位移 s</span><strong data-sim="displacement">0.0 cm</strong></div>
      <div class="sim-stat"><span>合力 F</span><strong data-sim="net">0.00 N</strong></div>
    </div>
    <div class="sim-controls">
      <label class="sim-control">
        <span class="sim-control__row">
          <span class="sim-control__label">外力 F <em data-sim="direction"></em></span>
          <output data-sim="forceOut">0.0 N</output>
        </span>
        <input type="range" data-param="force" min="-20" max="20" step="0.5" value="0" aria-label="外力">
      </label>
      <label class="sim-control">
        <span class="sim-control__row">
          <span class="sim-control__label">初速度 v₀</span>
          <output data-sim="v0Out">0.0 m/s</output>
        </span>
        <input type="range" data-param="v0" min="-5" max="5" step="0.1" value="0" aria-label="初速度">
      </label>
      <div class="sim-friction">
        <label><span>静摩擦因数 μs</span><input type="number" data-param="mus" min="0" max="2" step="0.05" value="0" inputmode="decimal"></label>
        <label><span>动摩擦因数 μk</span><input type="number" data-param="muk" min="0" max="2" step="0.05" value="0" inputmode="decimal"></label>
      </div>
    </div>
    <div class="sim-toggles">
      <label class="sim-switch"><input type="checkbox" data-param="showForces" checked><span>显示受力</span></label>
      <label class="sim-switch"><input type="checkbox" data-param="showVelocity" checked><span>显示速度</span></label>
    </div>
    <details class="sim-details">
      <summary>受力明细</summary>
      <dl class="sim-detail-list">
        <div><dt>重力 G</dt><dd data-sim="fG">0.00 N</dd></div>
        <div><dt>支持力 N</dt><dd data-sim="fN">0.00 N</dd></div>
        <div><dt>摩擦力 f</dt><dd data-sim="fF">0.00 N</dd></div>
        <div data-sim="fSpringRow"><dt>弹簧力</dt><dd data-sim="fSpring">0.00 N</dd></div>
        <div><dt>外力 F</dt><dd data-sim="fApplied">0.00 N</dd></div>
        <div><dt>合力 F合</dt><dd data-sim="fNet">0.00 N</dd></div>
      </dl>
    </details>
  </section>
`;

interface ArrowViewport {
  width: number;
  height: number;
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  color: string,
  label: string,
  halo: string,
  viewport: ArrowViewport,
): void {
  const length = Math.hypot(dx, dy);
  if (length < MIN_ARROW_PX) return;
  const ux = dx / length;
  const uy = dy / length;
  const x1 = x0 + dx;
  const y1 = y0 + dy;
  const head = Math.min(10, Math.max(5, length * 0.32));
  const halfW = head * 0.42;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 箭杆（止于箭头底边，避免粗箭杆顶出尖端）
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - ux * head * 0.72, y1 - uy * head * 0.72);
  ctx.stroke();

  // 箭头
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - ux * head - uy * halfW, y1 - uy * head + ux * halfW);
  ctx.lineTo(x1 - ux * head + uy * halfW, y1 - uy * head - ux * halfW);
  ctx.closePath();
  ctx.fill();

  // 标注（贴近箭尖并夹在视口内）
  const lx = Math.min(viewport.width - 12, Math.max(12, x1 + ux * 11));
  const ly = Math.min(viewport.height - 12, Math.max(12, y1 + uy * 11));
  ctx.font = `600 11px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = halo;
  ctx.strokeText(label, lx, ly);
  ctx.fillStyle = color;
  ctx.fillText(label, lx, ly);
  ctx.restore();
}

/** 绘制弹簧与物体之间的虚线连接（断开处不压在器材上）。 */
function drawSpringLink(
  ctx: CanvasRenderingContext2D,
  renderer: SceneRenderer,
  item: Item,
  def: ItemDef,
  springItem: Item,
  springDef: ItemDef,
  binding: TrackBinding,
): void {
  const spring = binding.spring;
  if (!spring) return;
  const ax = spring.anchorXCm;
  const ay = spring.anchorYCm;
  const dx = item.x - ax;
  const dy = item.y - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  const ux = dx / dist;
  const uy = dy / dist;
  const springInset =
    Math.abs(ux) * springDef.widthCm / 2 + Math.abs(uy) * springDef.heightCm / 2;
  const bodyInset =
    Math.abs(ux) * def.widthCm / 2 + Math.abs(uy) * def.heightCm / 2 + 0.15;
  const startCm = springInset + 0.1;
  const endCm = dist - bodyInset;
  if (endCm <= startCm + 0.05) return;
  const { camera, viewport, palette } = renderer;
  const a = camera.worldToScreen(ax + ux * startCm, ay + uy * startCm, viewport);
  const b = camera.worldToScreen(ax + ux * endCm, ay + uy * endCm, viewport);
  const anchor = camera.worldToScreen(springItem.x, springItem.y, viewport);

  ctx.save();
  ctx.strokeStyle = palette.springLink;
  ctx.fillStyle = palette.springLink;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(anchor.x, anchor.y, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawVectors(
  ctx: CanvasRenderingContext2D,
  renderer: SceneRenderer,
  item: Item,
  binding: TrackBinding,
  readout: BodyReadout,
  vectors: BodyVectors,
  showForces: boolean,
  showVelocity: boolean,
): void {
  const { camera, viewport, palette } = renderer;
  const p = camera.worldToScreen(item.x, item.y, viewport);
  const forces = readout.forces;
  const ux = binding.ux;
  const uy = binding.uy;
  const nx = binding.nx;
  const ny = binding.ny;

  if (showForces) {
    // 重力与支持力沿竖直 / 法向，单独绘制
    if (Math.hypot(vectors.gravity.x, vectors.gravity.y) > ZERO_EPS) {
      drawArrow(
        ctx,
        p.x,
        p.y,
        vectors.gravity.x * FORCE_PX_PER_N,
        vectors.gravity.y * FORCE_PX_PER_N,
        palette.forceGravity,
        'G',
        palette.overlayHalo,
        viewport,
      );
    }
    if (Math.hypot(vectors.normal.x, vectors.normal.y) > ZERO_EPS) {
      drawArrow(
        ctx,
        p.x,
        p.y,
        vectors.normal.x * FORCE_PX_PER_N,
        vectors.normal.y * FORCE_PX_PER_N,
        palette.forceNormal,
        'N',
        palette.overlayHalo,
        viewport,
      );
    }
  }

  // 沿轨道方向的各力与速度共用泳道，避免方向相同时互相覆盖
  interface Lane {
    value: number;
    scale: number;
    color: string;
    label: string;
  }
  const lanes: Lane[] = [];
  if (showForces) {
    if (Math.abs(forces.frictionN) > ZERO_EPS) {
      lanes.push({ value: forces.frictionN, scale: FORCE_PX_PER_N, color: palette.forceFriction, label: 'f' });
    }
    if (Math.abs(forces.springForceN) > ZERO_EPS) {
      lanes.push({ value: forces.springForceN, scale: FORCE_PX_PER_N, color: palette.forceSpring, label: 'F弹' });
    }
    if (Math.abs(forces.appliedForceN) > ZERO_EPS) {
      lanes.push({ value: forces.appliedForceN, scale: FORCE_PX_PER_N, color: palette.forceApplied, label: 'F' });
    }
    if (Math.abs(forces.netForceN) > ZERO_EPS) {
      lanes.push({ value: forces.netForceN, scale: FORCE_PX_PER_N, color: palette.forceNet, label: 'F合' });
    }
  }
  if (showVelocity && Math.abs(readout.velocityMps) > VELOCITY_EPS) {
    lanes.push({
      value: readout.velocityMps,
      scale: VELOCITY_PX_PER_MPS,
      color: palette.velocityArrow,
      label: 'v',
    });
  }
  lanes.forEach((lane, index) => {
    const offset = (index - (lanes.length - 1) / 2) * LANE_GAP_PX;
    drawArrow(
      ctx,
      p.x + nx * offset,
      p.y + ny * offset,
      ux * lane.value * lane.scale,
      uy * lane.value * lane.scale,
      lane.color,
      lane.label,
      palette.overlayHalo,
      viewport,
    );
  });
}

export function createMechanicsExtension(ctx: LabExtensionContext): LabExtension {
  const sim = new MechanicsSimulation(ctx.scene, ctx.defs);

  // ---------- 工具栏 ----------
  ctx.toolbar.innerHTML = `
    <button class="tool-btn sim-play" type="button" data-sim-action="toggle" title="播放 / 暂停 (空格)" aria-label="播放模拟">
      <span class="sim-toggle__icon" aria-hidden="true">${ICON.play}</span><span class="tool-label" data-sim="toggleLabel">播放</span>
    </button>
    <button class="tool-btn" type="button" data-sim-action="reset" title="重置 (R)" aria-label="重置模拟">
      ${ICON.reset}<span class="tool-label">重置</span>
    </button>
    <span class="sim-clock" title="模拟时间" aria-label="模拟时间">t = 0.00 s</span>
  `;
  const toggleBtn = ctx.toolbar.querySelector<HTMLButtonElement>('[data-sim-action="toggle"]');
  const resetBtn = ctx.toolbar.querySelector<HTMLButtonElement>('[data-sim-action="reset"]');
  const toggleIcon = ctx.toolbar.querySelector<HTMLElement>('.sim-toggle__icon');
  const toggleLabel = ctx.toolbar.querySelector<HTMLElement>('[data-sim="toggleLabel"]');
  const clockEl = ctx.toolbar.querySelector<HTMLElement>('.sim-clock');
  if (!toggleBtn || !resetBtn || !toggleIcon || !toggleLabel || !clockEl) {
    throw new Error('力学扩展工具栏初始化失败');
  }

  // ---------- 属性栏 ----------
  ctx.propsExtra.innerHTML = INSPECTOR_HTML;
  const panel = ctx.propsExtra.querySelector<HTMLElement>('.sim-panel');
  const trackEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="track"]');
  const directionEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="direction"]');
  const velocityEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="velocity"]');
  const accelerationEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="acceleration"]');
  const displacementEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="displacement"]');
  const netEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="net"]');
  const fGEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fG"]');
  const fNEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fN"]');
  const fFEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fF"]');
  const fSpringRow = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fSpringRow"]');
  const fSpringEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fSpring"]');
  const fAppliedEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fApplied"]');
  const fNetEl = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="fNet"]');
  const forceInput = ctx.propsExtra.querySelector<HTMLInputElement>('[data-param="force"]');
  const forceOut = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="forceOut"]');
  const v0Input = ctx.propsExtra.querySelector<HTMLInputElement>('[data-param="v0"]');
  const v0Out = ctx.propsExtra.querySelector<HTMLElement>('[data-sim="v0Out"]');
  const musInput = ctx.propsExtra.querySelector<HTMLInputElement>('[data-param="mus"]');
  const mukInput = ctx.propsExtra.querySelector<HTMLInputElement>('[data-param="muk"]');
  const showForcesInput = ctx.propsExtra.querySelector<HTMLInputElement>('[data-param="showForces"]');
  const showVelocityInput = ctx.propsExtra.querySelector<HTMLInputElement>('[data-param="showVelocity"]');
  if (
    !panel ||
    !trackEl ||
    !directionEl ||
    !velocityEl ||
    !accelerationEl ||
    !displacementEl ||
    !netEl ||
    !fGEl ||
    !fNEl ||
    !fFEl ||
    !fSpringRow ||
    !fSpringEl ||
    !fAppliedEl ||
    !fNetEl ||
    !forceInput ||
    !forceOut ||
    !v0Input ||
    !v0Out ||
    !musInput ||
    !mukInput ||
    !showForcesInput ||
    !showVelocityInput
  ) {
    throw new Error('力学扩展属性栏初始化失败');
  }

  let showForces = true;
  let showVelocity = true;
  let currentItemId: string | null = null;
  let currentBindingKey = '';
  let lastPlaying: boolean | null = null;
  let lastClock = '';
  let lastDisabled: boolean | null = null;

  const selectedBodyId = (): string | null => {
    const selected = ctx.scene.getSelectedItems();
    if (selected.length !== 1) return null;
    const item = selected[0];
    if (!item) return null;
    return sim.getBinding(item.id) ? item.id : null;
  };

  const refreshControls = (): void => {
    const id = currentItemId;
    if (!id) return;
    const binding = sim.getBinding(id);
    const overrides = sim.getOverrides(id);
    if (!binding || !overrides) return;
    forceInput.value = String(overrides.appliedForceN);
    forceOut.textContent = `${overrides.appliedForceN.toFixed(1)} N`;
    v0Input.value = String(Number(overrides.initialVelocityMps.toFixed(2)));
    v0Out.textContent = `${overrides.initialVelocityMps.toFixed(1)} m/s`;
    musInput.value = fmtMu(overrides.staticFriction);
    mukInput.value = fmtMu(overrides.kineticFriction);
    showForcesInput.checked = showForces;
    showVelocityInput.checked = showVelocity;
    trackEl.textContent = trackLabel(binding);
    directionEl.textContent = `（${directionLabel(binding)}）`;
    panel.dataset.track = binding.kind;
    currentBindingKey = bindingKey(binding);
  };

  const updateReadouts = (readout: BodyReadout): void => {
    const forces = readout.forces;
    velocityEl.textContent = `${fmt(readout.velocityMps, 2)} m/s`;
    accelerationEl.textContent = `${fmt(readout.accelerationMps2, 2)} m/s²`;
    displacementEl.textContent = `${fmt(readout.displacementM * 100, 1)} cm`;
    netEl.textContent = `${fmt(forces.netForceN, 2)} N`;
    fGEl.textContent = `${fmt(readout.massKg * sim.gravityMps2, 2)} N`;
    fNEl.textContent = `${fmt(forces.normalForceN, 2)} N`;
    fFEl.textContent = `${fmt(forces.frictionN, 2)} N`;
    const hasSpring = readout.springExtensionM !== null;
    fSpringRow.hidden = !hasSpring;
    fSpringEl.textContent = `${fmt(forces.springForceN, 2)} N`;
    fAppliedEl.textContent = `${fmt(forces.appliedForceN, 2)} N`;
    fNetEl.textContent = `${fmt(forces.netForceN, 2)} N`;
  };

  const refreshInspector = (): void => {
    if (!currentItemId) {
      ctx.propsExtra.hidden = true;
      currentBindingKey = '';
      return;
    }
    ctx.propsExtra.hidden = false;
    refreshControls();
    const readout = sim.getReadout(currentItemId);
    if (readout) updateReadouts(readout);
  };

  // ---------- 交互事件 ----------
  const togglePlayback = (): void => {
    sim.toggle();
    getSfx().play(sim.playing ? 'play' : 'pause');
  };
  const resetPlayback = (): void => {
    sim.reset();
    getSfx().play('reset');
  };

  const onToolbarClick = (event: MouseEvent): void => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-sim-action]');
    if (!button || !ctx.toolbar.contains(button)) return;
    const action = button.dataset.simAction;
    if (action === 'toggle') togglePlayback();
    else if (action === 'reset') resetPlayback();
    if (currentItemId) refreshControls();
  };
  ctx.toolbar.addEventListener('click', onToolbarClick);

  const onPanelInput = (event: Event): void => {
    const input = event.target as HTMLInputElement | null;
    if (!input || !ctx.propsExtra.contains(input)) return;
    const param = input.dataset.param;
    if (param === 'showForces') {
      showForces = input.checked;
      return;
    }
    if (param === 'showVelocity') {
      showVelocity = input.checked;
      return;
    }
    const id = currentItemId;
    if (!id) return;
    if (param === 'force') {
      const value = Number(input.value);
      if (Number.isFinite(value)) sim.setAppliedForce(id, value);
      refreshControls();
    } else if (param === 'v0') {
      const value = Number(input.value);
      if (Number.isFinite(value)) sim.setInitialVelocity(id, value);
      refreshControls();
    } else if (param === 'mus' || param === 'muk') {
      if (input.value.trim() === '') return;
      const parsed = Number(input.value);
      if (!Number.isFinite(parsed)) return;
      const clamped = Math.min(2, Math.max(0, parsed));
      sim.setFriction(id, param === 'mus' ? { staticFriction: clamped } : { kineticFriction: clamped });
    }
  };
  ctx.propsExtra.addEventListener('input', onPanelInput);

  const onPanelChange = (event: Event): void => {
    const input = event.target as HTMLInputElement | null;
    if (!input || !ctx.propsExtra.contains(input)) return;
    const param = input.dataset.param;
    if (param === 'mus' || param === 'muk') refreshControls();
  };
  ctx.propsExtra.addEventListener('change', onPanelChange);

  const onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'BUTTON' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space') {
      event.preventDefault();
      togglePlayback();
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      resetPlayback();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // ---------- 画布叠加层 ----------
  const removeOverlay = ctx.renderer.addOverlay((c, renderer) => {
    // 所有与弹簧相连的物体都绘制连接线
    for (const id of sim.bodyIds) {
      const binding = sim.getBinding(id);
      const spring = binding?.spring;
      if (!binding || !spring) continue;
      const item = ctx.scene.getItem(id);
      const def = item ? ctx.defs[item.defId] : undefined;
      const springItem = ctx.scene.getItem(spring.itemId);
      const springDef = springItem ? ctx.defs[springItem.defId] : undefined;
      if (!item || !def || !springItem || !springDef) continue;
      drawSpringLink(c, renderer, item, def, springItem, springDef, binding);
    }

    // 选中物体的受力 / 速度箭头
    const selected = ctx.scene.getSelectedItems();
    const item = selected.length === 1 ? selected[0] : undefined;
    if (!item) return;
    const binding = sim.getBinding(item.id);
    if (!binding) return;
    const readout = sim.getReadout(item.id);
    const vectors = sim.getVectors(item.id);
    if (!readout || !vectors) return;
    drawVectors(c, renderer, item, binding, readout, vectors, showForces, showVelocity);
  });

  // ---------- 每步更新 ----------
  const update = (dt: number): void => {
    sim.update(dt);

    // 工具栏状态
    if (sim.playing !== lastPlaying) {
      lastPlaying = sim.playing;
      toggleIcon.innerHTML = sim.playing ? ICON.pause : ICON.play;
      toggleLabel.textContent = sim.playing ? '暂停' : '播放';
      toggleBtn.setAttribute('aria-label', sim.playing ? '暂停模拟' : '播放模拟');
      toggleBtn.classList.toggle('is-playing', sim.playing);
      ctx.root.classList.toggle('is-simulating', sim.playing);
    }
    const disabled = !sim.hasBodies;
    if (disabled !== lastDisabled) {
      lastDisabled = disabled;
      toggleBtn.disabled = disabled;
      resetBtn.disabled = disabled;
    }
    const clock = `t = ${sim.timeS.toFixed(2)} s`;
    if (clock !== lastClock) {
      lastClock = clock;
      clockEl.textContent = clock;
    }

    // 选中的力学物体
    const activeId = selectedBodyId();
    if (activeId !== currentItemId) {
      currentItemId = activeId;
      refreshInspector();
      return;
    }
    if (!activeId) return;
    const binding = sim.getBinding(activeId);
    if (binding && bindingKey(binding) !== currentBindingKey) refreshControls();
    const readout = sim.getReadout(activeId);
    if (readout) updateReadouts(readout);
  };

  refreshInspector();

  return {
    update,
    /** 模拟播放中时物体在移动，需要持续重绘。 */
    isActive: () => sim.playing,
    destroy(): void {
      removeOverlay();
      sim.destroy();
      ctx.toolbar.removeEventListener('click', onToolbarClick);
      ctx.propsExtra.removeEventListener('input', onPanelInput);
      ctx.propsExtra.removeEventListener('change', onPanelChange);
      window.removeEventListener('keydown', onKeyDown);
      ctx.toolbar.replaceChildren();
      ctx.propsExtra.replaceChildren();
      ctx.propsExtra.hidden = true;
      ctx.root.classList.remove('is-simulating');
    },
  };
}
