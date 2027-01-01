/** 无机化学板块：提供自由的溶液与器皿实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import { PALETTE_ORDER, REAGENT_IDS } from '../../data/items';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';
import { createInorganicExtension } from './extension';

export function create(host: HTMLElement, context: LabModuleContext): Promise<LabModuleHandle> {
  return mountLab(host, {
    moduleId: 'inorganic',
    title: '无机化学',
    subject: '化学 · 无机',
    palette: [...PALETTE_ORDER, ...REAGENT_IDS],
    hints: [
      ['拖动', '移动物品'],
      ['空白拖动', '平移'],
      ['滚轮 / 双指', '缩放'],
      ['向上拖动水滴图标', '倾倒混合，自动计算反应'],
      ['教学面板', '选中容器查看浓度与 Q/K'],
    ],
    canvasLabel:
      '无机化学实验台画布：从右侧道具栏取用器皿与试剂瓶，拖动摆放；空白处拖动平移，滚轮或双指缩放，触屏长按物品可复制一份；拖动盛液容器到另一容器上或靠近后松手，会平滑吸附到其右侧并把口部对齐，向上拖动右侧图标控制倾斜角度与倒出量（容器口为旋转轴）；两种溶液混合后由化学引擎按热力学与动力学自动计算反应，观察溶液变色、沉淀、气泡与温度变化，选中容器可在左侧折叠的「教学面板」查看反应方程式、各物质浓度、温度、压强与 Q/K；键盘可用方向键移动选中物品（按住 Shift 加速），[ 与 ] 切换选中物品，Delete 移除，Ctrl+Z 撤销；场景会自动保存为通用存档',
    extension: createInorganicExtension,
    onExit: () => context.onExit(),
  });
}

/** 进入板块前预加载器皿 SVG 素材。 */
export const preload = preloadShapeAssets;

const moduleDefinition: LabModule = {
  preload,
  create,
};
export default moduleDefinition;
