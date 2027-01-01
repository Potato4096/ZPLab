/**
 * 教材同步实验（只读云存档）：按人教版初高中教材的章节顺序整理的同步实验，
 * 由 cloud-saves.ts 登记为 CLOUD_SAVES，按板块过滤后在存档面板的「教材同步实验」中展示。
 *
 * 场景与本地存档共用 SavedScene 格式，只保存物品摆放与静态状态（不保存求解器读数），
 * 读取后由各板块引擎重新求解；电学导线的位置与长度由接线柱世界坐标自动计算，避免手工维护端点。
 * 教材章节以人教版现行教材为准：初中物理八上、八下、九年级全一册，高中物理必修第一册、
 * 选择性必修第一册、必修第三册，初中化学九年级上册与九年级下册。
 */

import { reagentContents, type ReagentContentsSpec } from '../chem/container';
import { createContainerState, type CircuitState, type ContainerState, type ItemState } from '../core/scene';
import type { ItemDef } from '../data/items';
import { ITEM_DEFS } from '../data/items';
import { liquidMolesForVolume } from '../data/substances';
import { getTerminals, terminalWorldPosition } from '../electricity/spec';
import type { CircuitParams, TerminalId } from '../electricity/types';
import { wirePlacement } from '../electricity/wire';
import { ELECTRICITY_DEFS } from '../modules/electricity/items';
import { INCLINE_ANGLE_RAD } from '../modules/mechanics/items';
import type { CloudSave } from './cloud-saves';
import type { SavedItem, SavedScene } from './scene-snapshot';

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/** 教材里常见的两种小灯泡规格（额定电压与额定功率）。 */
const BULB_3_8V: CircuitParams = { ratedVoltageV: 3.8, ratedPowerW: 1.14 };
const BULB_6V: CircuitParams = { ratedVoltageV: 6, ratedPowerW: 3 };

interface CircuitPlacement {
  id: string;
  defId: string;
  x: number;
  y: number;
  rotation?: number;
  /** 开关闭合状态（缺省不写入，交由引擎按元件默认值处理）。 */
  closed?: boolean;
  params?: CircuitParams;
}

interface WirePlacement {
  id: string;
  /** 导线左端（from）与右端（to）所接的元件接线柱。 */
  from: readonly [itemId: string, terminal: TerminalId];
  to: readonly [itemId: string, terminal: TerminalId];
  /** 可选中间弯折点（世界坐标 cm，按 from → to 的顺序），用于绕开元件本体走线。 */
  via?: ReadonlyArray<readonly [x: number, y: number]>;
}

function terminalPoint(
  items: ReadonlyMap<string, SavedItem>,
  end: readonly [string, TerminalId],
): { x: number; y: number } {
  const item = items.get(end[0]);
  const def: ItemDef | undefined = item ? ELECTRICITY_DEFS[item.defId] : undefined;
  const terminal = def ? getTerminals(def).find((entry) => entry.id === end[1]) : undefined;
  if (!item || !def || !terminal) {
    throw new Error(`教材同步实验导线指向了不存在的接线柱：${end[0]}.${end[1]}`);
  }
  return terminalWorldPosition(
    { id: item.id, defId: item.defId, x: item.x, y: item.y, rotation: item.rotation, z: item.z, state: item.state },
    terminal,
  );
}

/** 由元件摆放与导线连接表生成电学场景：导线几何（中心、朝向、长度）按两端接线柱世界坐标计算。 */
function circuitScene(components: readonly CircuitPlacement[], wires: readonly WirePlacement[]): SavedScene {
  const items: SavedItem[] = [];
  const byId = new Map<string, SavedItem>();
  for (const component of components) {
    const circuit: CircuitState = {};
    if (component.closed !== undefined) circuit.closed = component.closed;
    if (component.params) circuit.params = { ...component.params };
    const item: SavedItem = {
      id: component.id,
      defId: component.defId,
      x: component.x,
      y: component.y,
      rotation: component.rotation ?? 0,
      z: items.length,
      state: { kind: 'circuit', circuit },
    };
    items.push(item);
    byId.set(item.id, item);
  }
  for (const wire of wires) {
    const left = terminalPoint(byId, wire.from);
    const right = terminalPoint(byId, wire.to);
    const placement = wirePlacement(left, right);
    const circuit: CircuitState = {
      left: { itemId: wire.from[0], terminal: wire.from[1] },
      right: { itemId: wire.to[0], terminal: wire.to[1] },
      lengthCm: round3(placement.lengthCm),
    };
    if (wire.via && wire.via.length > 0) {
      circuit.waypoints = wire.via.map(([x, y]) => ({ x, y }));
    }
    items.push({
      id: wire.id,
      defId: 'wire',
      x: round3(placement.x),
      y: round3(placement.y),
      rotation: round3(placement.rotation),
      z: items.length,
      state: { kind: 'circuit', circuit },
    });
  }
  return { items };
}

