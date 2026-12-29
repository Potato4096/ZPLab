/** 实验台交互控制器：指针拾取、拖拽、平移、滚轮与双指缩放、键盘快捷键。 */

import type { CommandStack } from '../core/command';
import { clamp, distance, snap } from '../core/math';
import { createContainerState, type ItemInit, type Scene } from '../core/scene';
import { liquidColorHex } from '../chem/pour';
import { BENCH, GRID_SNAP_CM } from '../data/bench';
import type { ItemDef } from '../data/items';
import type { Camera, ScreenPoint, ViewportSize } from '../render/camera';
import { fitBenchView, MAX_PX_PER_CM, MIN_PX_PER_CM } from '../render/camera';
import type { SceneRenderer } from '../render/renderer';
import { AddItemCommand, MoveItemCommand, PourCommand, RemoveItemCommand } from './commands';
import { findPourTarget, type PourEntity, type PourTarget } from './pour-target';

type Gesture =
  | { kind: 'none' }
  | {
      kind: 'item';
      pointerId: number;
      itemId: string;
      startScreen: ScreenPoint;
      itemStart: { x: number; y: number };
      grabOffset: { x: number; y: number };
      moved: boolean;
      lastValid: { x: number; y: number };
    }
  | { kind: 'pan'; pointerId: number; last: ScreenPoint }
  | {
      kind: 'pinch';
      pointerIds: [number, number];
      startDistance: number;
      startZoom: number;
      anchorWorld: { x: number; y: number };
    };

const DRAG_THRESHOLD_PX = 4;
const ITEM_MARGIN_CM = 5.5;

export interface LabControllerOptions {
  canvas: HTMLCanvasElement;
  renderer: SceneRenderer;
  scene: Scene;
  camera: Camera;
  commandStack: CommandStack;
  defs: Readonly<Record<string, ItemDef>>;
}

export class LabController {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: SceneRenderer;
  private readonly scene: Scene;
  private readonly camera: Camera;
  private readonly stack: CommandStack;
  private readonly defs: Readonly<Record<string, ItemDef>>;
  private readonly pointers = new Map<number, ScreenPoint>();
  private gesture: Gesture = { kind: 'none' };
  private pourTargetState: PourTarget | null = null;

  constructor(options: LabControllerOptions) {
    this.canvas = options.canvas;
    this.renderer = options.renderer;
    this.scene = options.scene;
    this.camera = options.camera;
    this.stack = options.commandStack;
    this.defs = options.defs;

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    this.renderer.hoveredId = null;
    this.renderer.draggingId = null;
    this.renderer.pourHint = null;
    this.pointers.clear();
    this.gesture = { kind: 'none' };
    this.pourTargetState = null;
  }

  get viewport(): ViewportSize {
    return this.renderer.viewport;
  }

  /** 当前拖拽中若松手将倾倒到的目标容器。 */
  get pourTarget(): PourTarget | null {
    return this.pourTargetState;
  }

  private clearPourTarget(): void {
    if (this.pourTargetState !== null || this.renderer.pourHint !== null) {
      this.pourTargetState = null;
      this.renderer.pourHint = null;
    }
  }

  private updatePourTarget(): void {
    const g = this.gesture;
    if (g.kind !== 'item' || !g.moved) {
      this.clearPourTarget();
      return;
    }
    const source = this.scene.getItem(g.itemId);
    const sourceDef = source ? this.defs[source.defId] : undefined;
    if (!source || !sourceDef) {
      this.clearPourTarget();
      return;
    }
    const candidates: PourEntity[] = [];
    for (const item of this.scene.listItems()) {
      if (item.id === source.id) continue;
      const def = this.defs[item.defId];
      if (def) candidates.push({ item, def });
    }
    const next = findPourTarget({ item: source, def: sourceDef }, candidates);
    if (samePourTarget(next, this.pourTargetState)) return;
    this.pourTargetState = next;
    this.renderer.pourHint = next ? { sourceId: g.itemId, targetId: next.targetId } : null;
  }

  undo(): void {
    if (this.gesture.kind !== 'none') return;
    this.stack.undo();
    this.renderer.draggingId = null;
  }

  redo(): void {
    if (this.gesture.kind !== 'none') return;
    this.stack.redo();
    this.renderer.draggingId = null;
  }

