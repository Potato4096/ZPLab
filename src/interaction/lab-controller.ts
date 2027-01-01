/** 实验台交互控制器：指针拾取、拖拽、平移、滚轮与双指缩放、键盘快捷键。 */

import type { CommandStack } from '../core/command';
import { clamp, distance, snap, type Vec2 } from '../core/math';
import { createCircuitState, createContainerState, type Item, type ItemInit, type Scene } from '../core/scene';
import { reagentContents } from '../chem/container';
import {
  advanceTemperature,
  isAlcoholLampDef,
  isLitLamp,
  lampHeatsContainer,
  stirSummary,
} from '../chem/heating';
import { liquidColorHex } from '../chem/pour';
import { GRID_SNAP_CM } from '../data/bench';
import type { ItemDef } from '../data/items';
import {
  RESISTANCE_BOX_DIALS,
  hitResistanceBoxDial,
  hitRheostatKnob,
  resistanceBoxDigits,
  rheostatKnobX,
  rheostatValueAtLocalX,
} from '../electricity/chassis';
import { adjustableResistanceFraction, applyCircuitParams, sameCircuitParams, withResistance } from '../electricity/params';
import type { CircuitParams, TerminalId, TerminalRef } from '../electricity/types';
import {
  MIN_WIRE_LENGTH_CM,
  appendWireTrail,
  applyWireEdit,
  captureWireEdit,
  connectWireEnd,
  dragWireEnd,
  findTerminalAt,
  findWireAt,
  findWireEndAt,
  findWireWaypointAt,
  getWireSpan,
  getWireVisual,
  getWireWaypoints,
  insertWireWaypoint,
  isWaypointFlattened,
  isWireDef,
  moveWireWaypoint,
  removeWireWaypoint,
  resolveWireEnd,
  trailToWaypoints,
  wirePlacement,
  type WireEditSnapshot,
} from '../electricity/wire';
import type { Camera, CameraView, ScreenPoint, ViewportSize } from '../render/camera';
import { fitBenchView, MAX_PX_PER_CM, MIN_PX_PER_CM } from '../render/camera';
import type { SceneRenderer } from '../render/renderer';
import {
  AddItemCommand,
  ClearSceneCommand,
  DuplicateItemsCommand,
  EditWireCommand,
  IgniteLampCommand,
  MoveItemCommand,
  NudgeItemsCommand,
  PourCommand,
  RemoveItemCommand,
  SetCircuitParamsCommand,
  SetLampLitCommand,
  ToggleSwitchCommand,
} from './commands';
import {
  getPourBadgeLayout,
  isInPourBadge,
  pourAmountForDrag,
  pourDirectionFor,
  pourPullForDrag,
  pourTiltForDrag,
  type PourControl,
  type PourDirection,
} from './pour-badge';
import { getPourBadgeAnchorWorld, getPourMouthWorld, getPourOpeningWorld } from './pour-geometry';
import { findPourSnap } from './pour-snap';
import { snapMoveDurationSeconds, snapMoveOffset } from './snap-motion';
import { findPourTarget, type PourEntity } from './pour-target';
import { cycleSelection, nudgeDeltaForKey, revealCenter } from './keyboard-nudge';
import { LONG_PRESS_MS, LongPressTracker, dragThresholdFor, isPalmContact } from './touch-gesture';

type Gesture =
  | { kind: 'none' }
  | {
      kind: 'item';
      pointerId: number;
      itemId: string;
      startScreen: ScreenPoint;
      itemStart: { x: number; y: number };
      grabOffset: { x: number; y: number };
      /** 按指针类型取的拖动阈值（像素）。 */
      thresholdPx: number;
      moved: boolean;
      lastValid: { x: number; y: number };
    }
  | { kind: 'pan'; pointerId: number; last: ScreenPoint }
  | {
      kind: 'pour';
      pointerId: number;
      sourceId: string;
      targetId: string;
      maxMl: number;
      direction: PourDirection;
      startScreen: ScreenPoint;
      amountMl: number;
      tiltRad: number;
    }
  | {
      kind: 'pinch';
      pointerIds: [number, number];
      startDistance: number;
      startZoom: number;
      anchorWorld: { x: number; y: number };
    }
  | {
      kind: 'connect';
      pointerId: number;
      from: TerminalRef;
      /** 按下时的屏幕位置，用于判断是否真的拖出了距离（避免点击接线柱就生成悬空导线）。 */
      startScreen: ScreenPoint;
      /** 起拖后指针经过的轨迹采样点（世界坐标 cm）。 */
      trail: Vec2[];
      pointer: Vec2;
      target: TerminalRef | null;
    }
  | {
      kind: 'wire-end';
      pointerId: number;
      wireId: string;
      end: TerminalId;
      startScreen: ScreenPoint;
      thresholdPx: number;
      before: WireEditSnapshot;
      moved: boolean;
      target: TerminalRef | null;
    }
  | {
      kind: 'wire-bend';
      pointerId: number;
      wireId: string;
      /** 指针按下处的世界坐标：拖动位移以此为基准，避免抓取偏移导致的跳变。 */
      startWorld: Vec2;
      startScreen: ScreenPoint;
      thresholdPx: number;
      before: WireEditSnapshot;
      /** 命中的已有弯折点索引；null 表示按下处不在弯折点上，首次拖动时才在路径最近点插入。 */
      waypointIndex: number | null;
      /** 按下处路径最近点所在控制段索引，用于插入新弯折点。 */
      spanIndex: number;
      /** 按下处路径上的最近点（或已有弯折点位置），插入弯折点时取该点。 */
      grabWorld: Vec2;
      moved: boolean;
      /** 拖动开始前抓取点两侧的控制点（弯折点或导线端点），用于松手时判断是否已拉平。 */
      dragBase: {
        prev: Vec2;
        next: Vec2;
      } | null;
    }
  | {
      kind: 'rheostat';
      pointerId: number;
      itemId: string;
      before: CircuitParams | undefined;
      moved: boolean;
    };

/** 接线柱、导线端头与导线本体的最小命中半径（cm）；缩得较小时按屏幕像素保底。 */
const TERMINAL_HIT_PX = 10;
const WIRE_END_HIT_PX = 11;
const WIRE_WAYPOINT_HIT_PX = 11;
const WIRE_BODY_HIT_PX = 8;
/** 复制物品时副本相对原物品的世界坐标偏移（cm）。 */
const DUPLICATE_OFFSET_CM = 4;

export interface LabControllerOptions {
  canvas: HTMLCanvasElement;
  renderer: SceneRenderer;
  scene: Scene;
  camera: Camera;
  commandStack: CommandStack;
  defs: Readonly<Record<string, ItemDef>>;
  /** 操作提示回调（如触屏长按复制后的轻提示）。 */
  onNotice?: (message: string) => void;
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
  private pourControlState: PourControl | null = null;
  /** 松手吸附后的平滑移动：逻辑位置已在吸附位，绘制位置从松手处缓动过来；结束后才给出倾倒按钮。 */
  private snapMove: { itemId: string; from: Vec2; to: Vec2; elapsed: number; duration: number } | null = null;
  private readonly eventOffs: Array<() => void> = [];
  /** 存档面板等模态层打开时暂停画布键盘快捷键。 */
  private keyboardEnabled = true;
  private readonly onNotice: ((message: string) => void) | undefined;
  private readonly longPress = new LongPressTracker();
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  /** 最近一次方向键微调命令，用于把窗口内的连续按键并入同一步撤销。 */
  private lastNudge: NudgeItemsCommand | null = null;
  /** 玻璃棒搅拌动画：棒绕容器内画约 3 圈小圈，结束后给出提示。 */
  private stir: { rodId: string; containerId: string; elapsed: number; duration: number; message: string } | null = null;
  /** 加热提示的节流记录：容器温度每变化 0.5 K 才通知一次界面刷新。 */
  private readonly lastHeatNotify = new Map<string, number>();

