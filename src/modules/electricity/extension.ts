/** 电学实验台扩展：求解电路、写回读数、显示电路状态面板，并在画布上绘制接线提示与电流动画。 */

import { solveSceneCircuit, type CircuitSolution } from '../../electricity/circuit';
import { formatAmpere, formatWatt } from '../../electricity/format';
import { getTerminals, terminalWorldPosition } from '../../electricity/spec';
import { summarizeCircuit } from '../../electricity/summary';
import type { TerminalRef } from '../../electricity/types';
import { getWireVisual, isWireDef, resolveWireEnd } from '../../electricity/wire';
import type { SceneRenderer } from '../../render/renderer';
import type { LabExtension, LabExtensionContext } from '../types';

const CURRENT_DOT_EPS = 0.002;

function nearlyEqual(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b);
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

function setOptional(target: { [key: string]: unknown }, key: string, value: number | undefined): void {
  if (value === undefined) {
    if (key in target) delete target[key];
  } else {
    target[key] = value;
  }
}

/** 把求解结果写回各元件的 circuit 状态，返回读数确实发生变化的物品 id。 */
function applySolutionToScene(
  ctx: LabExtensionContext,
  solution: CircuitSolution,
): string[] {
  const branchById = new Map(solution.branches.map((branch) => [branch.itemId, branch]));
  const changed: string[] = [];
  for (const item of ctx.scene.listItems()) {
    if (item.state.kind !== 'circuit') continue;
    const spec = ctx.defs[item.defId]?.circuit;
    if (!spec) continue;
    if (spec.kind === 'wire' || spec.kind === 'switch') continue;
    const branch = solution.ok ? branchById.get(item.id) : undefined;
    const circuit = item.state.circuit;
    const next = {
      voltageV: branch?.voltageV,
      currentA: branch?.currentA,
      powerW: branch?.powerW,
      brightness: branch?.brightness,
      reading: branch?.meterReading,
      overRange: branch?.overRange,
    };
    let didChange = false;
    if (!nearlyEqual(circuit.voltageV, next.voltageV)) {
      setOptional(circuit as unknown as Record<string, unknown>, 'voltageV', next.voltageV);
      didChange = true;
    }
    if (!nearlyEqual(circuit.currentA, next.currentA)) {
      setOptional(circuit as unknown as Record<string, unknown>, 'currentA', next.currentA);
      didChange = true;
    }
    if (!nearlyEqual(circuit.powerW, next.powerW)) {
      setOptional(circuit as unknown as Record<string, unknown>, 'powerW', next.powerW);
      didChange = true;
    }
    if (!nearlyEqual(circuit.brightness, next.brightness)) {
      setOptional(circuit as unknown as Record<string, unknown>, 'brightness', next.brightness);
      didChange = true;
    }
    if (!nearlyEqual(circuit.reading, next.reading)) {
      setOptional(circuit as unknown as Record<string, unknown>, 'reading', next.reading);
      didChange = true;
    }
    if ((circuit.overRange ?? false) !== (next.overRange ?? false)) {
      circuit.overRange = next.overRange;
      didChange = true;
    }
    if (didChange) changed.push(item.id);
  }
  return changed;
}

function drawTerminalRing(
  g: CanvasRenderingContext2D,
  renderer: SceneRenderer,
  ref: TerminalRef,
  color: string,
  strong: boolean,
  ctx: LabExtensionContext,
): void {
  const item = ctx.scene.getItem(ref.itemId);
  const def = item ? ctx.defs[item.defId] : undefined;
  if (!item || !def) return;
  const terminal = getTerminals(def).find((entry) => entry.id === ref.terminal);
  if (!terminal) return;
  const world = terminalWorldPosition(item, terminal);
  const p = renderer.camera.worldToScreen(world.x, world.y, renderer.viewport);
  const radius = Math.max(strong ? 7 : 6, (strong ? 0.9 : 0.74) * renderer.camera.zoom);
  g.save();
  g.beginPath();
  g.arc(p.x, p.y, radius, 0, Math.PI * 2);
  g.globalAlpha = strong ? 0.24 : 0.12;
  g.fillStyle = color;
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = color;
  g.lineWidth = strong ? 2.4 : 1.6;
  g.stroke();
  g.restore();
}

