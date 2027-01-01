/**
 * 稀溶液的依数性（T71，无 DOM 依赖）：
 *
 * 由平衡求得的溶质粒子总浓度（离子 + 未电离分子 + 配离子，不含水与固相）与水的质量，
 * 按理想稀溶液近似计算：
 *   - 渗透压        π = c·R·T（c 为溶质粒子总浓度 mol/L，R = 0.08314462618 L·bar/(mol·K)）
 *   - 沸点升高      ΔTb = Kb·b（b 为粒子质量摩尔浓度 mol/kg，水 Kb = 0.512 K·kg/mol）
 *   - 凝固点降低    ΔTf = Kf·b（水 Kf = 1.86 K·kg/mol）
 *   - 溶液沸点 / 凝固点 = 373.15 K + ΔTb、273.15 K − ΔTf（水的正常沸点 / 凝固点）
 *
 * 粒子浓度不是按“投料摩尔数 × 假设电离度”估算，而是直接来自酸碱、溶解与配位平衡结果：
 * 强电解质完全电离、弱电解质部分电离、配位减少自由粒子数，都由平衡求解器给出。
 * 不含蒸气压下降与温度依赖的 Kb/Kf，数据取 25 ℃ 教学量级。
 */

/** 气体常数（L·bar/(mol·K)）。 */
export const GAS_CONSTANT_L_BAR_PER_MOL_K = 0.08314462618;
/** 水的摩尔质量（kg/mol）。 */
export const WATER_MOLAR_MASS_KG_PER_MOL = 0.018015;
/** 水的沸点升高常数（K·kg/mol）。 */
export const WATER_EBOULLIOSCOPIC_CONSTANT_K_KG_PER_MOL = 0.512;
/** 水的凝固点降低常数（K·kg/mol）。 */
export const WATER_CRYOSCOPIC_CONSTANT_K_KG_PER_MOL = 1.86;
/** 1 atm 下纯水的正常沸点（K）。 */
export const WATER_NORMAL_BOILING_POINT_K = 373.15;
/** 1 atm 下纯水的正常凝固点（K）。 */
export const WATER_NORMAL_FREEZING_POINT_K = 273.15;
/** 依数性计算采用的参考温度（K）。 */
export const COLLIGATIVE_REFERENCE_TEMPERATURE_K = 298.15;

export interface ColligativeProperties {
  /** 计算所用温度（K）。 */
  temperatureK: number;
  /** 溶质粒子总浓度（mol/L，含离子、未电离分子与配离子，不含水与固相）。 */
  soluteParticlesMolPerL: number;
  /** 溶质粒子质量摩尔浓度（mol/kg 水）。 */
  soluteParticlesMolPerKg: number;
  /** 渗透压（bar）。 */
  osmoticPressureBar: number;
  /** 沸点升高（K）。 */
  boilingPointElevationK: number;
  /** 溶液沸点（K）。 */
  boilingPointK: number;
  /** 凝固点降低（K）。 */
  freezingPointDepressionK: number;
  /** 溶液凝固点（K）。 */
  freezingPointK: number;
}

/**
 * 由溶质粒子总浓度、水的物质的量与液相体积计算稀溶液依数性。
 * waterMoles ≤ 0 或体积非正时质量摩尔浓度为 0（只有沸点 / 凝固点回到纯水值）。
 */
export function computeColligativeProperties(
  soluteParticlesMolPerL: number,
  waterMoles: number,
  volumeL: number,
  temperatureK: number = COLLIGATIVE_REFERENCE_TEMPERATURE_K,
): ColligativeProperties {
  const particles = Number.isFinite(soluteParticlesMolPerL) && soluteParticlesMolPerL > 0 ? soluteParticlesMolPerL : 0;
  const waterMassKg = waterMoles > 0 ? waterMoles * WATER_MOLAR_MASS_KG_PER_MOL : 0;
  const particleMoles = particles * (volumeL > 0 ? volumeL : 0);
  const molality = waterMassKg > 0 ? particleMoles / waterMassKg : 0;
  const boilingPointElevationK = WATER_EBOULLIOSCOPIC_CONSTANT_K_KG_PER_MOL * molality;
  const freezingPointDepressionK = WATER_CRYOSCOPIC_CONSTANT_K_KG_PER_MOL * molality;
  return {
    temperatureK,
    soluteParticlesMolPerL: particles,
    soluteParticlesMolPerKg: molality,
    osmoticPressureBar: particles * GAS_CONSTANT_L_BAR_PER_MOL_K * temperatureK,
    boilingPointElevationK,
    boilingPointK: WATER_NORMAL_BOILING_POINT_K + boilingPointElevationK,
    freezingPointDepressionK,
    freezingPointK: WATER_NORMAL_FREEZING_POINT_K - freezingPointDepressionK,
  };
}
