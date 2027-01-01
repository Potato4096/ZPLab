import { describe, expect, it } from 'vitest';
import { balanceReactionOrNull, formatBalancedReaction } from '../../src/chem/balance';
import { describeSolids, liquidVolumeMl, reagentContents, remainingCapacityMl } from '../../src/chem/container';
import { discoverReactions, settleContainerReaction } from '../../src/chem/reaction';
import { createContainerState, type ContainerState, type ContentEntry } from '../../src/core/scene';
import { ITEM_DEFS, REAGENT_IDS } from '../../src/data/items';
import { liquidMolesForVolume, liquidVolumeForMoles } from '../../src/data/substances';
import { PourCommand } from '../../src/interaction/commands';
import { Scene } from '../../src/core/scene';

const WATER_MOLES_25C = 298.15;

function solution(id: string, concentrationMolPerL: number, volumeMl: number): ContentEntry[] {
  return reagentContents({ substanceId: id, amountMl: volumeMl, concentrationMolPerL: concentrationMolPerL });
}

function pureWater(volumeMl: number): ContentEntry[] {
  return [{ substanceId: 'water', moles: liquidMolesForVolume('water', volumeMl), phase: 'liquid' }];
}

function containerWith(capacityMl: number, contents: ContentEntry[], sealed = false): ContainerState {
  return createContainerState({
    capacityMl,
    volumeMl: capacityMl,
    contents,
    tempK: WATER_MOLES_25C,
    sealed,
  });
}

function molesOf(container: ContainerState, substanceId: string): number {
  return container.contents
    .filter((entry) => entry.substanceId === substanceId)
    .reduce((sum, entry) => sum + entry.moles, 0);
}

function entryOf(container: ContainerState, substanceId: string): ContentEntry | undefined {
  return container.contents.find((entry) => entry.substanceId === substanceId);
}

function equationsOf(ids: readonly string[]): string[] {
  return discoverReactions(ids).map((item) => item.equation);
}

describe('试剂瓶与初始溶液', () => {
  it('每种试剂都是可盛装容器：带试剂规格、100 mL 容量与试剂瓶素材', () => {
    expect(REAGENT_IDS.length).toBeGreaterThanOrEqual(8);
    for (const id of REAGENT_IDS) {
      const def = ITEM_DEFS[id];
      expect(def, id).toBeDefined();
      expect(def?.shape).toBe('reagent-bottle');
      expect(def?.capacityMl).toBe(100);
      expect(def?.category).toBe('reagent');
      expect(def?.reagent?.amountMl).toBe(80);
      expect(def?.reagent?.substanceId).toBeTruthy();
      expect(def?.description.length).toBeGreaterThan(10);
    }
  });

  it('水溶液试剂同时装入溶质与溶剂水，液相总体积约等于取用体积', () => {
    const cu = reagentContents({ substanceId: 'cuso4-aq', amountMl: 80, concentrationMolPerL: 0.5 });
    const cuContainer = containerWith(100, cu);
    expect(cu).toHaveLength(2);
    expect(molesOf(cuContainer, 'cuso4-aq')).toBeCloseTo(0.04, 10);
    expect(liquidVolumeMl(cuContainer)).toBeCloseTo(80, 6);
    expect(molesOf(cuContainer, 'water')).toBeGreaterThan(4);

    const water = reagentContents({ substanceId: 'water', amountMl: 80 });
    expect(water).toHaveLength(1);
    expect(liquidVolumeMl(containerWith(100, water))).toBeCloseTo(80, 6);
  });

  it('按浓度与体积转移时浓度保持守恒：倒出 20 mL 溶液含 0.25 倍溶质', () => {
    const cu = reagentContents({ substanceId: 'cuso4-aq', amountMl: 20, concentrationMolPerL: 0.5 });
    const cuContainer = containerWith(100, cu);
    const expected = (0.5 * 20) / 1000;
    expect(molesOf(cuContainer, 'cuso4-aq')).toBeCloseTo(expected, 10);
    const soluteVolume = liquidVolumeForMoles('cuso4-aq', expected);
    expect(liquidVolumeMl(cuContainer)).toBeCloseTo(20, 6);
    expect(soluteVolume).toBeGreaterThan(0);
  });
});

