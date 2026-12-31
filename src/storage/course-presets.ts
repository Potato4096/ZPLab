/**
 * 课程预设云存档：按初中 / 高中常见实验整理的只读示例实验，由 cloud-saves.ts 登记为 CLOUD_SAVES。
 * 场景与本地存档共用 SavedScene 格式，只保存物品摆放与静态状态（不保存求解器读数），
 * 读取后由各板块引擎重新求解；电学导线的位置与长度由接线柱世界坐标自动计算，避免手工维护端点。
 */

import { createContainerState, type CircuitState, type ContainerState, type ItemState } from '../core/scene';
import type { ItemDef } from '../data/items';
import { liquidMolesForVolume } from '../data/substances';
import { getTerminals, terminalWorldPosition } from '../electricity/spec';
import type { CircuitParams, TerminalId } from '../electricity/types';
import { wirePlacement } from '../electricity/wire';
import { ELECTRICITY_DEFS } from '../modules/electricity/items';
import { INCLINE_ANGLE_RAD } from '../modules/mechanics/items';
import type { CloudSave } from './cloud-saves';
import type { SavedItem, SavedScene } from './scene-snapshot';

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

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
    throw new Error(`课程预设导线指向了不存在的接线柱：${end[0]}.${end[1]}`);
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

function plainItem(id: string, defId: string, x: number, y: number, rotation: number, z: number): SavedItem {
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

/** 电学预设：串联伏安法、并联电流分配、滑动变阻器改变电流。 */
function createElectricityPresets(): readonly CloudSave[] {
  // 顶边自左向右为小灯泡、开关与干电池；电池旋转 180° 使其正极朝左，
  // 小灯泡右端因此成为高电位，电压表可放在灯泡正上方，两支路引线笔直平行而不交叉。
  const series = circuitScene(
    [
      { id: 'series-bulb', defId: 'bulb', x: -16, y: -15 },
      { id: 'series-switch', defId: 'switch', x: 4, y: -15, closed: false },
      { id: 'series-battery', defId: 'battery', x: 26, y: -15, rotation: Math.PI },
      { id: 'series-voltmeter', defId: 'voltmeter', x: -16, y: -26 },
      { id: 'series-ammeter', defId: 'ammeter', x: -20, y: 12 },
    ],
    [
      // 电池正极（旋转后位于左端）→ 开关右端 → 灯泡右端（高电位）
      { id: 'series-w1', from: ['series-battery', 'right'], to: ['series-switch', 'right'] },
      { id: 'series-w2', from: ['series-switch', 'left'], to: ['series-bulb', 'right'] },
      // 电压表与灯泡并联：右端“+”（高电位）接灯泡右端，左端“−”接灯泡左端（低电位）
      { id: 'series-w3', from: ['series-bulb', 'right'], to: ['series-voltmeter', 'right'] },
      { id: 'series-w4', from: ['series-bulb', 'left'], to: ['series-voltmeter', 'left'] },
      // 灯泡左端（低电位）→ 电流表右端（正极）→ 电流表左端，沿下方与右侧回到电池负极
      { id: 'series-w5', from: ['series-bulb', 'left'], to: ['series-ammeter', 'right'] },
      {
        id: 'series-w6',
        from: ['series-ammeter', 'left'],
        to: ['series-battery', 'left'],
        via: [[-22, 22], [34, 22], [34, -15]],
      },
    ],
  );

  const parallel = circuitScene(
    [
      { id: 'parallel-battery', defId: 'battery-pack', x: -30, y: -18 },
      { id: 'parallel-switch', defId: 'switch', x: -8, y: -18, closed: true },
      { id: 'parallel-r1', defId: 'resistor', x: 18, y: -16 },
      { id: 'parallel-r2', defId: 'resistor', x: 18, y: 6, params: { resistanceOhm: 20 } },
    ],
    [
      { id: 'parallel-w1', from: ['parallel-battery', 'right'], to: ['parallel-switch', 'left'] },
      { id: 'parallel-w2', from: ['parallel-switch', 'right'], to: ['parallel-r1', 'left'] },
      { id: 'parallel-w3', from: ['parallel-switch', 'right'], to: ['parallel-r2', 'left'] },
      { id: 'parallel-w4', from: ['parallel-r1', 'right'], to: ['parallel-r2', 'right'], via: [[24, -16], [24, 6]] },
      {
        id: 'parallel-w5',
        from: ['parallel-r2', 'right'],
        to: ['parallel-battery', 'left'],
        via: [[24, 10], [24, 22], [-42, 22], [-42, -18]],
      },
    ],
  );

  const rheostat = circuitScene(
    [
      { id: 'rheostat-battery', defId: 'battery-pack', x: -24, y: -16 },
      { id: 'rheostat-switch', defId: 'switch', x: -4, y: -16, closed: true },
      { id: 'rheostat-rheostat', defId: 'rheostat', x: 22, y: -16, params: { resistanceOhm: 10 } },
      { id: 'rheostat-ammeter', defId: 'ammeter', x: -4, y: 16 },
      { id: 'rheostat-resistor', defId: 'resistor', x: 22, y: 16 },
    ],
    [
      { id: 'rheostat-w1', from: ['rheostat-battery', 'right'], to: ['rheostat-switch', 'left'] },
      { id: 'rheostat-w2', from: ['rheostat-switch', 'right'], to: ['rheostat-rheostat', 'left'] },
      { id: 'rheostat-w3', from: ['rheostat-rheostat', 'right'], to: ['rheostat-resistor', 'right'], via: [[25, -2]] },
      { id: 'rheostat-w4', from: ['rheostat-resistor', 'left'], to: ['rheostat-ammeter', 'right'] },
      {
        id: 'rheostat-w5',
        from: ['rheostat-ammeter', 'left'],
        to: ['rheostat-battery', 'left'],
        via: [[-38, 8], [-38, -16]],
      },
    ],
  );

  return [
    {
      id: 'electricity-series-bulb',
      moduleId: 'electricity',
      title: '伏安法测小灯泡电阻',
      description: '干电池、开关、小灯泡与电流表串联，电压表并联在灯泡两端；点击开关闭合并观察两表读数。',
      scene: series,
    },
    {
      id: 'electricity-parallel-resistors',
      moduleId: 'electricity',
      title: '并联电路：电阻之比与电流分配',
      description: '3 V 电池组给 10 Ω 与 20 Ω 两个并联电阻供电，闭合开关后分别选中两只电阻比较支路电流与电压。',
      scene: parallel,
    },
    {
      id: 'electricity-rheostat-current',
      moduleId: 'electricity',
      title: '滑动变阻器改变电路电流',
      description: '滑动变阻器与 10 Ω 定值电阻串联，电流表测量干路电流；拖动变阻器滑片观察接入阻值对电流的影响。',
      scene: rheostat,
    },
  ];
}

/** 力学预设：斜面下滑、水平弹簧振子、竖直悬挂弹簧。 */
function createMechanicsPresets(): readonly CloudSave[] {
  const inclineAt = { x: 0, y: 2 };
  const cartPose = onIncline(inclineAt, -5, 4.6);
  const incline = {
    items: [
      plainItem('incline-ramp', 'incline', inclineAt.x, inclineAt.y, 0, 0),
      plainItem('incline-cart', 'cart', cartPose.x, cartPose.y, cartPose.rotation, 1),
      plainItem('incline-ruler', 'ruler', 2, 16, 0, 2),
    ],
  } satisfies SavedScene;

  const horizontalSpring = {
    items: [
      plainItem('spring-h-spring', 'spring', -14, 0, 0, 0),
      plainItem('spring-h-cart', 'cart', 2, 0, 0, 1),
    ],
  } satisfies SavedScene;

  const verticalSpring = {
    items: [
      plainItem('spring-v-spring', 'spring', 0, -8, 0, 0),
      plainItem('spring-v-weight', 'hook-weight', 0, 6, 0, 1),
    ],
  } satisfies SavedScene;

  return [
    {
      id: 'mechanics-incline-cart',
      moduleId: 'mechanics',
      title: '斜面与小车：匀加速下滑',
      description: '小车放在斜面坡面上，按空格释放后沿坡面匀加速下滑；可在左侧属性栏调节摩擦因数、初速度与外力。',
      scene: incline,
    },
    {
      id: 'mechanics-horizontal-spring',
      moduleId: 'mechanics',
      title: '水平弹簧振子：胡克定律与能量转化',
      description: '小车连接在水平弹簧右端并从静止释放，按空格观察小车在平衡位置附近往复振动。',
      scene: horizontalSpring,
    },
    {
      id: 'mechanics-vertical-spring',
      moduleId: 'mechanics',
      title: '竖直悬挂的钩码与弹簧',
      description: '钩码挂在弹簧正下方，按空格释放后在平衡位置附近上下振动，可观察弹力与重力的变化。',
      scene: verticalSpring,
    },
  ];
}

/** 无机化学预设：量筒量取并倾倒液体。 */
function createInorganicPresets(): readonly CloudSave[] {
  const water40MlMoles = liquidMolesForVolume('water', 40);
  const scene: SavedScene = {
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

  return [
    {
      id: 'inorganic-measure-transfer',
      moduleId: 'inorganic',
      title: '量取并转移 40 mL 水',
      description: '量筒中盛有 40 mL 水，把量筒拖到烧杯上方倾倒，练习量筒读数与液体转移操作。',
      scene,
    },
  ];
}

/** 全部课程预设（按板块分组：电学、力学、无机化学）。 */
export const COURSE_PRESETS: readonly CloudSave[] = [
  ...createElectricityPresets(),
  ...createMechanicsPresets(),
  ...createInorganicPresets(),
];
