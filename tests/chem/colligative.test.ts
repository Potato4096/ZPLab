import { describe, expect, it } from 'vitest';
import { computeSolutionAcidBase, type SolutionAcidBase } from '../../src/chem/acid-base';
import {
  COLLIGATIVE_REFERENCE_TEMPERATURE_K,
  GAS_CONSTANT_L_BAR_PER_MOL_K,
  WATER_EBOULLIOSCOPIC_CONSTANT_K_KG_PER_MOL,
  WATER_CRYOSCOPIC_CONSTANT_K_KG_PER_MOL,
  WATER_MOLAR_MASS_KG_PER_MOL,
  WATER_NORMAL_BOILING_POINT_K,
  WATER_NORMAL_FREEZING_POINT_K,
  computeColligativeProperties,
} from '../../src/chem/colligative';
import { buildTeachingReport } from '../../src/chem/teaching';
import { createContainerState } from '../../src/core/scene';

/** 恰好 1 kg 水的物质的量；与 1 L 液相体积搭配时质量摩尔浓度在数值上等于 mol/L 粒子浓度。 */
const ONE_KG_WATER_MOLES = 1 / WATER_MOLAR_MASS_KG_PER_MOL;
const R_T = GAS_CONSTANT_L_BAR_PER_MOL_K * COLLIGATIVE_REFERENCE_TEMPERATURE_K;

function solutionOf(amounts: Record<string, number>, volumeL = 1, solids: { substanceId: string; moles: number }[] = []): SolutionAcidBase {
  const solution = computeSolutionAcidBase(amounts, volumeL, solids);
  if (!solution) throw new Error('应得到溶液状态');
  return solution;
}

function oneKgWater(): Record<string, number> {
  return { water: ONE_KG_WATER_MOLES };
}

