/** 无机化学板块：当前提供自由的溶液与器皿实验台。 */

import { mountLab } from '../../ui/lab';
import { preloadShapeAssets } from '../../render/shape-assets';
import { PALETTE_ORDER } from '../../data/items';
import { liquidMolesForVolume } from '../../data/substances';
import { createContainerState, type ContainerState, type Scene } from '../../core/scene';
import type { LabModule, LabModuleContext, LabModuleHandle } from '../types';

function waterContainer(capacityMl: number, waterMl: number): ContainerState {
  return createContainerState({
    capacityMl,
    contents:
      waterMl > 0
        ? [{ substanceId: 'water', moles: liquidMolesForVolume('water', waterMl), phase: 'liquid' }]
        : [],
  });
}

function createInitialScene(scene: Scene): void {
  scene.addItem({
    defId: 'beaker',
    x: -26,
    y: -8,
    state: { kind: 'container', container: waterContainer(500, 300) },
  });
  scene.addItem({
    defId: 'flask',
    x: -9,
    y: -8,
    state: { kind: 'container', container: waterContainer(250, 0) },
  });
  scene.addItem({
    defId: 'test-tube',
    x: 4,
    y: -9,
    state: { kind: 'container', container: waterContainer(30, 10) },
  });
  scene.addItem({
    defId: 'graduated-cylinder',
    x: 15,
    y: -9,
    state: { kind: 'container', container: waterContainer(100, 60) },
  });
  scene.addItem({
    defId: 'round-flask',
    x: 31,
    y: -10,
    state: { kind: 'container', container: waterContainer(250, 140) },
  });
  scene.addItem({
    defId: 'wide-mouth-bottle',
    x: -13,
    y: 12,
    state: { kind: 'container', container: waterContainer(250, 0) },
  });
  scene.addItem({
    defId: 'evaporating-dish',
    x: 1,
    y: 14,
    state: { kind: 'container', container: waterContainer(60, 0) },
  });
  scene.addItem({ defId: 'alcohol-lamp', x: 20, y: 10 });
  scene.addItem({ defId: 'glass-rod', x: 34, y: 8, rotation: -0.6 });
}

export function create(host: HTMLElement, context: LabModuleContext): LabModuleHandle {
  return mountLab(host, {
    title: '无机化学',
    subject: '化学 · 无机',
    palette: PALETTE_ORDER,
    createInitialScene,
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