function drawCurrentDots(
  g: CanvasRenderingContext2D,
  renderer: SceneRenderer,
  ctx: LabExtensionContext,
  solution: CircuitSolution | null,
): void {
  if (!solution?.ok) return;
  const palette = renderer.palette;
  const time = performance.now() / 1000;
  for (const item of ctx.scene.listItems()) {
    const def = ctx.defs[item.defId];
    if (!def || !isWireDef(def)) continue;
    const current = solution.wireCurrents[item.id] ?? 0;
    if (Math.abs(current) < CURRENT_DOT_EPS) continue;
    const visual = getWireVisual(ctx.scene, ctx.defs, item, def);
    if (visual.length < 0.5) continue;
    const a = renderer.camera.worldToScreen(visual.left.x, visual.left.y, renderer.viewport);
    const b = renderer.camera.worldToScreen(visual.right.x, visual.right.y, renderer.viewport);
    // 电流越大光点移动越快，但限制在可看清的范围内
    const speedCm = 2.6 + Math.min(6.5, Math.abs(current) * 14);
    const count = Math.max(1, Math.round(visual.length / 3.2));
    const phase = (time * speedCm) / visual.length;
    for (let i = 0; i < count; i += 1) {
      let t = (phase + i / count) % 1;
      if (current < 0) t = 1 - t;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      g.save();
      g.shadowColor = palette.currentDot;
      g.shadowBlur = 7;
      g.fillStyle = palette.currentDot;
      g.beginPath();
      g.arc(x, y, 2.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
}

function drawWireDraft(g: CanvasRenderingContext2D, renderer: SceneRenderer, ctx: LabExtensionContext): void {
  const draft = renderer.wireDraft;
  if (!draft) return;
  const fromResolved = resolveWireEnd(ctx.scene, ctx.defs, draft.from);
  if (!fromResolved) return;
  let toWorld = draft.pointer;
  if (draft.target) {
    const targetResolved = resolveWireEnd(ctx.scene, ctx.defs, draft.target);
    if (targetResolved) toWorld = targetResolved.world;
  }
  const a = renderer.camera.worldToScreen(fromResolved.world.x, fromResolved.world.y, renderer.viewport);
  const b = renderer.camera.worldToScreen(toWorld.x, toWorld.y, renderer.viewport);
  const palette = renderer.palette;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  // 轻微弯曲，模拟自然垂落的软导线
  const bendX = -(b.y - a.y) * 0.08;
  const bendY = (b.x - a.x) * 0.08;
  g.save();
  g.strokeStyle = palette.circuitCopper;
  g.fillStyle = palette.circuitAccent;
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.setLineDash([7, 6]);
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.quadraticCurveTo(mx + bendX, my + bendY, b.x, b.y);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.arc(b.x, b.y, 3.6, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function createElectricityExtension(ctx: LabExtensionContext): LabExtension {
  ctx.propsExtra.innerHTML = `
    <section class="sim-panel circuit-panel" aria-label="电路状态">
      <div class="sim-panel__head">
        <span class="sim-panel__title">电路</span>
        <span class="sim-track circuit-status" data-circuit="status" data-state="idle">未接电源</span>
      </div>
      <div class="sim-stats">
        <div class="sim-stat"><span>最大电流</span><strong data-circuit="current">0.00 A</strong></div>
        <div class="sim-stat"><span>电源输出功率</span><strong data-circuit="power">0.00 W</strong></div>
      </div>
      <p class="circuit-hint" data-circuit="hint"></p>
    </section>
  `;
  const panel = ctx.propsExtra.querySelector<HTMLElement>('.circuit-panel');
  const statusEl = ctx.propsExtra.querySelector<HTMLElement>('[data-circuit="status"]');
  const currentEl = ctx.propsExtra.querySelector<HTMLElement>('[data-circuit="current"]');
  const powerEl = ctx.propsExtra.querySelector<HTMLElement>('[data-circuit="power"]');
  const hintEl = ctx.propsExtra.querySelector<HTMLElement>('[data-circuit="hint"]');
  if (!panel || !statusEl || !currentEl || !powerEl || !hintEl) {
    throw new Error('电学扩展属性栏初始化失败');
  }
  ctx.propsExtra.hidden = false;

  let latest: CircuitSolution | null = null;
  let solving = false;
  let lastStatusKey = '';

  const recompute = (): void => {
    if (solving) return;
    solving = true;
    try {
      const solution = solveSceneCircuit(ctx.scene, ctx.defs);
      latest = solution;
      const changed = applySolutionToScene(ctx, solution);
      const summary = summarizeCircuit(solution);
      statusEl.textContent = summary.label;
      statusEl.dataset.state = summary.status;
      currentEl.textContent = formatAmpere(summary.maxCurrentA);
      powerEl.textContent = formatWatt(summary.sourcePowerW);
      hintEl.textContent = summary.hint;
      hintEl.dataset.state = summary.status;
      const key = `${summary.status}:${summary.label}:${summary.hint}:${formatAmpere(summary.maxCurrentA)}:${formatWatt(summary.sourcePowerW)}`;
      if (key !== lastStatusKey) {
        lastStatusKey = key;
        panel.dataset.status = summary.status;
      }
      // 读数写回后再通知属性栏刷新（reason 为 circuit，本扩展会忽略避免递归）
      for (const id of changed) ctx.scene.notifyItemChanged(id, 'circuit');
    } finally {
      solving = false;
    }
  };

  const onSceneEvent = (): void => {
    if (!solving) recompute();
  };
  const onItemChange = (payload: { reason: string }): void => {
    if (!solving && payload.reason !== 'circuit') recompute();
  };

  const offs: Array<() => void> = [
    ctx.scene.events.on('item:add', onSceneEvent),
    ctx.scene.events.on('item:remove', onSceneEvent),
    ctx.scene.events.on('item:move', onSceneEvent),
    ctx.scene.events.on('scene:clear', onSceneEvent),
    ctx.scene.events.on('item:change', onItemChange),
  ];

  const removeOverlay = ctx.renderer.addOverlay((g, renderer) => {
    // 接线柱高亮：悬停用琥珀色，拖拽命中的有效目标用绿色
    if (renderer.hoveredTerminal && !renderer.wireDraft) {
      drawTerminalRing(g, renderer, renderer.hoveredTerminal, renderer.palette.circuitAccent, false, ctx);
    }
    if (renderer.connectTarget) {
      drawTerminalRing(g, renderer, renderer.connectTarget, renderer.palette.forceSpring, true, ctx);
    }
    drawCurrentDots(g, renderer, ctx, latest);
    drawWireDraft(g, renderer, ctx);
  });

  recompute();

  return {
    update(): void {
      // 求解由场景事件驱动；本扩展无需逐帧推进
    },
    destroy(): void {
      removeOverlay();
      for (const off of offs) off();
      ctx.propsExtra.replaceChildren();
      ctx.propsExtra.hidden = true;
    },
  };
}
