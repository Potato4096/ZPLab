/** 电学板块：提供电池、开关、灯泡、电阻、电表与导线的自由实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import { createElectricityExtension } from './extension';
import { ELECTRICITY_DEFS, ELECTRICITY_PALETTE } from './items';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';

export function create(host: HTMLElement, context: LabModuleContext): Promise<LabModuleHandle> {
  return mountLab(host, {
    moduleId: 'electricity',
    title: '电学',
    subject: '物理 · 电学',
    palette: ELECTRICITY_PALETTE,
    defs: ELECTRICITY_DEFS,
    hints: [
      ['从接线柱拖出导线', '沿鼠标轨迹布线并自动修整平滑，接到另一接线柱'],
      ['拖动导线两端', '拉伸、改接或拆下'],
      ['拖动导线中间', '弯折调整形状'],
      ['点击开关', '切换通断'],
      ['空白拖动 / 滚轮', '平移 / 缩放'],
    ],
    canvasLabel:
      '电学实验台画布：从右侧道具栏添加元件；从元件接线柱按住拖到另一接线柱，导线会沿鼠标轨迹绘制并自动修整平滑、连接两端；拖动导线两端可拉伸或改接，拖动导线中间可弯折形状；点击开关切换通断；选中导线或元件可在左侧查看读数与连接；空白处拖动平移，滚轮或双指缩放；场景会自动保存为通用存档',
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
