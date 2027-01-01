import { Scene, createCircuitState, createContainerState } from '../../src/core/scene';
import { liquidVolumeMl } from '../../src/chem/container';
import { ITEM_DEFS } from '../../src/data/items';
import { WIRE_WAYPOINT_STORAGE_MAX } from '../../src/electricity/wire';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';
import {
  SAVE_SCHEMA_VERSION,
  cloneSavedScene,
  parseSavedScene,
  restoreScene,
  serializeScene,
  type SavedScene,
} from '../../src/storage/scene-snapshot';

const DEFS = { ...ITEM_DEFS, ...ELECTRICITY_DEFS };

function roundTrip(saved: SavedScene): SavedScene {
  const parsed = parseSavedScene(JSON.parse(JSON.stringify(saved)));
  expect(parsed).not.toBeNull();
  return parsed as SavedScene;
}

describe('场景快照序列化与还原', () => {
  it('空场景序列化为零物品，并保留合法视野', () => {
    const scene = new Scene();
    const saved = serializeScene(scene, { centerX: 3, centerY: -4, zoom: 12 });
    expect(saved.items).toEqual([]);
    expect(saved.view).toEqual({ centerX: 3, centerY: -4, zoom: 12 });
    expect(parseSavedScene(saved)).toEqual(saved);

    // 非法视野被丢弃，不影响场景本身
    expect(serializeScene(scene, { centerX: Number.NaN, centerY: 0, zoom: 10 }).view).toBeUndefined();
    expect(serializeScene(scene, { centerX: 0, centerY: 0, zoom: 0 }).view).toBeUndefined();
  });

  it('容器与电路状态完整往返，动态读数不写入快照，导线连接保持', () => {
    const scene = new Scene();
    const beaker = scene.addItem({
      defId: 'beaker',
      x: -12,
      y: 4,
      rotation: 0.2,
      z: 2,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 500,
          volumeMl: 500,
          tempK: 305.5,
          sealed: true,
          contents: [
            { substanceId: 'water', moles: 5, phase: 'liquid' },
            { substanceId: 'salt', moles: 0.2, phase: 'solid' },
          ],
        }),
      },
    });
    const sw = scene.addItem({
      defId: 'switch',
      x: -6,
      y: -4,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({
          closed: true,
          brightness: 0.8,
          reading: 0.3,
          overRange: true,
          voltageV: 1.5,
          currentA: 0.2,
          powerW: 0.3,
        }),
      },
    });
    const battery = scene.addItem({
      defId: 'battery',
      x: 4,
      y: -4,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    const wire = scene.addItem({
      defId: 'wire',
      x: 0,
      y: 6,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({
          lengthCm: 17.5,
          left: { itemId: sw.id, terminal: 'right' },
          right: { itemId: battery.id, terminal: 'left' },
          currentA: 0.1,
          voltageV: 0,
          powerW: 0,
        }),
      },
    });

    const saved = roundTrip(serializeScene(scene, { centerX: 1, centerY: 2, zoom: 8 }));
    expect(saved.items.map((item) => item.id)).toEqual([sw.id, battery.id, wire.id, beaker.id]);

    const savedWire = saved.items.find((item) => item.id === wire.id);
    expect(savedWire?.state).toEqual({
      kind: 'circuit',
      circuit: {
        lengthCm: 17.5,
        left: { itemId: sw.id, terminal: 'right' },
        right: { itemId: battery.id, terminal: 'left' },
      },
    });
    const savedSwitch = saved.items.find((item) => item.id === sw.id);
    expect(savedSwitch?.state).toEqual({ kind: 'circuit', circuit: { closed: true } });
    const savedBeaker = saved.items.find((item) => item.id === beaker.id);
    expect(savedBeaker?.state).toEqual({
      kind: 'container',
      container: {
        capacityMl: 500,
        volumeMl: 500,
        tempK: 305.5,
        sealed: true,
        contents: [
          { substanceId: 'water', moles: 5, phase: 'liquid' },
          { substanceId: 'salt', moles: 0.2, phase: 'solid' },
        ],
      },
    });

    const restoredScene = new Scene();
    // 先放一件旧物品，确认还原前会清空场景
    restoredScene.addItem({ defId: 'glass-rod', x: 50, y: 50 });
    restoredScene.setSelection([restoredScene.listItems()[0]?.id ?? '']);
    const result = restoreScene(restoredScene, saved, DEFS);
    expect(result).toEqual({ added: 4, skipped: 0 });
    expect(restoredScene.size).toBe(4);
    expect(restoredScene.getSelectedIds()).toEqual([]);
    expect(restoredScene.getItem(battery.id)).toMatchObject({ x: 4, y: -4 });
    expect(restoredScene.getItem(beaker.id)).toMatchObject({ x: -12, y: 4, rotation: 0.2, z: 2 });
    const restoredWire = restoredScene.getItem(wire.id);
    expect(restoredWire?.state).toEqual(savedWire?.state);
    const restoredSwitch = restoredScene.getItem(sw.id);
    expect(restoredSwitch?.state).toEqual({ kind: 'circuit', circuit: { closed: true } });
  });

  it('缺少定义的物品被跳过，状态类型与定义不匹配时按定义归一', () => {
    const saved = parseSavedScene({
      items: [
        { id: 'w1', defId: 'unknown-device', x: 0, y: 0, rotation: 0, z: 0, state: { kind: 'plain' } },
        {
          id: 'c1',
          defId: 'beaker',
          x: 1,
          y: 2,
          rotation: 0,
          z: 0,
          state: { kind: 'circuit', circuit: { closed: true } },
        },
        {
          id: 's1',
          defId: 'switch',
          x: 3,
          y: 4,
          rotation: 0,
          z: 0,
          state: { kind: 'plain' },
        },
        {
          id: 'g1',
          defId: 'glass-rod',
          x: 5,
          y: 6,
          rotation: 0,
          z: 0,
          state: { kind: 'circuit', circuit: { closed: false } },
        },
      ],
    });
    expect(saved).not.toBeNull();
    if (!saved) return;
    const scene = new Scene();
    const result = restoreScene(scene, saved, DEFS);
    expect(result).toEqual({ added: 3, skipped: 1 });
    expect(scene.getItem('w1')).toBeUndefined();

    const container = scene.getItem('c1');
    expect(container?.state.kind).toBe('container');
    if (container?.state.kind === 'container') {
      expect(container.state.container.capacityMl).toBe(500);
      expect(container.state.container.contents).toEqual([]);
    }
    const sw = scene.getItem('s1');
    expect(sw?.state.kind).toBe('circuit');
    if (sw?.state.kind === 'circuit') expect(sw.state.circuit).toEqual({});
    const rod = scene.getItem('g1');
    expect(rod?.state).toEqual({ kind: 'plain' });
  });

  it('解析时过滤损坏条目、重复 id 与非法视野', () => {
    expect(parseSavedScene(null)).toBeNull();
    expect(parseSavedScene([])).toBeNull();
    expect(parseSavedScene({ items: 'no' })).toBeNull();

    const parsed = parseSavedScene({
      items: [
        null,
        { id: '', defId: 'beaker', x: 0, y: 0, state: { kind: 'plain' } },
        { id: 'a', defId: '', x: 0, y: 0, state: { kind: 'plain' } },
        { id: 'b', defId: 'beaker', x: Number.NaN, y: 0, state: { kind: 'plain' } },
        { id: 'c', defId: 'beaker', x: 0, y: 0, state: { kind: 'weird' } },
        { id: 'd', defId: 'glass-rod', x: 1, y: 2, rotation: Number.NaN, z: Number.NaN, state: { kind: 'plain' } },
        { id: 'd', defId: 'glass-rod', x: 9, y: 9, state: { kind: 'plain' } },
      ],
      view: { centerX: 0, centerY: 0, zoom: -1 },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.items).toHaveLength(1);
    expect(parsed?.items[0]).toMatchObject({ id: 'd', x: 1, y: 2, rotation: 0, z: 0 });
    expect(parsed?.view).toBeUndefined();

    // 容器条目缺少必要字段或内容物不合法时丢弃该条目
    const badContainer = parseSavedScene({
      items: [
        { id: 'x', defId: 'beaker', x: 0, y: 0, state: { kind: 'container', container: { capacityMl: -1 } } },
        {
          id: 'y',
          defId: 'beaker',
          x: 0,
          y: 0,
          state: {
            kind: 'container',
            container: {
              capacityMl: 500,
              tempK: 300,
              contents: [
                { substanceId: 'water', moles: -1, phase: 'liquid' },
                { substanceId: 'salt', moles: 0.1, phase: 'plasma' },
                { substanceId: 'salt', moles: 'x', phase: 'solid' },
              ],
            },
          },
        },
        {
          id: 'z',
          defId: 'wire',
          x: 0,
          y: 0,
          // 导线弯折点属于有效状态，读取时应保留
          state: { kind: 'circuit', circuit: { lengthCm: 9, waypoints: [{ x: 1, y: 2 }] } },
        },
      ],
    });
    expect(badContainer?.items.map((item) => item.id)).toEqual(['y', 'z']);
    const y = badContainer?.items[0];
    if (y?.state.kind === 'container') {
      expect(y.state.container.contents).toEqual([]);
      expect(y.state.container.volumeMl).toBe(500);
    }
    const z = badContainer?.items[1];
    expect(z?.state).toEqual({ kind: 'circuit', circuit: { lengthCm: 9, waypoints: [{ x: 1, y: 2 }] } });
  });

  it('元件自定义参数随存档往返，超出量程或与类型不符的参数在还原时被钳制或丢弃', () => {
    const scene = new Scene();
    const bulb = scene.addItem({
      defId: 'bulb',
      x: 0,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({ brightness: 0.5, powerW: 0.2, voltageV: 1.2, currentA: 0.17 }),
      },
    });
    if (bulb.state.kind === 'circuit') bulb.state.circuit.params = { ratedVoltageV: 3.8, ratedPowerW: 1.14 };
    const rheostat = scene.addItem({
      defId: 'rheostat',
      x: 5,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    if (rheostat.state.kind === 'circuit') rheostat.state.circuit.params = { resistanceOhm: 25 };
    const battery = scene.addItem({
      defId: 'battery',
      x: 10,
      y: 0,
      state: { kind: 'circuit', circuit: createCircuitState() },
    });
    if (battery.state.kind === 'circuit') battery.state.circuit.params = { voltageV: 4.5, resistanceOhm: 0.6 };

    // 动态读数不写入快照，自定义参数保留
    const saved = roundTrip(serializeScene(scene));
    const savedBulb = saved.items.find((item) => item.id === bulb.id);
    expect(savedBulb?.state).toEqual({
      kind: 'circuit',
      circuit: { params: { ratedVoltageV: 3.8, ratedPowerW: 1.14 } },
    });

    const restored = new Scene();
    expect(restoreScene(restored, saved, DEFS)).toEqual({ added: 3, skipped: 0 });
    const restoredBulb = restored.getItem(bulb.id);
    expect(restoredBulb?.state.kind === 'circuit' && restoredBulb.state.circuit.params).toEqual({
      ratedVoltageV: 3.8,
      ratedPowerW: 1.14,
    });
    // 超出 0–20 Ω 量程的阻值在还原时钳制到量程上限
    const restoredRheostat = restored.getItem(rheostat.id);
    expect(restoredRheostat?.state.kind === 'circuit' && restoredRheostat.state.circuit.params).toEqual({
      resistanceOhm: 20,
    });
    const restoredBattery = restored.getItem(battery.id);
    expect(restoredBattery?.state.kind === 'circuit' && restoredBattery.state.circuit.params).toEqual({
      voltageV: 4.5,
      resistanceOhm: 0.6,
    });

    // 损坏或与元件类型不符的参数被丢弃，不保留 params 字段
    const dirty = parseSavedScene({
      items: [
        {
          id: 'b',
          defId: 'battery',
          x: 0,
          y: 0,
          state: { kind: 'circuit', circuit: { params: { voltageV: -1, resistanceOhm: 'x', range: 3 } } },
        },
        { id: 'l', defId: 'led', x: 0, y: 0, state: { kind: 'circuit', circuit: { params: { voltageV: 3 } } } },
        { id: 'a', defId: 'ammeter', x: 0, y: 0, state: { kind: 'circuit', circuit: { params: { range: 3 } } } },
        { id: 'r', defId: 'rheostat', x: 0, y: 0, state: { kind: 'circuit', circuit: { params: { resistanceOhm: -8 } } } },
        { id: 'w', defId: 'resistance-box', x: 0, y: 0, state: { kind: 'circuit', circuit: { params: { resistanceOhm: 2705 } } } },
      ],
    });
    expect(dirty).not.toBeNull();
    const dirtyScene = new Scene();
    if (dirty) restoreScene(dirtyScene, dirty, DEFS);
    const b = dirtyScene.getItem('b');
    expect(b?.state.kind === 'circuit' && b.state.circuit.params).toBeUndefined();
    const l = dirtyScene.getItem('l');
    expect(l?.state.kind === 'circuit' && l.state.circuit.params).toBeUndefined();
    const a = dirtyScene.getItem('a');
    expect(a?.state.kind === 'circuit' && a.state.circuit.params).toEqual({ range: 3 });
    // 负数阻值在解析时即被丢弃，回落默认阻值
    const r = dirtyScene.getItem('r');
    expect(r?.state.kind === 'circuit' && r.state.circuit.params).toBeUndefined();
    const w = dirtyScene.getItem('w');
    expect(w?.state.kind === 'circuit' && w.state.circuit.params).toEqual({ resistanceOhm: 2705 });
  });

  it('cloneSavedScene 深拷贝状态与连接，修改副本不影响原快照', () => {
    const original: SavedScene = {
      items: [
        {
          id: 'w',
          defId: 'wire',
          x: 0,
          y: 0,
          rotation: 0,
          z: 0,
          state: {
            kind: 'circuit',
            circuit: {
              lengthCm: 10,
              left: { itemId: 'a', terminal: 'right' },
              params: { resistanceOhm: 12 },
            },
          },
        },
      ],
      view: { centerX: 1, centerY: 2, zoom: 10 },
    };
    const copy = cloneSavedScene(original);
    expect(copy).toEqual(original);
    copy.view && (copy.view.zoom = 20);
    const copyItem = copy.items[0];
    if (copyItem?.state.kind === 'circuit') {
      copyItem.state.circuit.lengthCm = 99;
      copyItem.state.circuit.left && (copyItem.state.circuit.left.terminal = 'left');
      copyItem.state.circuit.params && (copyItem.state.circuit.params.resistanceOhm = 99);
    }
    expect(original.view?.zoom).toBe(10);
    const originalItem = original.items[0];
    if (originalItem?.state.kind === 'circuit') {
      expect(originalItem.state.circuit.lengthCm).toBe(10);
      expect(originalItem.state.circuit.left?.terminal).toBe('right');
      expect(originalItem.state.circuit.params?.resistanceOhm).toBe(12);
    }
  });

  it('导线弯折点随存档往返，非法弯折点被忽略且数量受限', () => {
    const scene = new Scene();
    const wire = scene.addItem({
      defId: 'wire',
      x: 0,
      y: 0,
      state: {
        kind: 'circuit',
        circuit: createCircuitState({
          waypoints: [
            { x: 2.5, y: -4.5 },
            { x: 6, y: 3 },
          ],
        }),
      },
    });
    const saved = roundTrip(serializeScene(scene));
    expect(saved.items[0]?.state).toEqual({
      kind: 'circuit',
      circuit: { waypoints: [{ x: 2.5, y: -4.5 }, { x: 6, y: 3 }] },
    });
    const restored = new Scene();
    expect(restoreScene(restored, saved, DEFS)).toEqual({ added: 1, skipped: 0 });
    const restoredWire = restored.getItem(wire.id);
    expect(restoredWire?.state.kind === 'circuit' && restoredWire.state.circuit.waypoints).toEqual([
      { x: 2.5, y: -4.5 },
      { x: 6, y: 3 },
    ]);

    const many = Array.from({ length: WIRE_WAYPOINT_STORAGE_MAX + 20 }, (_, index) => ({ x: index, y: -index }));
    const dirty = parseSavedScene({
      items: [
        {
          id: 'a',
          defId: 'wire',
          x: 0,
          y: 0,
          state: { kind: 'circuit', circuit: { waypoints: many } },
        },
        {
          id: 'b',
          defId: 'wire',
          x: 0,
          y: 0,
          state: {
            kind: 'circuit',
            circuit: { waypoints: [{ x: 'x', y: 1 }, { x: 2, y: null }, 5, null, { x: 3, y: 4 }] },
          },
        },
        { id: 'c', defId: 'wire', x: 0, y: 0, state: { kind: 'circuit', circuit: { waypoints: [] } } },
        { id: 'd', defId: 'wire', x: 0, y: 0, state: { kind: 'circuit', circuit: { waypoints: 'bad' } } },
      ],
    });
    expect(dirty).not.toBeNull();
    const a = dirty?.items.find((item) => item.id === 'a');
    expect(a?.state.kind === 'circuit' ? a.state.circuit.waypoints : []).toHaveLength(WIRE_WAYPOINT_STORAGE_MAX);
    const b = dirty?.items.find((item) => item.id === 'b');
    expect(b?.state.kind === 'circuit' && b.state.circuit.waypoints).toEqual([{ x: 3, y: 4 }]);
    const c = dirty?.items.find((item) => item.id === 'c');
    expect(c?.state).toEqual({ kind: 'circuit', circuit: {} });
    const d = dirty?.items.find((item) => item.id === 'd');
    expect(d?.state).toEqual({ kind: 'circuit', circuit: {} });
  });

  it('旧版导线弧线偏移存档迁移为一个中间弯折点，非法曲线字段被忽略', () => {
    // 导线位于 (10, 0)、朝向 0：弦中点 (10, 0)，along 沿 +x，自然法线朝下 +y
    const migrated = parseSavedScene({
      items: [
        {
          id: 'a',
          defId: 'wire',
          x: 10,
          y: 0,
          rotation: 0,
          state: { kind: 'circuit', circuit: { lengthCm: 10, curve: { along: 2, across: -4 } } },
        },
        {
          id: 'b',
          defId: 'wire',
          x: 0,
          y: 0,
          rotation: 0,
          state: { kind: 'circuit', circuit: { curve: { along: 500, across: -300 } } },
        },
        {
          id: 'c',
          defId: 'wire',
          x: 0,
          y: 0,
          state: { kind: 'circuit', circuit: { curve: { along: 'x', across: 1 } } },
        },
        { id: 'd', defId: 'wire', x: 0, y: 0, state: { kind: 'circuit', circuit: { curve: null } } },
        {
          id: 'e',
          defId: 'wire',
          x: 0,
          y: 0,
          state: {
            kind: 'circuit',
            circuit: { waypoints: [{ x: 1, y: 1 }], curve: { along: 50, across: 50 } },
          },
        },
      ],
    });
    expect(migrated).not.toBeNull();
    const waypointsOf = (id: string): unknown => {
      const item = migrated?.items.find((entry) => entry.id === id);
      return item?.state.kind === 'circuit' ? item.state.circuit.waypoints : undefined;
    };
    const a = waypointsOf('a');
    expect(a).toHaveLength(1);
    const pointA = (a as Array<{ x: number; y: number }>)[0];
    expect(pointA?.x).toBeCloseTo(11, 8);
    expect(pointA?.y).toBeCloseTo(-2, 8);
    // 超出上限的旧偏移被钳制为 ±80，再取一半：弯折点偏移 (40, -40)
    const b = waypointsOf('b') as Array<{ x: number; y: number }>;
    expect(b[0]?.x).toBeCloseTo(40, 8);
    expect(b[0]?.y).toBeCloseTo(-40, 8);
    expect(waypointsOf('c')).toBeUndefined();
    expect(waypointsOf('d')).toBeUndefined();
    // 已有弯折点时优先使用弯折点，忽略旧曲线字段
    expect(waypointsOf('e')).toEqual([{ x: 1, y: 1 }]);
  });

  it('容器的反应历史随快照往返；损坏的历史条目被忽略', () => {
    const scene = new Scene();
    scene.addItem({
      id: 'beaker',
      defId: 'beaker',
      x: 0,
      y: 0,
      state: {
        kind: 'container',
        container: createContainerState({
          capacityMl: 500,
          volumeMl: 500,
          contents: [{ substanceId: 'water', moles: 5, phase: 'liquid' }],
          reactionHistory: [
            {
              reactants: [
                { substanceId: 'cuso4-aq', coefficient: 1 },
                { substanceId: 'naoh-aq', coefficient: 2 },
              ],
              products: [
                { substanceId: 'cuoh2', coefficient: 1 },
                { substanceId: 'na2so4-aq', coefficient: 1 },
              ],
              deltaGKJPerMol: -123.6,
              deltaHKJPerMol: -150.2,
              extentMol: 0.01,
            },
          ],
        }),
      },
    });
    const saved = roundTrip(serializeScene(scene));
    const state = saved.items[0]?.state;
    expect(state?.kind).toBe('container');
    if (state?.kind !== 'container') return;
    expect(state.container.reactionHistory).toHaveLength(1);
    expect(state.container.reactionHistory?.[0]?.extentMol).toBeCloseTo(0.01, 10);
    expect(state.container.reactionHistory?.[0]?.products[0]?.substanceId).toBe('cuoh2');

    // 非法条目：缺少产物、负系数、非数值 ΔG 与未知字段被跳过
    const raw = JSON.parse(JSON.stringify(serializeScene(scene))) as SavedScene;
    const itemState = raw.items[0]?.state as unknown as { container: Record<string, unknown> };
    const container = itemState.container;
    container.reactionHistory = [
      ...((container.reactionHistory as unknown[]) ?? []),
      { reactants: [{ substanceId: 'a', coefficient: 1 }], products: [], deltaGKJPerMol: -1, deltaHKJPerMol: -1, extentMol: 1 },
      { reactants: [{ substanceId: 'a', coefficient: -2 }], products: [{ substanceId: 'b', coefficient: 1 }], deltaGKJPerMol: -1, deltaHKJPerMol: -1, extentMol: 1 },
      { reactants: [{ substanceId: 'a', coefficient: 1 }], products: [{ substanceId: 'b', coefficient: 1 }], deltaGKJPerMol: 'x', deltaHKJPerMol: -1, extentMol: 1 },
      'broken',
    ];
    const parsed = parseSavedScene(raw);
    const parsedState = parsed?.items[0]?.state;
    expect(parsedState?.kind).toBe('container');
    if (parsedState?.kind !== 'container') return;
    expect(parsedState.container.reactionHistory).toHaveLength(1);

    // 容器历史在还原时被深拷贝，场景内修改不影响快照
    const restored = new Scene();
    restoreScene(restored, saved, DEFS);
    const restoredState = restored.getItem('beaker')?.state;
    expect(restoredState?.kind).toBe('container');
    if (restoredState?.kind !== 'container') return;
    restoredState.container.reactionHistory?.[0]?.reactants.push({ substanceId: 'x', coefficient: 1 });
    expect(state.container.reactionHistory?.[0]?.reactants).toHaveLength(2);
  });

  it('序列化产生的快照带有当前 schema 版本常量可供存储层校验', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(1);
  });

  it('还原时试剂瓶恢复为标准装量，旧存档中被倒空的试剂瓶仍可无限取用', () => {
    const saved: SavedScene = {
      items: [
        {
          id: 'bottle',
          defId: 'reagent-cuso4',
          x: 0,
          y: 0,
          rotation: 0,
          z: 0,
          state: {
            kind: 'container',
            container: {
              capacityMl: 100,
              volumeMl: 100,
              contents: [{ substanceId: 'water', moles: 1, phase: 'liquid' }],
              tempK: 298.15,
              sealed: false,
            },
          },
        },
      ],
    };
    const restored = new Scene();
    expect(restoreScene(restored, saved, DEFS)).toEqual({ added: 1, skipped: 0 });
    const state = restored.getItem('bottle')?.state;
    expect(state?.kind).toBe('container');
    if (state?.kind !== 'container') return;
    expect(liquidVolumeMl(state.container)).toBeCloseTo(80, 6);
    expect(state.container.contents.map((entry) => entry.substanceId)).toContain('cuso4-aq');
    expect(state.container.contents.map((entry) => entry.substanceId)).not.toContain('hcl-aq');
  });
});
