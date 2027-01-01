/**
 * 溶液离子组成与酸碱平衡数据（T67）。
 *
 * 1. `ION_SYSTEMS`：能给出 / 接受质子的离子体系（弱酸、弱碱、多元酸及其共轭碱、
 *    可水解的金属阳离子），由最质子化形态到最去质子化形态列出各形态的电荷与显示标签，
 *    并给出相邻形态之间的 pKa（298.15 K）。
 * 2. `SPECTATOR_IONS`：不参与质子转移的强电解质离子（Na⁺、Cl⁻ 等）。
 * 3. `SUBSTANCE_IONIZATION`：每摩尔物质溶于水后贡献的各离子体系总量与强电解质离子。
 *    强酸只计其阴离子（H⁺ 由电荷守恒与水的离子积决定），强碱只计其阳离子（OH⁻ 同理）；
 *    弱酸、弱碱及其盐计入对应的质子化体系，具体形态分布由平衡求解器按当前 [H⁺] 算出。
 *
 * 这里只记录物质本身的电离性质，不记录 pH 或“谁和谁反应”的结论。
 */

export interface IonForm {
  /** 该形态的电荷数（如 SO₄²⁻ 为 −2，NH₄⁺ 为 +1）。 */
  charge: number;
  /** 面板显示用的离子标签（含上下标）。 */
  label: string;
}

export interface IonSystemDef {
  /** 由最质子化到最去质子化的各形态，相邻形态电荷依次减少 1。 */
  forms: readonly IonForm[];
  /** 相邻形态间的解离常数负对数，长度比 forms 少 1。 */
  pKa: readonly number[];
}

export interface SpectatorIonDef {
  charge: number;
  label: string;
}

export interface SubstanceIonization {
  /** 酸体系 id → 每摩尔物质贡献的该体系总物质的量（mol）。 */
  systems?: Readonly<Record<string, number>>;
  /** 强电解质离子 id → 每摩尔物质贡献的物质的量（mol）。 */
  ions?: Readonly<Record<string, number>>;
}

