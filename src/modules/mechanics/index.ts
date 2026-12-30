/** 力学板块：提供斜面、小车、木块、钩码、弹簧与刻度尺的自由实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import type { Scene } from '../../core/scene';
import { INCLINE_ANGLE_RAD, MECHANICS_DEFS, MECHANICS_PALETTE } from './items';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';

function createInitialScene(scene: Scene): void {
  // 斜面：中心 (-15, -1)，坡面从左上 (-24, -6) 到右下 (-6, 4)
  scene.addItem({ defId: 'incline', x: -15, y: -1 });
  // 木块沿法线方向放在坡面上（法向单位向量约 (0.486, -0.874)，木块半高 1.5 cm）
  scene.addItem({ defId: 'block', x: -17.27, y: -3.98, rotation: INCLINE_ANGLE_RAD, z: 1 });
  scene.addItem({ defId: 'cart', x: 3, y: 10 });
  scene.addItem({ defId: 'hook-weight', x: 12, y: 7 });
  scene.addItem({ defId: 'spring', x: -9, y: -12 });
  scene.addItem({ defId: 'ruler', x: 2, y: -10 });
}

export function create(host: HTMLElement, context: LabModuleContext): LabModuleHandle {
  return mountLab(host, {
    title: '力学',
    subject: '物理 · 力学',
    palette: MECHANICS_PALETTE,
    defs: MECHANICS_DEFS,
    createInitialScene,
    hints: [
      ['拖动', '移动物品'],
      ['空白拖动', '平移'],
      ['滚轮 / 双指', '缩放'],
      ['点击物品', '查看规格'],
    ],
    canvasLabel: '力学实验台画布：拖动摆放器材，空白处拖动平移，滚轮或双指缩放，点击器材查看规格',
    onExit: () => context.onExit(),
  });
}

/** 进入板块前预加载器材 SVG 素材。 */
export const preload = preloadShapeAssets;

const moduleDefinition: LabModule = {
  preload,
  create,
};
export default moduleDefinition;
