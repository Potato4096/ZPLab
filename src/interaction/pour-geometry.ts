/** 倾倒几何：器皿口部（瓶口或烧杯豁口）与倾倒控件锚点的世界坐标换算。 */

import type { Item } from '../core/scene';
import type { ItemDef } from '../data/items';

export interface PourPoint {
  x: number;
  y: number;
}

/** 烧杯左侧杯沿的豁口（局部坐标，cm），与 assets/shapes/chemistry/beaker.svg 一致。 */
const BEAKER_MOUTH_LOCAL: PourPoint = { x: -3.9, y: -4.85 };
/** 胶头滴管的尖嘴位于管身最下端中央，离底部约 0.3 cm（与 dropper.svg 的尖嘴一致）。 */
const DROPPER_TIP_INSET_CM = 0.3;

/**
 * 源容器倒出嘴的局部坐标（相对物品中心，cm）：
 * 烧杯取左侧杯沿豁口，胶头滴管取底部尖嘴，其余器皿取瓶口顶部中心。
 * 倾倒倾斜时以此为旋转轴心。
 */
export function getPourMouthLocal(def: ItemDef): PourPoint {
  if (def.shape === 'beaker') return { ...BEAKER_MOUTH_LOCAL };
  if (def.shape === 'dropper') return { x: 0, y: def.heightCm / 2 - DROPPER_TIP_INSET_CM };
  return { x: 0, y: -def.heightCm / 2 };
}

/** 目标容器接收口的局部坐标（顶部中心），用于吸附对齐与倾倒箭头/液流的落点。 */
export function getPourOpeningLocal(def: ItemDef): PourPoint {
  return { x: 0, y: -def.heightCm / 2 };
}

/** 把物品局部点按物品自身旋转换算为世界坐标（世界 y 轴向下，正角度顺时针）。 */
export function localPointToWorld(item: Pick<Item, 'x' | 'y' | 'rotation'>, local: PourPoint): PourPoint {
  const cos = Math.cos(item.rotation);
  const sin = Math.sin(item.rotation);
  return {
    x: item.x + local.x * cos - local.y * sin,
    y: item.y + local.x * sin + local.y * cos,
  };
}

/** 器皿口部的世界坐标：倾倒倾斜时的旋转轴心。 */
export function getPourMouthWorld(item: Pick<Item, 'x' | 'y' | 'rotation'>, def: ItemDef): PourPoint {
  return localPointToWorld(item, getPourMouthLocal(def));
}

/** 目标器皿接收口的世界坐标。 */
export function getPourOpeningWorld(item: Pick<Item, 'x' | 'y' | 'rotation'>, def: ItemDef): PourPoint {
  return localPointToWorld(item, getPourOpeningLocal(def));
}

/** 倾倒控件锚点（容器右侧中点）的世界坐标。 */
export function getPourBadgeAnchorWorld(item: Pick<Item, 'x' | 'y' | 'rotation'>, def: ItemDef): PourPoint {
  return localPointToWorld(item, { x: def.widthCm / 2, y: 0 });
}
