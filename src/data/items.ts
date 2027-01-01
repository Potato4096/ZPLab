/** 物品定义目录。物品的外观尺寸以厘米为单位，与真实实验器皿大致一致。 */

import type { CircuitSpec } from '../electricity/types';
import type { ReagentContentsSpec } from '../chem/container';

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
  | 'support'
  | 'circuit'
  | 'reagent';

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
  /** 化学试剂：装入容器时的初始溶液规格（溶质与浓度）。 */
  reagent?: ReagentContentsSpec;
}

const BASE_ITEM_DEFS: Readonly<Record<string, ItemDef>> = {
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
    description: '装有约 150 mL 乙醇的玻璃酒精灯，拖动火柴到灯芯上点燃后，可给放在灯焰上方的容器加热。',
    shape: 'alcohol-lamp',
    widthCm: 7.2,
    heightCm: 10.4,
  },
  match: {
    id: 'match',
    name: '火柴',
    category: 'heating',
    categoryLabel: '加热工具',
    description: '一根木梗火柴，拖到酒精灯灯芯上即可点燃酒精灯；点燃后火柴耗尽消失。',
    shape: 'match',
    widthCm: 0.8,
    heightCm: 8,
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
  dropper: {
    id: 'dropper',
    name: '胶头滴管',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '约 2 mL 胶头滴管，用于取用与滴加少量液体：把盛液容器拖到滴管上倒入液体，再把滴管拖到目标容器上滴入，观察少量试剂引起的变色、沉淀或气泡。',
    shape: 'dropper',
    widthCm: 2.4,
    heightCm: 12,
    capacityMl: 2,
  },
  funnel: {
    id: 'funnel',
    name: '漏斗',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '普通玻璃漏斗，用于过滤或向小口容器中引流液体。',
    shape: 'funnel',
    widthCm: 5.2,
    heightCm: 11,
  },
  spatula: {
    id: 'spatula',
    name: '药匙',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '取用粉末或少量固体药品的药匙。',
    shape: 'spatula',
    widthCm: 2,
    heightCm: 13,
  },
  'test-tube-clamp': {
    id: 'test-tube-clamp',
    name: '试管夹',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '木制试管夹，夹持试管后从管口向上套入进行加热，避免烫手。',
    shape: 'test-tube-clamp',
    widthCm: 1.8,
    heightCm: 14,
  },
  tweezers: {
    id: 'tweezers',
    name: '镊子',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '不锈钢镊子，用于夹取块状固体、称量纸上的药品等。',
    shape: 'tweezers',
    widthCm: 1.4,
    heightCm: 10,
  },
  'combustion-spoon': {
    id: 'combustion-spoon',
    name: '燃烧匙',
    category: 'tool',
    categoryLabel: '实验工具',
    description: '长柄燃烧匙，盛放硫、木炭等可燃物后伸入集气瓶进行燃烧实验。',
    shape: 'combustion-spoon',
    widthCm: 2,
    heightCm: 17,
  },
  'iron-stand': {
    id: 'iron-stand',
    name: '铁架台',
    category: 'support',
    categoryLabel: '支撑器材',
    description: '带铁圈与夹持臂的铁架台，用于固定与支撑烧瓶、试管等反应容器。',
    shape: 'iron-stand',
    widthCm: 13,
    heightCm: 27,
  },
  tripod: {
    id: 'tripod',
    name: '三脚架',
    category: 'support',
    categoryLabel: '支撑器材',
    description: '金属三脚架，上面垫石棉网后可对烧杯等容器加热。',
    shape: 'tripod',
    widthCm: 12,
    heightCm: 11,
  },
  'wire-gauze': {
    id: 'wire-gauze',
    name: '石棉网',
    category: 'support',
    categoryLabel: '支撑器材',
    description: '带石棉圆芯的铁丝网，架在三脚架上使容器受热均匀、不致炸裂。',
    shape: 'wire-gauze',
    widthCm: 12.5,
    heightCm: 12.5,
  },
  thermometer: {
    id: 'thermometer',
    name: '温度计',
    category: 'measure',
    categoryLabel: '测量工具',
    description: '红液玻璃温度计，量程约 -20–110 ℃，用于测量液体或环境温度。',
    shape: 'thermometer',
    widthCm: 1.1,
    heightCm: 16,
    meta: '量程 -20–110 ℃',
  },
  'ph-paper': {
    id: 'ph-paper',
    name: 'pH 试纸',
    category: 'measure',
    categoryLabel: '测量工具',
    description: '广泛 pH 试纸，蘸取待测液后与标准比色卡对照读出酸碱度。',
    shape: 'ph-paper',
    widthCm: 2.8,
    heightCm: 7,
    meta: 'pH 1–14',
  },
  balance: {
    id: 'balance',
    name: '托盘天平',
    category: 'measure',
    categoryLabel: '测量工具',
    description: '托盘天平，用于称量药品与器材的质量，使用前先调零。',
    shape: 'balance',
    widthCm: 15,
    heightCm: 12,
    meta: '称量 0–200 g',
  },
};

