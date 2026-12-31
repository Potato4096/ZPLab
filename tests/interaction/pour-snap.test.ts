import { createContainerState, Scene, type ContainerState } from '../../src/core/scene';
import { ITEM_DEFS, type ItemDef } from '../../src/data/items';
import { liquidMolesForVolume } from '../../src/data/substances';
import {
  getPourBadgeAnchorWorld,
  getPourMouthLocal,
  getPourMouthWorld,
  getPourOpeningLocal,
} from '../../src/interaction/pour-geometry';
import {
  POUR_SNAP_RADIUS_CM,
  findPourSnap,
  getPourSnapPosition,
} from '../../src/interaction/pour-snap';
import type { PourEntity } from '../../src/interaction/pour-target';

function addContainer(scene: Scene, defId: string, x: number, y: number, capacityMl: number, waterMl: number): PourEntity {
  const def = ITEM_DEFS[defId] as ItemDef;
  const container: ContainerState = createContainerState({
    capacityMl,
    contents: waterMl > 0 ? [{ substanceId: 'water', moles: liquidMolesForVolume('water', waterMl), phase: 'liquid' }] : [],
  });
  const item = scene.addItem({ defId, x, y, state: { kind: 'container', container } });
  return { item, def };
}

describe('器皿口部与倾倒控件锚点', () => {
  it('烧杯口部取左侧杯沿豁口，其余器皿取瓶口顶部中心', () => {
    const beaker = ITEM_DEFS.beaker as ItemDef;
    const reagent = ITEM_DEFS['reagent-cuso4'] as ItemDef;
    expect(getPourMouthLocal(beaker)).toEqual({ x: -3.9, y: -4.85 });
    expect(getPourMouthLocal(reagent)).toEqual({ x: 0, y: -4.8 });
    expect(getPourMouthLocal(ITEM_DEFS['round-flask'] as ItemDef)).toEqual({ x: 0, y: -7.2 });
  });

  it('口部世界坐标随物品位置平移；控件锚点在容器右侧中点', () => {
    const beaker = ITEM_DEFS.beaker as ItemDef;
    const item = { x: 10, y: 20, rotation: 0 };
    expect(getPourMouthWorld(item, beaker)).toEqual({ x: 6.1, y: 15.15 });
    expect(getPourBadgeAnchorWorld(item, beaker)).toEqual({ x: 14.2, y: 20 });
  });
});

