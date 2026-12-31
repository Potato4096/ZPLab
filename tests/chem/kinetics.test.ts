import { balanceReactionOrNull, standardEnthalpyChangeKJPerMol, type BalancedReaction } from '../../src/chem/balance';
import {
  GAS_CONSTANT_L_BAR_PER_MOL_K,
  equilibriumConstant,
  evaluateReaction,
  mixtureActivities,
  solveReactionEquilibrium,
  type SolutionContext,
} from '../../src/chem/equilibrium';
import {
  DEFAULT_RATE_CONSTANT_MOL_PER_L_S,
  MAX_SUBSTEPS_PER_STEP,
  cloneVessel,
  createVessel,
  gasPartialPressureBar,
  rateConstantAt,
  reactionRate,
  stepChemicalVessel,
  totalGasPressureBar,
  vesselConcentrationM,
  vesselMoles,
  type ChemicalVessel,
  type StepOptions,
  type StepResult,
  type VesselReaction,
} from '../../src/chem/kinetics';

function mustBalance(reactants: string[], products: string[]): BalancedReaction {
  const reaction = balanceReactionOrNull(reactants, products);
  if (!reaction) throw new Error(`配平失败: ${reactants.join('+')} -> ${products.join('+')}`);
  return reaction;
}

interface RunSummary {
  last: StepResult;
  lastFrame: StepResult;
  totalDeltaT: number;
  extentTotals: number[];
  gasTotals: Record<string, number>;
  solidTotals: Record<string, number>;
  ventedTotals: Record<string, number>;
}

function addTotals(target: Record<string, number>, source: Record<string, number>): void {
  for (const [id, value] of Object.entries(source)) target[id] = (target[id] ?? 0) + value;
}

/** 以 60 fps 循环推进给定秒数，并汇总每帧的进度、气体 / 固体生成量、逸出量与温度变化。 */
function run(vessel: ChemicalVessel, reactions: readonly VesselReaction[], seconds: number, options: StepOptions = {}): RunSummary {
  const frames = Math.max(1, Math.round(seconds * 60));
  const extentTotals = reactions.map(() => 0);
  const gasTotals: Record<string, number> = {};
  const solidTotals: Record<string, number> = {};
  const ventedTotals: Record<string, number> = {};
  let totalDeltaT = 0;
  let last: StepResult | undefined;
  for (let frame = 0; frame < frames; frame += 1) {
    last = stepChemicalVessel(vessel, reactions, 1 / 60, options);
    last.extents.forEach((extent, index) => {
      extentTotals[index] += extent;
    });
    addTotals(gasTotals, last.gasProducedMoles);
    addTotals(solidTotals, last.solidProducedMoles);
    addTotals(ventedTotals, last.ventedMoles);
    totalDeltaT += last.deltaTemperatureK;
  }
  if (!last) throw new Error('未执行任何步进');
  return { last, lastFrame: last, totalDeltaT, extentTotals, gasTotals, solidTotals, ventedTotals };
}

