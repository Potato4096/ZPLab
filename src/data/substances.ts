/**
 * 化学物质库：每种物质记录元素组成、相态、外观颜色、摩尔质量、密度
 * 以及 298.15 K 下的标准生成焓 ΔfH° 与标准生成吉布斯自由能 ΔfG°（kJ/mol）。
 *
 * 物质只描述自身性质，不记录“谁和谁反应”；具体反应由 `src/chem/balance.ts`
 * 的元素守恒零空间与热力学判据实时推出（见 ADR 0002）。
 * 热力学数据整理自公开教材与 NIST / CRC 常用标准数据（298.15 K，保留约 0.1 kJ/mol）。
 */

import { molarMassOf, parseFormula } from '../chem/formula';

export interface SubstanceVisual {
  id: string;
  name: string;
  /** 物质特征颜色（十六进制），溶液用于渲染液面混色。 */
  color: string;
  /** 摩尔质量 g/mol。 */
  molarMass: number;
  /** 密度 g/mL（溶液取近似值）。 */
  densityGPerMl: number;
}

export type SubstancePhase = 'solid' | 'liquid' | 'gas' | 'aqueous';

export interface Substance extends SubstanceVisual {
  /** 化学式，如 "H2SO4" 或 "CuSO4·5H2O"。 */
  formula: string;
  /** 各元素原子数，由化学式解析得到。 */
  composition: Readonly<Record<string, number>>;
  phase: SubstancePhase;
  /** 外观与状态简述。 */
  appearance: string;
  /** 标准生成焓 ΔfH°（kJ/mol，298.15 K）。 */
  deltaHfKJPerMol: number;
  /** 标准生成吉布斯自由能 ΔfG°（kJ/mol，298.15 K）。 */
  deltaGfKJPerMol: number;
  /** 酸的第一级解离常数负对数（pKa，仅弱酸/酸式物质）。 */
  pKa?: number;
  /** 难溶电解质的溶度积（Ksp，仅难溶物）。 */
  ksp?: number;
}

type SubstanceSeed = Omit<Substance, 'composition' | 'molarMass'>;

