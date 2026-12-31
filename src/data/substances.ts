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

  // ---------- 常见有机物 ----------
  { id: 'c2h5oh', name: '乙醇', formula: 'C2H5OH', phase: 'liquid', color: '#d7e6f2', densityGPerMl: 0.789, appearance: '无色挥发性液体', deltaHfKJPerMol: -277.7, deltaGfKJPerMol: -174.8 },
  { id: 'c6h12o6', name: '葡萄糖', formula: 'C6H12O6', phase: 'solid', color: '#f4f4f4', densityGPerMl: 1.54, appearance: '白色晶体', deltaHfKJPerMol: -1273.3, deltaGfKJPerMol: -910.4 },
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