  zoomBy(factor: number): void {
    const vp = this.viewport;
    this.camera.zoomAt(factor, vp.width / 2, vp.height / 2, vp);
  }

  resetZoom(): void {
    const vp = this.viewport;
    this.camera.setZoom(10, vp.width / 2, vp.height / 2, vp);
  }

  fitView(): void {
    fitBenchView(this.camera, this.viewport);
  }

  removeSelected(): void {
    const selected = this.scene.getSelectedItems();
    if (selected.length === 0) return;
    const item = selected[0];
    if (!item) return;
    this.stack.execute(new RemoveItemCommand(this.scene, item));
  }

  /** 从物品栏添加一个物品到当前视野的空位，并选中它。 */
  addItem(defId: string): string | null {
    const def = this.defs[defId];
    if (!def) return null;
    const vp = this.viewport;
    const center = this.camera.screenToWorld(vp.width / 2, vp.height / 2, vp);
    const spot = this.findFreeSpot(center);
    const init: ItemInit = {
      defId,
      x: spot.x,
      y: spot.y,
      rotation: 0,
      z: this.scene.size,
      state: def.capacityMl
        ? { kind: 'container', container: createContainerState({ capacityMl: def.capacityMl }) }
        : { kind: 'plain' },
    };
    const command = new AddItemCommand(this.scene, init);
    this.stack.execute(command);
    this.scene.setSelection([command.itemId]);
    return command.itemId;
  }

  private findFreeSpot(center: { x: number; y: number }): { x: number; y: number } {
    const baseX = clamp(center.x, BENCH.minX + ITEM_MARGIN_CM, BENCH.maxX - ITEM_MARGIN_CM);
    const baseY = clamp(center.y, BENCH.minY + ITEM_MARGIN_CM, BENCH.maxY - ITEM_MARGIN_CM);
    const existing = this.scene.listItems();
    const offsets: Array<[number, number]> = [
      [0, 0],
      [7, 0],
      [-7, 0],
      [0, 7],
      [0, -7],
      [7, 7],
      [-7, 7],
      [7, -7],
      [-7, -7],
      [14, 0],
      [-14, 0],
      [0, 14],
      [0, -14],
    ];
    for (let ring = 0; ring < 3; ring += 1) {
      for (const [dx, dy] of offsets) {
        const x = clamp(baseX + dx * (ring + 1), BENCH.minX + ITEM_MARGIN_CM, BENCH.maxX - ITEM_MARGIN_CM);
        const y = clamp(baseY + dy * (ring + 1), BENCH.minY + ITEM_MARGIN_CM, BENCH.maxY - ITEM_MARGIN_CM);
        const occupied = existing.some((item) => Math.hypot(item.x - x, item.y - y) < 5.5);
        if (!occupied) return { x: snap(x, GRID_SNAP_CM), y: snap(y, GRID_SNAP_CM) };
      }
    }
    return { x: snap(baseX, GRID_SNAP_CM), y: snap(baseY, GRID_SNAP_CM) };
  }

  private localPoint(event: { clientX: number; clientY: number }): ScreenPoint {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private hitTest(screenX: number, screenY: number): string | null {
    const vp = this.viewport;
    if (vp.width === 0 || vp.height === 0) return null;
    const world = this.camera.screenToWorld(screenX, screenY, vp);
    const items = this.scene.listItems();
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      if (!item) continue;
      const def = this.defs[item.defId];
      if (!def) continue;
      const dx = world.x - item.x;
      const dy = world.y - item.y;
      const cos = Math.cos(item.rotation);
      const sin = Math.sin(item.rotation);
      const localX = dx * cos + dy * sin;
      const localY = -dx * sin + dy * cos;
      const padX = 0.45;
      const padY = 0.45;
      if (Math.abs(localX) <= def.widthCm / 2 + padX && Math.abs(localY) <= def.heightCm / 2 + padY) {
        return item.id;
      }
    }
    return null;
  }

