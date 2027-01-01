/**
 * 无机化学实验台扩展：左侧属性栏的「教学面板」（可选功能，可折叠）。
 * 选中一个容器后显示其当前组成（浓度 / 质量 / 分压）、温度、压强，
 * 以及该容器内已发生反应的方程式、标准热力学量与当前组成下的 Q、K、ΔrG 与方向。
 */

import type { Item } from '../../core/scene';
import { describeAcidity, type SolutionIon } from '../../chem/acid-base';
import type { SolidDissolutionState } from '../../chem/solubility';
import { getSubstance, getSubstanceVisual } from '../../data/substances';
import {
  buildTeachingReport,
  formatConcentration,
  formatGrams,
  formatGibbsKJ,
  formatMoles,
  formatNumber,
  formatPH,
  formatPressureBar,
  formatReactionQuotient,
  formatEquilibriumK,
  phaseLabel,
  prettyFormula,
  type TeachingReaction,
  type TeachingReport,
  type TeachingSpecies,
} from '../../chem/teaching';
import type { LabExtension, LabExtensionContext } from '../types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function selectedContainer(ctx: LabExtensionContext): { item: Item; report: TeachingReport } | null {
  const selected = ctx.scene.getSelectedItems();
  if (selected.length !== 1) return null;
  const item = selected[0];
  if (!item || item.state.kind !== 'container') return null;
  const report = buildTeachingReport(item.state.container);
  if (report.empty) return null;
  return { item, report };
}

function speciesHtml(species: TeachingSpecies): string {
  const formula = escapeHtml(prettyFormula(species.formula));
  let detail: string;
  if (species.phase === 'liquid') {
    detail = `c = ${escapeHtml(formatConcentration(species.concentrationMolPerL ?? 0))} · n = ${escapeHtml(formatMoles(species.moles))}`;
  } else if (species.phase === 'solid') {
    detail = `m = ${escapeHtml(formatGrams(species.massG ?? 0))} · n = ${escapeHtml(formatMoles(species.moles))}`;
  } else {
    detail = `p = ${escapeHtml(formatPressureBar(species.partialPressureBar ?? 0))} · n = ${escapeHtml(formatMoles(species.moles))}`;
  }
  return `
    <li class="teaching-species" data-teaching="species" data-substance="${escapeHtml(species.substanceId)}" data-phase="${species.phase}">
      <span class="teaching-species__name">
        <span class="teaching-species__phase">${escapeHtml(phaseLabel(species.phase))}</span>
        <strong>${formula}</strong>
        <span class="teaching-species__label">${escapeHtml(species.name)}</span>
      </span>
      <span class="teaching-species__value">${detail}</span>
    </li>
  `;
}

function ionHtml(ion: SolutionIon): string {
  return `
    <li class="teaching-ion" data-teaching="ion" data-charge="${ion.charge}">
      <span class="teaching-ion__label">${escapeHtml(ion.label)}</span>
      <span class="teaching-ion__value">${escapeHtml(formatConcentration(ion.concentrationMolPerL))}</span>
    </li>
  `;
}

function solidHtml(solid: SolidDissolutionState, liquidVolumeMl: number): string {
  const visual = getSubstanceVisual(solid.substanceId);
  const formula = getSubstance(solid.substanceId)?.formula ?? solid.substanceId;
  const volumeL = liquidVolumeMl / 1000;
  const dissolvedConc = volumeL > 0 ? solid.netDissolvedMoles / volumeL : 0;
  let status: string;
  let detail: string;
  if (!solid.saturated) {
    status = '全部溶解（未饱和）';
    detail = dissolvedConc > 0 ? `溶解 ${formatConcentration(dissolvedConc)}` : '已全部溶解';
  } else if (dissolvedConc < 0) {
    status = '饱和（析出）';
    detail = `析出 ${formatConcentration(-dissolvedConc)}`;
  } else {
    status = '饱和（固体剩余）';
    detail = `溶解 ${formatConcentration(dissolvedConc)}`;
  }
  return `
    <li class="teaching-solid" data-teaching="solid" data-substance="${escapeHtml(solid.substanceId)}" data-saturated="${solid.saturated}">
      <span class="teaching-solid__main">
        <strong>${escapeHtml(prettyFormula(formula))}</strong>
        <span class="teaching-solid__label">${escapeHtml(visual.name)}</span>
        <span class="teaching-solid__status">${escapeHtml(status)}</span>
      </span>
      <span class="teaching-solid__value">Ksp = ${escapeHtml(formatEquilibriumK(solid.ksp))} · ${escapeHtml(detail)}</span>
    </li>
  `;
}

