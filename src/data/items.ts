/** 物品定义目录。物品的外观尺寸以厘米为单位，与真实实验器皿大致一致。 */

import type { CircuitSpec } from '../electricity/types';

export type GlassShape =
  | 'beaker'
  | 'flask'
  | 'graduated-cylinder'
  | 'round-flask'
  | 'test-tube'
  | 'gas-jar'
  | 'wide-mouth-bottle'
  | 'evaporating-dish'
  | 'alcohol-lamp'
  | 'glass-rod';

/** 物品造型名：器皿使用内置玻璃/瓷质造型，其他学科模块可放入同名 SVG 扩展。 */
export type ItemShape = GlassShape | (string & {});
export type ItemCategory =
  | 'glassware'
  | 'porcelain'
  | 'heating'
  | 'tool'
  | 'mechanics'
  | 'measure'
  | 'circuit';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  categoryLabel: string;
  description: string;
  shape: ItemShape;
  /** 物品包围盒宽度（cm）。 */
  widthCm: number;
  /** 物品包围盒高度（cm）。 */
  heightCm: number;
  /** 可盛装物品的容量（mL）。 */
  capacityMl?: number;
  /** 道具栏与属性栏展示的补充规格，如“质量 1 kg”。 */
  meta?: string;
  /** 力学：质量（kg）。 */
  massKg?: number;
  /** 力学：弹簧劲度系数（N/m）。 */
  stiffnessNPerM?: number;
  /** 力学：弹簧原长（m）。 */
  naturalLengthM?: number;
  /** 电学：元件类型、额定参数与接线柱布局；缺省表示非电路元件。 */
  circuit?: CircuitSpec;
}

export const ITEM_DEFS: Readonly<Record<string, ItemDef>> = {
  beaker: {
    id: 'beaker',
    name: '烧杯',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '500 mL 低型烧杯，带刻度与倾倒口，适合配制溶液、加热与观察反应。',
    shape: 'beaker',
    widthCm: 8.4,
    heightCm: 10.6,
    capacityMl: 500,
  },
  flask: {
    id: 'flask',
    name: '锥形瓶',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '250 mL 锥形瓶，瓶口较窄，便于振荡混合与观察气泡。',
    shape: 'flask',
    widthCm: 9.2,
    heightCm: 12,
    capacityMl: 250,
  },
  'test-tube': {
    id: 'test-tube',
    name: '试管',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '30 mL 玻璃试管，适合少量试剂反应，可直接用试管夹夹持加热。',
    shape: 'test-tube',
    widthCm: 2.4,
    heightCm: 13,
    capacityMl: 30,
  },
  'graduated-cylinder': {
    id: 'graduated-cylinder',
    name: '量筒',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '100 mL 量筒，细长筒身带精细刻度，用于量取一定体积的液体。',
    shape: 'graduated-cylinder',
    widthCm: 4.8,
    heightCm: 15.2,
    capacityMl: 100,
  },
  'round-flask': {
    id: 'round-flask',
    name: '圆底烧瓶',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '250 mL 圆底烧瓶，球形瓶身受热均匀，适合加热与煮沸液体。',
    shape: 'round-flask',
    widthCm: 10.4,
    heightCm: 14.4,
    capacityMl: 250,
  },
  'gas-jar': {
    id: 'gas-jar',
    name: '集气瓶',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '250 mL 集气瓶，瓶口宽大、瓶壁较厚，用于收集与储存气体。',
    shape: 'gas-jar',
    widthCm: 8.4,
    heightCm: 11.6,
    capacityMl: 250,
  },
  'wide-mouth-bottle': {
    id: 'wide-mouth-bottle',
    name: '广口瓶',
    category: 'glassware',
    categoryLabel: '玻璃器皿',
    description: '250 mL 广口瓶，瓶颈短而瓶口宽，便于取放固体试剂。',
    shape: 'wide-mouth-bottle',
    widthCm: 8.2,
    heightCm: 11.8,
    capacityMl: 250,
  },
  'evaporating-dish': {
    id: 'evaporating-dish',
    name: '蒸发皿',
    category: 'porcelain',
    categoryLabel: '瓷质器皿',
    description: '60 mL 瓷质蒸发皿，浅碗形，用于蒸发浓缩溶液或灼烧固体。',
    shape: 'evaporating-dish',
    widthCm: 10,
    heightCm: 4.6,
    capacityMl: 60,
  },
  'alcohol-lamp': {
    id: 'alcohol-lamp',
    name: '酒精灯',
    category: 'heating',
    categoryLabel: '加热工具',
    description: '装有约 150 mL 乙醇的玻璃酒精灯，用于给容器加热。',
    shape: 'alcohol-lamp',
    widthCm: 7.2,
    heightCm: 10.4,
  },
  'glass-rod': {
    id: 'glass-rod',
    name: '玻璃棒',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '搅拌、引流用玻璃棒，可拖动到需要的位置。',
    shape: 'glass-rod',
    widthCm: 1.4,
    heightCm: 18,
  },
};

/** 实验道具栏的展示顺序。 */
export const PALETTE_ORDER: readonly string[] = [
  'beaker',
  'flask',
  'graduated-cylinder',
  'round-flask',
  'test-tube',
  'gas-jar',
  'wide-mouth-bottle',
  'evaporating-dish',
  'alcohol-lamp',
  'glass-rod',
];

export function getItemDef(defId: string): ItemDef | undefined {
  return ITEM_DEFS[defId];
}