describe('稀溶液依数性（T71）', () => {
  it('纯水：溶质粒子只有 H⁺ 与 OH⁻（约 2×10⁻⁷ mol/L），沸点 100 ℃、凝固点 0 ℃', () => {
    const solution = solutionOf(oneKgWater());
    expect(solution.soluteParticlesMolPerL).toBeGreaterThan(1.9e-7);
    expect(solution.soluteParticlesMolPerL).toBeLessThan(2.1e-7);
    const { colligative } = solution;
    expect(colligative.temperatureK).toBe(COLLIGATIVE_REFERENCE_TEMPERATURE_K);
    expect(colligative.soluteParticlesMolPerKg).toBeCloseTo(colligative.soluteParticlesMolPerL, 12);
    expect(colligative.osmoticPressureBar).toBeCloseTo(colligative.soluteParticlesMolPerL * R_T, 12);
    expect(colligative.osmoticPressureBar).toBeGreaterThan(1e-7);
    expect(colligative.osmoticPressureBar).toBeLessThan(1e-5);
    expect(colligative.boilingPointK).toBeCloseTo(WATER_NORMAL_BOILING_POINT_K, 4);
    expect(colligative.freezingPointK).toBeCloseTo(WATER_NORMAL_FREEZING_POINT_K, 4);
    expect(colligative.boilingPointElevationK).toBeLessThan(1e-5);
    expect(colligative.freezingPointDepressionK).toBeLessThan(1e-5);
  });

  it('0.2 mol/L NaCl（1 kg 水 / 1 L）：粒子 0.4 mol/L，渗透压 ≈ 9.92 bar，沸点 100.20 ℃、凝固点 −0.74 ℃', () => {
    const solution = solutionOf({ ...oneKgWater(), 'nacl-aq': 0.2 });
    const particles = solution.soluteParticlesMolPerL;
    expect(particles).toBeGreaterThan(0.3999);
    expect(particles).toBeLessThan(0.4001);
    const { colligative } = solution;
    expect(colligative.soluteParticlesMolPerKg).toBeCloseTo(particles, 10);
    expect(colligative.osmoticPressureBar).toBeCloseTo(particles * R_T, 8);
    expect(colligative.osmoticPressureBar).toBeGreaterThan(9.8);
    expect(colligative.osmoticPressureBar).toBeLessThan(10.0);
    expect(colligative.boilingPointElevationK).toBeCloseTo(WATER_EBOULLIOSCOPIC_CONSTANT_K_KG_PER_MOL * particles, 8);
    expect(colligative.boilingPointK - 273.15).toBeCloseTo(100.2048, 2);
    expect(colligative.freezingPointDepressionK).toBeCloseTo(WATER_CRYOSCOPIC_CONSTANT_K_KG_PER_MOL * particles, 8);
    expect(colligative.freezingPointK - 273.15).toBeCloseTo(-0.744, 2);
  });

  it('弱电解质只按实际电离出的粒子计数：0.1 mol/L 醋酸粒子 ≈ 0.1013 mol/L（NaCl 为 0.2）', () => {
    const acetic = solutionOf({ ...oneKgWater(), 'ch3cooh-aq': 0.1 });
    const hydrogen = 10 ** -acetic.pH;
    expect(acetic.soluteParticlesMolPerL).toBeCloseTo(0.1 + hydrogen + acetic.hydroxideIonMolPerL, 8);
    expect(acetic.soluteParticlesMolPerL).toBeGreaterThan(0.101);
    expect(acetic.soluteParticlesMolPerL).toBeLessThan(0.102);
    // 电离度 α = [H⁺]/c₀ ≈ 1.33%，粒子浓度为 c₀(1+α)
    expect(acetic.soluteParticlesMolPerL / 0.1).toBeGreaterThan(1.01);
    expect(acetic.soluteParticlesMolPerL / 0.1).toBeLessThan(1.02);
    // 依数性随粒子数变化：ΔTf ≈ 0.188 K，远小于同浓度 NaCl 的 0.372 K
    expect(acetic.colligative.freezingPointDepressionK).toBeCloseTo(
      WATER_CRYOSCOPIC_CONSTANT_K_KG_PER_MOL * acetic.soluteParticlesMolPerL,
      8,
    );
    const salt = solutionOf({ ...oneKgWater(), 'nacl-aq': 0.1 });
    expect(salt.soluteParticlesMolPerL).toBeCloseTo(0.2, 4);
    expect(salt.soluteParticlesMolPerL / acetic.soluteParticlesMolPerL).toBeGreaterThan(1.9);
  });

  it('强电解质完全电离：0.05 mol/L CaCl₂ 粒子 0.15 mol/L（i = 3）', () => {
    const solution = solutionOf({ ...oneKgWater(), 'cacl2-aq': 0.05 });
    const particles = solution.soluteParticlesMolPerL;
    expect(particles).toBeGreaterThan(0.1499);
    expect(particles).toBeLessThan(0.1501);
    expect(solution.colligative.osmoticPressureBar).toBeCloseTo(particles * R_T, 8);
    expect(solution.colligative.osmoticPressureBar).toBeGreaterThan(3.7);
    expect(solution.colligative.osmoticPressureBar).toBeLessThan(3.73);
    expect(solution.colligative.freezingPointDepressionK).toBeCloseTo(1.86 * particles, 8);
    expect(solution.colligative.freezingPointK - 273.15).toBeCloseTo(-0.279, 2);
  });

  it('非电解质按溶解分子计数：0.1 mol/L 蔗糖粒子 0.1 mol/L，与 NaCl 可加和', () => {
    const sugar = solutionOf({ ...oneKgWater(), c12h22o11: 0.1 });
    expect(sugar.soluteParticlesMolPerL).toBeCloseTo(0.1, 4);
    expect(sugar.colligative.osmoticPressureBar).toBeCloseTo(sugar.soluteParticlesMolPerL * R_T, 8);
    expect(sugar.colligative.boilingPointElevationK).toBeCloseTo(0.512 * 0.1, 3);
    expect(sugar.colligative.freezingPointDepressionK).toBeCloseTo(1.86 * 0.1, 3);
    expect(sugar.colligative.freezingPointK - 273.15).toBeCloseTo(-0.186, 2);
    // 乙醇（液相非电解质）同样按分子计
    const ethanol = solutionOf({ ...oneKgWater(), c2h5oh: 0.2 });
    expect(ethanol.soluteParticlesMolPerL).toBeCloseTo(0.2, 4);
    // 混合溶质粒子数相加：NaCl 0.1（0.2 粒子）+ 蔗糖 0.1（0.1 粒子）= 0.3
    const mixture = solutionOf({ ...oneKgWater(), 'nacl-aq': 0.1, c12h22o11: 0.1 });
    expect(mixture.soluteParticlesMolPerL).toBeCloseTo(0.3, 4);
    expect(mixture.colligative.osmoticPressureBar).toBeCloseTo(mixture.soluteParticlesMolPerL * R_T, 8);
  });

  it('依数性随水的质量变化：溶质与浓度相同时，水减半则质量摩尔浓度与 ΔTf 加倍', () => {
    const half = solutionOf({ water: ONE_KG_WATER_MOLES / 2, 'nacl-aq': 0.1 }, 0.5);
    const full = solutionOf({ ...oneKgWater(), 'nacl-aq': 0.1 }, 1);
    expect(half.soluteParticlesMolPerL).toBeCloseTo(0.4, 4);
    expect(full.soluteParticlesMolPerL).toBeCloseTo(0.2, 4);
    expect(half.colligative.soluteParticlesMolPerKg).toBeCloseTo(0.4, 3);
    expect(half.colligative.soluteParticlesMolPerKg / full.colligative.soluteParticlesMolPerKg).toBeCloseTo(2, 4);
    expect(half.colligative.freezingPointDepressionK / full.colligative.freezingPointDepressionK).toBeCloseTo(2, 4);
  });

  it('固相溶解的离子计入粒子：AgCl 饱和溶液粒子 ≈ 2√Ksp = 2.68×10⁻⁵ mol/L（Ag⁺ + Cl⁻）', () => {
    const solution = solutionOf(oneKgWater(), 1, [{ substanceId: 'agcl', moles: 0.01 }]);
    const expected = 2 * Math.sqrt(1.8e-10);
    expect(Math.abs(solution.soluteParticlesMolPerL - expected)).toBeLessThan(3e-7);
    // 未溶解的 AgCl 固体不计入粒子
    const moreSolid = solutionOf(oneKgWater(), 1, [{ substanceId: 'agcl', moles: 0.05 }]);
    expect(moreSolid.soluteParticlesMolPerL).toBeCloseTo(solution.soluteParticlesMolPerL, 10);
  });

  it('配位减少自由粒子数：AgNO₃ 0.1 + NH₃ 1.0 mol/L 的粒子 ≈ 1.0 mol/L（Ag⁺ 与 2 NH₃ 合成 1 个配离子）', () => {
    const complexed = solutionOf({ ...oneKgWater(), 'agno3-aq': 0.1, 'nh3-aq': 1 });
    const silver = solutionOf({ ...oneKgWater(), 'agno3-aq': 0.1 });
    const ammonia = solutionOf({ ...oneKgWater(), 'nh3-aq': 1 });
    expect(silver.soluteParticlesMolPerL).toBeCloseTo(0.2, 4);
    expect(ammonia.soluteParticlesMolPerL).toBeCloseTo(1 + ammonia.hydroxideIonMolPerL, 4);
    // 混合后：游离氨体系 0.8 + Ag(NH₃)₂⁺ 0.1 + NO₃⁻ 0.1 + 水的离子 ≈ 1.0
    expect(complexed.soluteParticlesMolPerL).toBeGreaterThan(0.99);
    expect(complexed.soluteParticlesMolPerL).toBeLessThan(1.02);
    expect(complexed.soluteParticlesMolPerL).toBeLessThan(
      silver.soluteParticlesMolPerL + ammonia.soluteParticlesMolPerL - 0.15,
    );
    // 渗透压与粒子总浓度成正比
    expect(complexed.colligative.osmoticPressureBar).toBeCloseTo(complexed.soluteParticlesMolPerL * R_T, 8);
  });

  it('教学报告：NaCl 溶液给出溶质粒子总浓度与低于 0 ℃ 的凝固点，固相 AgCl 只有溶解部分计入', () => {
    const container = createContainerState({
      capacityMl: 500,
      volumeMl: 500,
      contents: [
        { substanceId: 'water', moles: 100 * 0.997 / 18.015, phase: 'liquid' },
        { substanceId: 'nacl-aq', moles: 0.01, phase: 'liquid' },
        { substanceId: 'agcl', moles: 0.001, phase: 'solid' },
      ],
      tempK: 298.15,
      sealed: false,
    });
    const report = buildTeachingReport(container);
    const solution = report.solution;
    expect(solution).not.toBeNull();
    // 0.01 mol NaCl 溶于约 0.1004 L → 约 0.199 mol/L 粒子（AgCl 仅溶 1e-5 量级，可忽略）
    expect(solution?.soluteParticlesMolPerL ?? 0).toBeGreaterThan(0.18);
    expect(solution?.soluteParticlesMolPerL ?? 0).toBeLessThan(0.23);
    const colligative = solution?.colligative;
    expect(colligative?.freezingPointK ?? 0).toBeLessThan(273.15);
    expect(colligative?.freezingPointK ?? 0).toBeGreaterThan(272.5);
    expect(colligative?.boilingPointK ?? 0).toBeGreaterThan(373.15);
    expect(colligative?.boilingPointK ?? 0).toBeLessThan(373.4);
    expect(colligative?.osmoticPressureBar ?? 0).toBeGreaterThan(4);
  });

  it('colligative.ts 边界与公式：零粒子回到纯水值、负粒子按 0 处理、无水时质量摩尔浓度为 0', () => {
    const zero = computeColligativeProperties(0, ONE_KG_WATER_MOLES, 1);
    expect(zero.soluteParticlesMolPerKg).toBe(0);
    expect(zero.osmoticPressureBar).toBe(0);
    expect(zero.boilingPointK).toBe(WATER_NORMAL_BOILING_POINT_K);
    expect(zero.freezingPointK).toBe(WATER_NORMAL_FREEZING_POINT_K);
    const negative = computeColligativeProperties(-1, ONE_KG_WATER_MOLES, 1);
    expect(negative.soluteParticlesMolPerL).toBe(0);
    const noWater = computeColligativeProperties(0.2, 0, 1);
    expect(noWater.soluteParticlesMolPerKg).toBe(0);
    expect(noWater.osmoticPressureBar).toBeCloseTo(0.2 * R_T, 6);
    // 自定义温度：π = cRT 随温度线性变化
    const room = computeColligativeProperties(0.2, ONE_KG_WATER_MOLES, 1);
    const warm = computeColligativeProperties(0.2, ONE_KG_WATER_MOLES, 1, 310.15);
    expect(warm.osmoticPressureBar / room.osmoticPressureBar).toBeCloseTo(310.15 / 298.15, 6);
  });
});
