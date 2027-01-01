import { describe, expect, it } from 'vitest';
import { liquidVolumeMl, reagentContents } from '../../src/chem/container';
import { createContainerState, type ContainerState, type ContentEntry } from '../../src/core/scene';
import { ITEM_DEFS, PALETTE_ORDER, type ItemDef } from '../../src/data/items';
import { getPourMouthLocal } from '../../src/interaction/pour-geometry';
import { getPourSnapPosition } from '../../src/interaction/pour-snap';
import { findPourTarget, type PourEntity } from '../../src/interaction/pour-target';
import { PourCommand } from '../../src/interaction/commands';
import { Scene } from '../../src/core/scene';

function solution(id: string, concentrationMolPerL: number, volumeMl: number): ContentEntry[] {
  return reagentContents({ substanceId: id, amountMl: volumeMl, concentrationMolPerL: concentrationMolPerL });
}

function containerWith(capacityMl: number, contents: ContentEntry[]): ContainerState {
  return createContainerState({ capacityMl, volumeMl: capacityMl, contents, tempK: 298.15 });
}

function molesOf(container: ContainerState, substanceId: string): number {
  return container.contents
    .filter((entry) => entry.substanceId === substanceId)
    .reduce((sum, entry) => sum + entry.moles, 0);
}

describe('胶头滴管与新增实验工具', () => {
  it('道具栏新增胶头滴管、漏斗与药匙：滴管是 2 mL 容器，漏斗与药匙是普通工具', () => {
    expect(PALETTE_ORDER).toContain('dropper');
    expect(PALETTE_ORDER).toContain('funnel');
    expect(PALETTE_ORDER).toContain('spatula');

    const dropper = ITEM_DEFS.dropper as ItemDef;
    expect(dropper.shape).toBe('dropper');
    expect(dropper.capacityMl).toBe(2);
    expect(dropper.widthCm).toBe(2.4);
    expect(dropper.heightCm).toBe(12);
    expect(dropper.category).toBe('tool');

    for (const id of ['funnel', 'spatula']) {
      const def = ITEM_DEFS[id] as ItemDef;
      expect(def.capacityMl).toBeUndefined();
      expect(def.circuit).toBeUndefined();
      expect(def.category).toBe('tool');
      expect(def.shape).toBe(id);
    }
  });

  it('滴管倒出嘴在底部尖嘴，吸附到试管右侧时尖嘴对准试管口', () => {
    const dropper = ITEM_DEFS.dropper as ItemDef;
    const tube = ITEM_DEFS['test-tube'] as ItemDef;
    expect(getPourMouthLocal(dropper)).toEqual({ x: 0, y: 5.7 });

    const snap = getPourSnapPosition(dropper, tube, { x: 0, y: 0 });
    // 滴管宽 2.4、试管宽 2.4：右侧紧贴 → 中心在 x = 2.4；试管口 y = -6.5，滴管尖嘴局部 y = 5.7
    expect(snap.x).toBeCloseTo(2.4, 6);
    expect(snap.y).toBeCloseTo(-6.5 - 5.7, 6);
  });

  it('滴管吸附到试管右侧上方（尖嘴对齐试管口）后仍被识别为倾倒源：按外框最小间距判定', () => {
    const scene = new Scene();
    const tube = scene.addItem({
      defId: 'test-tube',
      x: 12,
      y: 0,
      state: { kind: 'container', container: containerWith(30, solution('naoh-aq', 1, 10)) },
    });
    const dropperDef = ITEM_DEFS.dropper as ItemDef;
    const tubeDef = ITEM_DEFS['test-tube'] as ItemDef;
    const snap = getPourSnapPosition(dropperDef, tubeDef, tube);
    const dropper = scene.addItem({
      defId: 'dropper',
      x: snap.x,
      y: snap.y,
      state: { kind: 'container', container: containerWith(2, solution('cuso4-aq', 0.5, 2)) },
    });
    const source: PourEntity = { item: dropper, def: dropperDef };
    const target: PourEntity = { item: tube, def: tubeDef };
    const found = findPourTarget(source, [source, target]);
    expect(found).not.toBeNull();
    expect(found?.targetId).toBe(tube.id);
    expect(found?.amountMl).toBeCloseTo(2, 6);
  });

  it('用容器向滴管倒入液体最多装 2 mL，滴管再滴入试管触发反应并清空', () => {
    const scene = new Scene();
    const beaker = scene.addItem({
      defId: 'beaker',
      x: 0,
      y: 0,
      state: { kind: 'container', container: containerWith(500, solution('cuso4-aq', 0.5, 40)) },
    });
    const dropper = scene.addItem({
      defId: 'dropper',
      x: 10,
      y: 0,
      state: { kind: 'container', container: createContainerState({ capacityMl: 2 }) },
    });
    const tube = scene.addItem({
      defId: 'test-tube',
      x: 20,
      y: 0,
      state: { kind: 'container', container: containerWith(30, solution('naoh-aq', 1, 10)) },
    });

    // 烧杯 → 滴管：受滴管 2 mL 容量限制
    const fill = new PourCommand(scene, beaker.id, dropper.id, 100);
    expect(fill.movedMl).toBeCloseTo(2, 6);
    fill.execute();
    const filled = dropper.state.kind === 'container' ? dropper.state.container : null;
    expect(filled).not.toBeNull();
    expect(filled ? liquidVolumeMl(filled) : 0).toBeCloseTo(2, 6);
    expect(filled ? molesOf(filled, 'cuso4-aq') : 0).toBeCloseTo(0.001, 6);
    // 烧杯剩余 38 mL
    const source = beaker.state.kind === 'container' ? beaker.state.container : null;
    expect(source ? liquidVolumeMl(source) : 0).toBeCloseTo(38, 4);

    // 滴管 → 试管：2 mL 全部滴入，生成氢氧化铜沉淀并把滴管清空
    const drip = new PourCommand(scene, dropper.id, tube.id, 100);
    expect(drip.movedMl).toBeCloseTo(2, 6);
    expect(drip.reaction.changed).toBe(true);
    expect(drip.reaction.reactions[0]?.equation).toBe('CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4');
    drip.execute();
    const empty = dropper.state.kind === 'container' ? dropper.state.container : null;
    expect(empty ? liquidVolumeMl(empty) : 1).toBeCloseTo(0, 6);
    const target = tube.state.kind === 'container' ? tube.state.container : null;
    expect(target ? molesOf(target, 'cuoh2') : 0).toBeGreaterThan(0.0008);
    expect(target ? molesOf(target, 'cuoh2') : 0).toBeLessThan(0.0012);
    expect(target ? molesOf(target, 'cuso4-aq') : 1).toBeLessThan(0.0001);

    // 撤销滴入：滴管恢复 2 mL 液体，试管回到未反应状态
    drip.undo();
    const restored = dropper.state.kind === 'container' ? dropper.state.container : null;
    expect(restored ? liquidVolumeMl(restored) : 0).toBeCloseTo(2, 6);
    const restoredTube = tube.state.kind === 'container' ? tube.state.container : null;
    expect(restoredTube ? molesOf(restoredTube, 'cuoh2') : 1).toBe(0);
  });
});
