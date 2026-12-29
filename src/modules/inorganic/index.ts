/** 无机化学板块：当前提供自由的溶液与器皿实验台。 */

import { mountLab } from '../../ui/lab';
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
    y: -7,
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
  scene.addItem({ defId: 'alcohol-lamp', x: 18, y: 7 });
  scene.addItem({ defId: 'glass-rod', x: 31, y: -6, rotation: -0.6 });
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

const moduleDefinition: LabModule = { create };
export default moduleDefinition;
