/** 力学板块：提供斜面、小车、木块、钩码、弹簧与刻度尺的自由实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import type { Scene } from '../../core/scene';
import { createMechanicsExtension } from './extension';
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
      ['拖动', '摆放器材'],
      ['空格', '播放 / 暂停'],
      ['R', '重置'],
      ['点击物体', '调节参数与读数'],
    ],
    canvasLabel:
      '力学实验台画布：拖动摆放器材，把小车或木块放到斜面上、把物体拖到弹簧旁会自动连接；按空格播放或暂停，R 重置；点击物体查看受力与速度箭头并在左侧调节参数；空白处拖动平移，滚轮或双指缩放',
    extension: createMechanicsExtension,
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