/** 物质库入口：定义化学式后自动解析元素组成并计算摩尔质量。 */
const SUBSTANCE_SEEDS: readonly SubstanceSeed[] = [
  // ---------- 单质与常见气体 ----------
  { id: 'h2', name: '氢气', formula: 'H2', phase: 'gas', color: '#dbe7f2', densityGPerMl: 0.00009, appearance: '无色气体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'o2', name: '氧气', formula: 'O2', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00143, appearance: '无色气体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'n2', name: '氮气', formula: 'N2', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00125, appearance: '无色气体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'cl2', name: '氯气', formula: 'Cl2', phase: 'gas', color: '#c5d86d', densityGPerMl: 0.00321, appearance: '黄绿色刺激性气体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'water', name: '水', formula: 'H2O', phase: 'liquid', color: '#4fa3e0', densityGPerMl: 0.997, appearance: '无色透明液体', deltaHfKJPerMol: -285.83, deltaGfKJPerMol: -237.13 },
  { id: 'water-vapor', name: '水蒸气', formula: 'H2O', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.0006, appearance: '无色气体', deltaHfKJPerMol: -241.82, deltaGfKJPerMol: -228.57 },
  { id: 'h2o2', name: '过氧化氢', formula: 'H2O2', phase: 'liquid', color: '#d9eef5', densityGPerMl: 1.45, appearance: '无色黏稠液体', deltaHfKJPerMol: -187.78, deltaGfKJPerMol: -120.4 },
  { id: 'c', name: '碳', formula: 'C', phase: 'solid', color: '#3a3a3a', densityGPerMl: 2.25, appearance: '黑色固体（石墨、木炭）', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 's', name: '硫', formula: 'S', phase: 'solid', color: '#e8d44d', densityGPerMl: 2.07, appearance: '淡黄色固体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'na', name: '钠', formula: 'Na', phase: 'solid', color: '#d8d8d8', densityGPerMl: 0.97, appearance: '银白色软金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'mg', name: '镁', formula: 'Mg', phase: 'solid', color: '#c0c0c0', densityGPerMl: 1.74, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'al', name: '铝', formula: 'Al', phase: 'solid', color: '#d0d5da', densityGPerMl: 2.7, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'si', name: '硅', formula: 'Si', phase: 'solid', color: '#8c8c8c', densityGPerMl: 2.33, appearance: '灰黑色固体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'k', name: '钾', formula: 'K', phase: 'solid', color: '#d8d8d8', densityGPerMl: 0.86, appearance: '银白色软金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ca', name: '钙', formula: 'Ca', phase: 'solid', color: '#d8d8d8', densityGPerMl: 1.55, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'mn', name: '锰', formula: 'Mn', phase: 'solid', color: '#b0b4ba', densityGPerMl: 7.44, appearance: '灰白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'fe', name: '铁', formula: 'Fe', phase: 'solid', color: '#8a8f96', densityGPerMl: 7.87, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'cu', name: '铜', formula: 'Cu', phase: 'solid', color: '#c87533', densityGPerMl: 8.96, appearance: '紫红色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'zn', name: '锌', formula: 'Zn', phase: 'solid', color: '#b5bcc4', densityGPerMl: 7.14, appearance: '青白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ag', name: '银', formula: 'Ag', phase: 'solid', color: '#d9dde2', densityGPerMl: 10.49, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'i2', name: '碘', formula: 'I2', phase: 'solid', color: '#4b3b6b', densityGPerMl: 4.93, appearance: '紫黑色固体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'br2', name: '溴', formula: 'Br2', phase: 'liquid', color: '#a52a2a', densityGPerMl: 3.1, appearance: '深红棕色液体', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  // 其他常见单质（汞、钡、铅、锡、镍、铬与红磷）
  { id: 'p', name: '红磷', formula: 'P', phase: 'solid', color: '#b5533c', densityGPerMl: 2.34, appearance: '暗红色固体（红磷）', deltaHfKJPerMol: -17.6, deltaGfKJPerMol: -12.4 },
  { id: 'hg', name: '汞', formula: 'Hg', phase: 'liquid', color: '#c9ccd2', densityGPerMl: 13.53, appearance: '银白色液态金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ba', name: '钡', formula: 'Ba', phase: 'solid', color: '#c8c8c0', densityGPerMl: 3.51, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'pb', name: '铅', formula: 'Pb', phase: 'solid', color: '#7d838c', densityGPerMl: 11.34, appearance: '蓝灰色软金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'sn', name: '锡', formula: 'Sn', phase: 'solid', color: '#b8bcc2', densityGPerMl: 7.31, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ni', name: '镍', formula: 'Ni', phase: 'solid', color: '#a9b0a8', densityGPerMl: 8.9, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'cr', name: '铬', formula: 'Cr', phase: 'solid', color: '#b0b6be', densityGPerMl: 7.19, appearance: '银白色金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },

  // ---------- 非金属氧化物与氢化物气体 ----------
  { id: 'co2', name: '二氧化碳', formula: 'CO2', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00197, appearance: '无色气体', deltaHfKJPerMol: -393.51, deltaGfKJPerMol: -394.36 },
  { id: 'co', name: '一氧化碳', formula: 'CO', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00125, appearance: '无色有毒气体', deltaHfKJPerMol: -110.53, deltaGfKJPerMol: -137.17 },
  { id: 'so2', name: '二氧化硫', formula: 'SO2', phase: 'gas', color: '#e6e0c8', densityGPerMl: 0.00293, appearance: '无色刺激性气体', deltaHfKJPerMol: -296.83, deltaGfKJPerMol: -300.19 },
  { id: 'so3', name: '三氧化硫', formula: 'SO3', phase: 'gas', color: '#e6e0c8', densityGPerMl: 0.0029, appearance: '无色气体，遇水成雾', deltaHfKJPerMol: -395.72, deltaGfKJPerMol: -371.06 },
  { id: 'no', name: '一氧化氮', formula: 'NO', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00134, appearance: '无色气体', deltaHfKJPerMol: 90.25, deltaGfKJPerMol: 86.55 },
  { id: 'no2', name: '二氧化氮', formula: 'NO2', phase: 'gas', color: '#c97a3a', densityGPerMl: 0.00205, appearance: '红棕色刺激性气体', deltaHfKJPerMol: 33.18, deltaGfKJPerMol: 51.31 },
  { id: 'hcl', name: '氯化氢', formula: 'HCl', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00149, appearance: '无色刺激性气体', deltaHfKJPerMol: -92.31, deltaGfKJPerMol: -95.3 },
  { id: 'h2s', name: '硫化氢', formula: 'H2S', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00136, appearance: '无色臭鸡蛋味气体', deltaHfKJPerMol: -20.6, deltaGfKJPerMol: -33.56, pKa: 7.02 },
  { id: 'nh3', name: '氨气', formula: 'NH3', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00077, appearance: '无色刺激性气体', deltaHfKJPerMol: -46.11, deltaGfKJPerMol: -16.45 },
  { id: 'ch4', name: '甲烷', formula: 'CH4', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00072, appearance: '无色可燃气体', deltaHfKJPerMol: -74.87, deltaGfKJPerMol: -50.72 },
  { id: 'n2o', name: '一氧化二氮', formula: 'N2O', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00196, appearance: '无色气体，能助燃', deltaHfKJPerMol: 82.05, deltaGfKJPerMol: 104.2 },
  { id: 'n2o4', name: '四氧化二氮', formula: 'N2O4', phase: 'gas', color: '#d9a07a', densityGPerMl: 0.00411, appearance: '红棕色气体，与二氧化氮共存', deltaHfKJPerMol: 9.16, deltaGfKJPerMol: 97.89 },
  { id: 'o3', name: '臭氧', formula: 'O3', phase: 'gas', color: '#cfe3f2', densityGPerMl: 0.00214, appearance: '淡蓝色气体，强氧化性', deltaHfKJPerMol: 142.7, deltaGfKJPerMol: 163.2 },
  { id: 'clo2', name: '二氧化氯', formula: 'ClO2', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00302, appearance: '黄绿色气体', deltaHfKJPerMol: 102.5, deltaGfKJPerMol: 120.5 },

  // ---------- 金属与非金属氧化物（固体） ----------
  { id: 'na2o', name: '氧化钠', formula: 'Na2O', phase: 'solid', color: '#f0f0f0', densityGPerMl: 2.27, appearance: '白色固体', deltaHfKJPerMol: -414.2, deltaGfKJPerMol: -375.5 },
  { id: 'cao', name: '氧化钙', formula: 'CaO', phase: 'solid', color: '#f0ede6', densityGPerMl: 3.34, appearance: '白色固体（生石灰）', deltaHfKJPerMol: -635.09, deltaGfKJPerMol: -604.03 },
  { id: 'mgo', name: '氧化镁', formula: 'MgO', phase: 'solid', color: '#f2f2f2', densityGPerMl: 3.58, appearance: '白色固体', deltaHfKJPerMol: -601.6, deltaGfKJPerMol: -569.3 },
  { id: 'al2o3', name: '氧化铝', formula: 'Al2O3', phase: 'solid', color: '#f2f2f2', densityGPerMl: 3.95, appearance: '白色固体', deltaHfKJPerMol: -1675.7, deltaGfKJPerMol: -1582.3 },
  { id: 'fe2o3', name: '氧化铁', formula: 'Fe2O3', phase: 'solid', color: '#a3462a', densityGPerMl: 5.24, appearance: '红棕色固体（铁锈主要成分）', deltaHfKJPerMol: -824.2, deltaGfKJPerMol: -742.2 },
  { id: 'fe3o4', name: '四氧化三铁', formula: 'Fe3O4', phase: 'solid', color: '#2b2b33', densityGPerMl: 5.17, appearance: '黑色固体（磁性氧化铁）', deltaHfKJPerMol: -1118.4, deltaGfKJPerMol: -1015.4 },
  { id: 'cuo', name: '氧化铜', formula: 'CuO', phase: 'solid', color: '#1f1f1f', densityGPerMl: 6.32, appearance: '黑色固体', deltaHfKJPerMol: -157.3, deltaGfKJPerMol: -129.7 },
  { id: 'mno2', name: '二氧化锰', formula: 'MnO2', phase: 'solid', color: '#2f2f33', densityGPerMl: 5.03, appearance: '黑色固体', deltaHfKJPerMol: -520.03, deltaGfKJPerMol: -465.14 },
  { id: 'sio2', name: '二氧化硅', formula: 'SiO2', phase: 'solid', color: '#e8e8e8', densityGPerMl: 2.65, appearance: '无色或白色固体', deltaHfKJPerMol: -910.9, deltaGfKJPerMol: -856.3 },
  { id: 'p2o5', name: '五氧化二磷', formula: 'P2O5', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.39, appearance: '白色固体，易吸水', deltaHfKJPerMol: -1492.0, deltaGfKJPerMol: -1337.5 },
  { id: 'zno', name: '氧化锌', formula: 'ZnO', phase: 'solid', color: '#f4f4f4', densityGPerMl: 5.61, appearance: '白色固体', deltaHfKJPerMol: -350.46, deltaGfKJPerMol: -320.48 },
  { id: 'feo', name: '氧化亚铁', formula: 'FeO', phase: 'solid', color: '#1f1f1f', densityGPerMl: 5.74, appearance: '黑色固体', deltaHfKJPerMol: -272.04, deltaGfKJPerMol: -251.4 },
  { id: 'cu2o', name: '氧化亚铜', formula: 'Cu2O', phase: 'solid', color: '#b8503a', densityGPerMl: 6.0, appearance: '砖红色固体', deltaHfKJPerMol: -168.6, deltaGfKJPerMol: -146.0 },
  { id: 'ag2o', name: '氧化银', formula: 'Ag2O', phase: 'solid', color: '#3a3a3a', densityGPerMl: 7.14, appearance: '棕黑色固体', deltaHfKJPerMol: -31.05, deltaGfKJPerMol: -11.2 },
  { id: 'bao', name: '氧化钡', formula: 'BaO', phase: 'solid', color: '#f4f4f4', densityGPerMl: 5.72, appearance: '白色固体', deltaHfKJPerMol: -548.1, deltaGfKJPerMol: -520.3 },
  { id: 'k2o', name: '氧化钾', formula: 'K2O', phase: 'solid', color: '#f0f0f0', densityGPerMl: 2.32, appearance: '白色固体', deltaHfKJPerMol: -363.2, deltaGfKJPerMol: -322.1 },
  { id: 'na2o2', name: '过氧化钠', formula: 'Na2O2', phase: 'solid', color: '#f2e9a0', densityGPerMl: 2.805, appearance: '淡黄色固体', deltaHfKJPerMol: -510.9, deltaGfKJPerMol: -447.7 },
  { id: 'pbo', name: '氧化铅', formula: 'PbO', phase: 'solid', color: '#b8a04a', densityGPerMl: 9.53, appearance: '黄色固体', deltaHfKJPerMol: -217.32, deltaGfKJPerMol: -187.9 },
  { id: 'pbo2', name: '二氧化铅', formula: 'PbO2', phase: 'solid', color: '#4a3a2a', densityGPerMl: 9.38, appearance: '棕黑色固体', deltaHfKJPerMol: -277.4, deltaGfKJPerMol: -217.3 },
  { id: 'cr2o3', name: '三氧化二铬', formula: 'Cr2O3', phase: 'solid', color: '#3f7a4a', densityGPerMl: 5.22, appearance: '绿色固体', deltaHfKJPerMol: -1139.7, deltaGfKJPerMol: -1058.1 },
  { id: 'hgo', name: '氧化汞', formula: 'HgO', phase: 'solid', color: '#e8a13a', densityGPerMl: 11.14, appearance: '红色固体（加热分解生成汞和氧气）', deltaHfKJPerMol: -90.83, deltaGfKJPerMol: -58.5 },

  // ---------- 酸与酸溶液 ----------
  { id: 'h2so4', name: '浓硫酸', formula: 'H2SO4', phase: 'liquid', color: '#e8ecf0', densityGPerMl: 1.84, appearance: '无色油状液体，强腐蚀性', deltaHfKJPerMol: -814, deltaGfKJPerMol: -690 },
  { id: 'h2so4-aq', name: '稀硫酸', formula: 'H2SO4', phase: 'aqueous', color: '#9cc3e5', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -909.27, deltaGfKJPerMol: -744.53 },
  { id: 'hno3', name: '浓硝酸', formula: 'HNO3', phase: 'liquid', color: '#f2f4d8', densityGPerMl: 1.51, appearance: '无色液体，见光易分解', deltaHfKJPerMol: -174.1, deltaGfKJPerMol: -80.7 },
  { id: 'hno3-aq', name: '稀硝酸', formula: 'HNO3', phase: 'aqueous', color: '#b3d3ea', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -207.36, deltaGfKJPerMol: -111.25 },
  { id: 'hcl-aq', name: '稀盐酸', formula: 'HCl', phase: 'aqueous', color: '#7fb3dd', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -167.16, deltaGfKJPerMol: -131.23 },
  { id: 'h2co3', name: '碳酸', formula: 'H2CO3', phase: 'aqueous', color: '#a9cfe8', densityGPerMl: 1, appearance: '无色溶液，易分解', deltaHfKJPerMol: -699.65, deltaGfKJPerMol: -623.08, pKa: 6.35 },
  { id: 'h2so3', name: '亚硫酸', formula: 'H2SO3', phase: 'aqueous', color: '#a9cfe8', densityGPerMl: 1.03, appearance: '无色溶液', deltaHfKJPerMol: -608.81, deltaGfKJPerMol: -537.3, pKa: 1.81 },
  { id: 'ch3cooh', name: '醋酸', formula: 'CH3COOH', phase: 'liquid', color: '#c8d6e0', densityGPerMl: 1.05, appearance: '无色刺激性液体', deltaHfKJPerMol: -484.5, deltaGfKJPerMol: -389.9, pKa: 4.76 },
  { id: 'ch3cooh-aq', name: '醋酸溶液', formula: 'CH3COOH', phase: 'aqueous', color: '#9fc4dc', densityGPerMl: 1.01, appearance: '无色溶液', deltaHfKJPerMol: -486.01, deltaGfKJPerMol: -396.46, pKa: 4.76 },
  { id: 'hbr', name: '溴化氢', formula: 'HBr', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00362, appearance: '无色刺激性气体', deltaHfKJPerMol: -36.29, deltaGfKJPerMol: -53.45 },
  { id: 'hbr-aq', name: '氢溴酸', formula: 'HBr', phase: 'aqueous', color: '#b7cfe6', densityGPerMl: 1.1, appearance: '无色强酸性溶液', deltaHfKJPerMol: -121.55, deltaGfKJPerMol: -103.96 },
  { id: 'hi', name: '碘化氢', formula: 'HI', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00571, appearance: '无色气体，易分解', deltaHfKJPerMol: 26.48, deltaGfKJPerMol: 1.7 },
  { id: 'hi-aq', name: '氢碘酸', formula: 'HI', phase: 'aqueous', color: '#b7cfe6', densityGPerMl: 1.1, appearance: '无色强酸性溶液，易被氧化', deltaHfKJPerMol: -55.19, deltaGfKJPerMol: -51.57 },
  { id: 'hf', name: '氟化氢', formula: 'HF', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00089, appearance: '无色刺激性气体', deltaHfKJPerMol: -273.3, deltaGfKJPerMol: -275.4 },
  { id: 'hf-aq', name: '氢氟酸', formula: 'HF', phase: 'aqueous', color: '#b7cfe6', densityGPerMl: 1.15, appearance: '无色溶液，能腐蚀玻璃', deltaHfKJPerMol: -320.1, deltaGfKJPerMol: -296.82, pKa: 3.17 },
  { id: 'h3po4', name: '磷酸', formula: 'H3PO4', phase: 'liquid', color: '#e8ecf0', densityGPerMl: 1.69, appearance: '无色黏稠液体，中强酸', deltaHfKJPerMol: -1271.7, deltaGfKJPerMol: -1123.6 },
  { id: 'h3po4-aq', name: '磷酸溶液', formula: 'H3PO4', phase: 'aqueous', color: '#b7cfe6', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1288.3, deltaGfKJPerMol: -1142.6 },

  // ---------- 碱与碱溶液 ----------
  { id: 'naoh', name: '氢氧化钠', formula: 'NaOH', phase: 'solid', color: '#f5f5f5', densityGPerMl: 2.13, appearance: '白色固体，易潮解', deltaHfKJPerMol: -425.61, deltaGfKJPerMol: -379.49 },
  { id: 'naoh-aq', name: '氢氧化钠溶液', formula: 'NaOH', phase: 'aqueous', color: '#a8cbe6', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -470.11, deltaGfKJPerMol: -419.15 },
  { id: 'koh', name: '氢氧化钾', formula: 'KOH', phase: 'solid', color: '#f5f5f5', densityGPerMl: 2.04, appearance: '白色固体', deltaHfKJPerMol: -424.7, deltaGfKJPerMol: -379.1 },
  { id: 'koh-aq', name: '氢氧化钾溶液', formula: 'KOH', phase: 'aqueous', color: '#a8cbe6', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -481.2, deltaGfKJPerMol: -440.5 },
  { id: 'caoh2', name: '氢氧化钙', formula: 'Ca(OH)2', phase: 'solid', color: '#f2f0ea', densityGPerMl: 2.21, appearance: '白色微溶固体（熟石灰）', deltaHfKJPerMol: -986.09, deltaGfKJPerMol: -898.49, ksp: 5.5e-6 },
  { id: 'caoh2-aq', name: '澄清石灰水', formula: 'Ca(OH)2', phase: 'aqueous', color: '#d8e6f0', densityGPerMl: 1, appearance: '无色溶液', deltaHfKJPerMol: -1002.8, deltaGfKJPerMol: -868.1 },
  { id: 'mgoh2', name: '氢氧化镁', formula: 'Mg(OH)2', phase: 'solid', color: '#f0f0f0', densityGPerMl: 2.36, appearance: '白色沉淀', deltaHfKJPerMol: -924.54, deltaGfKJPerMol: -833.51, ksp: 5.6e-12 },
  { id: 'aloh3', name: '氢氧化铝', formula: 'Al(OH)3', phase: 'solid', color: '#f2f2f2', densityGPerMl: 2.42, appearance: '白色胶状沉淀', deltaHfKJPerMol: -1277, deltaGfKJPerMol: -1154.9, ksp: 1.3e-33 },
  { id: 'feoh2', name: '氢氧化亚铁', formula: 'Fe(OH)2', phase: 'solid', color: '#cfe0d0', densityGPerMl: 3.4, appearance: '白色沉淀，易被氧化', deltaHfKJPerMol: -574, deltaGfKJPerMol: -486.5, ksp: 4.9e-17 },
  { id: 'feoh3', name: '氢氧化铁', formula: 'Fe(OH)3', phase: 'solid', color: '#a3492b', densityGPerMl: 3.4, appearance: '红褐色沉淀', deltaHfKJPerMol: -823, deltaGfKJPerMol: -696.5, ksp: 1e-38 },
  { id: 'cuoh2', name: '氢氧化铜', formula: 'Cu(OH)2', phase: 'solid', color: '#4a8fd4', densityGPerMl: 3.37, appearance: '蓝色沉淀', deltaHfKJPerMol: -449.8, deltaGfKJPerMol: -372.5, ksp: 2.2e-20 },
  { id: 'nh3-aq', name: '氨水', formula: 'NH3', phase: 'aqueous', color: '#b9d8ec', densityGPerMl: 0.9, appearance: '无色刺激性溶液，显弱碱性', deltaHfKJPerMol: -80.29, deltaGfKJPerMol: -26.5 },
  { id: 'baoh2', name: '氢氧化钡', formula: 'Ba(OH)2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.74, appearance: '白色固体，强碱', deltaHfKJPerMol: -944.7, deltaGfKJPerMol: -856.8 },
  { id: 'baoh2-aq', name: '氢氧化钡溶液', formula: 'Ba(OH)2', phase: 'aqueous', color: '#a8cbe6', densityGPerMl: 1.05, appearance: '无色强碱性溶液', deltaHfKJPerMol: -998.4, deltaGfKJPerMol: -875.3 },

  // ---------- 氯化物与氯化物溶液 ----------
  { id: 'nacl', name: '氯化钠', formula: 'NaCl', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.16, appearance: '白色晶体（食盐）', deltaHfKJPerMol: -411.12, deltaGfKJPerMol: -384.14 },
  { id: 'nacl-aq', name: '氯化钠溶液', formula: 'NaCl', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -407.27, deltaGfKJPerMol: -393.13 },
  { id: 'kcl', name: '氯化钾', formula: 'KCl', phase: 'solid', color: '#f2f2f2', densityGPerMl: 1.98, appearance: '白色晶体', deltaHfKJPerMol: -436.5, deltaGfKJPerMol: -408.5 },
  { id: 'kcl-aq', name: '氯化钾溶液', formula: 'KCl', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.06, appearance: '无色溶液', deltaHfKJPerMol: -419.5, deltaGfKJPerMol: -413.7 },
  { id: 'cacl2', name: '氯化钙', formula: 'CaCl2', phase: 'solid', color: '#f2f2f2', densityGPerMl: 2.15, appearance: '白色固体，易潮解', deltaHfKJPerMol: -795.8, deltaGfKJPerMol: -748.1 },
  { id: 'cacl2-aq', name: '氯化钙溶液', formula: 'CaCl2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -877.2, deltaGfKJPerMol: -816 },
  { id: 'mgcl2', name: '氯化镁', formula: 'MgCl2', phase: 'solid', color: '#f2f2f2', densityGPerMl: 2.32, appearance: '白色晶体', deltaHfKJPerMol: -641.3, deltaGfKJPerMol: -591.8 },
  { id: 'mgcl2-aq', name: '氯化镁溶液', formula: 'MgCl2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -801.2, deltaGfKJPerMol: -717.3 },
  { id: 'bacl2', name: '氯化钡', formula: 'BaCl2', phase: 'solid', color: '#f2f2f2', densityGPerMl: 3.86, appearance: '白色晶体', deltaHfKJPerMol: -855, deltaGfKJPerMol: -806.7 },
  { id: 'bacl2-aq', name: '氯化钡溶液', formula: 'BaCl2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -871.96, deltaGfKJPerMol: -823.2 },
  { id: 'alcl3', name: '氯化铝', formula: 'AlCl3', phase: 'solid', color: '#f2f2f2', densityGPerMl: 2.48, appearance: '白色固体', deltaHfKJPerMol: -704.2, deltaGfKJPerMol: -628.8 },
  { id: 'mncl2', name: '氯化锰', formula: 'MnCl2', phase: 'solid', color: '#f0dcdc', densityGPerMl: 2.98, appearance: '浅粉色晶体', deltaHfKJPerMol: -481.3, deltaGfKJPerMol: -440.5 },
  { id: 'cucl2', name: '氯化铜', formula: 'CuCl2', phase: 'solid', color: '#2e8b8b', densityGPerMl: 3.39, appearance: '蓝绿色固体', deltaHfKJPerMol: -220.1, deltaGfKJPerMol: -175.7 },
  { id: 'cucl2-aq', name: '氯化铜溶液', formula: 'CuCl2', phase: 'aqueous', color: '#3aa6a0', densityGPerMl: 1.1, appearance: '蓝绿色溶液', deltaHfKJPerMol: -269.6, deltaGfKJPerMol: -197 },
  { id: 'fecl2', name: '氯化亚铁', formula: 'FeCl2', phase: 'solid', color: '#b8d0b8', densityGPerMl: 3.16, appearance: '浅绿色固体', deltaHfKJPerMol: -341.8, deltaGfKJPerMol: -302.3 },
  { id: 'fecl2-aq', name: '氯化亚铁溶液', formula: 'FeCl2', phase: 'aqueous', color: '#a8d0b8', densityGPerMl: 1.08, appearance: '浅绿色溶液', deltaHfKJPerMol: -423.4, deltaGfKJPerMol: -341.4 },
  { id: 'fecl3', name: '氯化铁', formula: 'FeCl3', phase: 'solid', color: '#8a4a2a', densityGPerMl: 2.9, appearance: '棕黄色固体', deltaHfKJPerMol: -399.5, deltaGfKJPerMol: -334 },
  { id: 'fecl3-aq', name: '氯化铁溶液', formula: 'FeCl3', phase: 'aqueous', color: '#c98a2e', densityGPerMl: 1.1, appearance: '棕黄色溶液', deltaHfKJPerMol: -550, deltaGfKJPerMol: -398.4 },
  { id: 'agno3', name: '硝酸银', formula: 'AgNO3', phase: 'solid', color: '#f0f0f0', densityGPerMl: 4.35, appearance: '白色晶体，见光易分解', deltaHfKJPerMol: -124.4, deltaGfKJPerMol: -33.4 },
  { id: 'agno3-aq', name: '硝酸银溶液', formula: 'AgNO3', phase: 'aqueous', color: '#b8cfe6', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -101.8, deltaGfKJPerMol: -34.1 },
  { id: 'agcl', name: '氯化银', formula: 'AgCl', phase: 'solid', color: '#f4f4f4', densityGPerMl: 5.56, appearance: '白色沉淀', deltaHfKJPerMol: -127.07, deltaGfKJPerMol: -109.79, ksp: 1.8e-10 },
  { id: 'zncl2', name: '氯化锌', formula: 'ZnCl2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.91, appearance: '白色固体，易潮解', deltaHfKJPerMol: -415.05, deltaGfKJPerMol: -369.4 },
  { id: 'zncl2-aq', name: '氯化锌溶液', formula: 'ZnCl2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -488.2, deltaGfKJPerMol: -409.5 },
  { id: 'nh4cl-aq', name: '氯化铵溶液', formula: 'NH4Cl', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -299.67, deltaGfKJPerMol: -210.54 },
  { id: 'pbcl2', name: '氯化铅', formula: 'PbCl2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 5.85, appearance: '白色晶体，微溶', deltaHfKJPerMol: -359.4, deltaGfKJPerMol: -314.1, ksp: 1.7e-5 },

  // ---------- 碳酸盐、硫酸盐、硝酸盐等 ----------
  { id: 'na2co3', name: '碳酸钠', formula: 'Na2CO3', phase: 'solid', color: '#f2f2f2', densityGPerMl: 2.54, appearance: '白色粉末（纯碱）', deltaHfKJPerMol: -1130.7, deltaGfKJPerMol: -1044.5 },
  { id: 'na2co3-aq', name: '碳酸钠溶液', formula: 'Na2CO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.12, appearance: '无色溶液', deltaHfKJPerMol: -1157.4, deltaGfKJPerMol: -1051.6 },
  { id: 'nahco3', name: '碳酸氢钠', formula: 'NaHCO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.2, appearance: '白色晶体（小苏打）', deltaHfKJPerMol: -950.8, deltaGfKJPerMol: -851 },
  { id: 'nahco3-aq', name: '碳酸氢钠溶液', formula: 'NaHCO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -932.1, deltaGfKJPerMol: -848.8 },
  { id: 'baco3', name: '碳酸钡', formula: 'BaCO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 4.29, appearance: '白色沉淀', deltaHfKJPerMol: -1216.3, deltaGfKJPerMol: -1137.6, ksp: 2.6e-9 },
  { id: 'caco3', name: '碳酸钙', formula: 'CaCO3', phase: 'solid', color: '#f2f0e6', densityGPerMl: 2.71, appearance: '白色固体（石灰石、大理石）', deltaHfKJPerMol: -1206.9, deltaGfKJPerMol: -1128.8, ksp: 3.3e-9 },
  { id: 'mgco3', name: '碳酸镁', formula: 'MgCO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.96, appearance: '白色固体', deltaHfKJPerMol: -1095.8, deltaGfKJPerMol: -1012.1, ksp: 6.8e-6 },
  { id: 'na2so4', name: '硫酸钠', formula: 'Na2SO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.66, appearance: '白色固体', deltaHfKJPerMol: -1387.1, deltaGfKJPerMol: -1270.2 },
  { id: 'na2so4-aq', name: '硫酸钠溶液', formula: 'Na2SO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1389.5, deltaGfKJPerMol: -1268.4 },
  { id: 'k2so4', name: '硫酸钾', formula: 'K2SO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.66, appearance: '白色晶体', deltaHfKJPerMol: -1437.8, deltaGfKJPerMol: -1321.4 },
  { id: 'baso4', name: '硫酸钡', formula: 'BaSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 4.5, appearance: '白色沉淀，不溶于酸', deltaHfKJPerMol: -1473.2, deltaGfKJPerMol: -1362.2, ksp: 1.1e-10 },
  { id: 'caso4', name: '硫酸钙', formula: 'CaSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.96, appearance: '白色固体，微溶', deltaHfKJPerMol: -1434.1, deltaGfKJPerMol: -1321.8, ksp: 4.9e-5 },
  { id: 'cuso4', name: '硫酸铜', formula: 'CuSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.6, appearance: '白色粉末（无水）', deltaHfKJPerMol: -771.4, deltaGfKJPerMol: -661.8 },
  { id: 'cuso4-aq', name: '硫酸铜溶液', formula: 'CuSO4', phase: 'aqueous', color: '#2f7fd6', densityGPerMl: 1.1, appearance: '蓝色溶液', deltaHfKJPerMol: -844.5, deltaGfKJPerMol: -679 },
  { id: 'cuso4-5h2o', name: '胆矾', formula: 'CuSO4·5H2O', phase: 'solid', color: '#2f7fd6', densityGPerMl: 2.28, appearance: '蓝色晶体', deltaHfKJPerMol: -2279.7, deltaGfKJPerMol: -1880.1 },
  { id: 'feso4', name: '硫酸亚铁', formula: 'FeSO4', phase: 'solid', color: '#8fbf8f', densityGPerMl: 2.84, appearance: '浅绿色固体', deltaHfKJPerMol: -928.4, deltaGfKJPerMol: -820.8 },
  { id: 'feso4-aq', name: '硫酸亚铁溶液', formula: 'FeSO4', phase: 'aqueous', color: '#8fbf8f', densityGPerMl: 1.08, appearance: '浅绿色溶液', deltaHfKJPerMol: -998.4, deltaGfKJPerMol: -823.4 },
  { id: 'znso4', name: '硫酸锌', formula: 'ZnSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.54, appearance: '白色固体', deltaHfKJPerMol: -982.8, deltaGfKJPerMol: -871.5 },
  { id: 'znso4-aq', name: '硫酸锌溶液', formula: 'ZnSO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1063.2, deltaGfKJPerMol: -891.7 },
  { id: 'nano3', name: '硝酸钠', formula: 'NaNO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.26, appearance: '白色晶体', deltaHfKJPerMol: -467.85, deltaGfKJPerMol: -367 },
  { id: 'nano3-aq', name: '硝酸钠溶液', formula: 'NaNO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -447.5, deltaGfKJPerMol: -373.2 },
  { id: 'kno3', name: '硝酸钾', formula: 'KNO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.11, appearance: '白色晶体', deltaHfKJPerMol: -494.6, deltaGfKJPerMol: -394.9 },
  { id: 'kclo3', name: '氯酸钾', formula: 'KClO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.32, appearance: '白色固体', deltaHfKJPerMol: -397.7, deltaGfKJPerMol: -296.3 },
  { id: 'kmno4', name: '高锰酸钾', formula: 'KMnO4', phase: 'solid', color: '#4b2a5e', densityGPerMl: 2.7, appearance: '紫黑色晶体', deltaHfKJPerMol: -837.2, deltaGfKJPerMol: -737.6 },
  { id: 'nh4cl', name: '氯化铵', formula: 'NH4Cl', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.53, appearance: '白色晶体', deltaHfKJPerMol: -314.4, deltaGfKJPerMol: -202.9 },
  { id: 'nh4no3', name: '硝酸铵', formula: 'NH4NO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.73, appearance: '白色晶体', deltaHfKJPerMol: -365.6, deltaGfKJPerMol: -183.9 },
  // 钾、钠、铵与重金属的常见盐
  { id: 'k2co3', name: '碳酸钾', formula: 'K2CO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.43, appearance: '白色固体', deltaHfKJPerMol: -1150.18, deltaGfKJPerMol: -1063.5 },
  { id: 'k2co3-aq', name: '碳酸钾溶液', formula: 'K2CO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1181.9, deltaGfKJPerMol: -1094.35 },
  { id: 'kbr', name: '溴化钾', formula: 'KBr', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.75, appearance: '白色晶体', deltaHfKJPerMol: -393.8, deltaGfKJPerMol: -380.7 },
  { id: 'kbr-aq', name: '溴化钾溶液', formula: 'KBr', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -373.9, deltaGfKJPerMol: -387.2 },
  { id: 'ki', name: '碘化钾', formula: 'KI', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.13, appearance: '白色晶体', deltaHfKJPerMol: -327.9, deltaGfKJPerMol: -324.3 },
  { id: 'ki-aq', name: '碘化钾溶液', formula: 'KI', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -307.6, deltaGfKJPerMol: -334.8 },
  { id: 'kno3-aq', name: '硝酸钾溶液', formula: 'KNO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -459.74, deltaGfKJPerMol: -394.52 },
  { id: 'kmno4-aq', name: '高锰酸钾溶液', formula: 'KMnO4', phase: 'aqueous', color: '#c040c0', densityGPerMl: 1.02, appearance: '紫红色溶液', deltaHfKJPerMol: -770.8, deltaGfKJPerMol: -730.6 },
  { id: 'k2cr2o7', name: '重铬酸钾', formula: 'K2Cr2O7', phase: 'solid', color: '#e87722', densityGPerMl: 2.68, appearance: '橙红色晶体', deltaHfKJPerMol: -2033.0, deltaGfKJPerMol: -1880.1 },
  { id: 'k2so4-aq', name: '硫酸钾溶液', formula: 'K2SO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1414.0, deltaGfKJPerMol: -1311.1 },
  { id: 'na2s', name: '硫化钠', formula: 'Na2S', phase: 'solid', color: '#f2e9a0', densityGPerMl: 1.86, appearance: '白色固体，易潮解，溶液呈碱性', deltaHfKJPerMol: -364.8, deltaGfKJPerMol: -349.8 },
  { id: 'na2so3', name: '亚硫酸钠', formula: 'Na2SO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.63, appearance: '白色固体', deltaHfKJPerMol: -1100.8, deltaGfKJPerMol: -1010.5 },
  { id: 'nahso4', name: '硫酸氢钠', formula: 'NaHSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.74, appearance: '白色晶体', deltaHfKJPerMol: -1125.5, deltaGfKJPerMol: -992.8 },
  { id: 'nahso4-aq', name: '硫酸氢钠溶液', formula: 'NaHSO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色酸性溶液', deltaHfKJPerMol: -1149.4, deltaGfKJPerMol: -1006.4 },
  { id: 'na2sio3', name: '硅酸钠', formula: 'Na2SiO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.61, appearance: '白色固体（水玻璃原料）', deltaHfKJPerMol: -1561.0, deltaGfKJPerMol: -1448.0 },
  { id: 'cuno32-aq', name: '硝酸铜溶液', formula: 'Cu(NO3)2', phase: 'aqueous', color: '#3a8fd0', densityGPerMl: 1.1, appearance: '蓝色溶液', deltaHfKJPerMol: -349.95, deltaGfKJPerMol: -157.0 },
  { id: 'feno33-aq', name: '硝酸铁溶液', formula: 'Fe(NO3)3', phase: 'aqueous', color: '#c98a2e', densityGPerMl: 1.1, appearance: '棕黄色溶液', deltaHfKJPerMol: -670.6, deltaGfKJPerMol: -338.5 },
  { id: 'fe2so43-aq', name: '硫酸铁溶液', formula: 'Fe2(SO4)3', phase: 'aqueous', color: '#c9a03a', densityGPerMl: 1.1, appearance: '棕黄色溶液', deltaHfKJPerMol: -2824.8, deltaGfKJPerMol: -2243.0 },
  { id: 'cus', name: '硫化铜', formula: 'CuS', phase: 'solid', color: '#1f1f1f', densityGPerMl: 4.6, appearance: '黑色沉淀', deltaHfKJPerMol: -53.1, deltaGfKJPerMol: -53.6, ksp: 6e-36 },
  { id: 'zns', name: '硫化锌', formula: 'ZnS', phase: 'solid', color: '#f4f4f4', densityGPerMl: 4.09, appearance: '白色沉淀', deltaHfKJPerMol: -206.0, deltaGfKJPerMol: -201.3, ksp: 2e-25 },
  { id: 'fes', name: '硫化亚铁', formula: 'FeS', phase: 'solid', color: '#3a3a3a', densityGPerMl: 4.84, appearance: '黑色固体', deltaHfKJPerMol: -100.0, deltaGfKJPerMol: -100.4, ksp: 6e-19 },
  { id: 'fes2', name: '二硫化亚铁', formula: 'FeS2', phase: 'solid', color: '#e0c040', densityGPerMl: 4.95, appearance: '黄色晶体（黄铁矿）', deltaHfKJPerMol: -178.2, deltaGfKJPerMol: -166.9 },
  { id: 'pbs', name: '硫化铅', formula: 'PbS', phase: 'solid', color: '#2b2b33', densityGPerMl: 7.6, appearance: '黑色沉淀', deltaHfKJPerMol: -100.4, deltaGfKJPerMol: -98.7, ksp: 3e-28 },
  { id: 'mns', name: '硫化锰', formula: 'MnS', phase: 'solid', color: '#6b8f6b', densityGPerMl: 3.99, appearance: '肉色沉淀', deltaHfKJPerMol: -214.2, deltaGfKJPerMol: -218.4, ksp: 2.5e-13 },
  { id: 'cds', name: '硫化镉', formula: 'CdS', phase: 'solid', color: '#f2d43a', densityGPerMl: 4.65, appearance: '黄色沉淀', deltaHfKJPerMol: -161.9, deltaGfKJPerMol: -156.5, ksp: 8e-27 },
  { id: 'ag2s', name: '硫化银', formula: 'Ag2S', phase: 'solid', color: '#1f1f1f', densityGPerMl: 7.23, appearance: '黑色沉淀', deltaHfKJPerMol: -32.6, deltaGfKJPerMol: -40.7, ksp: 6e-51 },
  { id: 'agbr', name: '溴化银', formula: 'AgBr', phase: 'solid', color: '#f2e9a0', densityGPerMl: 6.47, appearance: '淡黄色沉淀，见光分解', deltaHfKJPerMol: -100.4, deltaGfKJPerMol: -96.9, ksp: 5.0e-13 },
  { id: 'agi', name: '碘化银', formula: 'AgI', phase: 'solid', color: '#f2d43a', densityGPerMl: 5.68, appearance: '黄色沉淀，见光分解', deltaHfKJPerMol: -61.8, deltaGfKJPerMol: -66.2, ksp: 8.3e-17 },
  { id: 'ag2co3', name: '碳酸银', formula: 'Ag2CO3', phase: 'solid', color: '#f2f2d0', densityGPerMl: 6.08, appearance: '淡黄色固体，难溶于水', deltaHfKJPerMol: -505.8, deltaGfKJPerMol: -436.8, ksp: 8.1e-12 },
  { id: 'ag2so4', name: '硫酸银', formula: 'Ag2SO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 5.45, appearance: '白色晶体，微溶', deltaHfKJPerMol: -715.0, deltaGfKJPerMol: -618.4, ksp: 1.2e-5 },
  { id: 'cu2oh2co3', name: '碱式碳酸铜', formula: 'Cu2(OH)2CO3', phase: 'solid', color: '#2e8b57', densityGPerMl: 4.0, appearance: '绿色固体（铜绿）', deltaHfKJPerMol: -1051.4, deltaGfKJPerMol: -893.5 },
  { id: 'pbso4', name: '硫酸铅', formula: 'PbSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 6.29, appearance: '白色沉淀', deltaHfKJPerMol: -920.0, deltaGfKJPerMol: -813.2, ksp: 1.6e-8 },
  { id: 'nh42so4', name: '硫酸铵', formula: '(NH4)2SO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.77, appearance: '白色晶体（铵态氮肥）', deltaHfKJPerMol: -1180.9, deltaGfKJPerMol: -901.1 },
  { id: 'nh42so4-aq', name: '硫酸铵溶液', formula: '(NH4)2SO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1174.3, deltaGfKJPerMol: -903.15 },
  { id: 'nh4hco3', name: '碳酸氢铵', formula: 'NH4HCO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.59, appearance: '白色晶体（碳铵）', deltaHfKJPerMol: -849.4, deltaGfKJPerMol: -666.1 },
  { id: 'nh4no3-aq', name: '硝酸铵溶液', formula: 'NH4NO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -339.87, deltaGfKJPerMol: -190.56 },
  { id: 'mgso4', name: '硫酸镁', formula: 'MgSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.66, appearance: '白色固体', deltaHfKJPerMol: -1284.9, deltaGfKJPerMol: -1170.6 },
  { id: 'mgso4-aq', name: '硫酸镁溶液', formula: 'MgSO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1376.1, deltaGfKJPerMol: -1199.3 },
  { id: 'mgno32', name: '硝酸镁', formula: 'Mg(NO3)2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.3, appearance: '白色固体，易潮解', deltaHfKJPerMol: -790.5, deltaGfKJPerMol: -604.0 },
  { id: 'mgno32-aq', name: '硝酸镁溶液', formula: 'Mg(NO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -881.6, deltaGfKJPerMol: -677.3 },
  { id: 'cano32', name: '硝酸钙', formula: 'Ca(NO3)2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.5, appearance: '白色固体，易潮解', deltaHfKJPerMol: -938.2, deltaGfKJPerMol: -743.9 },
  { id: 'cano32-aq', name: '硝酸钙溶液', formula: 'Ca(NO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -957.55, deltaGfKJPerMol: -776.1 },
  { id: 'bano32-aq', name: '硝酸钡溶液', formula: 'Ba(NO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -953.08, deltaGfKJPerMol: -783.3 },

  // ---------- 常见有机物 ----------
  { id: 'c2h5oh', name: '乙醇', formula: 'C2H5OH', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.789, appearance: '无色挥发性液体', deltaHfKJPerMol: -277.7, deltaGfKJPerMol: -174.8 },
  { id: 'c6h12o6', name: '葡萄糖', formula: 'C6H12O6', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.54, appearance: '白色晶体', deltaHfKJPerMol: -1273.3, deltaGfKJPerMol: -910.4 },
  { id: 'ch3oh', name: '甲醇', formula: 'CH3OH', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.792, appearance: '无色挥发性液体，有毒', deltaHfKJPerMol: -238.7, deltaGfKJPerMol: -166.3 },
  { id: 'hcho', name: '甲醛', formula: 'HCHO', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00134, appearance: '无色刺激性气体', deltaHfKJPerMol: -108.6, deltaGfKJPerMol: -102.5 },
  { id: 'ch3cho', name: '乙醛', formula: 'CH3CHO', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.784, appearance: '无色挥发性液体', deltaHfKJPerMol: -192.4, deltaGfKJPerMol: -128.2 },
  { id: 'c2h4', name: '乙烯', formula: 'C2H4', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00125, appearance: '无色气体，植物生长调节剂', deltaHfKJPerMol: 52.3, deltaGfKJPerMol: 68.1 },
  { id: 'c2h2', name: '乙炔', formula: 'C2H2', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00116, appearance: '无色气体，燃烧火焰明亮', deltaHfKJPerMol: 226.7, deltaGfKJPerMol: 209.2 },
  { id: 'c6h6', name: '苯', formula: 'C6H6', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.876, appearance: '无色有芳香气味的液体', deltaHfKJPerMol: 49.0, deltaGfKJPerMol: 124.5 },
  { id: 'ch3cooc2h5', name: '乙酸乙酯', formula: 'CH3COOC2H5', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.902, appearance: '无色芳香液体，微溶于水', deltaHfKJPerMol: -483.5, deltaGfKJPerMol: -332.8 },
  { id: 'c12h22o11', name: '蔗糖', formula: 'C12H22O11', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.587, appearance: '白色晶体，易溶于水', deltaHfKJPerMol: -2226.1, deltaGfKJPerMol: -1543.8 },
  { id: 'co(nh2)2', name: '尿素', formula: 'CO(NH2)2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.32, appearance: '白色晶体（常用氮肥）', deltaHfKJPerMol: -333.1, deltaGfKJPerMol: -197.3 },

  // ---------- 第二批扩充（T66）：单质与气体 ----------
  { id: 'f2', name: '氟气', formula: 'F2', phase: 'gas', color: '#e8f0b0', densityGPerMl: 0.0017, appearance: '淡黄绿色刺激性气体，氧化性极强', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'he', name: '氦气', formula: 'He', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.000178, appearance: '无色气体，密度很小', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ne', name: '氖气', formula: 'Ne', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.0009, appearance: '无色气体，通电发红光', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ar', name: '氩气', formula: 'Ar', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00178, appearance: '无色气体，化学性质稳定', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'kr', name: '氪气', formula: 'Kr', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00375, appearance: '无色气体，化学性质极不活泼', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'li', name: '锂', formula: 'Li', phase: 'solid', color: '#d8d8d8', densityGPerMl: 0.534, appearance: '银白色软金属，密度最小的金属', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'rb', name: '铷', formula: 'Rb', phase: 'solid', color: '#d8d0c0', densityGPerMl: 1.53, appearance: '银白色软金属，遇水剧烈反应', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'cs', name: '铯', formula: 'Cs', phase: 'solid', color: '#d8c878', densityGPerMl: 1.87, appearance: '淡金黄色软金属，遇水发生爆炸性反应', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'sr', name: '锶', formula: 'Sr', phase: 'solid', color: '#d0d0c0', densityGPerMl: 2.64, appearance: '银白色金属，焰色呈洋红色', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'ti', name: '钛', formula: 'Ti', phase: 'solid', color: '#b8bcc2', densityGPerMl: 4.51, appearance: '银白色金属，耐腐蚀', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'b', name: '硼', formula: 'B', phase: 'solid', color: '#3a3a3a', densityGPerMl: 2.34, appearance: '棕黑色固体（无定形硼）', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'pt', name: '铂', formula: 'Pt', phase: 'solid', color: '#d9dde2', densityGPerMl: 21.45, appearance: '银白色金属（铂金），化学性质稳定', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'au', name: '金', formula: 'Au', phase: 'solid', color: '#e8c23a', densityGPerMl: 19.32, appearance: '金黄色金属，化学性质稳定', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'w', name: '钨', formula: 'W', phase: 'solid', color: '#9a9ea6', densityGPerMl: 19.25, appearance: '银白色金属，熔点很高（灯丝材料）', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'p4', name: '白磷', formula: 'P4', phase: 'solid', color: '#f2e9c8', densityGPerMl: 1.82, appearance: '白色蜡状固体，易自燃，剧毒', deltaHfKJPerMol: 0, deltaGfKJPerMol: 0 },
  { id: 'diamond', name: '金刚石', formula: 'C', phase: 'solid', color: '#d9f0ff', densityGPerMl: 3.51, appearance: '无色透明晶体，天然最硬的物质', deltaHfKJPerMol: 1.9, deltaGfKJPerMol: 2.9 },

  // ---------- 第二批扩充（T66）：氧化物与氢氧化物 ----------
  { id: 'sno2', name: '二氧化锡', formula: 'SnO2', phase: 'solid', color: '#f2f2f2', densityGPerMl: 6.95, appearance: '白色固体', deltaHfKJPerMol: -580.7, deltaGfKJPerMol: -519.7 },
  { id: 'nio', name: '氧化镍', formula: 'NiO', phase: 'solid', color: '#7a9e6b', densityGPerMl: 6.67, appearance: '绿色固体', deltaHfKJPerMol: -239.7, deltaGfKJPerMol: -211.7 },
  { id: 'coo', name: '氧化钴', formula: 'CoO', phase: 'solid', color: '#6b7a6b', densityGPerMl: 6.44, appearance: '灰绿色固体', deltaHfKJPerMol: -237.9, deltaGfKJPerMol: -214.2 },
  { id: 'tio2', name: '二氧化钛', formula: 'TiO2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 4.23, appearance: '白色固体（钛白粉）', deltaHfKJPerMol: -944.0, deltaGfKJPerMol: -889.5 },
  { id: 'mn3o4', name: '四氧化三锰', formula: 'Mn3O4', phase: 'solid', color: '#5a4636', densityGPerMl: 4.86, appearance: '棕黑色固体', deltaHfKJPerMol: -1387.8, deltaGfKJPerMol: -1283.2 },
  { id: 'v2o5', name: '五氧化二钒', formula: 'V2O5', phase: 'solid', color: '#c97a2a', densityGPerMl: 3.36, appearance: '橙红色固体（接触法制硫酸的催化剂）', deltaHfKJPerMol: -1550.6, deltaGfKJPerMol: -1419.5 },
  { id: 'b2o3', name: '三氧化二硼', formula: 'B2O3', phase: 'solid', color: '#f2f2f2', densityGPerMl: 2.46, appearance: '白色玻璃状固体', deltaHfKJPerMol: -1272.8, deltaGfKJPerMol: -1193.7 },
  { id: 'li2o', name: '氧化锂', formula: 'Li2O', phase: 'solid', color: '#f0f0f0', densityGPerMl: 2.01, appearance: '白色固体', deltaHfKJPerMol: -598.8, deltaGfKJPerMol: -561.2 },
  { id: 'cdo', name: '氧化镉', formula: 'CdO', phase: 'solid', color: '#8a4a2a', densityGPerMl: 8.15, appearance: '棕红色固体', deltaHfKJPerMol: -258.4, deltaGfKJPerMol: -228.4 },
  { id: 'wo3', name: '三氧化钨', formula: 'WO3', phase: 'solid', color: '#e8d44d', densityGPerMl: 7.16, appearance: '黄色固体', deltaHfKJPerMol: -842.9, deltaGfKJPerMol: -764.1 },
  { id: 'pb3o4', name: '四氧化三铅', formula: 'Pb3O4', phase: 'solid', color: '#c8402a', densityGPerMl: 9.1, appearance: '鲜红色固体（铅丹）', deltaHfKJPerMol: -718.4, deltaGfKJPerMol: -601.2 },
  { id: 'sro', name: '氧化锶', formula: 'SrO', phase: 'solid', color: '#f4f4f4', densityGPerMl: 5.7, appearance: '白色固体', deltaHfKJPerMol: -590.4, deltaGfKJPerMol: -561.1 },
  { id: 'znoh2', name: '氢氧化锌', formula: 'Zn(OH)2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.05, appearance: '白色沉淀，两性氢氧化物', deltaHfKJPerMol: -641.9, deltaGfKJPerMol: -555.5, ksp: 3e-17 },
  { id: 'mnoh2', name: '氢氧化锰', formula: 'Mn(OH)2', phase: 'solid', color: '#f0e8e0', densityGPerMl: 3.26, appearance: '白色沉淀，易被氧化', deltaHfKJPerMol: -682.8, deltaGfKJPerMol: -615.6, ksp: 1.6e-13 },
  { id: 'lioh', name: '氢氧化锂', formula: 'LiOH', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.46, appearance: '白色固体', deltaHfKJPerMol: -484.9, deltaGfKJPerMol: -438.9 },

  // ---------- 第二批扩充（T66）：酸 ----------
  { id: 'hclo', name: '次氯酸', formula: 'HClO', phase: 'aqueous', color: '#d9edc8', densityGPerMl: 1.0, appearance: '淡黄绿色弱酸性溶液，有漂白性', deltaHfKJPerMol: -120.9, deltaGfKJPerMol: -79.9, pKa: 7.53 },
  { id: 'h3bo3', name: '硼酸', formula: 'H3BO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.435, appearance: '白色片状晶体', deltaHfKJPerMol: -1094.3, deltaGfKJPerMol: -968.9, pKa: 9.24 },

  // ---------- 第二批扩充（T66）：盐类固体 ----------
  { id: 'khco3', name: '碳酸氢钾', formula: 'KHCO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.17, appearance: '白色晶体', deltaHfKJPerMol: -963.2, deltaGfKJPerMol: -863.6 },
  { id: 'khso4', name: '硫酸氢钾', formula: 'KHSO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.24, appearance: '白色晶体，水溶液呈强酸性', deltaHfKJPerMol: -1160.6, deltaGfKJPerMol: -1027.0 },
  { id: 'kh2po4', name: '磷酸二氢钾', formula: 'KH2PO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.34, appearance: '白色晶体（常用钾肥）', deltaHfKJPerMol: -1568.8, deltaGfKJPerMol: -1411.0 },
  { id: 'na3po4', name: '磷酸钠', formula: 'Na3PO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.54, appearance: '白色固体，易潮解', deltaHfKJPerMol: -1993.0, deltaGfKJPerMol: -1816.0 },
  { id: 'naclo3', name: '氯酸钠', formula: 'NaClO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.49, appearance: '白色晶体', deltaHfKJPerMol: -365.8, deltaGfKJPerMol: -262.3 },
  { id: 'kclo4', name: '高氯酸钾', formula: 'KClO4', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.52, appearance: '白色晶体', deltaHfKJPerMol: -432.8, deltaGfKJPerMol: -303.2 },
  { id: 'k2cro4', name: '铬酸钾', formula: 'K2CrO4', phase: 'solid', color: '#f2d43a', densityGPerMl: 2.73, appearance: '黄色晶体', deltaHfKJPerMol: -1381.1, deltaGfKJPerMol: -1297.0 },
  { id: 'ch3coona', name: '醋酸钠', formula: 'CH3COONa', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.53, appearance: '白色晶体（无水醋酸钠）', deltaHfKJPerMol: -708.8, deltaGfKJPerMol: -607.5 },
  { id: 'caf2', name: '氟化钙', formula: 'CaF2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.18, appearance: '白色固体（萤石）', deltaHfKJPerMol: -1228.8, deltaGfKJPerMol: -1170.6, ksp: 3.9e-11 },
  { id: 'ca3po42', name: '磷酸钙', formula: 'Ca3(PO4)2', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.14, appearance: '白色沉淀（磷矿石主要成分）', deltaHfKJPerMol: -4120.8, deltaGfKJPerMol: -3884.7, ksp: 2.07e-33 },
  { id: 'znco3', name: '碳酸锌', formula: 'ZnCO3', phase: 'solid', color: '#f4f4f4', densityGPerMl: 4.4, appearance: '白色沉淀', deltaHfKJPerMol: -812.8, deltaGfKJPerMol: -731.0, ksp: 1.46e-10 },
  { id: 'mnco3', name: '碳酸锰', formula: 'MnCO3', phase: 'solid', color: '#d8b8a8', densityGPerMl: 3.7, appearance: '浅粉色固体（菱锰矿）', deltaHfKJPerMol: -894.1, deltaGfKJPerMol: -816.7, ksp: 2.24e-11 },
  { id: 'naf', name: '氟化钠', formula: 'NaF', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.56, appearance: '白色晶体', deltaHfKJPerMol: -576.6, deltaGfKJPerMol: -545.1 },
  { id: 'nabr', name: '溴化钠', formula: 'NaBr', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.21, appearance: '白色晶体', deltaHfKJPerMol: -361.1, deltaGfKJPerMol: -349.0 },
  { id: 'nai', name: '碘化钠', formula: 'NaI', phase: 'solid', color: '#f4f4f4', densityGPerMl: 3.67, appearance: '白色晶体', deltaHfKJPerMol: -288.3, deltaGfKJPerMol: -284.5 },
  { id: 'mnso4', name: '硫酸锰', formula: 'MnSO4', phase: 'solid', color: '#e8d8d8', densityGPerMl: 3.25, appearance: '白色固体', deltaHfKJPerMol: -1065.2, deltaGfKJPerMol: -957.3 },
  { id: 'pbi2', name: '碘化铅', formula: 'PbI2', phase: 'solid', color: '#f2d43a', densityGPerMl: 6.16, appearance: '黄色沉淀', deltaHfKJPerMol: -175.5, deltaGfKJPerMol: -174.1, ksp: 7.1e-9 },
  { id: 'nano2', name: '亚硝酸钠', formula: 'NaNO2', phase: 'solid', color: '#f2f2d0', densityGPerMl: 2.17, appearance: '白色晶体（工业用盐，有毒）', deltaHfKJPerMol: -359.4, deltaGfKJPerMol: -284.6 },
  { id: 'licl', name: '氯化锂', formula: 'LiCl', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.07, appearance: '白色晶体，易潮解', deltaHfKJPerMol: -408.6, deltaGfKJPerMol: -384.1 },
  { id: 'nh4br', name: '溴化铵', formula: 'NH4Br', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.43, appearance: '白色晶体', deltaHfKJPerMol: -270.8, deltaGfKJPerMol: -175.1 },
  { id: 'caso4-2h2o', name: '石膏', formula: 'CaSO4·2H2O', phase: 'solid', color: '#f4f4f4', densityGPerMl: 2.32, appearance: '白色晶体（生石膏）', deltaHfKJPerMol: -2022.6, deltaGfKJPerMol: -1797.2 },
  { id: 'na2so4-10h2o', name: '芒硝', formula: 'Na2SO4·10H2O', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.46, appearance: '无色晶体，易风化', deltaHfKJPerMol: -4327.3, deltaGfKJPerMol: -3646.9 },
  { id: 'na2co3-10h2o', name: '碳酸钠晶体', formula: 'Na2CO3·10H2O', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.44, appearance: '无色晶体，易风化', deltaHfKJPerMol: -4081.3, deltaGfKJPerMol: -3429.7 },
  { id: 'cucl', name: '氯化亚铜', formula: 'CuCl', phase: 'solid', color: '#f0f0e8', densityGPerMl: 4.14, appearance: '白色沉淀', deltaHfKJPerMol: -137.2, deltaGfKJPerMol: -119.9, ksp: 1.72e-7 },

  // ---------- 第二批扩充（T66）：常见盐溶液（ΔfH° / ΔfG° 取对应离子标准值之和） ----------
  { id: 'khco3-aq', name: '碳酸氢钾溶液', formula: 'KHCO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -944.13, deltaGfKJPerMol: -869.31 },
  { id: 'na3po4-aq', name: '磷酸钠溶液', formula: 'Na3PO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液，显碱性', deltaHfKJPerMol: -1997.76, deltaGfKJPerMol: -1804.4 },
  { id: 'na2hpo4-aq', name: '磷酸氢二钠溶液', formula: 'Na2HPO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1772.34, deltaGfKJPerMol: -1618.0 },
  { id: 'nah2po4-aq', name: '磷酸二氢钠溶液', formula: 'NaH2PO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色酸性溶液', deltaHfKJPerMol: -1536.42, deltaGfKJPerMol: -1392.3 },
  { id: 'kh2po4-aq', name: '磷酸二氢钾溶液', formula: 'KH2PO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色酸性溶液', deltaHfKJPerMol: -1548.44, deltaGfKJPerMol: -1412.86 },
  { id: 'k2hpo4-aq', name: '磷酸氢二钾溶液', formula: 'K2HPO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -1796.38, deltaGfKJPerMol: -1659.12 },
  { id: 'k2so3-aq', name: '亚硫酸钾溶液', formula: 'K2SO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -1139.78, deltaGfKJPerMol: -1051.42 },
  { id: 'na2so3-aq', name: '亚硫酸钠溶液', formula: 'Na2SO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -1115.74, deltaGfKJPerMol: -1010.3 },
  { id: 'naclo-aq', name: '次氯酸钠溶液', formula: 'NaClO', phase: 'aqueous', color: '#d9edc8', densityGPerMl: 1.1, appearance: '淡黄绿色溶液（84 消毒液有效成分），有漂白性', deltaHfKJPerMol: -347.22, deltaGfKJPerMol: -299.1 },
  { id: 'k2cro4-aq', name: '铬酸钾溶液', formula: 'K2CrO4', phase: 'aqueous', color: '#f2d43a', densityGPerMl: 1.1, appearance: '黄色溶液', deltaHfKJPerMol: -1385.48, deltaGfKJPerMol: -1292.67 },
  { id: 'k2cr2o7-aq', name: '重铬酸钾溶液', formula: 'K2Cr2O7', phase: 'aqueous', color: '#e87722', densityGPerMl: 1.1, appearance: '橙红色溶液', deltaHfKJPerMol: -1994.58, deltaGfKJPerMol: -1866.02 },
  { id: 'ca(hco3)2-aq', name: '碳酸氢钙溶液', formula: 'Ca(HCO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液（暂时硬水的主要成分）', deltaHfKJPerMol: -1926.81, deltaGfKJPerMol: -1727.28 },
  { id: 'mghco32-aq', name: '碳酸氢镁溶液', formula: 'Mg(HCO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液（暂时硬水成分）', deltaHfKJPerMol: -1850.83, deltaGfKJPerMol: -1628.5 },
  { id: 'bahco32-aq', name: '碳酸氢钡溶液', formula: 'Ba(HCO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -1921.62, deltaGfKJPerMol: -1734.47 },
  { id: 'nh42co3-aq', name: '碳酸铵溶液', formula: '(NH4)2CO3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液，有氨味', deltaHfKJPerMol: -942.16, deltaGfKJPerMol: -686.43 },
  { id: 'nh4ac-aq', name: '醋酸铵溶液', formula: 'CH3COONH4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.02, appearance: '无色溶液', deltaHfKJPerMol: -618.52, deltaGfKJPerMol: -475.77 },
  { id: 'pbac2-aq', name: '醋酸铅溶液', formula: 'Pb(CH3COO)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.15, appearance: '无色溶液，有甜味（铅糖），有毒', deltaHfKJPerMol: -970.42, deltaGfKJPerMol: -817.35 },
  { id: 'ch3coona-aq', name: '醋酸钠溶液', formula: 'CH3COONa', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -726.13, deltaGfKJPerMol: -658.36 },
  { id: 'khso4-aq', name: '硫酸氢钾溶液', formula: 'KHSO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色酸性溶液', deltaHfKJPerMol: -1161.41, deltaGfKJPerMol: -1026.99 },
  { id: 'nh4hso4-aq', name: '硫酸氢铵溶液', formula: 'NH4HSO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色酸性溶液', deltaHfKJPerMol: -1041.78, deltaGfKJPerMol: -823.84 },
  { id: 'naf-aq', name: '氟化钠溶液', formula: 'NaF', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -572.75, deltaGfKJPerMol: -540.69 },
  { id: 'nabr-aq', name: '溴化钠溶液', formula: 'NaBr', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -361.67, deltaGfKJPerMol: -365.86 },
  { id: 'nai-aq', name: '碘化钠溶液', formula: 'NaI', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -295.31, deltaGfKJPerMol: -313.47 },
  { id: 'mncl2-aq', name: '氯化锰溶液', formula: 'MnCl2', phase: 'aqueous', color: '#f0dcdc', densityGPerMl: 1.08, appearance: '浅粉色溶液', deltaHfKJPerMol: -555.07, deltaGfKJPerMol: -490.56 },
  { id: 'ch3cook-aq', name: '醋酸钾溶液', formula: 'CH3COOK', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -738.15, deltaGfKJPerMol: -678.92 },
  { id: 'mnso4-aq', name: '硫酸锰溶液', formula: 'MnSO4', phase: 'aqueous', color: '#f0dcdc', densityGPerMl: 1.08, appearance: '浅粉色溶液', deltaHfKJPerMol: -1130.02, deltaGfKJPerMol: -972.63 },
  { id: 'znno32-aq', name: '硝酸锌溶液', formula: 'Zn(NO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液', deltaHfKJPerMol: -568.61, deltaGfKJPerMol: -369.56 },
  { id: 'mnno32-aq', name: '硝酸锰溶液', formula: 'Mn(NO3)2', phase: 'aqueous', color: '#f0dcdc', densityGPerMl: 1.05, appearance: '浅粉色溶液', deltaHfKJPerMol: -635.47, deltaGfKJPerMol: -450.6 },
  { id: 'feno32-aq', name: '硝酸亚铁溶液', formula: 'Fe(NO3)2', phase: 'aqueous', color: '#a8d0b8', densityGPerMl: 1.08, appearance: '浅绿色溶液', deltaHfKJPerMol: -503.82, deltaGfKJPerMol: -301.37 },
  { id: 'alno33-aq', name: '硝酸铝溶液', formula: 'Al(NO3)3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.08, appearance: '无色溶液', deltaHfKJPerMol: -1153.08, deltaGfKJPerMol: -818.75 },
  { id: 'al2so43-aq', name: '硫酸铝溶液', formula: 'Al2(SO4)3', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -3789.81, deltaGfKJPerMol: -3203.59 },
  { id: 'pbno32-aq', name: '硝酸铅溶液', formula: 'Pb(NO3)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.1, appearance: '无色溶液', deltaHfKJPerMol: -413.12, deltaGfKJPerMol: -246.93 },
  { id: 'ca(h2po4)2-aq', name: '磷酸二氢钙溶液', formula: 'Ca(H2PO4)2', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液（过磷酸钙有效成分）', deltaHfKJPerMol: -3135.43, deltaGfKJPerMol: -2814.38 },
  { id: 'nh4h2po4-aq', name: '磷酸二氢铵溶液', formula: 'NH4H2PO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液（氮磷复合肥）', deltaHfKJPerMol: -1428.81, deltaGfKJPerMol: -1209.71 },
  { id: 'nh42hpo4-aq', name: '磷酸氢二铵溶液', formula: '(NH4)2HPO4', phase: 'aqueous', color: '#a6c9e4', densityGPerMl: 1.05, appearance: '无色溶液（氮磷复合肥）', deltaHfKJPerMol: -1557.12, deltaGfKJPerMol: -1252.82 },

  // ---------- 第二批扩充（T66）：常见有机物 ----------
  { id: 'c6h5oh', name: '苯酚', formula: 'C6H5OH', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.07, appearance: '无色晶体，有特殊气味，有毒', deltaHfKJPerMol: -165.0, deltaGfKJPerMol: -120.0 },
  { id: 'c6h5cooh', name: '苯甲酸', formula: 'C6H5COOH', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.27, appearance: '白色晶体（安息香酸）', deltaHfKJPerMol: -385.2, deltaGfKJPerMol: -309.2 },
  { id: 'ch3coch3', name: '丙酮', formula: 'CH3COCH3', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.784, appearance: '无色易挥发液体', deltaHfKJPerMol: -248.4, deltaGfKJPerMol: -155.4 },
  { id: 'c2h6', name: '乙烷', formula: 'C2H6', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00136, appearance: '无色气体', deltaHfKJPerMol: -84.7, deltaGfKJPerMol: -32.8 },
  { id: 'c3h8', name: '丙烷', formula: 'C3H8', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00201, appearance: '无色气体（液化石油气主要成分）', deltaHfKJPerMol: -104.7, deltaGfKJPerMol: -23.4 },
  { id: 'c3h6', name: '丙烯', formula: 'C3H6', phase: 'gas', color: '#d7e7f4', densityGPerMl: 0.00188, appearance: '无色气体', deltaHfKJPerMol: 20.4, deltaGfKJPerMol: 62.8 },
  { id: 'c7h8', name: '甲苯', formula: 'C7H8', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.867, appearance: '无色液体，有芳香气味', deltaHfKJPerMol: 12.0, deltaGfKJPerMol: 122.0 },
  { id: 'c3h7oh', name: '正丙醇', formula: 'C3H7OH', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.803, appearance: '无色液体', deltaHfKJPerMol: -302.6, deltaGfKJPerMol: -169.1 },
];

function buildLibrary(seeds: readonly SubstanceSeed[]): Record<string, Substance> {
  const library: Record<string, Substance> = {};
  for (const seed of seeds) {
    if (seed.id in library) throw new Error(`物质 id 重复：${seed.id}`);
    const composition = parseFormula(seed.formula);
    library[seed.id] = { ...seed, composition, molarMass: molarMassOf(composition) };
  }
  return library;
}

export const SUBSTANCES: Readonly<Record<string, Substance>> = buildLibrary(SUBSTANCE_SEEDS);

/** 物质库的全部条目（顺序与定义一致）。 */
export const ALL_SUBSTANCES: readonly Substance[] = Object.values(SUBSTANCES);

export const WATER: Substance = SUBSTANCES['water'] as Substance;

/** 按 id 取物质；不存在返回 undefined。 */
export function getSubstance(id: string): Substance | undefined {
  return Object.prototype.hasOwnProperty.call(SUBSTANCES, id) ? SUBSTANCES[id] : undefined;
}

export function getSubstanceVisual(id: string): SubstanceVisual {
  return getSubstance(id) ?? { id, name: id, color: '#8fa3b8', molarMass: 1, densityGPerMl: 1 };
}

export function hasSubstance(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(SUBSTANCES, id);
}

/** 给定体积（mL）的纯液体对应的摩尔数。 */
export function liquidMolesForVolume(substanceId: string, volumeMl: number): number {
  if (volumeMl <= 0) return 0;
  const visual = getSubstanceVisual(substanceId);
  return (volumeMl * visual.densityGPerMl) / visual.molarMass;
}

/** 由摩尔数反算纯液体体积（mL）。 */
export function liquidVolumeForMoles(substanceId: string, moles: number): number {
  if (moles <= 0) return 0;
  const visual = getSubstanceVisual(substanceId);
  return (moles * visual.molarMass) / visual.densityGPerMl;
}
