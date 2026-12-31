import { createContainerState, Scene, type ContainerState } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';
import { ITEM_DEFS, type ItemDef } from '../../src/data/items';
import { POUR_MAX_GAP_CM, findPourTarget, type PourEntity } from '../../src/interaction/pour-target';

function addContainer(scene: Scene, defId: string, x: number, y: number, capacityMl: number, waterMl: number): PourEntity {
  const def = ITEM_DEFS[defId] as ItemDef;
  const container: ContainerState = createContainerState({
    capacityMl,
    contents: waterMl > 0 ? [{ substanceId: 'water', moles: liquidMolesForVolume('water', waterMl), phase: 'liquid' }] : [],
  });
  const item = scene.addItem({ defId, x, y, state: { kind: 'container', container } });
  return { item, def };
}

function addPlain(scene: Scene, defId: string, x: number, y: number): PourEntity {
  const def = ITEM_DEFS[defId] as ItemDef;
  const item = scene.addItem({ defId, x, y });
  return { item, def };
}

describe('倾倒目标判定', () => {
  it('容器靠近且目标有余量时给出倾倒目标与可倒体积', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'beaker', 0, 0, 500, 100);
    const target = addContainer(scene, 'flask', 0, 0, 250, 20);
    const found = findPourTarget(source, [source, target]);
    expect(found).not.toBeNull();
    expect(found?.targetId).toBe(target.item.id);
    expect(found?.amountMl).toBeCloseTo(100, 6);
  });

  it('目标剩余容量不足时只提示可倒的部分', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'beaker', 0, 0, 500, 100);
    const target = addContainer(scene, 'test-tube', 6, 0, 30, 10);
    const found = findPourTarget(source, [source, target]);
    expect(found?.amountMl).toBeCloseTo(20, 6);
  });

  it('间距阈值边界：恰好等于阈值可以倾倒，超出则不行', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'beaker', 0, 0, 500, 100);
    const halfSum = (source.def.widthCm + (ITEM_DEFS.flask as ItemDef).widthCm) / 2;
    const edge = addContainer(scene, 'flask', halfSum + POUR_MAX_GAP_CM, 0, 250, 0);
    expect(findPourTarget(source, [source, edge])?.targetId).toBe(edge.item.id);

    scene.moveItem(edge.item.id, halfSum + POUR_MAX_GAP_CM + 0.01, 0);
    expect(findPourTarget(source, [source, edge])).toBeNull();
  });

  it('源容器无液体、目标已满或目标不是容器时不提示', () => {
    const scene = new Scene();
    const empty = addContainer(scene, 'beaker', 0, 0, 500, 0);
    const full = addContainer(scene, 'flask', 1, 0, 250, 250);
    expect(findPourTarget(empty, [empty, full])).toBeNull();

    const filled = addContainer(scene, 'beaker', 10, 0, 500, 100);
    const fullTarget = addContainer(scene, 'flask', 11, 0, 250, 250);
    expect(findPourTarget(filled, [filled, fullTarget])).toBeNull();

    const lamp = addPlain(scene, 'alcohol-lamp', 10, 0);
    expect(findPourTarget(filled, [filled, lamp])).toBeNull();
  });

  it('多个候选时选择间距最小的目标', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'beaker', 0, 0, 500, 100);
    const near = addContainer(scene, 'flask', 9, 0, 250, 0);
    const farther = addContainer(scene, 'test-tube', -8.5, 0, 30, 0);
    const found = findPourTarget(source, [source, farther, near]);
    expect(found?.targetId).toBe(near.item.id);
  });

  it('试剂瓶不能作为倾倒目标：既不会提示也不会被选为最近目标', () => {
    const scene = new Scene();
    const source = addContainer(scene, 'beaker', 0, 0, 500, 100);
    const bottle = addContainer(scene, 'reagent-naoh', 8, 0, 100, 80);
    expect(bottle.def.reagent).toBeDefined();
    expect(findPourTarget(source, [source, bottle])).toBeNull();

    // 烧杯同时靠近试剂瓶与锥形瓶时，只考虑锥形瓶
    const flask = addContainer(scene, 'flask', -8, 0, 250, 0);
    const found = findPourTarget(source, [source, bottle, flask]);
    expect(found?.targetId).toBe(flask.item.id);
  });
});