function containerItem(
  id: string,
  defId: string,
  x: number,
  y: number,
  container: Partial<ContainerState>,
  z: number,
): SavedItem {
  const state: ItemState = { kind: 'container', container: createContainerState(container) };
  return { id, defId, x, y, rotation: 0, z, state };
}

function plainItem(
  id: string,
  defId: string,
  x: number,
  y: number,
  rotation: number,
  z: number,
): SavedItem {
  return { id, defId, x, y, rotation, z, state: { kind: 'plain' } };
}

/**
 * 把物体放到斜面坡面上方半高处（贴合坡面）。
 * slopeXcm 为物体接触点在斜面局部坐标中的 x 偏移（负值靠近坡顶、正值靠近坡底），
 * 坡面在斜面局部坐标中为过中心的对角线 y = (高 / 宽) x。
 */
function onIncline(
  incline: { x: number; y: number },
  slopeXcm: number,
  bodyHeightCm: number,
): { x: number; y: number; rotation: number } {
  const alpha = INCLINE_ANGLE_RAD;
  const localX = slopeXcm + (bodyHeightCm / 2) * Math.sin(alpha);
  const localY = (10 / 18) * slopeXcm - (bodyHeightCm / 2) * Math.cos(alpha);
  return { x: round3(incline.x + localX), y: round3(incline.y + localY), rotation: alpha };
}