  constructor(options: LabControllerOptions) {
    this.canvas = options.canvas;
    this.renderer = options.renderer;
    this.scene = options.scene;
    this.camera = options.camera;
    this.stack = options.commandStack;
    this.defs = options.defs;
    this.onNotice = options.onNotice;

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);

    // 选择、增删、移动或内容变化都会影响可倾倒对象与可倒体积
    const onSceneChange = (): void => this.refreshPourControl();
    this.eventOffs.push(
      this.scene.events.on('selection:change', onSceneChange),
      this.scene.events.on('item:add', onSceneChange),
      this.scene.events.on('item:remove', onSceneChange),
      this.scene.events.on('item:move', onSceneChange),
      this.scene.events.on('item:change', onSceneChange),
      this.scene.events.on('scene:clear', onSceneChange),
    );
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
    for (const off of this.eventOffs.splice(0)) off();
    this.renderer.hoveredId = null;
    this.renderer.draggingId = null;
    this.renderer.pourControl = null;
    this.renderer.hoveredPourBadge = false;
    this.renderer.snapOffset = null;
    this.renderer.hoveredTerminal = null;
    this.renderer.connectTarget = null;
    this.renderer.wireDraft = null;
    this.pointers.clear();
    this.cancelLongPress();
    this.gesture = { kind: 'none' };
    this.pourControlState = null;
    this.snapMove = null;
  }

  get viewport(): ViewportSize {
    return this.renderer.viewport;
  }

  /** 当前选中容器可用的倾倒控件状态。 */
  get pourControl(): PourControl | null {
    return this.pourControlState;
  }

  private setPourControl(next: PourControl | null): void {
    this.pourControlState = next;
    this.renderer.pourControl = next;
    if (!next) this.renderer.hoveredPourBadge = false;
  }

  /**
   * 是否存在需要逐帧重绘的交互活动（拖拽 / 平移 / 捏合 / 倾倒选量等手势、
   * 松手吸附缓动）。空闲时为 false，调用方可跳过重绘。
   */
  isActive(): boolean {
    return this.gesture.kind !== 'none' || this.snapMove !== null;
  }

  /** 固定步长推进加热、搅拌与吸附缓动；缓动结束后重新计算倾倒按钮，让按钮在容器落位后才出现。 */
  update(dt: number): void {
    this.updateHeating(dt);
    this.updateStir(dt);
    const move = this.snapMove;
    if (!move) return;
    if (!this.scene.getItem(move.itemId)) {
      this.snapMove = null;
      this.renderer.snapOffset = null;
      return;
    }
    move.elapsed += dt;
    const offset = snapMoveOffset(move.from, move.to, move.elapsed, move.duration);
    this.renderer.snapOffset = { itemId: move.itemId, dx: offset.dx, dy: offset.dy };
    if (offset.done) {
      this.snapMove = null;
      this.renderer.snapOffset = null;
      this.refreshPourControl();
    }
  }

  /** 取消吸附缓动并立即刷新倾倒按钮（场景整体替换等场景调用）。 */
  cancelSnapMove(): void {
    if (this.clearSnapMove()) this.refreshPourControl();
  }

  /** 逐帧加热：点燃的酒精灯把放在灯焰上方的容器加热（封顶沸点），其余容器向室温回落。 */
  private updateHeating(dt: number): void {
    const items = this.scene.listItems();
    const lamps = items.filter((item) => isLitLamp(item) && isAlcoholLampDef(this.defs[item.defId]));
    for (const item of items) {
      if (item.state.kind !== 'container') continue;
      const def = this.defs[item.defId];
      if (!def) continue;
      const heated = lamps.some((lamp) => {
        const lampDef = this.defs[lamp.defId];
        return lampDef !== undefined && lampHeatsContainer(lamp, lampDef, item, def);
      });
      const container = item.state.container;
      const before = container.tempK;
      container.tempK = advanceTemperature(before, heated, dt);
      let last = this.lastHeatNotify.get(item.id);
      if (last === undefined) {
        this.lastHeatNotify.set(item.id, before);
        last = before;
      }
      if (Math.abs(container.tempK - last) >= 0.5) {
        this.lastHeatNotify.set(item.id, container.tempK);
        this.scene.notifyItemChanged(item.id, 'heating');
      }
    }
  }

  /** 逐帧搅拌动画：玻璃棒绕容器内画约 3 圈小圈，结束后提示搅拌效果。 */
  private updateStir(dt: number): void {
    const stir = this.stir;
    if (!stir) return;
    if (!this.scene.getItem(stir.rodId) || !this.scene.getItem(stir.containerId)) {
      this.stir = null;
      this.renderer.stirOffset = null;
      return;
    }
    stir.elapsed += dt;
    const progress = Math.min(1, stir.elapsed / stir.duration);
    const angle = progress * Math.PI * 2 * 3;
    this.renderer.stirOffset = {
      itemId: stir.rodId,
      dx: 0.55 * Math.sin(angle),
      dy: 0.16 * Math.cos(angle) - 0.08,
    };
    if (progress >= 1) {
      this.stir = null;
      this.renderer.stirOffset = null;
      this.onNotice?.(stir.message);
    }
  }

  /** 停止搅拌动画（物品被移除、撤销等场景调用时避免悬空引用）。 */
  private stopStir(): void {
    if (this.stir) {
      this.stir = null;
      this.renderer.stirOffset = null;
    }
  }

  /** 命中检测：松手处是否有酒精灯（用于火柴点火）。 */
  private findLampAt(world: Vec2): Item | null {
    for (const item of this.scene.listItems()) {
      const def = this.defs[item.defId];
      if (!def || !isAlcoholLampDef(def)) continue;
      if (
        Math.abs(world.x - item.x) <= def.widthCm / 2 + 1.2 &&
        Math.abs(world.y - item.y) <= def.heightCm / 2 + 1.2
      ) {
        return item;
      }
    }
    return null;
  }

  /** 命中检测：松手处是否有容器（用于玻璃棒搅拌）。 */
  private findContainerAt(world: Vec2, excludeId: string): Item | null {
    for (const item of this.scene.listItems()) {
      if (item.id === excludeId) continue;
      if (item.state.kind !== 'container') continue;
      const def = this.defs[item.defId];
      if (!def) continue;
      if (
        Math.abs(world.x - item.x) <= def.widthCm / 2 + 0.8 &&
        Math.abs(world.y - item.y) <= def.heightCm / 2 + 0.8
      ) {
        return item;
      }
    }
    return null;
  }

  private clearSnapMove(): boolean {
    if (!this.snapMove) return false;
    this.snapMove = null;
    this.renderer.snapOffset = null;
    return true;
  }

  /** 松手命中吸附：从松手位置缓动到吸附位置，期间隐藏倾倒按钮。 */
  private beginSnapMove(itemId: string, from: Vec2, to: Vec2): void {
    const duration = snapMoveDurationSeconds(from, to);
    this.snapMove = { itemId, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, elapsed: 0, duration };
    this.renderer.snapOffset = { itemId, dx: from.x - to.x, dy: from.y - to.y };
    this.setPourControl(null);
  }

  /** 根据当前选中容器与周围容器重新计算倾倒图标是否出现及可倒体积。 */
  private refreshPourControl(): void {
    if (this.gesture.kind === 'pour') return;
    // 吸附缓动进行中先隐藏按钮，容器滑到目标右侧后再给出
    if (this.snapMove) {
      this.setPourControl(null);
      return;
    }
    // 拖动物品过程中先隐藏图标，松手后再按新位置计算
    if (this.gesture.kind === 'item' && this.gesture.moved) {
      this.setPourControl(null);
      return;
    }
    const selected = this.scene.getSelectedItems();
    if (selected.length !== 1) {
      this.setPourControl(null);
      return;
    }
    const source = selected[0];
    const sourceDef = source ? this.defs[source.defId] : undefined;
    if (!source || !sourceDef || source.state.kind !== 'container') {
      this.setPourControl(null);
      return;
    }
    const target = findPourTarget({ item: source, def: sourceDef }, this.pourCandidates(source.id));
    if (!target) {
      this.setPourControl(null);
      return;
    }
    const targetItem = this.scene.getItem(target.targetId);
    this.setPourControl({
      sourceId: source.id,
      targetId: target.targetId,
      maxMl: target.amountMl,
      amountMl: null,
      direction: pourDirectionFor(targetItem?.x ?? source.x + 1, source.x),
      tiltRad: 0,
      pullPx: 0,
    });
  }

  undo(): void {
    if (this.gesture.kind !== 'none') return;
    this.stack.undo();
    this.clearSnapMove();
    this.renderer.draggingId = null;
    this.refreshPourControl();
  }

  redo(): void {
    if (this.gesture.kind !== 'none') return;
    this.stack.redo();
    this.clearSnapMove();
    this.renderer.draggingId = null;
    this.refreshPourControl();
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

  /** 导出当前相机视野，供存档保存。 */
  getView(): CameraView {
    return this.camera.snapshot();
  }

  /** 恢复存档中的相机视野（非法值会被忽略）。 */
  setView(view: CameraView): void {
    this.camera.restore(view);
  }

  /** 打开或关闭画布快捷键（存档面板等模态界面打开时关闭）。 */
  setKeyboardEnabled(enabled: boolean): void {
    this.keyboardEnabled = enabled;
  }

  /** 清空实验台，作为一条可撤销的命令执行。 */
  clearAll(): void {
    if (this.gesture.kind !== 'none') return;
    if (this.scene.size === 0) return;
    this.clearSnapMove();
    this.stack.execute(new ClearSceneCommand(this.scene));
    this.renderer.hoveredId = null;
    this.renderer.draggingId = null;
    this.renderer.hoveredTerminal = null;
    this.renderer.connectTarget = null;
    this.renderer.wireDraft = null;
    this.refreshPourControl();
  }

  removeSelected(): void {
    const selected = this.scene.getSelectedItems();
    if (selected.length === 0) return;
    const item = selected[0];
    if (!item) return;
    this.stack.execute(new RemoveItemCommand(this.scene, item));
  }

  /** 复制选中物品：副本偏移摆放并选中；导线由接线柱决定形状，不参与复制。 */
  duplicateSelected(): void {
    if (this.gesture.kind !== 'none') return;
    const sources = this.scene.getSelectedItems().filter((item) => {
      const def = this.defs[item.defId];
      return def !== undefined && !isWireDef(def);
    });
    if (sources.length === 0) return;
    const command = new DuplicateItemsCommand(this.scene, sources, {
      x: DUPLICATE_OFFSET_CM,
      y: DUPLICATE_OFFSET_CM,
    });
    this.stack.execute(command);
    this.scene.setSelection(command.itemIds);
  }

  private clearLongPressTimer(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  /** 取消长按等待（可选只取消某个指针）；计时器随之清理。 */
  private cancelLongPress(pointerId?: number): void {
    this.longPress.cancel(pointerId);
    if (!this.longPress.isPending()) this.clearLongPressTimer();
  }

  private scheduleLongPress(pointerId: number, pt: ScreenPoint, itemId: string): void {
    this.cancelLongPress();
    this.longPress.start(pointerId, pt.x, pt.y, performance.now());
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = null;
      this.fireLongPress(itemId);
    }, LONG_PRESS_MS);
  }

  /** 触屏长按物品：未移动且仍在按住时复制一份（副本偏移摆放并选中，可一步撤销）。 */
  private fireLongPress(itemId: string): void {
    if (!this.longPress.poll(performance.now())) return;
    const gesture = this.gesture;
    if (gesture.kind !== 'item' || gesture.itemId !== itemId || gesture.moved) return;
    const item = this.scene.getItem(itemId);
    const def = item ? this.defs[item.defId] : undefined;
    this.gesture = { kind: 'none' };
    this.renderer.draggingId = null;
    if (!item || !def) return;
    this.scene.setSelection([itemId]);
    this.duplicateSelected();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15);
    } catch {
      // 不支持震动的环境忽略
    }
    this.onNotice?.(`已复制${def.name}（可撤销）`);
    this.refreshPourControl();
  }

  /** 从物品栏添加一个物品到当前视野的空位，并选中它。 */
  addItem(defId: string): string | null {
    const def = this.defs[defId];
    if (!def) return null;
    const vp = this.viewport;
    const center = this.camera.screenToWorld(vp.width / 2, vp.height / 2, vp);
    const spot = this.findFreeSpot(center);
    const circuit = def.circuit
      ? createCircuitState(def.circuit.kind === 'wire' ? { lengthCm: getWireSpan(def) } : {})
      : null;
    const init: ItemInit = {
      defId,
      x: spot.x,
      y: spot.y,
      rotation: 0,
      z: this.scene.size,
      state: def.capacityMl
        ? {
            kind: 'container',
            container: createContainerState({
              capacityMl: def.capacityMl,
              contents: def.reagent ? reagentContents(def.reagent) : undefined,
            }),
          }
        : circuit
          ? { kind: 'circuit', circuit }
          : { kind: 'plain' },
    };
    const command = new AddItemCommand(this.scene, init);
    this.stack.execute(command);
    this.scene.setSelection([command.itemId]);
    return command.itemId;
  }

  private findFreeSpot(center: { x: number; y: number }): { x: number; y: number } {
    const baseX = snap(center.x, GRID_SNAP_CM);
    const baseY = snap(center.y, GRID_SNAP_CM);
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
        const x = snap(baseX + dx * (ring + 1), GRID_SNAP_CM);
        const y = snap(baseY + dy * (ring + 1), GRID_SNAP_CM);
        const occupied = existing.some((item) => Math.hypot(item.x - x, item.y - y) < 5.5);
        if (!occupied) return { x, y };
      }
    }
    return { x: baseX, y: baseY };
  }

  private localPoint(event: { clientX: number; clientY: number }): ScreenPoint {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private worldPoint(pt: ScreenPoint): Vec2 {
    return this.camera.screenToWorld(pt.x, pt.y, this.viewport);
  }

  private terminalRadiusCm(): number {
    return Math.max(0.5, TERMINAL_HIT_PX / this.camera.zoom);
  }

  private wireEndRadiusCm(): number {
    return Math.max(0.55, WIRE_END_HIT_PX / this.camera.zoom);
  }

  private wireWaypointRadiusCm(): number {
    return Math.max(0.5, WIRE_WAYPOINT_HIT_PX / this.camera.zoom);
  }

  private wireBodyRadiusCm(): number {
    return Math.max(0.45, WIRE_BODY_HIT_PX / this.camera.zoom);
  }

  /** 找到模块中的导线定义（优先 id 为 wire 的定义）。 */
  private wireDef(): ItemDef | null {
    const direct = this.defs.wire;
    if (isWireDef(direct)) return direct;
    return Object.values(this.defs).find((def) => isWireDef(def)) ?? null;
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
      if (!def || isWireDef(def)) continue;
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
    // 导线按当前平滑路径的采样折线做命中检测
    return findWireAt(this.scene, this.defs, world, this.wireBodyRadiusCm())?.wire.id ?? null;
  }

  /** 世界坐标 → 物品局部坐标（原点居中、随物品旋转）。 */
  private toLocal(item: Item, world: Vec2): Vec2 {
    const dx = world.x - item.x;
    const dy = world.y - item.y;
    const cos = Math.cos(item.rotation);
    const sin = Math.sin(item.rotation);
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  }

  /** 命中可调元件的可动部件：滑动变阻器滑片（拖动）或电阻箱旋钮（点击 +1）。 */
  private findAdjustControl(
    world: Vec2,
  ): { item: Item; def: ItemDef; kind: 'rheostat-knob' | 'resistance-box-dial'; dialIndex: number } | null {
    const items = this.scene.listItems();
    const pad = 6 / this.camera.zoom;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      if (!item) continue;
      const def = this.defs[item.defId];
      const spec = def?.circuit;
      if (!def || !spec || (spec.kind !== 'rheostat' && spec.kind !== 'resistance-box')) continue;
      const local = this.toLocal(item, world);
      if (spec.kind === 'rheostat') {
        const params = item.state.kind === 'circuit' ? item.state.circuit.params : undefined;
        const knobX = rheostatKnobX(adjustableResistanceFraction(spec, params));
        if (hitRheostatKnob(knobX, local.x, local.y, pad)) {
          return { item, def, kind: 'rheostat-knob', dialIndex: -1 };
        }
      } else {
        const dialIndex = hitResistanceBoxDial(local.x, local.y, pad);
        if (dialIndex >= 0) return { item, def, kind: 'resistance-box-dial', dialIndex };
      }
    }
    return null;
  }

  /** 电阻箱旋钮点击：该位数字加 1（9 回到 0），作为一条可撤销命令入栈。 */
  private incrementResistanceBoxDial(item: Item, def: ItemDef, dialIndex: number): void {
    const base = def.circuit;
    const dial = RESISTANCE_BOX_DIALS[dialIndex];
    if (!base || !dial || item.state.kind !== 'circuit') return;
    const before = item.state.circuit.params ? { ...item.state.circuit.params } : undefined;
    const spec = applyCircuitParams(base, before);
    const rounded = Math.min(9999, Math.max(0, Math.round(spec.resistanceOhm ?? 0)));
    const digits = resistanceBoxDigits(rounded);
    const digit = digits[dialIndex] ?? 0;
    const nextDigit = (digit + 1) % 10;
    const nextValue = Math.min(9999, Math.max(0, rounded + (nextDigit - digit) * dial.place));
    const after = withResistance(base, before, nextValue);
    if (sameCircuitParams(before, after)) return;
    this.stack.execute(new SetCircuitParamsCommand(this.scene, item.id, before, after, '调节电阻箱'));
  }

  private setCursor(value: string): void {
    this.canvas.style.cursor = value;
  }

  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) return;
    // 防误触：手掌等大面积接触、重复的按下事件与已有两指在屏时的额外手指一律忽略
    if (isPalmContact(event)) return;
    if (this.pointers.has(event.pointerId) || this.pointers.size >= 2) return;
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

    if (event.pointerType === 'mouse' && event.button === 1) {
      this.gesture = { kind: 'pan', pointerId: event.pointerId, last: pt };
      this.setCursor('grabbing');
      event.preventDefault();
      return;
    }

    // 优先响应选中容器右侧的倾倒图标
    const control = this.pourControlState;
    if (event.button === 0 && control && this.isOnPourBadge(control, pt)) {
      this.gesture = {
        kind: 'pour',
        pointerId: event.pointerId,
        sourceId: control.sourceId,
        targetId: control.targetId,
        maxMl: control.maxMl,
        direction: control.direction,
        startScreen: pt,
        amountMl: 0,
        tiltRad: 0,
      };
      this.setPourControl({ ...control, amountMl: 0, tiltRad: 0, pullPx: 0 });
      this.setCursor('grabbing');
      event.preventDefault();
      return;
    }

    const world = this.worldPoint(pt);

    // 0. 可调元件的滑片与旋钮：拖动滑片实时改阻值，点击电阻箱旋钮使该位数字 +1
    const adjust = event.button === 0 ? this.findAdjustControl(world) : null;
    if (adjust) {
      const { item, def } = adjust;
      this.scene.setSelection([item.id]);
      if (adjust.kind === 'rheostat-knob') {
        const before =
          item.state.kind === 'circuit' && item.state.circuit.params ? { ...item.state.circuit.params } : undefined;
        this.gesture = { kind: 'rheostat', pointerId: event.pointerId, itemId: item.id, before, moved: false };
        this.renderer.wireDraft = null;
        this.renderer.connectTarget = null;
        this.renderer.hoveredTerminal = null;
        this.setCursor('grabbing');
      } else {
        this.incrementResistanceBoxDial(item, def, adjust.dialIndex);
        if (event.pointerType === 'mouse') this.updateHover(pt);
        else this.setCursor('pointer');
      }
      event.preventDefault();
      return;
    }

    // 1. 导线端头（悬空或已接）：按住拖动可拉伸、改接或拆下
    const wireEnd = event.button === 0 ? findWireEndAt(this.scene, this.defs, world, this.wireEndRadiusCm()) : null;
    if (wireEnd) {
      const before = captureWireEdit(wireEnd.wire);
      if (before) {
        this.scene.setSelection([wireEnd.wire.id]);
        this.gesture = {
          kind: 'wire-end',
          pointerId: event.pointerId,
          wireId: wireEnd.wire.id,
          end: wireEnd.end,
          startScreen: pt,
          thresholdPx: dragThresholdFor(event.pointerType),
          before,
          moved: false,
          target: null,
        };
        this.renderer.wireDraft = null;
        this.renderer.hoveredTerminal = null;
        this.setCursor('grabbing');
        event.preventDefault();
        return;
      }
    }

    // 2. 元件接线柱：起拖一根新导线，沿指针轨迹绘制预览，松手在另一接线柱上即完成连接
    const terminal = event.button === 0 ? findTerminalAt(this.scene, this.defs, world, this.terminalRadiusCm()) : null;
    if (terminal) {
      this.gesture = {
        kind: 'connect',
        pointerId: event.pointerId,
        from: terminal.ref,
        startScreen: pt,
        trail: [],
        pointer: world,
        target: null,
      };
      this.renderer.wireDraft = { from: terminal.ref, trail: [], pointer: world, target: null };
      this.renderer.connectTarget = null;
      this.renderer.hoveredTerminal = null;
      this.setCursor('crosshair');
      event.preventDefault();
      return;
    }

    // 3. 普通物品（导线本体与端头已在上方优先处理）
    const hitId = this.hitTest(pt.x, pt.y);
    const hitItem = hitId ? this.scene.getItem(hitId) : undefined;
    const hitDef = hitItem ? this.defs[hitItem.defId] : undefined;
    if (hitItem && hitDef?.circuit?.kind !== 'wire') {
      const item = hitItem;
      // 若上一个容器仍在吸附缓动中，点击/拖动它时立即取消缓动，以最终位置为准
      this.clearSnapMove();
      this.scene.setSelection([item.id]);
      this.gesture = {
        kind: 'item',
        pointerId: event.pointerId,
        itemId: item.id,
        startScreen: pt,
        itemStart: { x: item.x, y: item.y },
        grabOffset: { x: item.x - world.x, y: item.y - world.y },
        thresholdPx: dragThresholdFor(event.pointerType),
        moved: false,
        lastValid: { x: item.x, y: item.y },
      };
      // 触屏长按物品可复制一份（按下即开始计时，移动超出容差或松手即取消）
      if (event.pointerType === 'touch') this.scheduleLongPress(event.pointerId, pt, item.id);
      this.setCursor('grab');
      event.preventDefault();
      return;
    }

    // 4. 导线本体：点击选中查看两端连接；按住拖动让整条导线的形状随之微调（两端保持不动）
    if (hitItem && isWireDef(hitDef)) {
      const before = captureWireEdit(hitItem);
      this.scene.setSelection([hitItem.id]);
      if (before) {
        const waypointHit = findWireWaypointAt(this.scene, this.defs, world, this.wireWaypointRadiusCm());
        const onWaypoint = waypointHit && waypointHit.wire.id === hitItem.id ? waypointHit : null;
        const wireHit = onWaypoint ? null : findWireAt(this.scene, this.defs, world, this.wireBodyRadiusCm());
        const onBody = wireHit && wireHit.wire.id === hitItem.id ? wireHit : null;
        this.gesture = {
          kind: 'wire-bend',
          pointerId: event.pointerId,
          wireId: hitItem.id,
          startWorld: { x: world.x, y: world.y },
          startScreen: pt,
          thresholdPx: dragThresholdFor(event.pointerType),
          before,
          waypointIndex: onWaypoint ? onWaypoint.index : null,
          spanIndex: onBody ? onBody.spanIndex : 0,
          grabWorld: onWaypoint ? { ...onWaypoint.world } : onBody ? { ...onBody.closest } : { x: world.x, y: world.y },
          moved: false,
          dragBase: null,
        };
        this.renderer.wireDraft = null;
        this.renderer.hoveredTerminal = null;
        this.setCursor('grab');
      } else {
        this.gesture = { kind: 'none' };
        this.setCursor('pointer');
      }
      event.preventDefault();
      return;
    }

    // 5. 空白处：平移画布
    this.scene.setSelection([]);
    this.gesture = { kind: 'pan', pointerId: event.pointerId, last: pt };
    this.setCursor('grabbing');
    event.preventDefault();
  };

  /** 除指定物品外的场景物品（附带定义），供倾倒目标判定与拖拽吸附使用。 */
  private pourCandidates(excludeId: string): PourEntity[] {
    const entities: PourEntity[] = [];
    for (const item of this.scene.listItems()) {
      if (item.id === excludeId) continue;
      const def = this.defs[item.defId];
      if (def) entities.push({ item, def });
    }
    return entities;
  }

  private isOnPourBadge(control: PourControl, point: ScreenPoint): boolean {
    const source = this.scene.getItem(control.sourceId);
    const def = source ? this.defs[source.defId] : undefined;
    if (!source || !def) return false;
    const anchor = getPourBadgeAnchorWorld(source, def);
    const side = this.camera.worldToScreen(anchor.x, anchor.y, this.viewport);
    return isInPourBadge(point, getPourBadgeLayout(side));
  }

  private beginPinch(): void {
    // 进入双指缩放前取消长按等待，避免捏合时误触发复制
    this.cancelLongPress();
    // 若正在拖动物品，先恢复到起点，避免双指手势把物品留在半路。
    if (this.gesture.kind === 'item') {
      const g = this.gesture;
      if (g.moved) this.scene.moveItem(g.itemId, g.itemStart.x, g.itemStart.y);
      this.renderer.draggingId = null;
    } else if (this.gesture.kind === 'pour') {
      this.gesture = { kind: 'none' };
      this.refreshPourControl();
    } else if (this.gesture.kind === 'wire-end') {
      const g = this.gesture;
      if (g.moved) applyWireEdit(this.scene, g.wireId, g.before);
      this.renderer.connectTarget = null;
      this.renderer.wireDraft = null;
    } else if (this.gesture.kind === 'wire-bend') {
      const g = this.gesture;
      if (g.moved) applyWireEdit(this.scene, g.wireId, g.before);
    } else if (this.gesture.kind === 'connect') {
      this.renderer.connectTarget = null;
      this.renderer.wireDraft = null;
    } else if (this.gesture.kind === 'rheostat') {
      const g = this.gesture;
      const item = this.scene.getItem(g.itemId);
      if (item && item.state.kind === 'circuit' && g.moved) {
        const after = item.state.circuit.params ? { ...item.state.circuit.params } : undefined;
        if (!sameCircuitParams(g.before, after)) {
          this.stack.execute(new SetCircuitParamsCommand(this.scene, g.itemId, g.before, after, '调节接入阻值'));
        }
      }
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
    // 手掌等被忽略的触屏指针不在跟踪表里，其移动事件直接丢弃
    if (event.pointerType !== 'mouse' && !this.pointers.has(event.pointerId)) return;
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
    if (this.gesture.kind === 'pour' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      // 只取向上的位移：拉得越高，倾角越大、倒出量越多
      const upwardPx = g.startScreen.y - pt.y;
      const amount = pourAmountForDrag(upwardPx, g.maxMl);
      const tiltRad = pourTiltForDrag(upwardPx, g.direction);
      const pullPx = pourPullForDrag(upwardPx);
      if (amount !== g.amountMl || tiltRad !== g.tiltRad) {
        g.amountMl = amount;
        g.tiltRad = tiltRad;
        const current = this.pourControlState;
        if (current) this.setPourControl({ ...current, amountMl: amount, tiltRad, pullPx });
      }
      return;
    }
    if (this.gesture.kind === 'rheostat' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      const item = this.scene.getItem(g.itemId);
      const def = item ? this.defs[item.defId] : undefined;
      const base = def?.circuit;
      if (!item || !base || item.state.kind !== 'circuit') return;
      const local = this.toLocal(item, this.worldPoint(pt));
      const value = rheostatValueAtLocalX(base, local.x);
      const next = withResistance(base, item.state.circuit.params, value);
      if (next.resistanceOhm === item.state.circuit.params?.resistanceOhm) return;
      g.moved = true;
      item.state.circuit.params = next;
      this.scene.notifyItemChanged(item.id, 'params');
      return;
    }
    if (this.gesture.kind === 'connect' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      const world = this.worldPoint(pt);
      appendWireTrail(g.trail, world);
      const hit = findTerminalAt(this.scene, this.defs, world, this.terminalRadiusCm());
      const target =
        hit && !(hit.ref.itemId === g.from.itemId && hit.ref.terminal === g.from.terminal) ? hit.ref : null;
      g.pointer = world;
      g.target = target;
      this.renderer.wireDraft = { from: g.from, trail: g.trail, pointer: world, target };
      this.renderer.connectTarget = target;
      this.renderer.hoveredTerminal = null;
      return;
    }
    if (this.gesture.kind === 'wire-end' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      if (!g.moved && distance(pt, g.startScreen) > g.thresholdPx) {
        g.moved = true;
        this.setCursor('grabbing');
      }
      if (!g.moved) return;
      const wire = this.scene.getItem(g.wireId);
      const wireDef = wire ? this.defs[wire.defId] : undefined;
      if (!wire || !wireDef || !isWireDef(wireDef)) return;
      const world = this.worldPoint(pt);
      dragWireEnd(this.scene, this.defs, wire, wireDef, g.end, world);
      const hit = findTerminalAt(this.scene, this.defs, world, this.terminalRadiusCm());
      let target: TerminalRef | null = hit ? hit.ref : null;
      if (target && wire.state.kind === 'circuit') {
        const otherEnd = g.end === 'left' ? 'right' : 'left';
        const otherRef = wire.state.circuit[otherEnd];
        if (otherRef && otherRef.itemId === target.itemId && otherRef.terminal === target.terminal) target = null;
      }
      g.target = target;
      this.renderer.connectTarget = target;
      this.renderer.hoveredTerminal = null;
      this.renderer.wireDraft = null;
      this.scene.notifyItemChanged(wire.id, 'wire-drag');
      return;
    }
    if (this.gesture.kind === 'wire-bend' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      if (!g.moved && distance(pt, g.startScreen) <= g.thresholdPx) return;
      const wire = this.scene.getItem(g.wireId);
      const wireDef = wire ? this.defs[wire.defId] : undefined;
      if (!wire || !wireDef || !isWireDef(wireDef)) return;
      const world = this.worldPoint(pt);
      if (!g.moved) {
        g.moved = true;
        this.setCursor('grabbing');
        // 首次拖动时才真正插入弯折点，单纯点击导线不会留下多余弯折
        if (g.waypointIndex === null) g.waypointIndex = insertWireWaypoint(wire, g.spanIndex, g.grabWorld);
        if (g.waypointIndex < 0) return;
        const base = getWireWaypoints(wire);
        const visual = getWireVisual(this.scene, this.defs, wire, wireDef);
        const prev = g.waypointIndex > 0 ? (base[g.waypointIndex - 1] as Vec2) : visual.left;
        const next = g.waypointIndex < base.length - 1 ? (base[g.waypointIndex + 1] as Vec2) : visual.right;
        g.dragBase = {
          prev: { x: prev.x, y: prev.y },
          next: { x: next.x, y: next.y },
        };
      }
      if (!g.dragBase) return;
      const index = g.waypointIndex;
      if (index === null) return;
      // 自由拖动：只有被抓取的弯折点跟随指针位移，其余弯折点与两端保持不动
      const delta = { x: world.x - g.startWorld.x, y: world.y - g.startWorld.y };
      if (!moveWireWaypoint(wire, index, { x: g.grabWorld.x + delta.x, y: g.grabWorld.y + delta.y })) return;
      this.renderer.hoveredTerminal = null;
      this.renderer.connectTarget = null;
      this.renderer.wireDraft = null;
      this.scene.notifyItemChanged(wire.id, 'wire-bend');
      return;
    }
    if (this.gesture.kind === 'item' && this.gesture.pointerId === event.pointerId) {
      const g = this.gesture;
      // 长按等待期间跟踪抖动：超出长按容差即取消长按，但仍允许继续拖动
      if (!g.moved && this.longPress.isPending(event.pointerId) && !this.longPress.move(event.pointerId, pt.x, pt.y)) {
        this.clearLongPressTimer();
      }
      if (!g.moved && distance(pt, g.startScreen) > g.thresholdPx) {
        g.moved = true;
        this.cancelLongPress(event.pointerId);
        this.renderer.draggingId = g.itemId;
        this.setPourControl(null);
        this.setCursor('grabbing');
      }
      if (g.moved) {
        const world = this.camera.screenToWorld(pt.x, pt.y, this.viewport);
        const x = snap(world.x + g.grabOffset.x, GRID_SNAP_CM);
        const y = snap(world.y + g.grabOffset.y, GRID_SNAP_CM);
        if (x !== g.lastValid.x || y !== g.lastValid.y) {
          this.scene.moveItem(g.itemId, x, y);
          g.lastValid = { x, y };
        }
      }
      return;
    }

    // 无手势时处理悬停（倾倒图标、导线端头与接线柱优先）
    if (this.gesture.kind === 'none' && event.pointerType === 'mouse') {
      this.updateHover(pt);
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    // 被忽略的手掌或额外手指从未进入跟踪表，其抬起事件不得干扰当前手势（例如提前结束双指缩放）
    if (!this.pointers.has(event.pointerId)) return;
    const gesture = this.gesture;
    this.pointers.delete(event.pointerId);
    this.cancelLongPress(event.pointerId);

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

    if (gesture.kind === 'connect' && gesture.pointerId === event.pointerId) {
      this.gesture = { kind: 'none' };
      this.renderer.wireDraft = null;
      this.renderer.connectTarget = null;
      const wireDef = this.wireDef();
      const fromResolved = resolveWireEnd(this.scene, this.defs, gesture.from);
      // 以松手位置重新命中接线柱，避免最后一次移动事件缺失时漏接
      const releasePt = this.localPoint(event);
      const releaseWorld = this.worldPoint(releasePt);
      const releaseHit = findTerminalAt(this.scene, this.defs, releaseWorld, this.terminalRadiusCm());
      const targetRef =
        releaseHit && !(releaseHit.ref.itemId === gesture.from.itemId && releaseHit.ref.terminal === gesture.from.terminal)
          ? releaseHit.ref
          : gesture.target;
      const targetResolved = resolveWireEnd(this.scene, this.defs, targetRef);
      // 松手在空白处：只要确实拖出了一段距离，就按鼠标轨迹生成一根自由端悬空的导线
      const draggedFree =
        !targetResolved &&
        fromResolved !== null &&
        distance(releasePt, gesture.startScreen) > dragThresholdFor(event.pointerType) &&
        Math.hypot(releaseWorld.x - fromResolved.world.x, releaseWorld.y - fromResolved.world.y) >= MIN_WIRE_LENGTH_CM;
      if (wireDef && fromResolved && (targetResolved || draggedFree)) {
        const endWorld = targetResolved ? targetResolved.world : releaseWorld;
        const placement = wirePlacement(fromResolved.world, endWorld);
        const waypoints = trailToWaypoints(fromResolved.world, gesture.trail, endWorld);
        const init: ItemInit = {
          defId: wireDef.id,
          x: placement.x,
          y: placement.y,
          rotation: placement.rotation,
          z: this.scene.size,
          state: {
            kind: 'circuit',
            circuit: createCircuitState({
              left: { ...fromResolved.ref },
              right: targetResolved ? { ...targetResolved.ref } : null,
              lengthCm: placement.lengthCm,
              ...(waypoints.length > 0 ? { waypoints } : {}),
            }),
          },
        };
        const command = new AddItemCommand(this.scene, init, targetResolved ? '连接导线' : '绘制导线');
        this.stack.execute(command);
        this.scene.setSelection([command.itemId]);
      }
      this.refreshPourControl();
      if (event.pointerType === 'mouse') this.updateHover(releasePt);
      else this.setCursor('default');
      return;
    }

    if (gesture.kind === 'wire-end' && gesture.pointerId === event.pointerId) {
      const g = gesture;
      this.gesture = { kind: 'none' };
      this.renderer.connectTarget = null;
      this.renderer.wireDraft = null;
      const wire = this.scene.getItem(g.wireId);
      const wireDef = wire ? this.defs[wire.defId] : undefined;
      if (wire && wireDef && isWireDef(wireDef) && g.moved) {
        const world = this.worldPoint(this.localPoint(event));
        const hit = findTerminalAt(this.scene, this.defs, world, this.terminalRadiusCm());
        let target: TerminalRef | null = hit ? hit.ref : null;
        if (target && wire.state.kind === 'circuit') {
          const otherEnd = g.end === 'left' ? 'right' : 'left';
          const otherRef = wire.state.circuit[otherEnd];
          if (otherRef && otherRef.itemId === target.itemId && otherRef.terminal === target.terminal) target = null;
        }
        if (target) connectWireEnd(this.scene, this.defs, wire, wireDef, g.end, target);
        const after = captureWireEdit(wire);
        if (after && !sameWireEdit(g.before, after)) {
          this.stack.execute(new EditWireCommand(this.scene, wire.id, g.before, after));
        }
        this.scene.setSelection([wire.id]);
      }
      this.refreshPourControl();
      if (event.pointerType === 'mouse') this.updateHover(this.localPoint(event));
      else this.setCursor('default');
      return;
    }

    if (gesture.kind === 'wire-bend' && gesture.pointerId === event.pointerId) {
      const g = gesture;
      this.gesture = { kind: 'none' };
      const wire = this.scene.getItem(g.wireId);
      const wireDef = wire ? this.defs[wire.defId] : undefined;
      if (wire && wireDef && isWireDef(wireDef) && g.moved) {
        // 把弯折点拖回两侧控制点连线上（或拖到相邻点旁）再松手，即自动移除该弯折点，让导线更平滑
        if (g.dragBase) {
          const waypoints = getWireWaypoints(wire);
          const moved = waypoints[g.waypointIndex ?? -1];
          if (moved && isWaypointFlattened(moved, g.dragBase.prev, g.dragBase.next)) {
            if (removeWireWaypoint(wire, g.waypointIndex as number)) {
              this.scene.notifyItemChanged(wire.id, 'wire-bend');
            }
          }
        }
        const after = captureWireEdit(wire);
        if (after && !sameWireEdit(g.before, after)) {
          this.stack.execute(new EditWireCommand(this.scene, wire.id, g.before, after));
        }
        this.scene.setSelection([wire.id]);
      }
      if (event.pointerType === 'mouse') this.updateHover(this.localPoint(event));
      else this.setCursor('default');
      return;
    }

    if (gesture.kind === 'pour' && gesture.pointerId === event.pointerId) {
      this.finishPourGesture(gesture);
      if (event.pointerType === 'mouse') this.updateHover(this.localPoint(event));
      else this.setCursor('default');
      return;
    }

    if (gesture.kind === 'rheostat' && gesture.pointerId === event.pointerId) {
      this.gesture = { kind: 'none' };
      const item = this.scene.getItem(gesture.itemId);
      if (item && item.state.kind === 'circuit' && gesture.moved) {
        const after = item.state.circuit.params ? { ...item.state.circuit.params } : undefined;
        if (!sameCircuitParams(gesture.before, after)) {
          this.stack.execute(
            new SetCircuitParamsCommand(this.scene, gesture.itemId, gesture.before, after, '调节接入阻值'),
          );
        }
        this.scene.setSelection([gesture.itemId]);
      }
      this.refreshPourControl();
      if (event.pointerType === 'mouse') this.updateHover(this.localPoint(event));
      else this.setCursor('default');
      return;
    }

    if (gesture.kind === 'item' && gesture.pointerId === event.pointerId) {
      const dragged = gesture.moved ? this.scene.getItem(gesture.itemId) : null;
      const draggedDef = dragged ? this.defs[dragged.defId] : undefined;
      // 火柴拖到酒精灯上：一步「移过去 + 划火柴 + 消耗」，可整体撤销
      if (dragged && draggedDef && draggedDef.shape === 'match') {
        const lamp = this.findLampAt(gesture.lastValid);
        if (lamp && !isLitLamp(lamp)) {
          this.stopStir();
          this.stack.execute(new IgniteLampCommand(this.scene, lamp.id, dragged, gesture.itemStart));
          this.renderer.draggingId = null;
          this.scene.setSelection([lamp.id]);
          this.gesture = { kind: 'none' };
          this.onNotice?.('火柴点燃了酒精灯，把容器放到灯焰上方即可加热');
          this.refreshPourControl();
          if (event.pointerType === 'mouse') this.updateHover(this.localPoint(event));
          else this.setCursor('default');
          return;
        }
      }
      if (gesture.moved) {
        let to = gesture.lastValid;
        // 松手后判定吸附：落点靠近或压在可盛装容器上时，容器平滑移到其右侧紧贴并使口部对齐
        if (dragged && draggedDef) {
          const placement = findPourSnap({ item: dragged, def: draggedDef }, this.pourCandidates(dragged.id), to);
          if (placement) {
            to = { x: placement.x, y: placement.y };
            if (Math.hypot(to.x - gesture.lastValid.x, to.y - gesture.lastValid.y) > 1e-3) {
              this.beginSnapMove(gesture.itemId, gesture.lastValid, to);
            }
          }
        }
        this.stack.execute(new MoveItemCommand(this.scene, gesture.itemId, gesture.itemStart, to));
        // 玻璃棒拖到容器上：就地搅拌一圈并提示搅拌效果
        if (dragged && draggedDef && draggedDef.shape === 'glass-rod') {
          const target = this.findContainerAt(gesture.lastValid, dragged.id);
          if (target && target.state.kind === 'container') {
            const summary = stirSummary(target.state.container);
            const message = !summary.hasLiquid
              ? '容器里没有液体，搅拌不出效果'
              : summary.hasSolids
                ? '搅拌均匀，让固体与溶液充分接触'
                : '搅拌均匀，溶液浓度与温度更均一';
            this.stopStir();
            this.stir = { rodId: dragged.id, containerId: target.id, elapsed: 0, duration: 1.8, message };
          }
        }
      }
      this.renderer.draggingId = null;
      const item = this.scene.getItem(gesture.itemId);
      this.scene.setSelection([gesture.itemId]);
      this.gesture = { kind: 'none' };
      // 未拖动地点击开关：切换通断；点击火柴 / 酒精灯给出点火与盖灭提示（其余元件仅选中）
      if (!gesture.moved && item) {
        const def = this.defs[item.defId];
        if (def?.circuit?.kind === 'switch') {
          this.stack.execute(new ToggleSwitchCommand(this.scene, item.id));
        } else if (def?.shape === 'match') {
          this.onNotice?.('把火柴拖到酒精灯灯芯上即可点燃');
        } else if (isLitLamp(item)) {
          this.stack.execute(new SetLampLitCommand(this.scene, item.id));
          this.onNotice?.('已用灯帽盖灭酒精灯');
        } else if (isAlcoholLampDef(def)) {
          this.onNotice?.('用火柴拖到灯芯上，即可点燃酒精灯');
        }
      }
      this.refreshPourControl();
      if (event.pointerType === 'mouse') this.updateHover(this.localPoint(event));
      else this.setCursor('default');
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

  /** 结束图标拖动：按选定体积倾倒，再刷新图标（源/目标状态变化后可能仍可继续倾倒）。 */
  private finishPourGesture(gesture: Extract<Gesture, { kind: 'pour' }>): void {
    const amount = gesture.amountMl;
    const source = this.scene.getItem(gesture.sourceId);
    const target = this.scene.getItem(gesture.targetId);
    const sourceDef = source ? this.defs[source.defId] : undefined;
    const targetDef = target ? this.defs[target.defId] : undefined;
    const color =
      source && source.state.kind === 'container' ? liquidColorHex(source.state.container) : null;

    this.gesture = { kind: 'none' };
    if (
      amount > 0.05 &&
      source &&
      target &&
      sourceDef &&
      targetDef &&
      source.state.kind === 'container' &&
      target.state.kind === 'container'
    ) {
      const command = new PourCommand(this.scene, gesture.sourceId, gesture.targetId, amount);
      this.stack.execute(command);
      this.renderer.addPourEffect(
        getPourMouthWorld(source, sourceDef),
        getPourOpeningWorld(target, targetDef),
        color ?? '#4fa3e0',
      );
      this.renderer.addReactionEffect(gesture.targetId, command.reaction);
    }
    this.refreshPourControl();
  }

  private updateHover(pt: ScreenPoint): void {
    const control = this.pourControlState;
    const overBadge = control ? this.isOnPourBadge(control, pt) : false;
    this.renderer.hoveredPourBadge = overBadge;
    if (overBadge) {
      this.renderer.hoveredId = null;
      this.renderer.hoveredTerminal = null;
      this.setCursor('pointer');
      return;
    }
    const world = this.worldPoint(pt);
    const wireEnd = findWireEndAt(this.scene, this.defs, world, this.wireEndRadiusCm());
    if (wireEnd) {
      this.renderer.hoveredId = wireEnd.wire.id;
      this.renderer.hoveredTerminal = null;
      this.setCursor('grab');
      return;
    }
    const terminal = findTerminalAt(this.scene, this.defs, world, this.terminalRadiusCm());
    if (terminal) {
      this.renderer.hoveredTerminal = terminal.ref;
      this.renderer.hoveredId = terminal.item.id;
      this.setCursor('crosshair');
      return;
    }
    const adjust = this.findAdjustControl(world);
    if (adjust) {
      this.renderer.hoveredTerminal = null;
      this.renderer.hoveredId = adjust.item.id;
      this.setCursor(adjust.kind === 'resistance-box-dial' ? 'pointer' : 'grab');
      return;
    }
    this.renderer.hoveredTerminal = null;
    const hovered = this.hitTest(pt.x, pt.y);
    this.renderer.hoveredId = hovered;
    if (!hovered) {
      this.setCursor('default');
      return;
    }
    const item = this.scene.getItem(hovered);
    const def = item ? this.defs[item.defId] : undefined;
    // 开关与导线可点击/拖动交互；其余物品可抓取拖动
    if (def?.circuit?.kind === 'switch') {
      this.setCursor('pointer');
    } else {
      this.setCursor('grab');
    }
  }

  private readonly onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && this.gesture.kind === 'none') {
      this.renderer.hoveredId = null;
      this.renderer.hoveredPourBadge = false;
      this.renderer.hoveredTerminal = null;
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
    if (!this.keyboardEnabled) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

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
    if (mod && key === 'd') {
      event.preventDefault();
      if (!event.repeat) this.duplicateSelected();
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
    if (mod || event.altKey) return;
    // 方向键移动选中物品（Shift 加速）；方括号键按层级循环选中物品
    if (event.key.startsWith('Arrow')) {
      const delta = nudgeDeltaForKey(event.key, event.shiftKey);
      if (delta && this.nudgeSelected(delta.dx, delta.dy)) event.preventDefault();
      return;
    }
    if (event.key === ']' || event.key === '[') {
      if (this.cycleSelected(event.key === ']' ? 1 : -1)) event.preventDefault();
      return;
    }
    if (event.key === '+' || event.key === '=') {
      this.zoomBy(1.2);
    } else if (event.key === '-' || event.key === '_') {
      this.zoomBy(1 / 1.2);
    } else if (event.key === '0') {
      this.fitView();
    }
  };

  /** 方向键移动选中的非导线物品（Shift 跨 5 格）；合并窗口内连续按键只占一步撤销。 */
  private nudgeSelected(dx: number, dy: number): boolean {
    if (this.gesture.kind !== 'none') return false;
    const selected = this.scene.getSelectedItems().filter((item) => {
      const def = this.defs[item.defId];
      return def !== undefined && !isWireDef(def);
    });
    if (selected.length === 0) return false;
    const now = performance.now();
    const ids = selected.map((item) => item.id);
    const last = this.lastNudge;
    if (last && this.stack.top === last && last.tryMerge(ids, dx, dy, now)) return true;
    const command = new NudgeItemsCommand(this.scene, selected, dx, dy, now);
    this.stack.execute(command);
    this.lastNudge = command;
    return true;
  }

  /** 按绘制层级循环选中下一个 / 上一个物品，并把不在视野内的物品拉回视野。 */
  private cycleSelected(direction: 1 | -1): boolean {
    if (this.gesture.kind !== 'none') return false;
    const items = this.scene.listItems();
    const selected = this.scene.getSelectedIds();
    const currentId = selected.length > 0 ? (selected[selected.length - 1] ?? null) : null;
    const nextId = cycleSelection(
      items.map((item) => item.id),
      currentId,
      direction,
    );
    const item = nextId ? this.scene.getItem(nextId) : undefined;
    if (!item) return false;
    this.scene.setSelection([item.id]);
    this.revealItem(item);
    return true;
  }

  /** 以最小幅度平移相机，使物品完整落入当前视野（保留边距）；已在视野内时不动。 */
  private revealItem(item: Item): void {
    const vp = this.viewport;
    if (!(vp.width > 0) || !(vp.height > 0) || !(this.camera.zoom > 0)) return;
    const def = this.defs[item.defId];
    const next = revealCenter(
      { x: this.camera.centerX, y: this.camera.centerY },
      {
        x: item.x,
        y: item.y,
        halfWidth: (def?.widthCm ?? 4) / 2,
        halfHeight: (def?.heightCm ?? 4) / 2,
      },
      { widthCm: vp.width / this.camera.zoom, heightCm: vp.height / this.camera.zoom },
    );
    this.camera.centerX = next.x;
    this.camera.centerY = next.y;
  }
}

function sameWireEdit(a: WireEditSnapshot, b: WireEditSnapshot): boolean {
  const sameEnd = (x: WireEditSnapshot['left'], y: WireEditSnapshot['left']): boolean =>
    x === null || y === null ? x === y : x.itemId === y.itemId && x.terminal === y.terminal;
  const sameWaypoints = (x: readonly Vec2[], y: readonly Vec2[]): boolean => {
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i += 1) {
      const p = x[i];
      const q = y[i];
      if (!p || !q || Math.abs(p.x - q.x) > 1e-3 || Math.abs(p.y - q.y) > 1e-3) return false;
    }
    return true;
  };
  return (
    Math.abs(a.x - b.x) < 1e-9 &&
    Math.abs(a.y - b.y) < 1e-9 &&
    Math.abs(a.rotation - b.rotation) < 1e-9 &&
    a.lengthCm === b.lengthCm &&
    sameEnd(a.left, b.left) &&
    sameEnd(a.right, b.right) &&
    sameWaypoints(a.waypoints, b.waypoints)
  );
}