describe('反应自动发现（元素守恒 + 热力学择优，无规则表）', () => {
  it('硫酸铜与氢氧化钠只保留生成氢氧化铜沉淀的路径', () => {
    const found = discoverReactions(['cuso4-aq', 'naoh-aq']);
    expect(found).toHaveLength(1);
    expect(found[0]?.equation).toBe('CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4');
    expect(found[0]?.deltaGKJPerMol).toBeCloseTo(-123.6, 0);
    expect(found[0]?.deltaHKJPerMol).toBeLessThan(0);
    expect(equationsOf(['cuso4-aq', 'naoh-aq']).some((eq) => eq.includes('CuO') || eq.includes('CuSO4·5H2O'))).toBe(false);
  });

  it('碳酸钠与盐酸一步生成水和二氧化碳，不保留碳酸中间体', () => {
    const found = discoverReactions(['na2co3-aq', 'hcl-aq']);
    expect(found).toHaveLength(1);
    expect(found[0]?.equation).toBe('2HCl + Na2CO3 → H2O + CO2 + 2NaCl');
    expect(found[0]?.deltaGKJPerMol).toBeLessThan(-100);
    expect(found[0]?.deltaHKJPerMol).toBeLessThan(0);
  });

  it('强酸强碱中和在溶液中有水时仍能发现，水只作为产物参与配平', () => {
    const found = discoverReactions(['water', 'naoh-aq', 'hcl-aq']);
    expect(found.map((item) => item.equation)).toContain('HCl + NaOH → H2O + NaCl');
    expect(found[0]?.deltaHKJPerMol).toBeLessThan(-50);
  });

  it('铁盐与碱选择氢氧化物沉淀，不生成金属氧化物', () => {
    expect(equationsOf(['fecl3-aq', 'naoh-aq'])).toEqual(['FeCl3 + 3NaOH → Fe(OH)3 + 3NaCl']);
    expect(equationsOf(['feso4-aq', 'naoh-aq'])).toEqual(['FeSO4 + 2NaOH → Fe(OH)2 + Na2SO4']);
  });

  it('难溶氢氧化物遇酸溶解', () => {
    const found = discoverReactions(['cuoh2', 'hcl-aq']);
    expect(found.map((item) => item.equation)).toContain('Cu(OH)2 + 2HCl → 2H2O + CuCl2');
  });

  it('与纯水混合或没有驱动力时不发现反应', () => {
    expect(discoverReactions(['water', 'cuso4-aq'])).toEqual([]);
    expect(discoverReactions(['water', 'naoh-aq'])).toEqual([]);
    expect(discoverReactions(['water', 'hcl-aq'])).toEqual([]);
    expect(discoverReactions(['nacl-aq', 'water'])).toEqual([]);
    expect(discoverReactions([])).toEqual([]);
  });

  it('发现结果带缓存，同一组物质返回相同路径', () => {
    const first = discoverReactions(['agno3-aq', 'hcl-aq']);
    const second = discoverReactions(['hcl-aq', 'agno3-aq']);
    expect(first).toBe(second);
    expect(first.map((item) => item.equation)).toEqual(['AgNO3 + HCl → HNO3 + AgCl']);
  });
});

