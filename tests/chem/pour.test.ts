import { createContainerState, type ContainerState } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';
import { liquidVolumeMl, reagentContents, remainingCapacityMl } from '../../src/chem/container';
import {
  canPour,
  cloneContainerState,
  liquidColorHex,
  pourCapacityMl,
  pourLiquid,
} from '../../src/chem/pour';

function liquid(id: string, volumeMl: number, phase: 'liquid' | 'solid' | 'gas' = 'liquid') {
  return { substanceId: id, moles: liquidMolesForVolume(id, volumeMl), phase };
}

function container(capacityMl: number, contents: ContainerState['contents'] = []): ContainerState {
  return createContainerState({ capacityMl, contents });
}

describe('倾倒计算', () => {
  it('可倒体积取源液体量与目标剩余容量的较小值', () => {
    const source = container(500, [liquid('water', 100)]);
    const target = container(80, [liquid('water', 20)]);
    expect(pourCapacityMl(source, target)).toBeCloseTo(60, 6);
    expect(canPour(source, target)).toBe(true);
    expect(pourCapacityMl(source, source)).toBe(0);
  });

  it('目标容量足够时全部倒入，源容器排空', () => {
    const source = container(500, [liquid('water', 100)]);
    const target = container(250, [liquid('water', 50)]);
    const result = pourLiquid(source, target);
    expect(result.movedMl).toBeCloseTo(100, 6);
    expect(result.movedBySubstance).toHaveLength(1);
    expect(result.movedBySubstance[0]?.substanceId).toBe('water');
    expect(result.movedBySubstance[0]?.volumeMl).toBeCloseTo(100, 6);
    expect(liquidVolumeMl(source)).toBeCloseTo(0, 6);
    expect(liquidVolumeMl(target)).toBeCloseTo(150, 6);
    expect(target.contents).toHaveLength(1);
  });

  it('目标剩余容量不足时只转移容量允许的部分', () => {
    const source = container(500, [liquid('water', 200)]);
    const target = container(100, [liquid('water', 40)]);
    const result = pourLiquid(source, target);
    expect(result.movedMl).toBeCloseTo(60, 6);
    expect(liquidVolumeMl(source)).toBeCloseTo(140, 6);
    expect(liquidVolumeMl(target)).toBeCloseTo(100, 6);
    expect(remainingCapacityMl(target)).toBeCloseTo(0, 6);
  });

  it('多种液体按各自体积等比例转移', () => {
    const source = container(500, [liquid('water', 100), liquid('oil', 100)]);
    const target = container(100);
    const result = pourLiquid(source, target, 50);
    expect(result.movedMl).toBeCloseTo(50, 6);
    expect(result.movedBySubstance).toHaveLength(2);
    expect(liquidVolumeMl(source)).toBeCloseTo(150, 6);
    expect(liquidVolumeMl(target)).toBeCloseTo(50, 6);
    const movedWater = result.movedBySubstance.find((entry) => entry.substanceId === 'water')?.volumeMl ?? 0;
    const movedOil = result.movedBySubstance.find((entry) => entry.substanceId === 'oil')?.volumeMl ?? 0;
    expect(movedWater).toBeCloseTo(25, 6);
    expect(movedOil).toBeCloseTo(25, 6);
  });

  it('固相与气相不参与倾倒且保持原状', () => {
    const source = container(100, [liquid('water', 50), liquid('salt', 5, 'solid'), liquid('air', 1, 'gas')]);
    const target = container(100);
    const result = pourLiquid(source, target);
    expect(result.movedMl).toBeCloseTo(50, 6);
    expect(source.contents.filter((entry) => entry.phase !== 'liquid')).toHaveLength(2);
    expect(target.contents).toHaveLength(1);
    expect(target.contents[0]?.substanceId).toBe('water');
  });

  it('同一容器、空源或满目标时不发生转移', () => {
    const empty = container(100);
    const full = container(50, [liquid('water', 50)]);
    expect(pourLiquid(empty, empty).movedMl).toBe(0);
    expect(pourLiquid(empty, full).movedMl).toBe(0);
    expect(pourLiquid(full, container(50, [liquid('water', 50)])).movedMl).toBe(0);
    expect(canPour(container(100), full)).toBe(false);
  });

  it('液体颜色按体积混合，空容器返回 null', () => {
    expect(liquidColorHex(container(100, [liquid('water', 10)]))).toBe('#4fa3e0');
    expect(liquidColorHex(container(100))).toBeNull();
  });

  it('溶液按溶质自身颜色显示，水不冲淡颜色', () => {
    const cu = container(
      100,
      reagentContents({ substanceId: 'cuso4-aq', amountMl: 80, concentrationMolPerL: 0.5 }),
    );
    expect(liquidColorHex(cu)).toBe('#2f7fd6');
    const naoh = container(
      100,
      reagentContents({ substanceId: 'naoh-aq', amountMl: 80, concentrationMolPerL: 1 }),
    );
    expect(liquidColorHex(naoh)).toBe('#a8cbe6');
  });

  it('多种有色溶质混合时按各自体积加权取色', () => {
    const mixed = container(100, [
      { substanceId: 'cuso4-aq', moles: 0.04, phase: 'liquid' },
      { substanceId: 'fecl3-aq', moles: 0.04, phase: 'liquid' },
    ]);
    const hex = liquidColorHex(mixed);
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(hex).not.toBe('#2f7fd6');
    expect(hex).not.toBe('#c98a2e');
  });

  it('keepSource 时源液体不减少（试剂瓶无限取用），目标按比例增加', () => {
    const source = container(100, reagentContents({ substanceId: 'cuso4-aq', amountMl: 80, concentrationMolPerL: 0.5 }));
    const target = container(500);
    const before = JSON.parse(JSON.stringify(source.contents));
    const result = pourLiquid(source, target, 20, { keepSource: true });
    expect(result.movedMl).toBeCloseTo(20, 6);
    expect(source.contents).toEqual(before);
    expect(liquidVolumeMl(source)).toBeCloseTo(80, 6);
    expect(liquidVolumeMl(target)).toBeCloseTo(20, 6);

    // 第二次倒出仍按同样的浓度转移，源依旧不变
    const again = pourLiquid(source, target, 20, { keepSource: true });
    expect(again.movedMl).toBeCloseTo(20, 6);
    expect(source.contents).toEqual(before);
    expect(liquidVolumeMl(target)).toBeCloseTo(40, 6);
  });

  it('cloneContainerState 返回互不影响的内容物副本', () => {
    const original = container(100, [liquid('water', 10)]);
    const copy = cloneContainerState(original);
    copy.contents[0]!.moles = 123;
    copy.contents.push({ substanceId: 'oil', moles: 1, phase: 'liquid' });
    expect(original.contents).toHaveLength(1);
    expect(original.contents[0]?.moles).not.toBe(123);
  });
});