/** 弱酸、弱碱、多元酸与金属离子水解体系（pKa 为 298.15 K 常见值）。 */
export const ION_SYSTEMS: Readonly<Record<string, IonSystemDef>> = {
  acetate: {
    forms: [
      { charge: 0, label: 'CH₃COOH' },
      { charge: -1, label: 'CH₃COO⁻' },
    ],
    pKa: [4.76],
  },
  carbonate: {
    forms: [
      { charge: 0, label: 'H₂CO₃' },
      { charge: -1, label: 'HCO₃⁻' },
      { charge: -2, label: 'CO₃²⁻' },
    ],
    pKa: [6.35, 10.33],
  },
  sulfite: {
    forms: [
      { charge: 0, label: 'H₂SO₃' },
      { charge: -1, label: 'HSO₃⁻' },
      { charge: -2, label: 'SO₃²⁻' },
    ],
    pKa: [1.81, 7.2],
  },
  sulfate: {
    forms: [
      { charge: -1, label: 'HSO₄⁻' },
      { charge: -2, label: 'SO₄²⁻' },
    ],
    pKa: [1.99],
  },
  phosphate: {
    forms: [
      { charge: 0, label: 'H₃PO₄' },
      { charge: -1, label: 'H₂PO₄⁻' },
      { charge: -2, label: 'HPO₄²⁻' },
      { charge: -3, label: 'PO₄³⁻' },
    ],
    pKa: [2.15, 7.21, 12.32],
  },
  ammonia: {
    forms: [
      { charge: 1, label: 'NH₄⁺' },
      { charge: 0, label: 'NH₃' },
    ],
    pKa: [9.25],
  },
  hydrofluoric: {
    forms: [
      { charge: 0, label: 'HF' },
      { charge: -1, label: 'F⁻' },
    ],
    pKa: [3.17],
  },
  hypochlorous: {
    forms: [
      { charge: 0, label: 'HClO' },
      { charge: -1, label: 'ClO⁻' },
    ],
    pKa: [7.53],
  },
  boric: {
    forms: [
      { charge: 0, label: 'H₃BO₃' },
      { charge: -1, label: 'B(OH)₄⁻' },
    ],
    pKa: [9.24],
  },
  nitrous: {
    forms: [
      { charge: 0, label: 'HNO₂' },
      { charge: -1, label: 'NO₂⁻' },
    ],
    pKa: [3.15],
  },
  // 铝与锌为两性金属：羟基配离子链一直延伸到阴离子形态（Al(OH)₄⁻、Zn(OH)₄²⁻），
  // 与物质的 Ksp 联立后自然给出“强碱过量时氢氧化物重新溶解”。pKa 取常见水解常数的教学量级：
  //   铝 β₄ ≈ 10^32.5（Al(OH)₃(s) + OH⁻ ⇌ Al(OH)₄⁻ 的 K ≈ 0.4，Ksp = 1.3×10⁻³³）；
  //   锌 β₄ ≈ 10^16.5（Zn(OH)₂(s) + 2OH⁻ ⇌ Zn(OH)₄²⁻ 的 K ≈ 0.95，Ksp = 3×10⁻¹⁷）。
  aluminum: {
    forms: [
      { charge: 3, label: 'Al³⁺' },
      { charge: 2, label: 'Al(OH)²⁺' },
      { charge: 1, label: 'Al(OH)₂⁺' },
      { charge: 0, label: 'Al(OH)₃' },
      { charge: -1, label: 'Al(OH)₄⁻' },
    ],
    pKa: [5.0, 5.1, 6.7, 6.7],
  },
  iron3: {
    forms: [
      { charge: 3, label: 'Fe³⁺' },
      { charge: 2, label: 'Fe(OH)²⁺' },
    ],
    pKa: [2.2],
  },
  copper2: {
    forms: [
      { charge: 2, label: 'Cu²⁺' },
      { charge: 1, label: 'Cu(OH)⁺' },
    ],
    pKa: [8.0],
  },
  lead2: {
    forms: [
      { charge: 2, label: 'Pb²⁺' },
      { charge: 1, label: 'Pb(OH)⁺' },
    ],
    pKa: [7.7],
  },
  zinc2: {
    forms: [
      { charge: 2, label: 'Zn²⁺' },
      { charge: 1, label: 'Zn(OH)⁺' },
      { charge: 0, label: 'Zn(OH)₂' },
      { charge: -1, label: 'Zn(OH)₃⁻' },
      { charge: -2, label: 'Zn(OH)₄²⁻' },
    ],
    pKa: [9.0, 7.9, 11.5, 11.1],
  },
  iron2: {
    forms: [
      { charge: 2, label: 'Fe²⁺' },
      { charge: 1, label: 'Fe(OH)⁺' },
    ],
    pKa: [9.5],
  },
  manganese2: {
    forms: [
      { charge: 2, label: 'Mn²⁺' },
      { charge: 1, label: 'Mn(OH)⁺' },
    ],
    pKa: [10.6],
  },
  magnesium2: {
    forms: [
      { charge: 2, label: 'Mg²⁺' },
      { charge: 1, label: 'Mg(OH)⁺' },
    ],
    pKa: [11.4],
  },
  sulfide: {
    forms: [
      { charge: 0, label: 'H₂S' },
      { charge: -1, label: 'HS⁻' },
      { charge: -2, label: 'S²⁻' },
    ],
    pKa: [7.0, 14.0],
  },
};

/** 不参与质子转移的强电解质离子：完全解离，计入电荷守恒。 */
export const SPECTATOR_IONS: Readonly<Record<string, SpectatorIonDef>> = {
  'na+': { charge: 1, label: 'Na⁺' },
  'k+': { charge: 1, label: 'K⁺' },
  'ca2+': { charge: 2, label: 'Ca²⁺' },
  'ba2+': { charge: 2, label: 'Ba²⁺' },
  'ag+': { charge: 1, label: 'Ag⁺' },
  'cl-': { charge: -1, label: 'Cl⁻' },
  'br-': { charge: -1, label: 'Br⁻' },
  'i-': { charge: -1, label: 'I⁻' },
  'no3-': { charge: -1, label: 'NO₃⁻' },
  'clo3-': { charge: -1, label: 'ClO₃⁻' },
  'clo4-': { charge: -1, label: 'ClO₄⁻' },
  'mno4-': { charge: -1, label: 'MnO₄⁻' },
  'cro4-2': { charge: -2, label: 'CrO₄²⁻' },
  'cr2o7-2': { charge: -2, label: 'Cr₂O₇²⁻' },
  'cd2+': { charge: 2, label: 'Cd²⁺' },
  'cu+': { charge: 1, label: 'Cu⁺' },
};