describe('容器反应推进：沉淀、气泡、温度', () => {
  it('硫酸铜与氢氧化钠混合：生成蓝色氢氧化铜沉淀、消耗铜离子并放热', () => {
    const container = containerWith(500, [
      ...pureWater(30),
      ...solution('cuso4-aq', 0.5, 20),
      ...solution('naoh-aq', 1, 20),
    ]);
    const beforeTemp = container.tempK;
    const beforeVolume = liquidVolumeMl(container);
    const outcome = settleContainerReaction(container);

    expect(outcome.changed).toBe(true);
    expect(outcome.reactions.map((record) => record.equation)).toEqual(['CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4']);
    expect(outcome.solidProducedMoles.cuoh2).toBeGreaterThan(0.009);
    expect(molesOf(container, 'cuoh2')).toBeCloseTo(0.01, 2);
    expect(entryOf(container, 'cuoh2')?.phase).toBe('solid');
    expect(molesOf(container, 'cuso4-aq')).toBeLessThan(0.0005);
    expect(molesOf(container, 'na2so4-aq')).toBeGreaterThan(0.009);
    expect(outcome.deltaTemperatureK).toBeGreaterThan(1);
    expect(container.tempK).toBeCloseTo(beforeTemp + outcome.deltaTemperatureK, 6);
    expect(outcome.gasProducedMoles).toEqual({});
    expect(describeSolids(container)).toContain('氢氧化铜');
    expect(describeSolids(container)).toMatch(/g$/);
    // 析出固体后液相体积略减（溶质离开溶液），但总体积基本保持
    expect(Math.abs(liquidVolumeMl(container) - beforeVolume)).toBeLessThan(2);
    expect(remainingCapacityMl(container)).toBeGreaterThan(400);
  });

  it('碳酸钠与盐酸混合：产生二氧化碳气泡并全部从敞口逸出，不放沉淀', () => {
    const container = containerWith(500, [
      ...pureWater(20),
      ...solution('na2co3-aq', 0.5, 20),
      ...solution('hcl-aq', 1, 30),
    ]);
    const beforeTemp = container.tempK;
    const outcome = settleContainerReaction(container);

    expect(outcome.changed).toBe(true);
    expect(outcome.reactions[0]?.equation).toBe('2HCl + Na2CO3 → H2O + CO2 + 2NaCl');
    expect(outcome.gasProducedMoles.co2).toBeCloseTo(0.01, 4);
    expect(outcome.ventedMoles.co2).toBeCloseTo(0.01, 4);
    expect(molesOf(container, 'co2')).toBe(0);
    expect(entryOf(container, 'na2co3-aq')?.moles ?? 0).toBeLessThan(0.0005);
    expect(molesOf(container, 'nacl-aq')).toBeCloseTo(0.02, 2);
    expect(molesOf(container, 'hcl-aq')).toBeGreaterThan(0.009);
    expect(describeSolids(container)).toBe('');
    expect(container.tempK).toBeGreaterThanOrEqual(beforeTemp);
  });

  it('氢氧化钠与盐酸中和：放热升温明显，生成水与氯化钠', () => {
    const container = containerWith(500, [
      ...pureWater(30),
      ...solution('naoh-aq', 1, 20),
      ...solution('hcl-aq', 1, 20),
    ]);
    const waterBefore = molesOf(container, 'water');
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions[0]?.equation).toBe('HCl + NaOH → H2O + NaCl');
    expect(outcome.solidProducedMoles).toEqual({});
    expect(outcome.gasProducedMoles).toEqual({});
    expect(outcome.deltaTemperatureK).toBeGreaterThan(2);
    expect(outcome.deltaTemperatureK).toBeLessThan(8);
    expect(molesOf(container, 'water')).toBeCloseTo(waterBefore + 0.02, 2);
    expect(molesOf(container, 'nacl-aq')).toBeGreaterThan(0.019);
    expect(molesOf(container, 'naoh-aq') + molesOf(container, 'hcl-aq')).toBeLessThan(0.001);
  });

  it('只有水或没有液相时不发生反应', () => {
    const water = containerWith(500, pureWater(100));
    expect(settleContainerReaction(water).changed).toBe(false);
    expect(water.tempK).toBeCloseTo(WATER_MOLES_25C, 10);
    expect(water.contents).toHaveLength(1);

    const empty = containerWith(500, []);
    expect(settleContainerReaction(empty).changed).toBe(false);

    const solidOnly = containerWith(500, [{ substanceId: 'cuoh2', moles: 0.01, phase: 'solid' }]);
    expect(settleContainerReaction(solidOnly).changed).toBe(false);
  });

  it('水稀释硫酸铜溶液不触发反应，溶质摩尔数保持不变', () => {
    const container = containerWith(500, [...solution('cuso4-aq', 0.5, 20), ...pureWater(30)]);
    const before = molesOf(container, 'cuso4-aq');
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(false);
    expect(molesOf(container, 'cuso4-aq')).toBeCloseTo(before, 12);
  });

  it('氢氧化铜沉淀遇过量盐酸重新溶解，溶液颜色回归', () => {
    const container = containerWith(500, [
      ...pureWater(30),
      ...solution('cuso4-aq', 0.5, 20),
      ...solution('naoh-aq', 1, 20),
    ]);
    settleContainerReaction(container);
    expect(molesOf(container, 'cuoh2')).toBeGreaterThan(0.009);

    // 再加入 1 mol/L 盐酸 30 mL（0.03 mol，过量于 2×0.01 mol）
    container.contents.push(...solution('hcl-aq', 1, 30));
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions.map((record) => record.equation)).toContain('Cu(OH)2 + 2HCl → 2H2O + CuCl2');
    expect(molesOf(container, 'cuoh2')).toBeLessThan(0.0005);
    expect(molesOf(container, 'cucl2-aq')).toBeGreaterThan(0.009);
    expect(Object.values(outcome.solidProducedMoles).reduce((sum, value) => sum + value, 0)).toBeLessThan(1e-5);
    expect(describeSolids(container)).toBe('');
  });

  it('硝酸银与盐酸生成氯化银白色沉淀', () => {
    const container = containerWith(500, [...solution('agno3-aq', 0.5, 20), ...solution('hcl-aq', 1, 15)]);
    const outcome = settleContainerReaction(container);
    expect(outcome.changed).toBe(true);
    expect(outcome.reactions[0]?.equation).toBe('AgNO3 + HCl → HNO3 + AgCl');
    expect(molesOf(container, 'agcl')).toBeGreaterThan(0.009);
    expect(entryOf(container, 'agcl')?.phase).toBe('solid');
    expect(describeSolids(container)).toContain('氯化银');
  });
});