/** 人教版初中（九年级全一册）与高中（必修第三册）电学同步实验。 */
function createElectricityPresets(): readonly CloudSave[] {
  // 第十五章 第3节 串联和并联：两灯串联，开关初始断开
  const seriesCircuit = circuitScene(
    [
      { id: 'series-battery', defId: 'battery-pack', x: -38, y: -16 },
      { id: 'series-switch', defId: 'switch', x: -22, y: -16, closed: false },
      { id: 'series-l1', defId: 'bulb', x: -9, y: -16 },
      { id: 'series-l2', defId: 'bulb', x: 5, y: -16, params: BULB_3_8V },
    ],
    [
      { id: 'series-w1', from: ['series-battery', 'right'], to: ['series-switch', 'left'] },
      { id: 'series-w2', from: ['series-switch', 'right'], to: ['series-l1', 'left'] },
      { id: 'series-w3', from: ['series-l1', 'right'], to: ['series-l2', 'left'] },
      {
        id: 'series-w4',
        from: ['series-l2', 'right'],
        to: ['series-battery', 'left'],
        via: [[12, -13.5], [12, 18], [-48, 18], [-48, -16]],
      },
    ],
  );

  // 第十五章 第3节 串联和并联：两灯并列在电池组两端，开关初始断开
  const parallelCircuit = circuitScene(
    [
      { id: 'parallel-battery', defId: 'battery-pack', x: -40, y: -18 },
      { id: 'parallel-switch', defId: 'switch', x: -24, y: -18, closed: false },
      { id: 'parallel-l1', defId: 'bulb', x: 12, y: -21, params: BULB_3_8V },
      { id: 'parallel-l2', defId: 'bulb', x: 12, y: -3, params: BULB_6V },
    ],
    [
      { id: 'parallel-w1', from: ['parallel-battery', 'right'], to: ['parallel-switch', 'left'] },
      { id: 'parallel-w2', from: ['parallel-switch', 'right'], to: ['parallel-l1', 'left'] },
      { id: 'parallel-w3', from: ['parallel-switch', 'right'], to: ['parallel-l2', 'left'] },
      {
        id: 'parallel-w4',
        from: ['parallel-l1', 'right'],
        to: ['parallel-l2', 'right'],
        via: [[22, -18.5], [22, -0.5]],
      },
      {
        id: 'parallel-w5',
        from: ['parallel-l2', 'right'],
        to: ['parallel-battery', 'left'],
        via: [[22, 6], [22, 14], [-48, 14], [-48, -18]],
      },
    ],
  );

  // 第十五章 第5节 串、并联电路中电流的规律：串联，电流表先接在 L1 右侧
  // 电池组放在右端并旋转 180°（正极朝左），电流从右向左依次流过开关、电流表、L1、L2，
  // 电流表正接线柱（右端）接高电位，示数为正值。
  const seriesCurrent = circuitScene(
    [
      { id: 'sc-battery', defId: 'battery-pack', x: 38, y: -16, rotation: Math.PI },
      { id: 'sc-switch', defId: 'switch', x: 20, y: -16, closed: true },
      { id: 'sc-ammeter', defId: 'ammeter', x: 6, y: -16 },
      { id: 'sc-l1', defId: 'bulb', x: -9, y: -16 },
      { id: 'sc-l2', defId: 'bulb', x: -22, y: -16, params: BULB_3_8V },
    ],
    [
      { id: 'sc-w1', from: ['sc-battery', 'right'], to: ['sc-switch', 'right'] },
      { id: 'sc-w2', from: ['sc-switch', 'left'], to: ['sc-ammeter', 'right'] },
      { id: 'sc-w3', from: ['sc-ammeter', 'left'], to: ['sc-l1', 'right'] },
      { id: 'sc-w4', from: ['sc-l1', 'left'], to: ['sc-l2', 'right'] },
      {
        id: 'sc-w5',
        from: ['sc-l2', 'left'],
        to: ['sc-battery', 'left'],
        via: [[-28, -13.5], [-28, 20], [48, 20], [48, -16]],
      },
    ],
  );

  // 第十五章 第5节：并联，电流表先接在干路；一节干电池配两个不同规格灯泡。
  // 电池在右上角旋转 180°（正极朝左），电流从右向左经开关、干路电流表后分成两条支路。
  const parallelCurrent = circuitScene(
    [
      { id: 'pc-battery', defId: 'battery', x: 36, y: -18, rotation: Math.PI },
      { id: 'pc-switch', defId: 'switch', x: 18, y: -18, closed: true },
      { id: 'pc-ammeter', defId: 'ammeter', x: 4, y: -18 },
      { id: 'pc-l1', defId: 'bulb', x: -24, y: -21 },
      { id: 'pc-l2', defId: 'bulb', x: -24, y: -3, params: BULB_3_8V },
    ],
    [
      { id: 'pc-w1', from: ['pc-battery', 'right'], to: ['pc-switch', 'right'] },
      { id: 'pc-w2', from: ['pc-switch', 'left'], to: ['pc-ammeter', 'right'] },
      { id: 'pc-w3', from: ['pc-ammeter', 'left'], to: ['pc-l1', 'right'] },
      {
        id: 'pc-w4',
        from: ['pc-ammeter', 'left'],
        to: ['pc-l2', 'right'],
        via: [[-8, -15.35], [-8, -0.5]],
      },
      {
        id: 'pc-w5',
        from: ['pc-l1', 'left'],
        to: ['pc-l2', 'left'],
        via: [[-32, -18.5], [-32, -0.5]],
      },
      {
        id: 'pc-w6',
        from: ['pc-l2', 'left'],
        to: ['pc-battery', 'left'],
        via: [[-34, 6], [-34, 14], [44, 14], [44, -18]],
      },
    ],
  );

  // 第十六章 第2节 串、并联电路中电压的规律：两灯串联，电压表先并联在 L1 两端
  // 电池组放在右端并旋转 180°（正极朝左），电流从右向左依次流过开关、L1、L2，
  // 电压表置于 L1 正上方，两支路引线竖直平行且“+”接线柱接高电位。
  const seriesVoltage = circuitScene(
    [
      { id: 'sv-battery', defId: 'battery-pack', x: 34, y: -14, rotation: Math.PI },
      { id: 'sv-switch', defId: 'switch', x: 14, y: -14, closed: true },
      { id: 'sv-l1', defId: 'bulb', x: -6, y: -14 },
      { id: 'sv-l2', defId: 'bulb', x: -26, y: -14, params: BULB_3_8V },
      { id: 'sv-voltmeter', defId: 'voltmeter', x: -6, y: -25 },
    ],
    [
      { id: 'sv-w1', from: ['sv-battery', 'right'], to: ['sv-switch', 'right'] },
      { id: 'sv-w2', from: ['sv-switch', 'left'], to: ['sv-l1', 'right'] },
      { id: 'sv-w3', from: ['sv-l1', 'right'], to: ['sv-voltmeter', 'right'] },
      { id: 'sv-w4', from: ['sv-l1', 'left'], to: ['sv-voltmeter', 'left'] },
      { id: 'sv-w5', from: ['sv-l1', 'left'], to: ['sv-l2', 'right'] },
      {
        id: 'sv-w6',
        from: ['sv-l2', 'left'],
        to: ['sv-battery', 'left'],
        via: [[-34, -11.5], [-34, 20], [44, 20], [44, -14]],
      },
    ],
  );

  // 第十六章 第2节：两灯并联，电压表先并联在 L1 支路两端
  const parallelVoltage = circuitScene(
    [
      { id: 'pv-battery', defId: 'battery-pack', x: 40, y: -14, rotation: Math.PI },
      { id: 'pv-switch', defId: 'switch', x: 22, y: -14, closed: true },
      { id: 'pv-l1', defId: 'bulb', x: -8, y: -14, params: BULB_3_8V },
      { id: 'pv-l2', defId: 'bulb', x: -8, y: 2, params: BULB_6V },
      { id: 'pv-voltmeter', defId: 'voltmeter', x: -8, y: -25 },
    ],
    [
      { id: 'pv-w1', from: ['pv-battery', 'right'], to: ['pv-switch', 'right'] },
      { id: 'pv-w2', from: ['pv-switch', 'left'], to: ['pv-l1', 'right'] },
      {
        id: 'pv-w3',
        from: ['pv-switch', 'left'],
        to: ['pv-l2', 'right'],
        via: [[10, -13.8], [10, 4.5]],
      },
      { id: 'pv-w4', from: ['pv-l1', 'right'], to: ['pv-voltmeter', 'right'] },
      { id: 'pv-w5', from: ['pv-l1', 'left'], to: ['pv-voltmeter', 'left'] },
      {
        id: 'pv-w6',
        from: ['pv-l1', 'left'],
        to: ['pv-l2', 'left'],
        via: [[-16, -11.5], [-16, 4.5]],
      },
      {
        id: 'pv-w7',
        from: ['pv-l2', 'left'],
        to: ['pv-battery', 'left'],
        via: [[-18, 8], [-18, 18], [48, 18], [48, -14]],
      },
    ],
  );

  // 第十六章 第4节 变阻器：滑动变阻器与灯泡串联，移动滑片改变亮度
  const rheostatBulb = circuitScene(
    [
      { id: 'rb-battery', defId: 'battery-pack', x: -36, y: -18 },
      { id: 'rb-switch', defId: 'switch', x: -18, y: -18, closed: true },
      { id: 'rb-rheostat', defId: 'rheostat', x: 8, y: -18, params: { resistanceOhm: 10 } },
      { id: 'rb-bulb', defId: 'bulb', x: 26, y: -4 },
      { id: 'rb-ammeter', defId: 'ammeter', x: 4, y: -4 },
    ],
    [
      { id: 'rb-w1', from: ['rb-battery', 'right'], to: ['rb-switch', 'left'] },
      { id: 'rb-w2', from: ['rb-switch', 'right'], to: ['rb-rheostat', 'left'] },
      {
        id: 'rb-w3',
        from: ['rb-rheostat', 'right'],
        to: ['rb-bulb', 'right'],
        via: [[32, -16], [32, -1.5]],
      },
      { id: 'rb-w4', from: ['rb-bulb', 'left'], to: ['rb-ammeter', 'right'] },
      {
        id: 'rb-w5',
        from: ['rb-ammeter', 'left'],
        to: ['rb-battery', 'left'],
        via: [[-4, -1.35], [-4, 12], [-46, 12], [-46, -18]],
      },
    ],
  );

  // 第十七章 第1节、第3节与第十八章 第3节：定值电阻 / 小灯泡的伏安测量公用布局。
  // 电池组在右上角旋转 180°（正极朝左），电流从右向左经开关、滑动变阻器、待测元件，
  // 电压表在待测元件正上方，电流表在待测元件左下方，回路沿底部与右侧返回负极。
  const measurementScene = (
    idPrefix: string,
    target: { defId: 'resistor' | 'bulb'; params?: CircuitParams },
    options: { rheostatOhm: number; extras?: readonly CircuitPlacement[] },
  ): SavedScene => {
    const isBulb = target.defId === 'bulb';
    const targetX = -24;
    const targetY = -14;
    // 小灯泡接线柱在底部 ±2 cm 处，电阻接线柱在中心 ±3 cm 处，电压表与电流表随接线柱对齐
    const ammeterX = isBulb ? -28 : -29;
    const components: CircuitPlacement[] = [
      { id: `${idPrefix}-battery`, defId: 'battery-pack', x: 36, y: -14, rotation: Math.PI },
      { id: `${idPrefix}-switch`, defId: 'switch', x: 20, y: -14, closed: true },
      { id: `${idPrefix}-rheostat`, defId: 'rheostat', x: -2, y: -14, params: { resistanceOhm: options.rheostatOhm } },
      {
        id: `${idPrefix}-target`,
        defId: target.defId,
        x: targetX,
        y: targetY,
        ...(target.params ? { params: { ...target.params } } : {}),
      },
      { id: `${idPrefix}-voltmeter`, defId: 'voltmeter', x: targetX, y: -25 },
      { id: `${idPrefix}-ammeter`, defId: 'ammeter', x: ammeterX, y: 10 },
      ...(options.extras ?? []),
    ];
    const targetLeft = targetX - (isBulb ? 2 : 3);
    return circuitScene(components, [
      { id: `${idPrefix}-w1`, from: [`${idPrefix}-battery`, 'right'], to: [`${idPrefix}-switch`, 'right'] },
      { id: `${idPrefix}-w2`, from: [`${idPrefix}-switch`, 'left'], to: [`${idPrefix}-rheostat`, 'right'] },
      { id: `${idPrefix}-w3`, from: [`${idPrefix}-rheostat`, 'left'], to: [`${idPrefix}-target`, 'right'] },
      { id: `${idPrefix}-w4`, from: [`${idPrefix}-target`, 'right'], to: [`${idPrefix}-voltmeter`, 'right'] },
      { id: `${idPrefix}-w5`, from: [`${idPrefix}-target`, 'left'], to: [`${idPrefix}-voltmeter`, 'left'] },
      { id: `${idPrefix}-w6`, from: [`${idPrefix}-target`, 'left'], to: [`${idPrefix}-ammeter`, 'right'] },
      {
        id: `${idPrefix}-w7`,
        from: [`${idPrefix}-ammeter`, 'left'],
        to: [`${idPrefix}-battery`, 'left'],
        via: [[targetLeft - 9, 20], [46, 20], [46, -14]],
        // 电流表左端位于 x ≈ targetLeft - 4，先竖直向下再沿底部返回
      },
    ]);
  };

  // 第十七章 第1节：探究电流与电压的关系（5 Ω 定值电阻）
  const currentVoltage = measurementScene('cv', { defId: 'resistor', params: { resistanceOhm: 5 } }, { rheostatOhm: 10 });

  // 第十七章 第1节：探究电流与电阻的关系（先接 5 Ω，旁边备 10 Ω 与 15 Ω 供换接）
  const currentResistance = measurementScene(
    'cr',
    { defId: 'resistor', params: { resistanceOhm: 5 } },
    {
      rheostatOhm: 10,
      extras: [
        { id: 'cr-extra-10', defId: 'resistor', x: 28, y: 2, params: { resistanceOhm: 10 } },
        { id: 'cr-extra-15', defId: 'resistor', x: 40, y: 2, params: { resistanceOhm: 15 } },
      ],
    },
  );

  // 第十七章 第3节：伏安法测电阻（待测电阻约 10 Ω）
  const voltAmpere = measurementScene('va', { defId: 'resistor' }, { rheostatOhm: 10 });

  // 第十八章 第3节：测量小灯泡的电功率（2.5 V 0.75 W 小灯泡）
  const bulbPower = measurementScene('bp', { defId: 'bulb' }, { rheostatOhm: 10 });

  // 高中 必修第三册 第十二章 第3节：电池电动势和内阻的测量
  // 电池组（3 V，内阻约 1 Ω）在左上角，电压表正上方并联在电池两端，滑动变阻器从 20 Ω 起调。
  const emfInternal = circuitScene(
    [
      { id: 'emf-battery', defId: 'battery-pack', x: -36, y: -14, params: { resistanceOhm: 1 } },
      { id: 'emf-switch', defId: 'switch', x: -18, y: -14, closed: true },
      { id: 'emf-rheostat', defId: 'rheostat', x: 10, y: -14, params: { resistanceOhm: 20 } },
      { id: 'emf-voltmeter', defId: 'voltmeter', x: -36, y: -25 },
      { id: 'emf-ammeter', defId: 'ammeter', x: 24, y: 2 },
    ],
    [
      { id: 'emf-w1', from: ['emf-battery', 'right'], to: ['emf-switch', 'left'] },
      { id: 'emf-w2', from: ['emf-switch', 'right'], to: ['emf-rheostat', 'left'] },
      {
        id: 'emf-w3',
        from: ['emf-rheostat', 'right'],
        to: ['emf-ammeter', 'right'],
        via: [[32, -12], [32, 4.65]],
      },
      {
        id: 'emf-w4',
        from: ['emf-ammeter', 'left'],
        to: ['emf-battery', 'left'],
        via: [[16, 10], [16, 20], [-46, 20], [-46, -14]],
      },
      { id: 'emf-w5', from: ['emf-battery', 'right'], to: ['emf-voltmeter', 'right'] },
      { id: 'emf-w6', from: ['emf-battery', 'left'], to: ['emf-voltmeter', 'left'] },
    ],
  );

  return [
    {
      id: 'electricity-series-circuit',
      moduleId: 'electricity',
      title: '串联电路：两灯串联',
      description: '电池组、开关与两个不同规格的小灯泡依次连接成一条路径；闭合开关后两灯同时发光，取下任一灯泡另一只也会熄灭。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十五章 电流和电路',
        section: '第3节 串联和并联',
      },
      scene: seriesCircuit,
    },
    {
      id: 'electricity-parallel-circuit',
      moduleId: 'electricity',
      title: '并联电路：两灯并联',
      description: '两个小灯泡并列接在电池组两端，开关位于干路；闭合开关后两灯同时发光，各支路互不影响。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十五章 电流和电路',
        section: '第3节 串联和并联',
      },
      scene: parallelCircuit,
    },
    {
      id: 'electricity-series-current',
      moduleId: 'electricity',
      title: '探究串联电路中各处电流的关系',
      description: '闭合开关读出电流表示数，再断开开关把电流表依次拆接到 L1 与 L2 之间、L2 与电源负极之间，比较各点电流是否相等。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十五章 电流和电路',
        section: '第5节 串、并联电路中电流的规律',
      },
      scene: seriesCurrent,
    },
    {
      id: 'electricity-parallel-current',
      moduleId: 'electricity',
      title: '探究并联电路中干路电流与支路电流的关系',
      description: '闭合开关读出干路电流表示数，再断开开关把电流表改接到 L1 或 L2 支路中，比较干路电流与两条支路电流之和。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十五章 电流和电路',
        section: '第5节 串、并联电路中电流的规律',
      },
      scene: parallelCurrent,
    },
    {
      id: 'electricity-series-voltage',
      moduleId: 'electricity',
      title: '探究串联电路中电压的规律',
      description: '电压表并联在 L1 两端，闭合开关读出 U1；断开开关后再把电压表改接到 L2 两端和电源两端，比较 U1 + U2 与电源电压。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十六章 电压 电阻',
        section: '第2节 串、并联电路中电压的规律',
      },
      scene: seriesVoltage,
    },
    {
      id: 'electricity-parallel-voltage',
      moduleId: 'electricity',
      title: '探究并联电路中电压的规律',
      description: '电压表并联在 L1 支路两端，闭合开关读出电压；再把电压表改接到 L2 两端，比较并联电路各支路两端的电压。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十六章 电压 电阻',
        section: '第2节 串、并联电路中电压的规律',
      },
      scene: parallelVoltage,
    },
    {
      id: 'electricity-rheostat-bulb',
      moduleId: 'electricity',
      title: '用滑动变阻器改变小灯泡的亮度',
      description: '滑动变阻器与小灯泡串联，电流表测量电路中的电流；移动滑片改变接入阻值，观察灯泡亮度与电流表示数的变化。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十六章 电压 电阻',
        section: '第4节 变阻器',
      },
      scene: rheostatBulb,
    },
    {
      id: 'electricity-current-voltage',
      moduleId: 'electricity',
      title: '探究电流与电压的关系',
      description: '保持 5 Ω 定值电阻不变，移动滑动变阻器滑片改变电阻两端电压，记录电压表和电流表的示数，分析电流与电压的关系。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十七章 欧姆定律',
        section: '第1节 电流与电压和电阻的关系',
      },
      scene: currentVoltage,
    },
    {
      id: 'electricity-current-resistance',
      moduleId: 'electricity',
      title: '探究电流与电阻的关系',
      description: '电路中接入 5 Ω 电阻，旁边另备 10 Ω 和 15 Ω 电阻；断开开关换接不同电阻后，调节滑动变阻器使电压表示数保持 1.5 V 不变，比较电流表示数。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十七章 欧姆定律',
        section: '第1节 电流与电压和电阻的关系',
      },
      scene: currentResistance,
    },
    {
      id: 'electricity-volt-ampere-resistance',
      moduleId: 'electricity',
      title: '伏安法测电阻',
      description: '待测电阻约 10 Ω，滑动变阻器用于改变待测电阻两端的电压；闭合开关记录多组电压表和电流表示数，用 R = U / I 求出电阻并取平均值。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十七章 欧姆定律',
        section: '第3节 电阻的测量',
      },
      scene: voltAmpere,
    },
    {
      id: 'electricity-bulb-power',
      moduleId: 'electricity',
      title: '测量小灯泡的电功率',
      description: '小灯泡额定电压 2.5 V，与滑动变阻器串联；调节滑片使电压表示数分别略低于、等于和略高于 2.5 V，记录电流表示数并计算实际功率。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级全一册',
        chapter: '第十八章 电功率',
        section: '第3节 测量小灯泡的电功率',
      },
      scene: bulbPower,
    },
    {
      id: 'electricity-emf-internal-resistance',
      moduleId: 'electricity',
      title: '电池电动势和内阻的测量',
      description: '电池组（3 V，内阻约 1 Ω）、开关、滑动变阻器和电流表串联，电压表并联在电池两端；从最大阻值开始逐渐减小，记录多组 U、I 数据并作出 U–I 图像。',
      textbook: {
        edition: '人教版',
        stage: '高中',
        volume: '必修第三册',
        chapter: '第十二章 电能 能量守恒定律',
        section: '第3节 实验：电池电动势和内阻的测量',
      },
      scene: emfInternal,
    },
  ];
}