/**
 * 各物质每摩尔溶于水后的离子贡献。
 * 强酸（HCl、HNO₃、HBr、HI 等）只给阴离子，强碱（NaOH、KOH、Ca(OH)₂、Ba(OH)₂）只给阳离子。
 * 非电解质（蔗糖、乙醇、过氧化氢等）不列入，视为不电离。
 */
export const SUBSTANCE_IONIZATION: Readonly<Record<string, SubstanceIonization>> = {
  // —— 酸与酸溶液 ——
  'h2so4-aq': { systems: { sulfate: 1 } },
  h2so4: { systems: { sulfate: 1 } },
  'hno3-aq': { ions: { 'no3-': 1 } },
  hno3: { ions: { 'no3-': 1 } },
  'hcl-aq': { ions: { 'cl-': 1 } },
  h2co3: { systems: { carbonate: 1 } },
  h2so3: { systems: { sulfite: 1 } },
  'ch3cooh-aq': { systems: { acetate: 1 } },
  ch3cooh: { systems: { acetate: 1 } },
  'hbr-aq': { ions: { 'br-': 1 } },
  'hi-aq': { ions: { 'i-': 1 } },
  'hf-aq': { systems: { hydrofluoric: 1 } },
  'h3po4-aq': { systems: { phosphate: 1 } },
  h3po4: { systems: { phosphate: 1 } },
  hclo: { systems: { hypochlorous: 1 } },
  h3bo3: { systems: { boric: 1 } },

  // —— 强碱 ——
  'naoh-aq': { ions: { 'na+': 1 } },
  'koh-aq': { ions: { 'k+': 1 } },
  'caoh2-aq': { ions: { 'ca2+': 1 } },
  'baoh2-aq': { ions: { 'ba2+': 1 } },
  'nh3-aq': { systems: { ammonia: 1 } },

  // —— 盐溶液：钾、钠、铵、钙、钡、镁等阳离子与各阴离子 ——
  'nacl-aq': { ions: { 'na+': 1, 'cl-': 1 } },
  'kcl-aq': { ions: { 'k+': 1, 'cl-': 1 } },
  'cacl2-aq': { ions: { 'ca2+': 1, 'cl-': 2 } },
  'mgcl2-aq': { systems: { magnesium2: 1 }, ions: { 'cl-': 2 } },
  'bacl2-aq': { ions: { 'ba2+': 1, 'cl-': 2 } },
  'cucl2-aq': { systems: { copper2: 1 }, ions: { 'cl-': 2 } },
  'fecl2-aq': { systems: { iron2: 1 }, ions: { 'cl-': 2 } },
  'fecl3-aq': { systems: { iron3: 1 }, ions: { 'cl-': 3 } },
  'agno3-aq': { ions: { 'ag+': 1, 'no3-': 1 } },
  'zncl2-aq': { systems: { zinc2: 1 }, ions: { 'cl-': 2 } },
  'nh4cl-aq': { systems: { ammonia: 1 }, ions: { 'cl-': 1 } },
  'na2co3-aq': { systems: { carbonate: 1 }, ions: { 'na+': 2 } },
  'nahco3-aq': { systems: { carbonate: 1 }, ions: { 'na+': 1 } },
  'na2so4-aq': { systems: { sulfate: 1 }, ions: { 'na+': 2 } },
  'cuso4-aq': { systems: { sulfate: 1, copper2: 1 } },
  'feso4-aq': { systems: { sulfate: 1, iron2: 1 } },
  'znso4-aq': { systems: { sulfate: 1, zinc2: 1 } },
  'nano3-aq': { ions: { 'na+': 1, 'no3-': 1 } },
  'k2co3-aq': { systems: { carbonate: 1 }, ions: { 'k+': 2 } },
  'kbr-aq': { ions: { 'k+': 1, 'br-': 1 } },
  'ki-aq': { ions: { 'k+': 1, 'i-': 1 } },
  'kno3-aq': { ions: { 'k+': 1, 'no3-': 1 } },
  'kmno4-aq': { ions: { 'k+': 1, 'mno4-': 1 } },
  'k2so4-aq': { systems: { sulfate: 1 }, ions: { 'k+': 2 } },
  'nahso4-aq': { systems: { sulfate: 1 }, ions: { 'na+': 1 } },
  'cuno32-aq': { systems: { copper2: 1 }, ions: { 'no3-': 2 } },
  'feno33-aq': { systems: { iron3: 1 }, ions: { 'no3-': 3 } },
  'fe2so43-aq': { systems: { iron3: 2, sulfate: 3 } },
  'nh42so4-aq': { systems: { ammonia: 2, sulfate: 1 } },
  'nh4no3-aq': { systems: { ammonia: 1 }, ions: { 'no3-': 1 } },
  'mgso4-aq': { systems: { magnesium2: 1, sulfate: 1 } },
  'mgno32-aq': { systems: { magnesium2: 1 }, ions: { 'no3-': 2 } },
  'cano32-aq': { ions: { 'ca2+': 1, 'no3-': 2 } },
  'bano32-aq': { ions: { 'ba2+': 1, 'no3-': 2 } },
  'khco3-aq': { systems: { carbonate: 1 }, ions: { 'k+': 1 } },
  'na3po4-aq': { systems: { phosphate: 1 }, ions: { 'na+': 3 } },
  'na2hpo4-aq': { systems: { phosphate: 1 }, ions: { 'na+': 2 } },
  'nah2po4-aq': { systems: { phosphate: 1 }, ions: { 'na+': 1 } },
  'kh2po4-aq': { systems: { phosphate: 1 }, ions: { 'k+': 1 } },
  'k2hpo4-aq': { systems: { phosphate: 1 }, ions: { 'k+': 2 } },
  'k2so3-aq': { systems: { sulfite: 1 }, ions: { 'k+': 2 } },
  'na2so3-aq': { systems: { sulfite: 1 }, ions: { 'na+': 2 } },
  'naclo-aq': { systems: { hypochlorous: 1 }, ions: { 'na+': 1 } },
  'k2cro4-aq': { ions: { 'k+': 2, 'cro4-2': 1 } },
  'k2cr2o7-aq': { ions: { 'k+': 2, 'cr2o7-2': 1 } },
  'ca(hco3)2-aq': { systems: { carbonate: 2 }, ions: { 'ca2+': 1 } },
  'mghco32-aq': { systems: { carbonate: 2, magnesium2: 1 } },
  'bahco32-aq': { systems: { carbonate: 2 }, ions: { 'ba2+': 1 } },
  'nh42co3-aq': { systems: { ammonia: 2, carbonate: 1 } },
  'nh4ac-aq': { systems: { ammonia: 1, acetate: 1 } },
  'pbac2-aq': { systems: { acetate: 2, lead2: 1 } },
  'ch3coona-aq': { systems: { acetate: 1 }, ions: { 'na+': 1 } },
  'khso4-aq': { systems: { sulfate: 1 }, ions: { 'k+': 1 } },
  'nh4hso4-aq': { systems: { ammonia: 1, sulfate: 1 } },
  'naf-aq': { systems: { hydrofluoric: 1 }, ions: { 'na+': 1 } },
  'nabr-aq': { ions: { 'na+': 1, 'br-': 1 } },
  'nai-aq': { ions: { 'na+': 1, 'i-': 1 } },
  'mncl2-aq': { systems: { manganese2: 1 }, ions: { 'cl-': 2 } },
  'ch3cook-aq': { systems: { acetate: 1 }, ions: { 'k+': 1 } },
  'mnso4-aq': { systems: { manganese2: 1, sulfate: 1 } },
  'znno32-aq': { systems: { zinc2: 1 }, ions: { 'no3-': 2 } },
  'mnno32-aq': { systems: { manganese2: 1 }, ions: { 'no3-': 2 } },
  'feno32-aq': { systems: { iron2: 1 }, ions: { 'no3-': 2 } },
  'alno33-aq': { systems: { aluminum: 1 }, ions: { 'no3-': 3 } },
  'al2so43-aq': { systems: { aluminum: 2, sulfate: 3 } },
  'pbno32-aq': { systems: { lead2: 1 }, ions: { 'no3-': 2 } },
  'ca(h2po4)2-aq': { systems: { phosphate: 2 }, ions: { 'ca2+': 1 } },
  'nh4h2po4-aq': { systems: { ammonia: 1, phosphate: 1 } },
  'nh42hpo4-aq': { systems: { ammonia: 2, phosphate: 1 } },
};