describe('倾倒命令接入反应引擎', () => {
  it('倾倒混合触发反应并作为同一步撤销 / 重做，快照完整', () => {
    const scene = new Scene();
    const cu = scene.addItem({
      defId: 'reagent-cuso4',
      x: 0,
      y: 0,
      state: {
        kind: 'container',
        container: containerWith(100, reagentContents({ substanceId: 'cuso4-aq', amountMl: 80, concentrationMolPerL: 0.5 })),
      },
    });
    const beaker = scene.addItem({
      defId: 'beaker',
      x: 10,
      y: 0,
      state: {
        kind: 'container',
        container: containerWith(500, [
          ...pureWater(30),
          ...solution('naoh-aq', 1, 30),
        ]),
      },
    });
    const targetBefore = JSON.parse(JSON.stringify(beaker.state));
    const sourceBefore = JSON.parse(JSON.stringify(cu.state));

    const command = new PourCommand(scene, cu.id, beaker.id, 20);
    expect(command.movedMl).toBeCloseTo(20, 6);
    expect(command.reaction.changed).toBe(true);
    expect(command.reaction.solidProducedMoles.cuoh2).toBeGreaterThan(0.005);

    command.execute();
    const reacted = beaker.state.kind === 'container' ? beaker.state.container : null;
    expect(reacted).not.toBeNull();
    expect(reacted ? molesOf(reacted, 'cuoh2') : 0).toBeGreaterThan(0.005);
    expect(reacted?.tempK ?? 0).toBeGreaterThan(WATER_MOLES_25C);
    // 试瓶是无限取用的源：倒出 20 mL 后瓶内仍保持 80 mL 原溶液；沉淀只在目标烧杯里生成
    const source = cu.state.kind === 'container' ? cu.state.container : null;
    expect(source ? molesOf(source, 'cuoh2') : 1).toBe(0);
    expect(source ? molesOf(source, 'cuso4-aq') : 0).toBeCloseTo(0.04, 6);
    expect(source ? liquidVolumeMl(source) : 0).toBeCloseTo(80, 6);
    // 析出沉淀后液相体积略减（溶质离开溶液），整体仍接近 80 mL
    expect(reacted ? liquidVolumeMl(reacted) : 0).toBeGreaterThan(75);
    expect(reacted ? liquidVolumeMl(reacted) : 0).toBeLessThan(82);

    command.undo();
    expect(JSON.parse(JSON.stringify(beaker.state))).toEqual(targetBefore);
    expect(JSON.parse(JSON.stringify(cu.state))).toEqual(sourceBefore);

    command.execute();
    const redone = beaker.state.kind === 'container' ? beaker.state.container : null;
    expect(redone ? molesOf(redone, 'cuoh2') : 0).toBeCloseTo(command.reaction.solidProducedMoles.cuoh2 ?? 0, 10);

    // 可反复取用：再倒 20 mL 仍可触发，瓶内液体依旧不减少
    const again = new PourCommand(scene, cu.id, beaker.id, 20);
    expect(again.movedMl).toBeCloseTo(20, 6);
    again.execute();
    const sourceAgain = cu.state.kind === 'container' ? cu.state.container : null;
    expect(sourceAgain ? liquidVolumeMl(sourceAgain) : 0).toBeCloseTo(80, 6);
    expect(sourceAgain ? molesOf(sourceAgain, 'cuso4-aq') : 0).toBeCloseTo(0.04, 6);
  });

  it('试剂瓶不能作为被倒入的目标，命令不会转移液体', () => {
    const scene = new Scene();
    const water = scene.addItem({
      defId: 'beaker',
      x: 0,
      y: 0,
      state: { kind: 'container', container: containerWith(500, pureWater(100)) },
    });
    const bottle = scene.addItem({
      defId: 'reagent-naoh',
      x: 10,
      y: 0,
      state: {
        kind: 'container',
        container: containerWith(100, reagentContents({ substanceId: 'naoh-aq', amountMl: 80, concentrationMolPerL: 1 })),
      },
    });
    const before = JSON.stringify(bottle.state);
    const command = new PourCommand(scene, water.id, bottle.id, 20);
    expect(command.movedMl).toBe(0);
    expect(command.reaction.changed).toBe(false);
    command.execute();
    expect(JSON.stringify(bottle.state)).toBe(before);
    expect(liquidVolumeMl(water.state.kind === 'container' ? water.state.container : containerWith(500, []))).toBeCloseTo(100, 6);
  });

  it('仅倾倒水不触发反应，PourCommand.reaction.changed 为 false', () => {
    const scene = new Scene();
    scene.addItem({
      defId: 'reagent-water',
      x: 0,
      y: 0,
      state: { kind: 'container', container: containerWith(100, reagentContents({ substanceId: 'water', amountMl: 80 })) },
    });
    scene.addItem({
      defId: 'beaker',
      x: 10,
      y: 0,
      state: { kind: 'container', container: containerWith(500, pureWater(20)) },
    });
    const ids = scene.listItems().map((item) => item.id);
    const command = new PourCommand(scene, ids[0] as string, ids[1] as string, 20);
    expect(command.movedMl).toBeCloseTo(20, 6);
    expect(command.reaction.changed).toBe(false);
    command.execute();
    const target = scene.getItem(ids[1] as string);
    expect(target?.state.kind === 'container' ? liquidVolumeMl(target.state.container) : 0).toBeCloseTo(40, 1);
  });
});

