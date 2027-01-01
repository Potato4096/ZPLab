/**
 * 质子化体系分布的内部辅助（T67 / T68，供 acid-base 与 solubility 共用）：
 * 给定 [H⁺]，按逐级 pKa 算出各形态的分布分数与平均电荷。
 */

import type { IonSystemDef } from '../data/ions';

/** 298.15 K 下水的离子积 Kw = [H⁺]·[OH⁻]（mol²/L²）。 */
export const WATER_ION_PRODUCT = 1e-14;

const NATURAL_LOG_OF_TEN = Math.log(10);

/** 给定 [H⁺]，各质子化形态的分布分数（顺序与 def.forms 一致，最质子化形态在前）。 */
export function formFractions(def: IonSystemDef, hydrogenIon: number): number[] {
  const lnH = Math.log(hydrogenIon);
  const lnWeights: number[] = [0];
  for (let index = 0; index < def.pKa.length; index += 1) {
    const pKa = def.pKa[index] as number;
    const previous = lnWeights[index] as number;
    // 相邻形态浓度比 [去质子化]/[质子化] = Ka / [H⁺]
    lnWeights.push(previous - pKa * NATURAL_LOG_OF_TEN - lnH);
  }
  const max = Math.max(...lnWeights);
  const weights = lnWeights.map((value) => Math.exp(value - max));
  const sum = weights.reduce((total, value) => total + value, 0);
  return weights.map((value) => value / sum);
}

/** 给定 [H⁺]，某质子化体系的平均电荷。 */
export function averageCharge(def: IonSystemDef, hydrogenIon: number): number {
  const fractions = formFractions(def, hydrogenIon);
  let charge = 0;
  def.forms.forEach((form, index) => {
    charge += form.charge * (fractions[index] as number);
  });
  return charge;
}