/** 人教版初中（八年级上册）与高中（必修第一册、选择性必修第一册）力学同步实验。 */
function createMechanicsPresets(): readonly CloudSave[] {
  const inclineAt = { x: 0, y: 2 };
  const cartPose = onIncline(inclineAt, -5, 4.6);
  const averageSpeed = {
    items: [
      plainItem('speed-ramp', 'incline', inclineAt.x, inclineAt.y, 0, 0),
      plainItem('speed-cart', 'cart', cartPose.x, cartPose.y, cartPose.rotation, 1),
      plainItem('speed-ruler', 'ruler', 2, 16, 0, 2),
    ],
  } satisfies SavedScene;

  // 弹簧竖直悬挂，钩码挂在弹簧下端使伸长量恰为 0.098 m（弹力 4.9 N 与重力平衡）
  const springForce = {
    items: [
      plainItem('hook-spring', 'spring', -2, -10, 0, 0),
      plainItem('hook-weight', 'hook-weight', -2, 7.8, 0, 1),
      plainItem('hook-ruler', 'ruler', 5, -1, Math.PI / 2, 2),
    ],
  } satisfies SavedScene;

  // 水平弹簧右端连接小车，弹簧伸长 8 cm 后由静止释放
  const springOscillator = {
    items: [
      plainItem('oscillator-spring', 'spring', -14, 0, 0, 0),
      plainItem('oscillator-cart', 'cart', 2, 0, 0, 1),
    ],
  } satisfies SavedScene;

  return [
    {
      id: 'mechanics-average-speed',
      moduleId: 'mechanics',
      title: '测量小车沿斜面下滑的平均速度',
      description: '小车放在斜面顶端，刻度尺放在斜面下方；按空格释放小车，结合计时与刻度尺测出的路程，计算小车下滑的平均速度。',
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '八年级上册',
        chapter: '第一章 机械运动',
        section: '第4节 速度的测量',
      },
      scene: averageSpeed,
    },
    {
      id: 'mechanics-spring-force',
      moduleId: 'mechanics',
      title: '探究弹簧弹力与形变量的关系',
      description: '钩码挂在弹簧下端静止，读出弹簧弹力 4.9 N 与伸长量 9.8 cm；把钩码拖到不同位置后按空格观察弹力随形变量的变化。',
      textbook: {
        edition: '人教版',
        stage: '高中',
        volume: '必修第一册',
        chapter: '第三章 相互作用——力',
        section: '第1节 重力与弹力',
      },
      scene: springForce,
    },
    {
      id: 'mechanics-spring-oscillator',
      moduleId: 'mechanics',
      title: '弹簧振子：简谐运动',
      description: '小车连接在水平弹簧右端，弹簧伸长 8 cm；按空格释放，观察小车在平衡位置附近往复运动以及弹力、速度与位移的变化。',
      textbook: {
        edition: '人教版',
        stage: '高中',
        volume: '选择性必修第一册',
        chapter: '第二章 机械振动',
        section: '第1节 简谐运动',
      },
      scene: springOscillator,
    },
  ];
}