describe('化学容器与状态辅助', () => {
  it('createVessel 提供默认值并忽略未知物质、非正或非法摩尔数', () => {
    const defaults = createVessel();
    expect(defaults.volumeL).toBe(0.05);
    expect(defaults.headspaceL).toBe(0.5);
    expect(defaults.temperatureK).toBe(298.15);
    expect(defaults.amounts).toEqual({});

    const custom = createVessel({
      volumeL: 0.1,
      headspaceL: 0,
      temperatureK: 310,
      amounts: {
        'hcl-aq': 0.01,
        water: 0,
        co2: -1,
        o2: Number.NaN,
        nope: 2,
      },
    });
    expect(custom.volumeL).toBe(0.1);
    expect(custom.headspaceL).toBe(0);
    expect(custom.temperatureK).toBe(310);
    expect(custom.amounts).toEqual({ 'hcl-aq': 0.01 });

    const invalid = createVessel({ volumeL: -1, headspaceL: -2, temperatureK: 0 });
    expect(invalid.volumeL).toBe(0.05);
    expect(invalid.headspaceL).toBe(0.5);
    expect(invalid.temperatureK).toBe(298.15);
  });

  it('cloneVessel 深拷贝摩尔数表，修改副本不影响原容器', () => {
    const original = createVessel({ amounts: { 'hcl-aq': 0.01, water: 0.2 } });
    const copy = cloneVessel(original);
    copy.amounts['hcl-aq'] = 0;
    delete copy.amounts.water;
    copy.temperatureK = 350;
    expect(original.amounts['hcl-aq']).toBe(0.01);
    expect(original.amounts.water).toBe(0.2);
    expect(original.temperatureK).toBe(298.15);
  });

  it('浓度、分压与总压读数按相态计算', () => {
    const vessel = createVessel({
      volumeL: 0.05,
      headspaceL: 1,
      temperatureK: 298.15,
      amounts: { 'hcl-aq': 0.005, water: 0.5, co2: 0.01, caco3: 0.02 },
    });
    expect(vesselConcentrationM(vessel, 'hcl-aq')).toBeCloseTo(0.1, 12);
    expect(vesselConcentrationM(vessel, 'water')).toBe(0);
    expect(vesselConcentrationM(vessel, 'caco3')).toBe(0);
    expect(vesselConcentrationM(vessel, 'nope')).toBe(0);
    expect(vesselConcentrationM({ ...vessel, volumeL: 0 }, 'hcl-aq')).toBe(0);

    const expectedPressure = (0.01 * GAS_CONSTANT_L_BAR_PER_MOL_K * 298.15) / 1;
    expect(expectedPressure).toBeGreaterThan(0.247);
    expect(expectedPressure).toBeLessThan(0.249);
    expect(gasPartialPressureBar(vessel, 'co2')).toBeCloseTo(expectedPressure, 12);
    expect(gasPartialPressureBar(vessel, 'hcl-aq')).toBe(0);
    expect(gasPartialPressureBar(vessel, 'nope')).toBe(0);
    expect(totalGasPressureBar(vessel)).toBeCloseTo(expectedPressure, 12);
    // 只有液体与固体时总压为 0；顶空为 0 时气体读数也为 0
    const noGas = createVessel({ volumeL: 0.05, headspaceL: 1, amounts: { water: 0.5, caco3: 0.02 } });
    expect(totalGasPressureBar(noGas)).toBe(0);
    expect(totalGasPressureBar({ ...vessel, headspaceL: 0 })).toBe(0);
    expect(gasPartialPressureBar({ ...vessel, headspaceL: 0 }, 'co2')).toBe(0);
    expect(vesselMoles(vessel, 'co2')).toBe(0.01);
    expect(vesselMoles(vessel, 'missing')).toBe(0);
  });
});

