/**
 * 配位平衡数据（T70 / T72）。
 *
 * 1. `LIGANDS`：能与金属离子配位的游离配体。配体有两种来源：
 *    - `system`：某个质子化体系中的一种形态（如氨体系的 NH₃），游离浓度由该体系的
 *      分布与物料衡算决定；
 *    - `spectator`：强电解质离子（如 Cl⁻、Br⁻、I⁻），本身就是游离配体，总量全部计入
 *      配体物料衡算。
 * 2. `COMPLEXES`：金属中心与配体形成的配离子，登记中心离子（质子化体系或强电解质离子）、
 *    配体及其个数、配离子电荷、显示标签与累积稳定常数 β_n（M + nL ⇌ ML_n，298.15 K）。
 *
 * 中间配位数的配离子（如 Ag(NH₃)⁺、Cu(NH₃)²⁺ 等）并入总累积常数 β_n 中，不单独列出；
 * 这里只记录平衡数据，溶液中的分布与溶解平衡由求解器按 β、Ksp 与配体物料衡算算出。
 *
 * 配体为中性分子（NH₃）时配位不改变中心电荷；配体为阴离子（Cl⁻、Br⁻、I⁻）时
 * 配离子电荷 = 中心起始形态电荷 + n × 配体电荷（如 Ag⁺ + 2Cl⁻ → AgCl₂⁻）。
 *
 * 数据取 25 ℃ 水溶液常用累积稳定常数（教材 / 手册附表，浓度以 mol/L 计）：
 * 氨配离子 Ag(NH₃)₂⁺ 1.1×10⁷、Cu(NH₃)₄²⁺ 2.1×10¹³、Zn(NH₃)₄²⁺ 2.9×10⁹；
 * 卤配离子 AgCl₂⁻ 1.1×10⁵、AgBr₂⁻ 2.1×10⁷、AgI₂⁻ 5.5×10¹¹、CuCl₂⁻ 3.0×10⁵。
 * 只计二配位（中间配位数并入总 β₂），不含更高配位数、氰配离子与混合配体配合物。
 */

export type LigandSource =
  | { readonly kind: 'system'; readonly systemId: string; readonly formIndex: number }
  | { readonly kind: 'spectator'; readonly ionId: string };

export interface LigandDef {
  readonly id: string;
  /** 面板显示用的配体标签，如 “NH₃”“Cl⁻”。 */
  readonly label: string;
  /** 游离配体来源：质子化体系中的形态，或强电解质离子。 */
  readonly source: LigandSource;
}

export type ComplexCenterRef =
  | { readonly kind: 'spectator'; readonly ionId: string }
  | { readonly kind: 'system'; readonly systemId: string };

export interface ComplexDef {
  readonly id: string;
  /** 面板显示用的配离子标签，如 “Ag(NH₃)₂⁺”。 */
  readonly label: string;
  readonly charge: number;
  readonly center: ComplexCenterRef;
  readonly ligandId: string;
  readonly ligandCount: number;
  /** 累积稳定常数 β_n（浓度以 mol/L 计）。 */
  readonly beta: number;
}

export const LIGANDS: Readonly<Record<string, LigandDef>> = {
  ammonia: {
    id: 'ammonia',
    label: 'NH₃',
    source: { kind: 'system', systemId: 'ammonia', formIndex: 1 },
  },
  chloride: { id: 'chloride', label: 'Cl⁻', source: { kind: 'spectator', ionId: 'cl-' } },
  bromide: { id: 'bromide', label: 'Br⁻', source: { kind: 'spectator', ionId: 'br-' } },
  iodide: { id: 'iodide', label: 'I⁻', source: { kind: 'spectator', ionId: 'i-' } },
};

export const COMPLEXES: Readonly<Record<string, ComplexDef>> = {
  'ag(nh3)2+': {
    id: 'ag(nh3)2+',
    label: 'Ag(NH₃)₂⁺',
    charge: 1,
    center: { kind: 'spectator', ionId: 'ag+' },
    ligandId: 'ammonia',
    ligandCount: 2,
    beta: 1.1e7,
  },
  'cu(nh3)42+': {
    id: 'cu(nh3)42+',
    label: 'Cu(NH₃)₄²⁺',
    charge: 2,
    center: { kind: 'system', systemId: 'copper2' },
    ligandId: 'ammonia',
    ligandCount: 4,
    beta: 2.1e13,
  },
  'zn(nh3)42+': {
    id: 'zn(nh3)42+',
    label: 'Zn(NH₃)₄²⁺',
    charge: 2,
    center: { kind: 'system', systemId: 'zinc2' },
    ligandId: 'ammonia',
    ligandCount: 4,
    beta: 2.9e9,
  },
  'agcl2-': {
    id: 'agcl2-',
    label: 'AgCl₂⁻',
    charge: -1,
    center: { kind: 'spectator', ionId: 'ag+' },
    ligandId: 'chloride',
    ligandCount: 2,
    beta: 1.1e5,
  },
  'agbr2-': {
    id: 'agbr2-',
    label: 'AgBr₂⁻',
    charge: -1,
    center: { kind: 'spectator', ionId: 'ag+' },
    ligandId: 'bromide',
    ligandCount: 2,
    beta: 2.1e7,
  },
  'agi2-': {
    id: 'agi2-',
    label: 'AgI₂⁻',
    charge: -1,
    center: { kind: 'spectator', ionId: 'ag+' },
    ligandId: 'iodide',
    ligandCount: 2,
    beta: 5.5e11,
  },
  'cucl2-': {
    id: 'cucl2-',
    label: 'CuCl₂⁻',
    charge: -1,
    center: { kind: 'spectator', ionId: 'cu+' },
    ligandId: 'chloride',
    ligandCount: 2,
    beta: 3.0e5,
  },
};
