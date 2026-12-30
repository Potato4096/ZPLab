/** 力学模块专属物品定义：斜面、小车、木块、钩码、弹簧与刻度尺。 */

import type { ItemDef } from '../../data/items';

export const MECHANICS_DEFS: Readonly<Record<string, ItemDef>> = {
  incline: {
    id: 'incline',
    name: '斜面',
    category: 'mechanics',
    categoryLabel: '力学器材',
    description: '木质斜面，坡面与水平面夹角约 29°，用于研究重力沿斜面方向的分力、摩擦与加速度。',
    shape: 'incline',
    widthCm: 18,
    heightCm: 10,
    meta: '倾角约 29°',
  },
  cart: {
    id: 'cart',
    name: '小车',
    category: 'mechanics',
    categoryLabel: '力学器材',
    description: '带双轮的实验小车，可在水平面或斜面上运动，用于研究速度、加速度与牛顿第二定律。',
    shape: 'cart',
    widthCm: 8,
    heightCm: 4.6,
    meta: '质量 1.0 kg',
    massKg: 1,
  },
  block: {
    id: 'block',
    name: '木块',
    category: 'mechanics',
    categoryLabel: '力学器材',
    description: '长方形木块，可叠放或放在斜面上，用于研究摩擦力、受力平衡与碰撞。',
    shape: 'block',
    widthCm: 4,
    heightCm: 3,
    meta: '质量 2.0 kg',
    massKg: 2,
  },
  'hook-weight': {
    id: 'hook-weight',
    name: '钩码',
    category: 'mechanics',
    categoryLabel: '力学器材',
    description: '带挂钩的金属砝码，可挂在弹簧下或叠放，用于提供已知重力。',
    shape: 'hook-weight',
    widthCm: 3,
    heightCm: 4,
    meta: '质量 0.5 kg',
    massKg: 0.5,
  },
  spring: {
    id: 'spring',
    name: '弹簧',
    category: 'mechanics',
    categoryLabel: '力学器材',
    description: '劲度系数 50 N/m 的螺旋弹簧，可拉伸或压缩，用于探究胡克定律与弹性势能。',
    shape: 'spring',
    widthCm: 8,
    heightCm: 2.4,
    meta: '劲度 50 N/m',
    stiffnessNPerM: 50,
    naturalLengthM: 0.08,
  },
  ruler: {
    id: 'ruler',
    name: '刻度尺',
    category: 'measure',
    categoryLabel: '测量工具',
    description: '20 cm 长木质刻度尺，可放在运动物体旁读取位移与长度。',
    shape: 'ruler',
    widthCm: 20,
    heightCm: 2.6,
    meta: '量程 20 cm',
  },
};

/** 力学道具栏的展示顺序。 */
export const MECHANICS_PALETTE: readonly string[] = [
  'incline',
  'cart',
  'block',
  'hook-weight',
  'spring',
  'ruler',
];

export function getMechanicsItemDef(defId: string): ItemDef | undefined {
  return MECHANICS_DEFS[defId];
}

/** 斜面几何参数：宽 18 cm、高 10 cm，与 incline.svg 的坡面一致。 */
export const INCLINE_ANGLE_RAD = Math.atan2(10, 18);
