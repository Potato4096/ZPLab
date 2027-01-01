/**
 * 实验台加热与搅拌（T74）：把点燃的酒精灯与上方容器之间的热量传递做成显式小模型。
 *
 * 加热采用一阶逼近：dT/dt = k·(T_target − T)，点燃时目标为火焰有效温度并对水溶液
 * 封顶在沸点 373.15 K（常压沸水不再升温），熄灭或移走后向室温 298.15 K 回落。
 * 该模型只描述实验台上的宏观温度变化，不做沸腾汽化与传热分布；反应放 / 吸热仍由
 * `reaction.ts` 的结算模型给出，两者叠加在容器 `tempK` 上。
 *
 * 纯计算、无 DOM 依赖；几何判定给出「火焰能否加热容器」的判定，供实验台逐帧调用。
 */

import type { ContainerState, Item } from '../core/scene';
import type { ItemDef } from '../data/items';
import { liquidEntries, solidEntries } from './container';

/** 实验台环境温度（K）。 */
export const BENCH_AMBIENT_TEMP_K = 298.15;
/** 常压沸水温度（K）：加热的水溶液到沸点后温度不再上升。 */
export const BOILING_WATER_TEMP_K = 373.15;
/** 酒精灯火焰的有效加热温度（K）：一阶逼近的目标值，越大初期升温越快。 */
export const FLAME_EFFECTIVE_TEMP_K = 873.15;
/** 加热速率常数（1/s）：初始升温约 (873 − 298) × 0.006 ≈ 3.5 K/s，约 40 s 烧至沸腾。 */
export const HEAT_RATE_PER_S = 0.006;
/** 自然冷却速率常数（1/s）：从 100 ℃ 降到约 40 ℃ 需 1–2 分钟。 */
export const COOL_RATE_PER_S = 0.015;
/** 火焰中心到容器底部允许的最大水平间距（cm）：超出则不加热。 */
export const FLAME_MAX_HORIZONTAL_GAP_CM = 2.2;
/** 容器底部相对火焰顶端允许的高度范围（cm）：太低（火焰内）或太高（够不着）都不加热。 */
export const FLAME_BOTTOM_MIN_CM = -1.6;
export const FLAME_BOTTOM_MAX_CM = 6;

/** 物品是否为点燃状态的酒精灯（plain 状态的 lit 标记）。 */
export function isLitLamp(item: Item | undefined): boolean {
  return item?.state.kind === 'plain' && item.state.lit === true;
}

/** 是否为酒精灯道具。 */
export function isAlcoholLampDef(def: ItemDef | undefined): boolean {
  return def?.shape === 'alcohol-lamp';
}

/**
 * 火焰能否加热容器：火焰顶端在灯芯上方（灯定义高的上沿），容器底部
 * （物品包围盒下沿）落在火焰顶端附近 [−1.6, +6] cm 内且水平间距不超过 2.2 cm。
 */
export function lampHeatsContainer(
  lamp: Item,
  lampDef: ItemDef,
  container: Item,
  containerDef: ItemDef,
): boolean {
  const flameTopY = lamp.y - lampDef.heightCm / 2;
  const containerBottomY = container.y + containerDef.heightCm / 2;
  const bottomOffset = containerBottomY - flameTopY;
  if (bottomOffset < FLAME_BOTTOM_MIN_CM || bottomOffset > FLAME_BOTTOM_MAX_CM) return false;
  const horizontalGap =
    Math.abs(container.x - lamp.x) - (lampDef.widthCm + containerDef.widthCm) / 2;
  return horizontalGap < FLAME_MAX_HORIZONTAL_GAP_CM;
}

/**
 * 推进一个容器的温度一小步 dt（秒）：加热时向火焰有效温度逼近并封顶在沸点，
 * 未加热时向室温回落；返回新温度（K）。
 */
export function advanceTemperature(tempK: number, heated: boolean, dt: number): number {
  const stepSeconds = Math.max(dt, 0);
  const target = heated ? FLAME_EFFECTIVE_TEMP_K : BENCH_AMBIENT_TEMP_K;
  const rate = heated ? HEAT_RATE_PER_S : COOL_RATE_PER_S;
  let next = tempK + (target - tempK) * (1 - Math.exp(-rate * stepSeconds));
  if (heated) next = Math.min(next, BOILING_WATER_TEMP_K);
  else next = Math.max(next, BENCH_AMBIENT_TEMP_K);
  return next;
}

/** 搅拌提示的分类：容器内的液体与固相决定了提示文案。 */
export interface StirSummary {
  hasLiquid: boolean;
  hasSolids: boolean;
}

/** 概览容器内的液体与固相，用于给出搅拌提示。 */
export function stirSummary(container: ContainerState): StirSummary {
  return {
    hasLiquid: liquidEntries(container.contents).length > 0,
    hasSolids: solidEntries(container.contents).length > 0,
  };
}
