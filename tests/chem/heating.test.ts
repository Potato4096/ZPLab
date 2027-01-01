import { parseSavedScene, restoreScene, serializeScene } from '../../src/storage/scene-snapshot';
import { Scene } from '../../src/core/scene';
import { ITEM_DEFS } from '../../src/data/items';
import {
  BENCH_AMBIENT_TEMP_K,
  BOILING_WATER_TEMP_K,
  FLAME_BOTTOM_MAX_CM,
  FLAME_BOTTOM_MIN_CM,
  FLAME_EFFECTIVE_TEMP_K,
  advanceTemperature,
  isAlcoholLampDef,
  isLitLamp,
  lampHeatsContainer,
  stirSummary,
} from '../../src/chem/heating';
import { createContainerState, type Item } from '../../src/core/scene';

function lampAt(x: number, y: number, lit = true): Item {
  return {
    id: 'lamp-1',
    defId: 'alcohol-lamp',
    x,
    y,
    rotation: 0,
    z: 0,
    state: lit ? { kind: 'plain', lit: true } : { kind: 'plain' },
  };
}

function containerAt(id: string, x: number, y: number, tempK = BENCH_AMBIENT_TEMP_K): Item {
  return {
    id,
    defId: 'beaker',
    x,
    y,
    rotation: 0,
    z: 1,
    state: { kind: 'container', container: createContainerState({ capacityMl: 500, tempK }) },
  };
}

describe('实验台加热与搅拌（T74）', () => {
  it('点燃状态判定：lit 标记只对点燃的酒精灯成立，形状判定识别酒精灯', () => {
    expect(isLitLamp(lampAt(0, 0, true))).toBe(true);
    expect(isLitLamp(lampAt(0, 0, false))).toBe(false);
    expect(isAlcoholLampDef(ITEM_DEFS['alcohol-lamp'])).toBe(true);
    expect(isAlcoholLampDef(ITEM_DEFS.beaker)).toBe(false);
  });

  it('火焰几何：容器底部落在灯芯顶端附近且水平间距足够近时才被加热', () => {
    const lamp = lampAt(0, 0);
    const lampDef = ITEM_DEFS['alcohol-lamp'];
    const beakerDef = ITEM_DEFS.beaker;
    if (!lampDef || !beakerDef) throw new Error('缺少道具定义');
    // 烧杯高 10.6：中心 y = -5.2 - 10.6 / 2 + 1 时底部距火焰顶端 1 cm，可被加热
    const heated = containerAt('beaker-1', 0, -5.2 - beakerDef.heightCm / 2 + 1);
    expect(lampHeatsContainer(lamp, lampDef, heated, beakerDef)).toBe(true);
    // 水平错开超过阈值：不加热
    const aside = containerAt('beaker-2', 12, heated.y);
    expect(lampHeatsContainer(lamp, lampDef, aside, beakerDef)).toBe(false);
    // 太高（底部高出火焰顶端 6 cm 以上）：不加热
    const high = containerAt('beaker-3', 0, -5.2 - beakerDef.heightCm / 2 + FLAME_BOTTOM_MAX_CM + 1);
    expect(lampHeatsContainer(lamp, lampDef, high, beakerDef)).toBe(false);
    // 太低（底部压进灯体）：不加热
    const low = containerAt('beaker-4', 0, -5.2 - beakerDef.heightCm / 2 + FLAME_BOTTOM_MIN_CM - 1);
    expect(lampHeatsContainer(lamp, lampDef, low, beakerDef)).toBe(false);
  });

  it('加热向火焰有效温度一阶逼近，且水溶液封顶在沸点 373.15 K', () => {
    let temp = BENCH_AMBIENT_TEMP_K;
    const perStep: number[] = [];
    for (let step = 0; step < 3600; step += 1) {
      const next = advanceTemperature(temp, true, 1 / 60);
      perStep.push(next - temp);
      temp = next;
    }
    // 初期升温快（约 3–4 K/s），最终停在沸点不再上升
    expect(perStep[0] * 60).toBeGreaterThan(2.5);
    expect(temp).toBeCloseTo(BOILING_WATER_TEMP_K, 6);
    expect(advanceTemperature(BOILING_WATER_TEMP_K, true, 10)).toBeCloseTo(BOILING_WATER_TEMP_K, 6);
    // 目标温度（火焰有效温度）远高于沸点，逼近只在沸点截断
    expect(FLAME_EFFECTIVE_TEMP_K).toBeGreaterThan(BOILING_WATER_TEMP_K);
  });

  it('熄灭或移走后向室温回落且不低于室温', () => {
    let temp = BOILING_WATER_TEMP_K;
    for (let step = 0; step < 36000; step += 1) temp = advanceTemperature(temp, false, 1 / 60);
    // 600 s 后基本回到室温，且不会低于室温
    expect(temp).toBeLessThan(299);
    expect(advanceTemperature(temp, false, 1e7)).toBeCloseTo(BENCH_AMBIENT_TEMP_K, 9);
    expect(advanceTemperature(BENCH_AMBIENT_TEMP_K, false, 10)).toBeCloseTo(BENCH_AMBIENT_TEMP_K, 9);
    // dt 为 0 或负值时温度不变
    expect(advanceTemperature(350, true, 0)).toBe(350);
    expect(advanceTemperature(350, false, -1)).toBe(350);
  });

  it('搅拌概览：识别容器内的液体与固相', () => {
    const empty = createContainerState({ capacityMl: 100 });
    expect(stirSummary(empty)).toEqual({ hasLiquid: false, hasSolids: false });
    const water = createContainerState({
      capacityMl: 100,
      contents: [{ substanceId: 'water', moles: 5, phase: 'liquid' }],
    });
    expect(stirSummary(water)).toEqual({ hasLiquid: true, hasSolids: false });
    const suspension = createContainerState({
      capacityMl: 100,
      contents: [
        { substanceId: 'water', moles: 5, phase: 'liquid' },
        { substanceId: 'cuh2o2s', moles: 0.01, phase: 'solid' },
      ],
    });
    expect(stirSummary(suspension).hasSolids).toBe(true);
  });

  it('酒精灯的点燃状态随存档保存与恢复', () => {
    const source = new Scene();
    source.addItem({ id: 'lamp-1', defId: 'alcohol-lamp', x: 0, y: 0, state: { kind: 'plain', lit: true } });
    source.addItem({ id: 'lamp-2', defId: 'alcohol-lamp', x: 10, y: 0, state: { kind: 'plain' } });
    const saved = parseSavedScene(JSON.parse(JSON.stringify(serializeScene(source))));
    expect(saved).not.toBeNull();
    const target = new Scene();
    const result = restoreScene(target, saved as NonNullable<ReturnType<typeof parseSavedScene>>, ITEM_DEFS);
    expect(result.added).toBe(2);
    expect(isLitLamp(target.getItem('lamp-1'))).toBe(true);
    expect(isLitLamp(target.getItem('lamp-2'))).toBe(false);
    // 旧存档的 plain 状态（无 lit 字段）仍可恢复
    const legacy = parseSavedScene({
      items: [{ id: 'lamp-3', defId: 'alcohol-lamp', x: 0, y: 0, rotation: 0, z: 0, state: { kind: 'plain' } }],
    });
    expect(legacy).not.toBeNull();
    const legacyScene = new Scene();
    restoreScene(legacyScene, legacy as NonNullable<typeof legacy>, ITEM_DEFS);
    expect(legacyScene.getItem('lamp-3')?.state).toEqual({ kind: 'plain' });
  });
});
