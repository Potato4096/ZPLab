/**
 * 配位平衡数据（T70）。
 *
 * 1. `LIGANDS`：能与金属离子配位的游离配体（如 NH₃）。配体本身是某个质子化体系中的
 *    一种形态（如氨体系的 NH₃ 形态），其游离浓度由该体系的分布与物料衡算决定。
 * 2. `COMPLEXES`：金属中心与配体形成的配离子，登记中心离子（质子化体系或强电解质离子）、
 *    配体及其个数、配离子电荷、显示标签与累积稳定常数 β_n（M + nL ⇌ ML_n，298.15 K）。
 *
 * 中间配位数的配离子（如 Ag(NH₃)⁺、Cu(NH₃)²⁺ 等）并入总累积常数 β_n 中，不单独列出；
 * 这里只记录平衡数据，溶液中的分布与溶解平衡由求解器按 β、Ksp 与配体物料衡算算出。
 */

export interface LigandDef {
  readonly id: string;
  /** 面板显示用的配体分子标签，如 “NH₃”。 */
  readonly label: string;
  /** 游离配体所属的质子化体系（`src/data/ions.ts`）。 */
  readonly systemId: string;
  /** 游离配体在该体系 forms 中的下标（如氨体系 index 1 为 NH₃）。 */
  readonly formIndex: number;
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
  ammonia: { id: 'ammonia', label: 'NH₃', systemId: 'ammonia', formIndex: 1 },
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
};