describe('容器靠近吸附', () => {
  it('源容器紧贴目标右侧，且两者口部同高', () => {
    const beaker = ITEM_DEFS.beaker as ItemDef;
    const cuso4 = ITEM_DEFS['reagent-cuso4'] as ItemDef;
    const target = { x: 0, y: 0 };

    // 相同器皿：横向紧贴；烧杯源以左侧豁口对齐目标杯口，整体抬高 0.45 cm
    expect(getPourSnapPosition(beaker, beaker, target).x).toBe(8.4);
    expect(getPourSnapPosition(beaker, beaker, target).y).toBeCloseTo(-0.45, 6);

    // 烧杯倒向烧杯：源用左侧豁口对齐目标顶部杯口，略抬高 0.45 cm
    const beakerToBeaker = getPourSnapPosition(beaker, beaker, target);
    expect(beakerToBeaker.x).toBe(8.4);
    expect(beakerToBeaker.y).toBeCloseTo(-0.45, 6);

    // 试剂瓶（9.6 cm）贴到烧杯（高 10.6 cm、接收口在顶部中心）右侧：右缘相切，瓶口与烧杯杯口同高
    const snap = getPourSnapPosition(cuso4, beaker, target);
    expect(snap.x).toBeCloseTo(6.8, 6);
    expect(snap.y).toBeCloseTo(-0.5, 6);
    // 吸附后源倒出嘴与目标接收口世界 y 相同，两容器外框 x 紧贴
    const sourceMouthY = snap.y + getPourMouthLocal(cuso4).y;
    const targetOpeningY = target.y + getPourOpeningLocal(beaker).y;
    expect(sourceMouthY).toBeCloseTo(targetOpeningY, 6);
    expect(snap.x - cuso4.widthCm / 2).toBeCloseTo(target.x + beaker.widthCm / 2, 6);
  });

  it('拖动落点进入吸附半径时吸附到最近目标，超出半径则不吸附', () => {
    const scene = new Scene();
    const target = addContainer(scene, 'beaker', 0, 0, 500, 20);
    const source = addContainer(scene, 'reagent-cuso4', 4, 0, 100, 80);
    const expected = getPourSnapPosition(source.def, target.def, target.item);
    const candidates = [source, target];

    const snapped = findPourSnap(source, candidates, { x: expected.x - 2, y: expected.y + 1.5 });
    expect(snapped).not.toBeNull();
    expect(snapped?.targetId).toBe(target.item.id);
    expect(snapped?.x).toBeCloseTo(expected.x, 6);
    expect(snapped?.y).toBeCloseTo(expected.y, 6);

    const far = { x: expected.x + POUR_SNAP_RADIUS_CM + 0.5, y: expected.y };
    expect(findPourSnap(source, candidates, far)).toBeNull();
  });

  it('容器直接拖到另一容器上（落点压在目标上）即使离右侧吸附位较远也吸附', () => {
    const scene = new Scene();
    const target = addContainer(scene, 'beaker', 0, 0, 500, 20);
    const source = addContainer(scene, 'reagent-cuso4', 0, 0, 100, 80);
    const expected = getPourSnapPosition(source.def, target.def, target.item);
    // 落点在烧杯正中，离右侧吸附位 (6.8, -0.5) 超过吸附半径，但压在烧杯上
    expect(Math.hypot(expected.x - 0, expected.y - 0)).toBeGreaterThan(POUR_SNAP_RADIUS_CM);
    const snapped = findPourSnap(source, [source, target], { x: 0, y: 0 });
    expect(snapped).not.toBeNull();
    expect(snapped?.targetId).toBe(target.item.id);
    expect(snapped?.x).toBeCloseTo(expected.x, 6);
    expect(snapped?.y).toBeCloseTo(expected.y, 6);

    // 两个目标都在落点下方时，选落点更靠近中心（或更近）的一个
    const other = addContainer(scene, 'beaker', 3, 0, 500, 20);
    const onOther = findPourSnap(source, [source, target, other], { x: 3, y: 0 });
    expect(onOther?.targetId).toBe(other.item.id);
  });

  it('源无液体、目标已满或目标不是容器时不吸附', () => {
    const scene = new Scene();
    const emptySource = addContainer(scene, 'reagent-cuso4', 0, 0, 100, 0);
    const target = addContainer(scene, 'beaker', 0, 0, 500, 20);
    const at = getPourSnapPosition(emptySource.def, target.def, target.item);
    expect(findPourSnap(emptySource, [emptySource, target], at)).toBeNull();

    const source = addContainer(scene, 'reagent-cuso4', 0, 0, 100, 80);
    const fullTarget = addContainer(scene, 'beaker', 0, 0, 500, 500);
    const fullAt = getPourSnapPosition(source.def, fullTarget.def, fullTarget.item);
    expect(findPourSnap(source, [source, fullTarget], fullAt)).toBeNull();

    const lamp = { item: scene.addItem({ defId: 'alcohol-lamp', x: 6, y: 0 }), def: ITEM_DEFS['alcohol-lamp'] as ItemDef };
    expect(findPourSnap(source, [source, lamp], { x: 6, y: 0 })).toBeNull();
  });

  it('试剂瓶不能作为吸附目标', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'beaker', 0, 0, 500, 100);
    const bottle = addContainer(scene, 'reagent-naoh', 14, 0, 100, 80);
    const snapPos = getPourSnapPosition(source.def, bottle.def, bottle.item);
    expect(findPourSnap(source, [source, bottle], snapPos)).toBeNull();
    expect(findPourSnap(source, [source, bottle], { x: bottle.item.x, y: bottle.item.y })).toBeNull();
  });

  it('多个可盛装容器时吸附到落点最近的一个', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'reagent-cuso4', 0, 0, 100, 80);
    const near = addContainer(scene, 'beaker', 8, 0, 500, 20);
    const far = addContainer(scene, 'flask', 28, 0, 250, 20);
    const nearPos = getPourSnapPosition(source.def, near.def, near.item);
    const farPos = getPourSnapPosition(source.def, far.def, far.item);
    const closerToNear = { x: nearPos.x + 2.5, y: nearPos.y };
    expect(findPourSnap(source, [source, near, far], closerToNear)?.targetId).toBe(near.item.id);
    expect(findPourSnap(source, [source, near, far], farPos)?.targetId).toBe(far.item.id);
    // 落点直接压在远处容器上时，即使离它的右侧吸附位较远也吸附它
    expect(findPourSnap(source, [source, near, far], { x: far.item.x, y: far.item.y })?.targetId).toBe(far.item.id);
  });
});