describe('配平与发现结果的一致性', () => {
  it('发现到的方程式都能由同一组物质重新配平并给出相同的标准自由能变', () => {
    const discovered = discoverReactions(['na2co3-aq', 'hcl-aq'])[0];
    expect(discovered).toBeDefined();
    if (!discovered) return;
    const rebuilt = balanceReactionOrNull(
      ['hcl-aq', 'na2co3-aq'],
      ['water', 'co2', 'nacl-aq'],
    );
    expect(rebuilt).not.toBeNull();
    expect(formatBalancedReaction(rebuilt!)).toBe(discovered.equation);
  });
});

describe('扩充物质库后的反应发现', () => {
  it('新增的常见酸、碱、盐与金属能被发现并给出预期产物', () => {
    expect(equationsOf(['agno3-aq', 'hbr-aq'])[0]).toBe('AgNO3 + HBr → HNO3 + AgBr');
    expect(equationsOf(['agno3-aq', 'ki-aq'])[0]).toBe('AgNO3 + KI → KNO3 + AgI');
    expect(equationsOf(['baoh2-aq', 'h2so4-aq'])[0]).toBe('Ba(OH)2 + H2SO4 → 2H2O + BaSO4');
    expect(equationsOf(['baoh2-aq', 'na2so4-aq'])[0]).toBe('Ba(OH)2 + Na2SO4 → 2NaOH + BaSO4');
    expect(equationsOf(['fes', 'hcl-aq'])[0]).toBe('FeS + 2HCl → H2S + FeCl2');
    expect(equationsOf(['zn', 'hcl-aq'])[0]).toBe('2HCl + Zn → H2 + ZnCl2');
    expect(equationsOf(['nahco3', 'hcl-aq'])[0]).toBe('HCl + NaHCO3 → H2O + CO2 + NaCl');
  });

  it('有机物只作反应物参与发现（如燃烧），不会凭空成为产物', () => {
    expect(equationsOf(['c2h5oh', 'o2'])[0]).toBe('C2H5OH + 3O2 → 3H2O + 2CO2');
    expect(equationsOf(['ch4', 'o2'])[0]).toBe('CH4 + 2O2 → 2H2O + CO2');
    const acidic = equationsOf(['ch3cooh-aq', 'na2co3-aq']);
    expect(acidic.some((eq) => eq.includes('CH4') || eq.includes('C6H6'))).toBe(false);
  });

  it('难溶硫化物不会被误判为复分解产物（未建模氧化态）', () => {
    expect(equationsOf(['cuso4-aq', 'naoh-aq'])).toEqual(['CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4']);
    expect(equationsOf(['agno3-aq', 'na2so3'])).toEqual([]);
    expect(equationsOf(['fe', 'h2so4-aq']).some((eq) => /(^|\s)FeS(\s|$)/.test(eq))).toBe(false);
    // 硫化物仍可作为反应物被酸溶解
    expect(equationsOf(['fes', 'h2so4-aq']).some((eq) => eq.includes('H2S'))).toBe(true);
  });
});
