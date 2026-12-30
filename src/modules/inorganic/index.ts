/** 无机化学板块：提供自由的溶液与器皿实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import { PALETTE_ORDER } from '../../data/items';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';

export function create(host: HTMLElement, context: LabModuleContext): Promise<LabModuleHandle> {
  return mountLab(host, {
    moduleId: 'inorganic',
    title: '无机化学',
    subject: '化学 · 无机',
    palette: PALETTE_ORDER,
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
