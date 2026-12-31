/** 电学板块：提供电池、电池组、开关、灯泡、发光二极管、电动机、电阻、滑动变阻器、电阻箱、电表与导线的自由实验台。 */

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
      ['从接线柱拖出导线', '沿鼠标轨迹布线，接到另一接线柱'],
      ['拖动导线', '整条导线随之微调形状'],
      ['拖动导线两端', '拉伸缩短、改接或拆下'],
      ['点击开关', '切换通断'],
      ['拖动变阻器滑片 / 点电阻箱旋钮', '改变接入阻值'],
      ['左侧属性栏', '切换元件预设或自定义参数'],
      ['空白拖动 / 滚轮', '平移 / 缩放'],
    ],
    canvasLabel:
      '电学实验台画布：从道具栏添加元件；从元件接线柱按住拖到另一接线柱，导线会沿鼠标轨迹绘制并自动修整平滑、连接两端；按住导线拖动可微调整条导线的形状，按住导线两端拉伸或缩短时整条导线随端点等比伸缩、也可改接或拆下；点击开关切换通断，拖动滑动变阻器滑片或点击电阻箱旋钮可改变接入阻值；选中元件后可在左侧属性栏切换预设或自定义参数；空白处拖动平移，滚轮或双指缩放；键盘可用方向键移动选中物品（Shift 加速），[ 与 ] 切换选中，Delete 移除；场景会自动保存为通用存档',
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
