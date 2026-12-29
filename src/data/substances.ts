/** 物质的最小展示与换算数据。完整的化学热力学数据将在化学引擎任务中扩充。 */

export interface SubstanceVisual {
  id: string;
  name: string;
  /** 液体展示颜色（十六进制）。 */
  color: string;
  /** 摩尔质量 g/mol。 */
  molarMass: number;
  /** 密度 g/mL。 */
  densityGPerMl: number;
}

export const WATER: SubstanceVisual = {
  id: 'water',
  name: '水',
  color: '#4fa3e0',
  molarMass: 18.015,
  densityGPerMl: 0.997,
};

export const SUBSTANCES: Readonly<Record<string, SubstanceVisual>> = {
  [WATER.id]: WATER,
};

export function getSubstanceVisual(id: string): SubstanceVisual {
  return SUBSTANCES[id] ?? { id, name: id, color: '#8fa3b8', molarMass: 1, densityGPerMl: 1 };
}

export function hasSubstance(id: string): boolean {
  return id in SUBSTANCES;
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