/** 预装指定体积与浓度溶液的容器（容量取物品定义，容积与容量一致）。 */
function solutionItem(
  id: string,
  defId: string,
  x: number,
  y: number,
  spec: ReagentContentsSpec,
  z: number,
): SavedItem {
  const def = ITEM_DEFS[defId];
  if (!def?.capacityMl) throw new Error(`教材同步实验引用了不能盛装液体的容器：${defId}`);
  return containerItem(id, defId, x, y, {
    capacityMl: def.capacityMl,
    volumeMl: def.capacityMl,
    contents: reagentContents(spec),
  }, z);
}

/** 预置的试剂瓶：内容物规格由试剂瓶定义固定（读档时也会恢复标准装量）。 */
function reagentItem(id: string, defId: string, x: number, y: number, z: number): SavedItem {
  const def = ITEM_DEFS[defId];
  if (!def?.reagent || !def.capacityMl) throw new Error(`教材同步实验引用了不存在的试剂瓶：${defId}`);
  return containerItem(id, defId, x, y, {
    capacityMl: def.capacityMl,
    volumeMl: def.capacityMl,
    contents: reagentContents(def.reagent),
  }, z);
}

/** 人教版初中化学（九年级上册、九年级下册）同步实验：量取转移、中和反应、生成气体与沉淀的复分解反应。 */
function createInorganicPresets(): readonly CloudSave[] {
  const water40MlMoles = liquidMolesForVolume('water', 40);
  const measureTransfer: SavedScene = {
    items: [
      containerItem(
        'transfer-cylinder',
        'graduated-cylinder',
        -14,
        0,
        {
          capacityMl: 100,
          volumeMl: 100,
          contents: [{ substanceId: 'water', moles: water40MlMoles, phase: 'liquid' }],
        },
        0,
      ),
      containerItem('transfer-beaker', 'beaker', 4, 2, { capacityMl: 500, volumeMl: 500, contents: [] }, 1),
    ],
  };

  // 中和反应：烧杯盛 40 mL 1.0 mol/L 稀盐酸，另备 1.0 mol/L 氢氧化钠溶液
  const neutralization: SavedScene = {
    items: [
      reagentItem('neutral-naoh', 'reagent-naoh', -13, 2, 0),
      solutionItem(
        'neutral-beaker',
        'beaker',
        -2,
        2,
        { substanceId: 'hcl-aq', amountMl: 40, concentrationMolPerL: 1 },
        1,
      ),
    ],
  };

  // 碳酸钠与稀盐酸：锥形瓶盛 30 mL 0.5 mol/L 碳酸钠溶液，另备 1.0 mol/L 稀盐酸
  const carbonateAcid: SavedScene = {
    items: [
      reagentItem('carbonate-hcl', 'reagent-hcl', -13, 2, 0),
      solutionItem(
        'carbonate-flask',
        'flask',
        -2,
        2,
        { substanceId: 'na2co3-aq', amountMl: 30, concentrationMolPerL: 0.5 },
        1,
      ),
    ],
  };

  // 硫酸铜与氢氧化钠：烧杯盛 20 mL 0.5 mol/L 蓝色硫酸铜溶液，另备 1.0 mol/L 氢氧化钠溶液
  const copperHydroxide: SavedScene = {
    items: [
      reagentItem('copper-naoh', 'reagent-naoh', -13, 2, 0),
      solutionItem(
        'copper-beaker',
        'beaker',
        -2,
        2,
        { substanceId: 'cuso4-aq', amountMl: 20, concentrationMolPerL: 0.5 },
        1,
      ),
    ],
  };

  // 稀硫酸与氯化钡：烧杯盛 30 mL 0.5 mol/L 稀硫酸，另备 0.5 mol/L 氯化钡溶液
  const bariumSulfate: SavedScene = {
    items: [
      reagentItem('barium-bacl2', 'reagent-bacl2', -13, 2, 0),
      solutionItem(
        'barium-beaker',
        'beaker',
        -2,
        2,
        { substanceId: 'h2so4-aq', amountMl: 30, concentrationMolPerL: 0.5 },
        1,
      ),
    ],
  };

  return [
    {
      id: 'inorganic-measure-transfer',
      moduleId: 'inorganic',
      title: '量取并转移 40 mL 水',
      description: '量筒中盛有 40 mL 水，把量筒拖到烧杯上方倾倒，练习量筒读数与液体转移操作。',
      guide: [
        '观察量筒内的水：液面凹液面最低处与 40 mL 刻度平齐。',
        '把量筒拖到烧杯上方靠近，松手后它会吸附到烧杯右侧。',
        '向右上方拖动量筒右侧的水滴图标，把水倒入烧杯，比较倒入前后的体积。',
      ],
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级上册',
        chapter: '第一单元 走进化学世界',
        section: '课题3 走进化学实验室',
      },
      scene: measureTransfer,
    },
    {
      id: 'inorganic-neutralization',
      moduleId: 'inorganic',
      title: '氢氧化钠溶液与稀盐酸的中和反应',
      description:
        '烧杯中盛有 40 mL 1.0 mol/L 稀盐酸，把氢氧化钠溶液倒入烧杯，观察中和反应；左侧「教学面板」会显示生成的氯化钠与反应放热带来的温度升高。',
      guide: [
        '观察烧杯中盛有 40 mL 1.0 mol/L 稀盐酸。',
        '把氢氧化钠溶液试剂瓶拖到烧杯上松手吸附，再向右上方拖动水滴图标倒入烧杯。',
        '选中烧杯，在左侧「教学面板」查看中和反应的方程式、反应进度与温度升高。',
      ],
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级下册',
        chapter: '第十单元 酸和碱',
        section: '课题2 酸和碱的中和反应',
      },
      scene: neutralization,
    },
    {
      id: 'inorganic-carbonate-acid',
      moduleId: 'inorganic',
      title: '碳酸钠溶液与稀盐酸反应',
      description:
        '锥形瓶中盛有 30 mL 0.5 mol/L 碳酸钠溶液，把稀盐酸倒入锥形瓶，观察气泡（二氧化碳）产生，教学面板记录逸出的气体与反应方程式。',
      guide: [
        '观察锥形瓶中盛有 30 mL 0.5 mol/L 碳酸钠溶液。',
        '把稀盐酸试剂瓶拖到锥形瓶上松手吸附，再向右上方拖动水滴图标倒入。',
        '观察气泡产生；选中锥形瓶，在教学面板查看逸出的二氧化碳与方程式。',
      ],
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级下册',
        chapter: '第十一单元 盐 化肥',
        section: '课题1 生活中常见的盐',
      },
      scene: carbonateAcid,
    },
    {
      id: 'inorganic-copper-hydroxide',
      moduleId: 'inorganic',
      title: '硫酸铜溶液与氢氧化钠溶液反应',
      description:
        '烧杯中盛有 20 mL 0.5 mol/L 蓝色硫酸铜溶液，倒入氢氧化钠溶液，生成蓝色氢氧化铜沉淀，溶液蓝色变浅。',
      guide: [
        '观察烧杯中盛有 20 mL 0.5 mol/L 蓝色硫酸铜溶液。',
        '把氢氧化钠溶液试剂瓶拖到烧杯上松手吸附，再向右上方拖动水滴图标倒入。',
        '观察蓝色氢氧化铜沉淀生成；选中烧杯，在教学面板查看沉淀质量与放热。',
      ],
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级下册',
        chapter: '第十一单元 盐 化肥',
        section: '课题1 生活中常见的盐',
      },
      scene: copperHydroxide,
    },
    {
      id: 'inorganic-barium-sulfate',
      moduleId: 'inorganic',
      title: '稀硫酸与氯化钡溶液反应',
      description:
        '烧杯中盛有 30 mL 0.5 mol/L 稀硫酸，倒入氯化钡溶液，生成白色硫酸钡沉淀，可用来检验硫酸根离子。',
      guide: [
        '观察烧杯中盛有 30 mL 0.5 mol/L 稀硫酸。',
        '把氯化钡溶液试剂瓶拖到烧杯上松手吸附，再向右上方拖动水滴图标倒入。',
        '观察白色硫酸钡沉淀生成；选中烧杯，在教学面板查看方程式与组成。',
      ],
      textbook: {
        edition: '人教版',
        stage: '初中',
        volume: '九年级下册',
        chapter: '第十一单元 盐 化肥',
        section: '课题1 生活中常见的盐',
      },
      scene: bariumSulfate,
    },
  ];
}

/** 全部教材同步实验（按板块分组：电学、力学、无机化学；板块内按教材章节顺序排列）。 */
export const COURSE_PRESETS: readonly CloudSave[] = [
  ...createElectricityPresets(),
  ...createMechanicsPresets(),
  ...createInorganicPresets(),
];