describe('阿伦尼乌斯速率常数与净速率', () => {
  it('rateConstantAt 按活化能随温度修正，Ea = 0 时与温度无关', () => {
    const reaction = mustBalance(['hcl-aq', 'naoh-aq'], ['nacl-aq', 'water']);
    expect(DEFAULT_RATE_CONSTANT_MOL_PER_L_S).toBe(1);
    const vesselReaction: VesselReaction = { reaction };
    expect(rateConstantAt(vesselReaction, 298.15)).toBeCloseTo(1, 12);
    const factor308 = Math.exp(-(50000 / 8.314462618) * (1 / 308.15 - 1 / 298.15));
    expect(factor308).toBeGreaterThan(1.9);
    expect(factor308).toBeLessThan(1.95);
    expect(rateConstantAt(vesselReaction, 308.15)).toBeCloseTo(factor308, 10);
    expect(rateConstantAt(vesselReaction, 318.15)).toBeGreaterThan(factor308);
    expect(rateConstantAt(vesselReaction, 273.15)).toBeLessThan(1);

    const noActivation: VesselReaction = { reaction, rateConstant: 2.5, activationEnergyKJPerMol: 0 };
    expect(rateConstantAt(noActivation, 1000)).toBe(2.5);
    expect(rateConstantAt({ reaction, rateConstant: 0 }, 298.15)).toBe(0);
    expect(rateConstantAt(vesselReaction, 0)).toBe(0);
  });

  it('reactionRate 按 k·V·(Π反应物活度 − Π产物活度 / K) 计算并随 Q 改变符号', () => {
    const neutralization = mustBalance(['hcl-aq', 'naoh-aq'], ['nacl-aq', 'water']);
    const vessel = createVessel({
      volumeL: 0.02,
      headspaceL: 0.1,
      amounts: { 'hcl-aq': 0.01, 'naoh-aq': 0.01 },
    });
    const acidBase: VesselReaction = { reaction: neutralization, rateConstant: 1, activationEnergyKJPerMol: 0 };
    // 两种溶液均为 0.5 mol/L：k·V·c² = 1 × 0.02 × 0.25 = 0.005 mol/s（K 极大，逆向项为 0）
    expect(reactionRate(acidBase, vessel)).toBeCloseTo(0.005, 12);

    // 1000 K 下 Boudouard 反应 C + CO₂ → 2CO，K ≈ 1.505
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    expect(equilibriumConstant(boudouard, 1000) as number).toBeCloseTo(1.505, 2);
    const gasVessel = createVessel({
      volumeL: 0.05,
      headspaceL: 1,
      temperatureK: 1000,
      amounts: { c: 0.02, co2: 0.005 },
    });
    const boudouardReaction: VesselReaction = { reaction: boudouard, rateConstant: 5, activationEnergyKJPerMol: 0 };
    const co2Activity = 0.005 * GAS_CONSTANT_L_BAR_PER_MOL_K * 1000;
    expect(reactionRate(boudouardReaction, gasVessel)).toBeCloseTo(5 * 0.05 * co2Activity, 10);

    // 令 a(CO)² / a(CO₂) = 2K（Q > K）：净速率应为负
    const K = equilibriumConstant(boudouard, 1000) as number;
    const reverseVessel = cloneVessel(gasVessel);
    const co2Low = 0.002 * GAS_CONSTANT_L_BAR_PER_MOL_K * 1000;
    const coLow = Math.sqrt(2 * K * co2Low);
    reverseVessel.amounts.co2 = 0.002;
    reverseVessel.amounts.co = coLow / (GAS_CONSTANT_L_BAR_PER_MOL_K * 1000);
    expect(reactionRate(boudouardReaction, reverseVessel)).toBeCloseTo(5 * 0.05 * (co2Low - 2 * co2Low), 8);
  });

  it('反应物耗尽时逆向速率受 K 压制而不会误触发急转', () => {
    const waterFormation = mustBalance(['h2', 'o2'], ['water']);
    const K = equilibriumConstant(waterFormation, 298.15) as number;
    const vessel = createVessel({ volumeL: 0.05, headspaceL: 1, amounts: { water: 0.1 } });
    const vesselReaction: VesselReaction = { reaction: waterFormation, rateConstant: 1, activationEnergyKJPerMol: 0 };
    const rate = reactionRate(vesselReaction, vessel);
    // 仅有水时正向项为 0，逆向项 = k·V / K 极小（不应被当成 −∞ 之类的极限速率）
    expect(rate).toBeLessThan(0);
    expect(Math.abs(rate)).toBeCloseTo(0.05 / K, 12);
    expect(Math.abs(rate)).toBeLessThan(1e-70);
    // 逆行一步也不会让水明显分解
    const before = vessel.amounts.water;
    stepChemicalVessel(vessel, [vesselReaction], 1 / 60);
    expect(vessel.amounts.water).toBeCloseTo(before as number, 10);
  });
});

