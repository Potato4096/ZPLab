/** 物品定义目录。物品的外观尺寸以厘米为单位，与真实实验器皿大致一致。 */

export type ItemShape = 'beaker' | 'flask' | 'test-tube' | 'alcohol-lamp' | 'glass-rod';
export type ItemCategory = 'glassware' | 'heating' | 'tool';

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
export const PALETTE_ORDER: readonly string[] = ['beaker', 'flask', 'test-tube', 'alcohol-lamp', 'glass-rod'];

export function getItemDef(defId: string): ItemDef | undefined {
  return ITEM_DEFS[defId];
}
