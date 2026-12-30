/** 电学板块：提供电池、开关、灯泡、电阻、电表与导线的自由实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import { createCircuitState, type Scene } from '../../core/scene';
import { createElectricityExtension } from './extension';
import { ELECTRICITY_DEFS, ELECTRICITY_PALETTE } from './items';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';

function createInitialScene(scene: Scene): void {
  // 上排：电源、开关、小灯泡、定值电阻
  scene.addItem({ defId: 'battery', x: -26, y: -12, state: { kind: 'circuit', circuit: createCircuitState() } });
  scene.addItem({
    defId: 'switch',
    x: -12,
    y: -12,
    state: { kind: 'circuit', circuit: createCircuitState({ closed: false }) },
  });
  scene.addItem({ defId: 'bulb', x: 2, y: -13, state: { kind: 'circuit', circuit: createCircuitState() } });
  scene.addItem({ defId: 'resistor', x: 16, y: -12, state: { kind: 'circuit', circuit: createCircuitState() } });

  // 下排：电流表、电压表与两段导线
  scene.addItem({ defId: 'ammeter', x: -24, y: 8, state: { kind: 'circuit', circuit: createCircuitState() } });
  scene.addItem({ defId: 'voltmeter', x: -10, y: 8, state: { kind: 'circuit', circuit: createCircuitState() } });
  scene.addItem({ defId: 'wire', x: 10, y: 6, state: { kind: 'circuit', circuit: createCircuitState() } });
  scene.addItem({ defId: 'wire', x: 10, y: 11, state: { kind: 'circuit', circuit: createCircuitState() } });
}

export function create(host: HTMLElement, context: LabModuleContext): LabModuleHandle {
  return mountLab(host, {
    title: '电学',
    subject: '物理 · 电学',
    palette: ELECTRICITY_PALETTE,
    defs: ELECTRICITY_DEFS,
    createInitialScene,
    hints: [
      ['拖动接线柱到另一接线柱', '连接导线'],
      ['拖动导线悬空端', '接到接线柱上'],
      ['点击开关', '切换通断'],
      ['空白拖动 / 滚轮', '平移 / 缩放'],
    ],
    canvasLabel:
      '电学实验台画布：从元件接线柱拖到另一接线柱连接导线，拖动导线悬空端头接到接线柱，点击开关切换通断；选中导线或元件可在左侧查看读数与连接；空白处拖动平移，滚轮或双指缩放',
    extension: createElectricityExtension,
    onExit: () => context.onExit(),
  });
}

/** 进入板块前预加载电路元件 SVG 素材。 */
export const preload = preloadShapeAssets;

const moduleDefinition: LabModule = {
  preload,
  create,
};
export default moduleDefinition;