function reactionHtml(reaction: TeachingReaction): string {
  return `
    <article class="teaching-reaction" data-teaching="reaction" data-direction="${reaction.direction}">
      <div class="teaching-reaction__equation" data-teaching="equation">${escapeHtml(reaction.prettyEquation)}</div>
      <div class="teaching-reaction__row">
        <span>ΔrG°</span><strong>${escapeHtml(formatGibbsKJ(reaction.deltaGKJPerMol))}</strong>
        <span>ΔrH°</span><strong>${escapeHtml(formatGibbsKJ(reaction.deltaHKJPerMol))}</strong>
      </div>
      <div class="teaching-reaction__row">
        <span>反应进度 ξ</span><strong>${escapeHtml(formatMoles(reaction.extentMol))}</strong>
        <span>ΔrG</span><strong>${escapeHtml(formatGibbsKJ(reaction.gibbsKJPerMol))}</strong>
      </div>
      <div class="teaching-reaction__qk">
        <span>Q = <strong>${escapeHtml(formatReactionQuotient(reaction.Q))}</strong></span>
        <span>K = <strong>${escapeHtml(formatEquilibriumK(reaction.K))}</strong></span>
        <span class="teaching-direction" data-teaching="direction">${escapeHtml(reaction.directionLabel)}</span>
      </div>
    </article>
  `;
}