describe('stepChemicalVessel 积分推进', () => {
  it('酸碱中和：反应物按化学计量消耗，放热使温度升高，产物按进度生成', () => {
    const neutralization = mustBalance(['hcl-aq', 'naoh-aq'], ['nacl-aq', 'water']);
    const deltaH = standardEnthalpyChangeKJPerMol(neutralization) as number;
    expect(deltaH).toBeCloseTo(-55.83, 2);
    const vessel = createVessel({
      volumeL: 0.02,
      headspaceL: 0.1,
      amounts: { 'hcl-aq': 0.01, 'naoh-aq': 0.01 },
    });
    const reaction: VesselReaction = { reaction: neutralization, rateConstant: 100, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 0.5);
    const extent = summary.extentTotals[0] as number;
    const heatCapacity = 4.18 * 20;

    // 二级反应 0.5 s 后消耗约 96%，两种反应物等量消耗
    expect(extent).toBeGreaterThan(0.009);
    expect(extent).toBeLessThan(0.01);
    expect(vessel.amounts['hcl-aq'] ?? 0).toBeCloseTo(0.01 - extent, 12);
    expect(vessel.amounts['naoh-aq'] ?? 0).toBeCloseTo(0.01 - extent, 12);
    expect(vessel.amounts['nacl-aq'] ?? 0).toBeCloseTo(extent, 12);
    expect(vessel.amounts.water ?? 0).toBeCloseTo(extent, 12);
    expect((vessel.amounts['hcl-aq'] ?? 0) + extent).toBeCloseTo(0.01, 12);

    // 放热 ΔH = −55.83 kJ/mol：ΔT = −ΔH·ξ / C，C = 4.18 J/(mL·K) × 20 mL = 83.6 J/K
    const expectedDeltaT = (-deltaH * 1000 * extent) / heatCapacity;
    expect(expectedDeltaT).toBeGreaterThan(6);
    expect(vessel.temperatureK - 298.15).toBeCloseTo(expectedDeltaT, 9);
    expect(summary.totalDeltaT).toBeCloseTo(expectedDeltaT, 9);
    expect(summary.last.deltaTemperatureK).toBeGreaterThan(0);

    expect(summary.gasTotals).toEqual({});
    expect(summary.solidTotals).toEqual({});
    expect(summary.ventedTotals).toEqual({});
    expect(summary.last.settled).toBe(false);
  });

  it('可逆反应积分收敛到 solveReactionEquilibrium 给出的平衡组成', () => {
    const boudouard = mustBalance(['c', 'co2'], ['co']);
    const context: SolutionContext = { volumeL: 0.05, headspaceL: 1, temperatureK: 1000 };
    const equilibrium = solveReactionEquilibrium(boudouard, { c: 0.02, co2: 0.005 }, context);
    if (!equilibrium) throw new Error('expected equilibrium');
    const vessel = createVessel({ volumeL: 0.05, headspaceL: 1, temperatureK: 1000, amounts: { c: 0.02, co2: 0.005 } });
    const reaction: VesselReaction = { reaction: boudouard, rateConstant: 5, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 2, { thermal: false });

    expect(vessel.amounts.c ?? 0).toBeCloseTo(equilibrium.amounts.c as number, 5);
    expect(vessel.amounts.co2 ?? 0).toBeCloseTo(equilibrium.amounts.co2 as number, 5);
    expect(vessel.amounts.co ?? 0).toBeCloseTo(equilibrium.amounts.co as number, 5);
    // 元素守恒
    expect((vessel.amounts.c ?? 0) + (vessel.amounts.co2 ?? 0) + (vessel.amounts.co ?? 0)).toBeCloseTo(0.025, 8);
    expect(2 * (vessel.amounts.co2 ?? 0) + (vessel.amounts.co ?? 0)).toBeCloseTo(0.01, 8);
    // 总压未超过 1 bar，开放体系下没有气体逸出
    expect(totalGasPressureBar(vessel)).toBeLessThan(1);
    // 生成的 CO 计入气体生成量，但总压不足 1 bar，没有气体逸出
    expect(summary.gasTotals.co ?? 0).toBeCloseTo(2 * equilibrium.extent, 3);
    expect(summary.ventedTotals).toEqual({});
    expect(vessel.temperatureK).toBe(1000);
    const state = evaluateReaction(boudouard, mixtureActivities(vessel.amounts, context), 1000);
    expect(state?.direction).toBe('equilibrium');
  });

  it('碳酸钙分解：密封有限顶空只部分分解并在分压等于 K 时停止', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const context: SolutionContext = { volumeL: 0.005, headspaceL: 0.2, temperatureK: 1200 };
    const equilibrium = solveReactionEquilibrium(decomposition, { caco3: 0.01 }, context);
    if (!equilibrium) throw new Error('expected equilibrium');
    const K = equilibriumConstant(decomposition, 1200) as number;
    const vessel = createVessel({ volumeL: 0.005, headspaceL: 0.2, temperatureK: 1200, amounts: { caco3: 0.01 } });
    const reaction: VesselReaction = { reaction: decomposition, rateConstant: 5, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 5, { thermal: false, ventPressureBar: Number.POSITIVE_INFINITY });

    expect(equilibrium.extent).toBeCloseTo(0.00853, 4);
    expect(vessel.amounts.caco3 ?? 0).toBeCloseTo(equilibrium.amounts.caco3 as number, 5);
    expect(vessel.amounts.cao ?? 0).toBeCloseTo(equilibrium.extent, 5);
    expect(vessel.amounts.co2 ?? 0).toBeCloseTo(equilibrium.extent, 5);
    expect(summary.solidTotals.cao ?? 0).toBeCloseTo(equilibrium.extent, 3);
    expect(summary.ventedTotals).toEqual({});
    // 密闭容器顶空总压升至平衡分压 K bar（> 1 bar 也不逸出）
    expect(totalGasPressureBar(vessel)).toBeCloseTo(K, 2);
    expect(totalGasPressureBar(vessel)).toBeGreaterThan(4);
    expect(vessel.temperatureK).toBe(1200);
  });

  it('碳酸钙分解：开放体系气体超过 1 bar 逸出，固体最终完全分解', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const vessel = createVessel({ volumeL: 0.005, headspaceL: 0.05, temperatureK: 1200, amounts: { caco3: 0.01 } });
    const reaction: VesselReaction = { reaction: decomposition, rateConstant: 5, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 5, { thermal: false });
    const remainingCO2 = 0.05 / (GAS_CONSTANT_L_BAR_PER_MOL_K * 1200);

    expect(vessel.amounts.caco3 ?? 0).toBe(0);
    expect(vessel.amounts.cao ?? 0).toBeCloseTo(0.01, 5);
    expect(vessel.amounts.co2 ?? 0).toBeCloseTo(remainingCO2, 8);
    expect(summary.gasTotals.co2 ?? 0).toBeCloseTo(0.01, 3);
    expect(summary.solidTotals.cao ?? 0).toBeCloseTo(0.01, 3);
    expect(summary.ventedTotals.co2 ?? 0).toBeCloseTo(0.01 - remainingCO2, 3);
    expect(totalGasPressureBar(vessel)).toBeCloseTo(1, 3);
    expect(summary.last.settled).toBe(true);
  });

  it('顶空为 0 时生成的气体立即逸出，容器中不残留气体', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const vessel = createVessel({ volumeL: 0.005, headspaceL: 0, temperatureK: 1200, amounts: { caco3: 0.002 } });
    const reaction: VesselReaction = { reaction: decomposition, rateConstant: 5, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 2, { thermal: false });

    expect(vessel.amounts.caco3 ?? 0).toBe(0);
    expect(vessel.amounts.cao ?? 0).toBeCloseTo(0.002, 5);
    expect(vessel.amounts.co2 ?? 0).toBe(0);
    expect(totalGasPressureBar(vessel)).toBe(0);
    expect(summary.gasTotals.co2 ?? 0).toBeCloseTo(0.002, 3);
    expect(summary.ventedTotals.co2 ?? 0).toBeCloseTo(0.002, 3);
  });

  it('沉淀反应：生成蓝色 Cu(OH)₂ 固体并记录析出量，NaOH 为限制反应物', () => {
    const precipitation = mustBalance(['cuso4-aq', 'naoh-aq'], ['cuoh2', 'na2so4-aq']);
    const vessel = createVessel({
      volumeL: 0.05,
      headspaceL: 0.05,
      amounts: { 'cuso4-aq': 0.005, 'naoh-aq': 0.008 },
    });
    const reaction: VesselReaction = { reaction: precipitation, rateConstant: 500, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 5, { thermal: false });
    const extent = summary.extentTotals[0] as number;

    // NaOH 0.008 mol 最多支持正向进度 0.004 mol
    expect(extent).toBeGreaterThan(0.0035);
    expect(extent).toBeLessThan(0.004);
    expect(vessel.amounts['naoh-aq'] ?? 0).toBeCloseTo(0.008 - 2 * extent, 12);
    expect(vessel.amounts['cuso4-aq'] ?? 0).toBeCloseTo(0.005 - extent, 12);
    expect(vessel.amounts.cuoh2 ?? 0).toBeCloseTo(extent, 12);
    expect(vessel.amounts['na2so4-aq'] ?? 0).toBeCloseTo(extent, 12);
    expect(summary.solidTotals.cuoh2 ?? 0).toBeCloseTo(extent, 3);
    expect(summary.gasTotals).toEqual({});
    expect(totalGasPressureBar(vessel)).toBe(0);
    for (const moles of Object.values(vessel.amounts)) {
      expect(Number.isFinite(moles)).toBe(true);
      expect(moles).toBeGreaterThanOrEqual(0);
    }
  });

  it('气体生成反应：CaCO₃ 与盐酸反应放出 CO₂，记录生成量并维持顶空 1 bar', () => {
    const gasEvolution = mustBalance(['caco3', 'hcl-aq'], ['cacl2-aq', 'water', 'co2']);
    const vessel = createVessel({
      volumeL: 0.05,
      headspaceL: 0.05,
      amounts: { caco3: 0.005, 'hcl-aq': 0.012 },
    });
    const reaction: VesselReaction = { reaction: gasEvolution, rateConstant: 100, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 1, { thermal: false });
    const remainingCO2 = 0.05 / (GAS_CONSTANT_L_BAR_PER_MOL_K * 298.15);

    expect(vessel.amounts.caco3 ?? 0).toBe(0);
    // 0.005 mol CaCO₃ 消耗 0.01 mol HCl，剩余 0.002 mol 盐酸
    expect(vessel.amounts['hcl-aq'] ?? 0).toBeCloseTo(0.002, 5);
    expect(vessel.amounts['cacl2-aq'] ?? 0).toBeCloseTo(0.005, 4);
    expect(vessel.amounts.water ?? 0).toBeCloseTo(0.005, 4);
    expect(vessel.amounts.co2 ?? 0).toBeCloseTo(remainingCO2, 8);
    expect(summary.gasTotals.co2 ?? 0).toBeCloseTo(0.005, 3);
    expect(summary.ventedTotals.co2 ?? 0).toBeCloseTo(0.005 - remainingCO2, 3);
    // 逸出后顶空总压回到 1 bar
    expect(totalGasPressureBar(vessel)).toBeCloseTo(1, 3);
    expect(summary.last.settled).toBe(true);
  });

  it('吸热反应使温度下降，且温度变化与反应进度、反应焓精确对应', () => {
    const decomposition = mustBalance(['caco3'], ['cao', 'co2']);
    const deltaH = standardEnthalpyChangeKJPerMol(decomposition) as number;
    expect(deltaH).toBeCloseTo(178.3, 2);
    // 50 mL 溶液热容 = 4.18 × 50 = 209 J/K；分解 0.5 mmol 需吸热约 89 J，降温约 0.43 K
    const vessel = createVessel({ volumeL: 0.05, headspaceL: 1, temperatureK: 1200, amounts: { caco3: 0.0005 } });
    const reaction: VesselReaction = { reaction: decomposition, rateConstant: 5, activationEnergyKJPerMol: 0 };
    const summary = run(vessel, [reaction], 2, { ventPressureBar: Number.POSITIVE_INFINITY });
    const extent = summary.extentTotals[0] as number;
    const expectedDeltaT = (-deltaH * 1000 * extent) / (4.18 * 50);

    expect(extent).toBeGreaterThan(0);
    expect(extent).toBeLessThan(0.0005);
    expect(expectedDeltaT).toBeLessThan(-0.3);
    expect(expectedDeltaT).toBeGreaterThan(-0.45);
    expect(vessel.temperatureK - 1200).toBeCloseTo(expectedDeltaT, 9);
    expect(summary.totalDeltaT).toBeCloseTo(expectedDeltaT, 9);
    expect(summary.totalDeltaT).toBeLessThan(0);
    // 由于温度下降，K 变小，分解进度小于等温条件下的平衡进度
    const isothermal = solveReactionEquilibrium(
      decomposition,
      { caco3: 0.0005 },
      { volumeL: 0.05, headspaceL: 1, temperatureK: 1200 },
    );
    if (!isothermal) throw new Error('expected equilibrium');
    expect(extent).toBeLessThan(isothermal.extent);
  });

  it('大速率常数与大步长下不会出现负摩尔数，进度受反应物限量钳制', () => {
    const neutralization = mustBalance(['hcl-aq', 'naoh-aq'], ['nacl-aq', 'water']);
    const vessel = createVessel({
      volumeL: 0.02,
      headspaceL: 0.1,
      amounts: { 'hcl-aq': 0.01, 'naoh-aq': 0.01 },
    });
    const reaction: VesselReaction = { reaction: neutralization, rateConstant: 1e9, activationEnergyKJPerMol: 0 };
    const result = stepChemicalVessel(vessel, [reaction], 0.5);
    expect(result.substeps).toBe(MAX_SUBSTEPS_PER_STEP);
    expect(result.extents[0]).toBeGreaterThan(0.0099);
    expect(result.extents[0]).toBeLessThanOrEqual(0.01);
    for (const [id, moles] of Object.entries(vessel.amounts)) {
      expect(Number.isFinite(moles), id).toBe(true);
      expect(moles, id).toBeGreaterThanOrEqual(0);
    }
    expect((vessel.amounts['nacl-aq'] ?? 0) + (vessel.amounts['hcl-aq'] ?? 0)).toBeCloseTo(0.01, 6);
    expect(vessel.amounts['naoh-aq'] ?? 0).toBeLessThan(1e-6);
  });

  it('非正时长不推进；可配置子步数；低于下限的残留量被清除', () => {
    const neutralization = mustBalance(['hcl-aq', 'naoh-aq'], ['nacl-aq', 'water']);
    const reaction: VesselReaction = { reaction: neutralization, rateConstant: 0.001, activationEnergyKJPerMol: 0 };
    const vessel = createVessel({ volumeL: 0.02, headspaceL: 0.1, amounts: { 'hcl-aq': 0.01, 'naoh-aq': 0.01 } });

    const zero = stepChemicalVessel(vessel, [reaction], 0);
    expect(zero.substeps).toBe(0);
    expect(zero.extents).toEqual([0]);
    expect(zero.settled).toBe(false);
    expect(zero.deltaTemperatureK).toBe(0);
    expect(vessel.amounts['hcl-aq']).toBe(0.01);
    expect(stepChemicalVessel(vessel, [reaction], -1).substeps).toBe(0);
    expect(stepChemicalVessel(vessel, [reaction], Number.NaN).substeps).toBe(0);

    // dt = 0.1 s，最大子步长 0.01 s 本应 10 步，但 maxSubsteps = 2 限制为 2 步
    const capped = stepChemicalVessel(vessel, [reaction], 0.1, { maxSubstepSeconds: 0.01, maxSubsteps: 2 });
    expect(capped.substeps).toBe(2);
    expect(capped.extents[0]).toBeGreaterThan(0);

    // 低于 SPECIES_FLOOR_MOLES（1e-12 mol）的残留量在步进后被清除
    const trace = createVessel({ volumeL: 0.05, headspaceL: 0.1, amounts: { water: 1e-13, 'hcl-aq': 0.01 } });
    const idle = stepChemicalVessel(trace, [], 1 / 60);
    expect(idle.substeps).toBeGreaterThan(0);
    expect(idle.settled).toBe(true);
    expect(trace.amounts.water).toBeUndefined();
    expect(trace.amounts['hcl-aq']).toBe(0.01);
  });
});
