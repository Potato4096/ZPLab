import { createContainerState } from '../../src/core/scene';
import { liquidMolesForVolume } from '../../src/data/substances';
import {
  coloringLiquidEntries,
  describeLiquids,
  fillFraction,
  formatMl,
  liquidVolumeMl,
  reagentContents,
  reagentLabelForSpec,
  remainingCapacityMl,
} from '../../src/chem/container';

describe('容器液相计算', () => {
  it('由体积换摩尔再换回体积保持一致', () => {
    const state = createContainerState({
      capacityMl: 500,
      contents: [{ substanceId: 'water', moles: liquidMolesForVolume('water', 300), phase: 'liquid' }],
    });
    expect(liquidVolumeMl(state)).toBeCloseTo(300, 6);
    expect(fillFraction(state)).toBeCloseTo(0.6, 6);
    expect(remainingCapacityMl(state)).toBeCloseTo(200, 6);
    expect(describeLiquids(state)).toBe('水 300 mL');
  });

  it('忽略固相与气相', () => {
    const state = createContainerState({
      capacityMl: 100,
      contents: [
        { substanceId: 'water', moles: liquidMolesForVolume('water', 25), phase: 'liquid' },
        { substanceId: 'salt', moles: 1, phase: 'solid' },
        { substanceId: 'air', moles: 1, phase: 'gas' },
      ],
    });
    expect(liquidVolumeMl(state)).toBeCloseTo(25, 6);
    expect(describeLiquids(state)).toBe('水 25 mL');
  });

  it('空容器与超量时液面比例被限制在 0–1', () => {
    const empty = createContainerState({ capacityMl: 50 });
    expect(liquidVolumeMl(empty)).toBe(0);
    expect(fillFraction(empty)).toBe(0);
    expect(remainingCapacityMl(empty)).toBe(50);
    expect(describeLiquids(empty)).toBe('空');

    const over = createContainerState({
      capacityMl: 50,
      contents: [{ substanceId: 'water', moles: liquidMolesForVolume('water', 80), phase: 'liquid' }],
    });
    expect(fillFraction(over)).toBe(1);
    expect(remainingCapacityMl(over)).toBe(0);
  });

  it('溶液显色以溶质为准，水作为无色溶剂不参与混色；只有水时按水自身显示', () => {
    const cu = createContainerState({
      capacityMl: 100,
      contents: reagentContents({ substanceId: 'cuso4-aq', amountMl: 80, concentrationMolPerL: 0.5 }),
    });
    const colored = coloringLiquidEntries(cu.contents);
    expect(colored.map((entry) => entry.substanceId)).toEqual(['cuso4-aq']);

    const water = createContainerState({
      capacityMl: 100,
      contents: reagentContents({ substanceId: 'water', amountMl: 80 }),
    });
    expect(coloringLiquidEntries(water.contents).map((entry) => entry.substanceId)).toEqual(['water']);
    expect(coloringLiquidEntries([])).toEqual([]);
  });

  it('试剂瓶标签由试剂规格固定：添加时确定溶液名称，不随瓶内状态改变', () => {
    expect(reagentLabelForSpec({ substanceId: 'cuso4-aq', amountMl: 80, concentrationMolPerL: 0.5 })).toBe('硫酸铜溶液');
    expect(reagentLabelForSpec({ substanceId: 'naoh-aq', amountMl: 80, concentrationMolPerL: 1 })).toBe('氢氧化钠溶液');
    expect(reagentLabelForSpec({ substanceId: 'water', amountMl: 80 })).toBe('水');
  });

  it('体积格式化按数量级保留合适精度', () => {
    expect(formatMl(300)).toBe('300');
    expect(formatMl(12.34)).toBe('12.3');
    expect(formatMl(3.5)).toBe('3.5');
    expect(formatMl(0)).toBe('0');
  });
});
