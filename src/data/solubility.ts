/**
 * 难溶电解质的溶解平衡数据（T68）。
 *
 * 对物质库中每个带 `ksp` 的固体，登记其溶解方程 M_aX_b(s) ⇌ a·M + b·X 的
 * 阳离子与阴离子（指向 `IONS` 中的质子化形态、强电解质离子或水中的 OH⁻）及化学计量数；
 * 溶度积本身只保存在 `src/data/substances.ts`（单一数据源）。
 *
 * 只描述化学式与离子形态，不写溶解度数值结论；溶解度由求解器按 Ksp 与酸碱平衡算出。
 */

export type SolubilityIonRef =
  | { readonly kind: 'spectator'; readonly ionId: string }
  | { readonly kind: 'system'; readonly systemId: string; readonly formIndex: number }
  | { readonly kind: 'hydroxide' };

export interface SolubilityEquilibriumDef {
  readonly cation: SolubilityIonRef;
  readonly cationCount: number;
  readonly anion: SolubilityIonRef;
  readonly anionCount: number;
}

const OH: SolubilityIonRef = { kind: 'hydroxide' };

export const SOLUBILITY_EQUILIBRIA: Readonly<Record<string, SolubilityEquilibriumDef>> = {
  // —— 氢氧化物 ——
  caoh2: { cation: { kind: 'spectator', ionId: 'ca2+' }, cationCount: 1, anion: OH, anionCount: 2 },
  mgoh2: { cation: { kind: 'system', systemId: 'magnesium2', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 2 },
  aloh3: { cation: { kind: 'system', systemId: 'aluminum', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 3 },
  feoh2: { cation: { kind: 'system', systemId: 'iron2', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 2 },
  feoh3: { cation: { kind: 'system', systemId: 'iron3', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 3 },
  cuoh2: { cation: { kind: 'system', systemId: 'copper2', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 2 },
  znoh2: { cation: { kind: 'system', systemId: 'zinc2', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 2 },
  mnoh2: { cation: { kind: 'system', systemId: 'manganese2', formIndex: 0 }, cationCount: 1, anion: OH, anionCount: 2 },

  // —— 卤化物 ——
  agcl: { cation: { kind: 'spectator', ionId: 'ag+' }, cationCount: 1, anion: { kind: 'spectator', ionId: 'cl-' }, anionCount: 1 },
  agbr: { cation: { kind: 'spectator', ionId: 'ag+' }, cationCount: 1, anion: { kind: 'spectator', ionId: 'br-' }, anionCount: 1 },
  agi: { cation: { kind: 'spectator', ionId: 'ag+' }, cationCount: 1, anion: { kind: 'spectator', ionId: 'i-' }, anionCount: 1 },
  pbcl2: { cation: { kind: 'system', systemId: 'lead2', formIndex: 0 }, cationCount: 1, anion: { kind: 'spectator', ionId: 'cl-' }, anionCount: 2 },
  pbi2: { cation: { kind: 'system', systemId: 'lead2', formIndex: 0 }, cationCount: 1, anion: { kind: 'spectator', ionId: 'i-' }, anionCount: 2 },
  cucl: { cation: { kind: 'spectator', ionId: 'cu+' }, cationCount: 1, anion: { kind: 'spectator', ionId: 'cl-' }, anionCount: 1 },
  caf2: { cation: { kind: 'spectator', ionId: 'ca2+' }, cationCount: 1, anion: { kind: 'system', systemId: 'hydrofluoric', formIndex: 1 }, anionCount: 2 },

  // —— 碳酸盐 ——
  caco3: { cation: { kind: 'spectator', ionId: 'ca2+' }, cationCount: 1, anion: { kind: 'system', systemId: 'carbonate', formIndex: 2 }, anionCount: 1 },
  baco3: { cation: { kind: 'spectator', ionId: 'ba2+' }, cationCount: 1, anion: { kind: 'system', systemId: 'carbonate', formIndex: 2 }, anionCount: 1 },
  mgco3: { cation: { kind: 'system', systemId: 'magnesium2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'carbonate', formIndex: 2 }, anionCount: 1 },
  znco3: { cation: { kind: 'system', systemId: 'zinc2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'carbonate', formIndex: 2 }, anionCount: 1 },
  mnco3: { cation: { kind: 'system', systemId: 'manganese2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'carbonate', formIndex: 2 }, anionCount: 1 },
  ag2co3: { cation: { kind: 'spectator', ionId: 'ag+' }, cationCount: 2, anion: { kind: 'system', systemId: 'carbonate', formIndex: 2 }, anionCount: 1 },

  // —— 硫酸盐 ——
  baso4: { cation: { kind: 'spectator', ionId: 'ba2+' }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfate', formIndex: 1 }, anionCount: 1 },
  caso4: { cation: { kind: 'spectator', ionId: 'ca2+' }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfate', formIndex: 1 }, anionCount: 1 },
  pbso4: { cation: { kind: 'system', systemId: 'lead2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfate', formIndex: 1 }, anionCount: 1 },
  ag2so4: { cation: { kind: 'spectator', ionId: 'ag+' }, cationCount: 2, anion: { kind: 'system', systemId: 'sulfate', formIndex: 1 }, anionCount: 1 },

  // —— 硫化物 ——
  fes: { cation: { kind: 'system', systemId: 'iron2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },
  zns: { cation: { kind: 'system', systemId: 'zinc2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },
  mns: { cation: { kind: 'system', systemId: 'manganese2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },
  cus: { cation: { kind: 'system', systemId: 'copper2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },
  pbs: { cation: { kind: 'system', systemId: 'lead2', formIndex: 0 }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },
  cds: { cation: { kind: 'spectator', ionId: 'cd2+' }, cationCount: 1, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },
  ag2s: { cation: { kind: 'spectator', ionId: 'ag+' }, cationCount: 2, anion: { kind: 'system', systemId: 'sulfide', formIndex: 2 }, anionCount: 1 },

  // —— 磷酸盐 ——
  ca3po42: { cation: { kind: 'spectator', ionId: 'ca2+' }, cationCount: 3, anion: { kind: 'system', systemId: 'phosphate', formIndex: 3 }, anionCount: 2 },
};
