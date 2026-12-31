/** 力学板块：提供斜面、小车、木块、钩码、弹簧与刻度尺的自由实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import { createMechanicsExtension } from './extension';
import { MECHANICS_DEFS, MECHANICS_PALETTE } from './items';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';

export function create(host: HTMLElement, context: LabModuleContext): Promise<LabModuleHandle> {
  return mountLab(host, {
    moduleId: 'mechanics',
    title: '力学',
    subject: '物理 · 力学',
    palette: MECHANICS_PALETTE,
    defs: MECHANICS_DEFS,
    hints: [
      ['拖动', '摆放器材'],
      ['空格', '播放 / 暂停'],
      ['R', '重置'],
      ['点击物体', '调节参数与读数'],
    ],
    canvasLabel:
      '力学实验台画布：从道具栏添加器材并拖动摆放，把小车或木块放到斜面上、把物体拖到弹簧旁会自动连接；按空格播放或暂停，R 重置；点击物体查看受力与速度箭头并在左侧调节参数；空白处拖动平移，滚轮或双指缩放；键盘可用方向键移动选中物品（Shift 加速），[ 与 ] 切换选中，Delete 移除；场景会自动保存为通用存档',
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