/** 试剂瓶规格：统一的 100 mL 试剂瓶，初始装有 80 mL 溶液。 */
interface ReagentSeed {
  id: string;
  name: string;
  substanceId: string;
  /** 水溶液浓度（mol/L）；缺省表示纯液体（水）。 */
  concentrationMolPerL?: number;
  description: string;
}

const REAGENT_AMOUNT_ML = 80;
const REAGENT_CAPACITY_ML = 100;

const REAGENT_SEEDS: readonly ReagentSeed[] = [
  {
    id: 'reagent-water',
    name: '水',
    substanceId: 'water',
    description: '蒸馏水 80 mL，用于溶解、稀释与配制溶液。',
  },
  {
    id: 'reagent-hcl',
    name: '稀盐酸',
    substanceId: 'hcl-aq',
    concentrationMolPerL: 1,
    description: '1.0 mol/L 稀盐酸 80 mL，用于中和反应、与碳酸盐反应放出二氧化碳等。',
  },
  {
    id: 'reagent-h2so4',
    name: '稀硫酸',
    substanceId: 'h2so4-aq',
    concentrationMolPerL: 1,
    description: '1.0 mol/L 稀硫酸 80 mL，用于与碱中和、与氯化钡反应生成硫酸钡沉淀等。',
  },
  {
    id: 'reagent-naoh',
    name: '氢氧化钠溶液',
    substanceId: 'naoh-aq',
    concentrationMolPerL: 1,
    description: '1.0 mol/L 氢氧化钠溶液 80 mL，强碱溶液，与酸中和、与铜盐反应生成蓝色沉淀等。',
  },
  {
    id: 'reagent-cuso4',
    name: '硫酸铜溶液',
    substanceId: 'cuso4-aq',
    concentrationMolPerL: 0.5,
    description: '0.5 mol/L 硫酸铜溶液 80 mL，蓝色溶液，与碱反应生成氢氧化铜蓝色沉淀。',
  },
  {
    id: 'reagent-na2co3',
    name: '碳酸钠溶液',
    substanceId: 'na2co3-aq',
    concentrationMolPerL: 0.5,
    description: '0.5 mol/L 碳酸钠溶液 80 mL，与酸反应放出二氧化碳，与钙盐、钡盐生成白色沉淀。',
  },
  {
    id: 'reagent-agno3',
    name: '硝酸银溶液',
    substanceId: 'agno3-aq',
    concentrationMolPerL: 0.5,
    description: '0.5 mol/L 硝酸银溶液 80 mL，与盐酸或可溶性氯化物反应生成氯化银白色沉淀。',
  },
  {
    id: 'reagent-bacl2',
    name: '氯化钡溶液',
    substanceId: 'bacl2-aq',
    concentrationMolPerL: 0.5,
    description: '0.5 mol/L 氯化钡溶液 80 mL，与硫酸反应生成硫酸钡白色沉淀，与碳酸盐生成碳酸钡沉淀。',
  },
  {
    id: 'reagent-cacl2',
    name: '氯化钙溶液',
    substanceId: 'cacl2-aq',
    concentrationMolPerL: 0.5,
    description: '0.5 mol/L 氯化钙溶液 80 mL，与碳酸盐反应生成碳酸钙白色沉淀。',
  },
];

function buildReagentDef(seed: ReagentSeed): ItemDef {
  return {
    id: seed.id,
    name: seed.name,
    category: 'reagent',
    categoryLabel: '试剂',
    description: seed.description,
    shape: 'reagent-bottle',
    widthCm: 5.2,
    heightCm: 9.6,
    capacityMl: REAGENT_CAPACITY_ML,
    meta: seed.concentrationMolPerL !== undefined ? `${seed.concentrationMolPerL} mol/L · ${REAGENT_AMOUNT_ML} mL` : `${REAGENT_AMOUNT_ML} mL`,
    reagent: {
      substanceId: seed.substanceId,
      amountMl: REAGENT_AMOUNT_ML,
      ...(seed.concentrationMolPerL !== undefined ? { concentrationMolPerL: seed.concentrationMolPerL } : {}),
    },
  };
}

/** 可装入实验台的试剂瓶定义（统一追加到 `ITEM_DEFS`）。 */
export const REAGENT_IDS: readonly string[] = REAGENT_SEEDS.map((seed) => seed.id);

/** 实验台物品定义总表：内置器皿与力学、电学物品之外，再加入化学试剂瓶。 */
export const ITEM_DEFS: Readonly<Record<string, ItemDef>> = {
  ...BASE_ITEM_DEFS,
  ...Object.fromEntries(REAGENT_SEEDS.map((seed) => [seed.id, buildReagentDef(seed)])),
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
  'match',
  'glass-rod',
  'dropper',
  'funnel',
  'spatula',
  'test-tube-clamp',
  'tweezers',
  'combustion-spoon',
  'iron-stand',
  'tripod',
  'wire-gauze',
  'thermometer',
  'ph-paper',
  'balance',
];

export function getItemDef(defId: string): ItemDef | undefined {
  return ITEM_DEFS[defId];
}