  private setCursor(value: string): void {
    this.canvas.style.cursor = value;
  }

  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) return;
    this.clearPourTarget();
    const pt = this.localPoint(event);
    this.pointers.set(event.pointerId, pt);
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // 某些浏览器在合成事件上不支持捕获，忽略即可。
    }

    if (this.pointers.size === 2) {
      this.beginPinch();
      event.preventDefault();
      return;
    }
    if (this.pointers.size > 2) return;

    if (event.pointerType === 'mouse' && event.button === 1) {
      this.gesture = { kind: 'pan', pointerId: event.pointerId, last: pt };
      this.setCursor('grabbing');
      event.preventDefault();
      return;
    }

    const itemId = this.hitTest(pt.x, pt.y);
    if (itemId) {
      const item = this.scene.getItem(itemId);
      if (!item) return;
      this.scene.setSelection([itemId]);
      const world = this.camera.screenToWorld(pt.x, pt.y, this.viewport);
      this.gesture = {
        kind: 'item',
        pointerId: event.pointerId,
        itemId,
        startScreen: pt,
        itemStart: { x: item.x, y: item.y },
        grabOffset: { x: item.x - world.x, y: item.y - world.y },
        moved: false,
        lastValid: { x: item.x, y: item.y },
      };
      this.setCursor('grab');
    } else {
      this.scene.setSelection([]);
      this.gesture = { kind: 'pan', pointerId: event.pointerId, last: pt };
      this.setCursor('grabbing');
    }
    event.preventDefault();
  };

  private beginPinch(): void {
    this.clearPourTarget();
    // 若正在拖动物品，先恢复到起点，避免双指手势把物品留在半路。
    if (this.gesture.kind === 'item') {
      const g = this.gesture;
      this.scene.moveItem(g.itemId, g.itemStart.x, g.itemStart.y);
      this.renderer.draggingId = null;
    }
    const ids = [...this.pointers.keys()].slice(0, 2) as [number, number];
    const a = this.pointers.get(ids[0]);
    const b = this.pointers.get(ids[1]);
    if (!a || !b) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.gesture = {
      kind: 'pinch',
      pointerIds: ids,
      startDistance: Math.max(distance(a, b), 1),
      startZoom: this.camera.zoom,
      anchorWorld: this.camera.screenToWorld(mid.x, mid.y, this.viewport),
    };
    this.setCursor('grabbing');
  }

  private updatePinch(): void {
    if (this.gesture.kind !== 'pinch') return;
    const g = this.gesture;
    const a = this.pointers.get(g.pointerIds[0]);
    const b = this.pointers.get(g.pointerIds[1]);
    if (!a || !b) return;
    const vp = this.viewport;
    const dist = Math.max(distance(a, b), 1);
    const zoom = clamp((g.startZoom * dist) / g.startDistance, MIN_PX_PER_CM, MAX_PX_PER_CM);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.camera.zoom = zoom;
    this.camera.centerX = g.anchorWorld.x - (mid.x - vp.width / 2) / zoom;
    this.camera.centerY = g.anchorWorld.y - (mid.y - vp.height / 2) / zoom;
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const pt = this.localPoint(event);
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, pt);

    if (this.gesture.kind === 'pinch') {
      this.updatePinch();
      return;
    }
    if (this.gesture.kind === 'pan' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      this.camera.panBy(pt.x - g.last.x, pt.y - g.last.y);
      g.last = pt;
      return;
    }
    if (this.gesture.kind === 'item' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      if (!g.moved && distance(pt, g.startScreen) > DRAG_THRESHOLD_PX) {
        g.moved = true;
        this.renderer.draggingId = g.itemId;
        this.setCursor('grabbing');
      }
      if (g.moved) {
        const world = this.camera.screenToWorld(pt.x, pt.y, this.viewport);
        const x = snap(
          clamp(world.x + g.grabOffset.x, BENCH.minX + 2.5, BENCH.maxX - 2.5),
          GRID_SNAP_CM,
        );
        const y = snap(
          clamp(world.y + g.grabOffset.y, BENCH.minY + 2.5, BENCH.maxY - 2.5),
          GRID_SNAP_CM,
        );
        if (x !== g.lastValid.x || y !== g.lastValid.y) {
          this.scene.moveItem(g.itemId, x, y);
          g.lastValid = { x, y };
        }
        this.updatePourTarget();
      }
      return;
    }

    // 无手势时仅处理鼠标悬停
    if (event.pointerType === 'mouse' && this.gesture.kind === 'none') {
      const hovered = this.hitTest(pt.x, pt.y);
      this.renderer.hoveredId = hovered;
      this.setCursor(hovered ? 'grab' : 'default');
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const gesture = this.gesture;
    const pourChoice = gesture.kind === 'item' && gesture.moved ? this.pourTargetState : null;
    this.clearPourTarget();
    this.pointers.delete(event.pointerId);

    if (gesture.kind === 'pinch') {
      if (this.pointers.size > 0) {
        const nextId = [...this.pointers.keys()][0];
        const nextPoint = nextId !== undefined ? this.pointers.get(nextId) : undefined;
        if (nextId !== undefined && nextPoint) {
          this.gesture = { kind: 'pan', pointerId: nextId, last: nextPoint };
          return;
        }
      }
      this.gesture = { kind: 'none' };
      this.setCursor('default');
      return;
    }

    if (gesture.kind === 'item' && gesture.pointerId === event.pointerId) {
      if (gesture.moved) {
        this.commitDragGesture(gesture, pourChoice);
      }
      this.renderer.draggingId = null;
      this.scene.setSelection([gesture.itemId]);
      this.gesture = { kind: 'none' };
      if (event.pointerType === 'mouse') {
        const hovered = this.hitTest(this.localPoint(event).x, this.localPoint(event).y);
        this.renderer.hoveredId = hovered;
        this.setCursor(hovered ? 'grab' : 'default');
      } else {
        this.setCursor('default');
      }
      return;
    }

    if (gesture.kind === 'pan' && gesture.pointerId === event.pointerId) {
      this.gesture = { kind: 'none' };
      this.setCursor('default');
      return;
    }

    if (this.pointers.size === 0) {
      this.gesture = { kind: 'none' };
      this.setCursor('default');
    }
  };

  private commitDragGesture(
    gesture: Extract<Gesture, { kind: 'item' }>,
    pourChoice: PourTarget | null,
  ): void {
    const source = this.scene.getItem(gesture.itemId);
    const sourceDef = source ? this.defs[source.defId] : undefined;
    if (pourChoice && source && sourceDef) {
      const target = this.scene.getItem(pourChoice.targetId);
      const targetDef = target ? this.defs[target.defId] : undefined;
      if (target && targetDef && target.state.kind === 'container') {
        const color = source.state.kind === 'container' ? liquidColorHex(source.state.container) : null;
        const targetMouth = { x: target.x, y: target.y - targetDef.heightCm / 2 };
        const command = new PourCommand(this.scene, gesture.itemId, pourChoice.targetId, gesture.itemStart);
        this.stack.execute(command);
        // 源容器已放回起点，液流从起点上方流向目标容器口部
        this.renderer.addPourEffect(
          { x: gesture.itemStart.x, y: gesture.itemStart.y - sourceDef.heightCm / 2 },
          targetMouth,
          color ?? '#4fa3e0',
        );
        return;
      }
    }
    this.stack.execute(new MoveItemCommand(this.scene, gesture.itemId, gesture.itemStart, gesture.lastValid));
  }

  private readonly onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && this.gesture.kind === 'none') {
      this.renderer.hoveredId = null;
      this.setCursor('default');
    }
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const pt = this.localPoint(event);
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    const factor = event.ctrlKey ? Math.exp(-delta * 0.01) : Math.exp(-delta * 0.0015);
    this.camera.zoomAt(factor, pt.x, pt.y, this.viewport);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (mod && key === 'y') {
      event.preventDefault();
      this.redo();
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (this.scene.getSelectedIds().length > 0) {
        event.preventDefault();
        this.removeSelected();
      }
      return;
    }
    if (event.key === 'Escape') {
      this.scene.setSelection([]);
      return;
    }
    if (mod) return;
    if (event.key === '+' || event.key === '=') {
      this.zoomBy(1.2);
    } else if (event.key === '-' || event.key === '_') {
      this.zoomBy(1 / 1.2);
    } else if (event.key === '0') {
      this.fitView();
    }
  };
}

function samePourTarget(a: PourTarget | null, b: PourTarget | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.targetId === b.targetId && Math.abs(a.amountMl - b.amountMl) < 1e-9;
}