export function createInorganicExtension(ctx: LabExtensionContext): LabExtension {
  ctx.propsExtra.innerHTML = `
    <details class="teaching-panel" data-teaching="panel" open>
      <summary class="teaching-panel__head">
        <span class="teaching-panel__title">教学面板</span>
        <span class="teaching-panel__badge" data-teaching="badge"></span>
      </summary>
      <div class="teaching-panel__body" data-teaching="body"></div>
    </details>
  `;
  const panel = ctx.propsExtra.querySelector<HTMLDetailsElement>('.teaching-panel');
  const badge = ctx.propsExtra.querySelector<HTMLElement>('[data-teaching="badge"]');
  const body = ctx.propsExtra.querySelector<HTMLElement>('[data-teaching="body"]');
  if (!panel || !badge || !body) throw new Error('教学面板初始化失败');
  let lastKey = '';
  let destroyed = false;

  const render = (): void => {
    if (destroyed) return;
    const current = selectedContainer(ctx);
    if (!current) {
      ctx.propsExtra.hidden = true;
      lastKey = '';
      return;
    }
    const { item, report } = current;
    const key = JSON.stringify([
      item.id,
      report.temperatureK,
      report.liquidVolumeMl,
      report.sealed,
      report.species,
      report.reactions,
      report.solution,
    ]);
    if (key === lastKey) {
      ctx.propsExtra.hidden = false;
      return;
    }
    lastKey = key;

    badge.textContent = report.reactions.length > 0 ? `${report.reactions.length} 个反应` : '当前组成';
    const pressureText = report.sealed
      ? `${formatPressureBar(report.pressureBar)}（密闭）`
      : `${formatPressureBar(report.pressureBar)}（敞口）`;
    const stats = `
      <div class="teaching-stats">
        <div class="teaching-stat"><span>温度</span><strong data-teaching="temperature">${report.temperatureC.toFixed(1)} ℃</strong></div>
        <div class="teaching-stat"><span>压强</span><strong data-teaching="pressure">${escapeHtml(pressureText)}</strong></div>
        <div class="teaching-stat"><span>液相体积</span><strong data-teaching="volume">${escapeHtml(formatNumber(report.liquidVolumeMl))} mL</strong></div>
        <div class="teaching-stat"><span>容器状态</span><strong>${report.sealed ? '密闭' : '敞口'}</strong></div>
        ${
          report.solution
            ? `<div class="teaching-stat"><span>pH（25 ℃）</span><strong data-teaching="ph">${escapeHtml(formatPH(report.solution.pH))}</strong></div>
        <div class="teaching-stat"><span>溶液酸碱性</span><strong data-teaching="acidity" data-acidity="${report.solution.acidity}">${escapeHtml(describeAcidity(report.solution.acidity))}</strong></div>`
            : ''
        }
      </div>
    `;
    const speciesSection = `
      <section class="teaching-section">
        <h3 class="teaching-section__title">当前组成</h3>
        ${
          report.species.length > 0
            ? `<ul class="teaching-species-list">${report.species.map(speciesHtml).join('')}</ul>`
            : '<p class="teaching-hint">容器内暂无物质。</p>'
        }
      </section>
    `;
    const solidSection =
      report.solution && report.solution.solids.length > 0
        ? `
      <section class="teaching-section" data-teaching="solids">
        <h3 class="teaching-section__title">沉淀溶解平衡（25 ℃）</h3>
        <ul class="teaching-solid-list">${report.solution.solids.map((solid) => solidHtml(solid, report.liquidVolumeMl)).join('')}</ul>
        <p class="teaching-note">固相按溶度积 Ksp 与溶液中的游离离子达到溶解平衡（Q = Ksp 时饱和）；固相未溶完前溶液饱和，溶完则为不饱和溶液。两性氢氧化物（Al(OH)₃、Zn(OH)₂）在高 pH 下会继续与 OH⁻ 结合成 Al(OH)₄⁻、Zn(OH)₄²⁻ 等羟基配离子而溶解。</p>
      </section>
    `
        : '';
    const complexSection =
      report.solution && (report.solution.ligands.length > 0 || report.solution.complexIons.length > 0)
        ? `
      <section class="teaching-section" data-teaching="complexation">
        <h3 class="teaching-section__title">配位平衡（25 ℃）</h3>
        <ul class="teaching-ion-list">
          ${report.solution.ligands
            .map(
              (ligand) => `
            <li class="teaching-ion" data-teaching="ligand" data-ligand="${escapeHtml(ligand.id)}">
              <span class="teaching-ion__label">${escapeHtml(ligand.label)}（游离）</span>
              <span class="teaching-ion__value">${escapeHtml(formatConcentration(ligand.concentrationMolPerL))}</span>
            </li>`,
            )
            .join('')}
          ${report.solution.complexIons
            .map(
              (ion) => `
            <li class="teaching-ion" data-teaching="complex-ion" data-charge="${ion.charge}" data-complex="${escapeHtml(ion.id)}">
              <span class="teaching-ion__label">${escapeHtml(ion.label)}</span>
              <span class="teaching-ion__value">${escapeHtml(formatConcentration(ion.concentrationMolPerL))}</span>
            </li>`,
            )
            .join('')}
        </ul>
        <p class="teaching-note">游离配体（如 NH₃、Cl⁻、Br⁻、I⁻）与金属离子按累积稳定常数 β 配位：[ML_n] = β_n·[M]·[L]^n，配位消耗的配体计入物料衡算。配位降低游离金属离子浓度，使难溶电解质的溶解平衡向溶解方向移动——如 AgCl 在氨水中因生成 Ag(NH₃)₂⁺ 而溶解，AgBr、AgI 溶解度依次减小；在浓卤离子中 AgCl、AgBr、AgI 生成 AgCl₂⁻、AgBr₂⁻、AgI₂⁻，CuCl 在浓氯离子中生成 CuCl₂⁻ 而配位溶解，且配体与 Ag⁺ 结合越强（I⁻ > Br⁻ > Cl⁻）增溶越明显。</p>
      </section>
    `
        : '';
    const ionSection =
      report.solution && report.solution.ions.length > 0
        ? `
      <section class="teaching-section" data-teaching="ions">
        <h3 class="teaching-section__title">溶液离子（25 ℃）</h3>
        <ul class="teaching-ion-list">${report.solution.ions.map(ionHtml).join('')}</ul>
        <p class="teaching-note">pH 与离子浓度按水的离子积（Kw = 1.0×10⁻¹⁴）与各级电离平衡、电荷守恒联立求得；强电解质完全电离，弱酸弱碱按平衡分布。</p>
      </section>
    `
        : '';
    const colligativeSection = report.solution
      ? `
      <section class="teaching-section" data-teaching="colligative">
        <h3 class="teaching-section__title">溶液依数性（稀溶液近似，25 ℃）</h3>
        <div class="teaching-stats">
          <div class="teaching-stat"><span>溶质粒子总浓度</span><strong data-teaching="particles">${escapeHtml(formatConcentration(report.solution.soluteParticlesMolPerL))}</strong></div>
          <div class="teaching-stat"><span>质量摩尔浓度</span><strong data-teaching="molality">${escapeHtml(formatNumber(report.solution.colligative.soluteParticlesMolPerKg))} mol/kg</strong></div>
          <div class="teaching-stat"><span>渗透压</span><strong data-teaching="osmotic">${escapeHtml(formatPressureBar(report.solution.colligative.osmoticPressureBar))}</strong></div>
          <div class="teaching-stat"><span>沸点</span><strong data-teaching="boiling-point">${(report.solution.colligative.boilingPointK - 273.15).toFixed(2)} ℃</strong></div>
          <div class="teaching-stat"><span>凝固点</span><strong data-teaching="freezing-point">${(report.solution.colligative.freezingPointK - 273.15).toFixed(2)} ℃</strong></div>
        </div>
        <p class="teaching-note">按理想稀溶液近似：π = cRT，ΔTb = Kb·b（Kb = 0.512 K·kg/mol），ΔTf = Kf·b（Kf = 1.86 K·kg/mol），b 为溶质粒子质量摩尔浓度（mol/kg 水）。粒子总浓度由平衡组成自动统计：强电解质完全电离，弱电解质按电离平衡部分电离，配位与水解按实际微粒计数，非电解质按溶解分子计，水与固相不计。</p>
      </section>
    `
      : '';
    const reactionSection = `
      <section class="teaching-section">
        <h3 class="teaching-section__title">反应与 Q / K</h3>
        ${
          report.reactions.length > 0
            ? report.reactions.map((reaction) => reactionHtml(reaction)).join('')
            : '<p class="teaching-hint">尚未发生反应：把另一种溶液倒入本容器，混合后会自动发现反应并计算 Q、K 与 ΔrG。</p>'
        }
        <p class="teaching-note">Q、K 按容器当前温度与浓度计算；纯液体与固体的活度取 1，水作溶剂不列入浓度项。</p>
      </section>
    `;
    body.innerHTML = `${stats}${speciesSection}${solidSection}${complexSection}${ionSection}${colligativeSection}${reactionSection}`;
    ctx.propsExtra.hidden = false;
  };

  const onSceneEvent = (): void => render();
  const offs: Array<() => void> = [
    ctx.scene.events.on('selection:change', onSceneEvent),
    ctx.scene.events.on('item:change', onSceneEvent),
    ctx.scene.events.on('item:add', onSceneEvent),
    ctx.scene.events.on('item:remove', onSceneEvent),
    ctx.scene.events.on('scene:clear', onSceneEvent),
  ];
  render();

  return {
    update(): void {
      // 教学面板由场景事件驱动刷新，逐帧无需更新
    },
    destroy(): void {
      destroyed = true;
      for (const off of offs) off();
      ctx.propsExtra.replaceChildren();
      ctx.propsExtra.hidden = true;
    },
  };
}
