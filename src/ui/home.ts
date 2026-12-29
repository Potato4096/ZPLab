/** 主页：展示实验板块，点击可用的板块后再按需加载对应模块。 */

import { MODULES, type ModuleManifest } from '../data/modules';
import { ICON } from './icons';

export interface HomeOptions {
  onOpen(module: ModuleManifest): Promise<void>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function iconFor(icon: ModuleManifest['icon']): string {
  if (icon === 'beaker') return ICON.chem;
  if (icon === 'mechanics') return ICON.mechanics;
  return ICON.circuit;
}

function cardHtml(module: ModuleManifest, index: number): string {
  const top = `
    <div class="module-card__top">
      <span class="subject-tag subject-tag--${module.tone}">${escapeHtml(module.subject)}</span>
      ${
        module.status === 'available'
          ? '<span class="module-card__status"><i class="status-dot"></i>可实验</span>'
          : '<span class="module-card__status module-card__status--planned">筹备中</span>'
      }
    </div>
    <div class="module-card__art">${iconFor(module.icon)}</div>
    <h3 class="module-card__title">${escapeHtml(module.title)}</h3>
    <p class="module-card__tagline">${escapeHtml(module.tagline)}</p>
    <p class="module-card__desc">${escapeHtml(module.description)}</p>
  `;

  if (module.status === 'available') {
    return `
      <button class="module-card module-card--available" type="button" data-module="${escapeHtml(module.id)}" style="--card-i:${index}">
        ${top}
        <span class="module-card__cta"><span class="module-card__cta-text">进入实验台</span><span class="module-card__arrow" aria-hidden="true">→</span></span>
      </button>
    `;
  }
  return `
    <div class="module-card module-card--planned" aria-disabled="true" style="--card-i:${index}">
      ${top}
      <span class="module-card__cta module-card__cta--muted">即将开放</span>
    </div>
  `;
}

export function renderHome(host: HTMLElement, options: HomeOptions): void {
  host.innerHTML = `
    <div class="home">
      <div class="home__glow home__glow--amber" aria-hidden="true"></div>
      <div class="home__glow home__glow--blue" aria-hidden="true"></div>
      <div class="home__inner">
        <header class="home-header">
          <div class="brand">
            <span class="brand__mark">${ICON.logo}</span>
            <span class="brand__name">ZPLab</span>
            <span class="brand__cn">扎啤实验室</span>
          </div>
          <div class="home-header__right">
            <button class="theme-toggle" type="button" data-action="theme-toggle" aria-label="切换亮暗主题">${ICON.sun}</button>
            <span class="home-header__badge">开源 · MIT</span>
          </div>
        </header>

        <section class="hero">
          <p class="hero__eyebrow"><span class="hero__pulse"></span>浏览器里的 2D 模拟实验平台</p>
          <h1 class="hero__title">把实验台，<br /><span>搬进浏览器。</span></h1>
          <p class="hero__lead">
            自由摆放器皿，拖动、混合、倾倒。物理与化学结果由引擎按基本定律实时计算——
            不是预设动画，也不是规则表。打开就能做实验，无需注册。
          </p>
          <ul class="hero__points">
            <li>引擎优先，结果真实</li>
            <li>物品自由摆放与交互</li>
            <li>数据只存在本机</li>
          </ul>
        </section>

        <section class="modules" aria-labelledby="modules-heading">
          <div class="modules__head">
            <h2 id="modules-heading">选择实验板块</h2>
            <span class="modules__sub">按需加载 · 进入板块时才下载对应模块</span>
          </div>
          <div class="module-grid">
            ${MODULES.map((module, index) => cardHtml(module, index)).join('')}
          </div>
          <p class="modules__error" role="alert" hidden></p>
        </section>

        <footer class="home-footer">
          <span>ZPLab 扎啤实验室</span>
          <span>MIT 开源</span>
          <span>纯本地运行，实验数据仅保存在你的浏览器中</span>
        </footer>
      </div>
    </div>
  `;

  const errorBox = host.querySelector<HTMLElement>('.modules__error');
  let loading = false;

  host.querySelector('.module-grid')?.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>('.module-card--available');
    if (!button || loading) return;
    const module = MODULES.find((item) => item.id === button.dataset.module);
    if (!module?.load) return;
    if (errorBox) errorBox.hidden = true;

    loading = true;
    button.classList.add('is-loading');
    const ctaText = button.querySelector<HTMLElement>('.module-card__cta-text');
    const arrow = button.querySelector<HTMLElement>('.module-card__arrow');
    if (ctaText) ctaText.textContent = '正在加载模块…';
    if (arrow) arrow.textContent = '';

    try {
      await options.onOpen(module);
    } catch (error) {
      console.error('模块加载失败', error);
      loading = false;
      button.classList.remove('is-loading');
      if (ctaText) ctaText.textContent = '加载失败，点击重试';
      if (arrow) arrow.textContent = '→';
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = '模块加载失败，请检查网络后重试。';
      }
    }
  });

  host.querySelector<HTMLElement>('.hero')?.classList.add('is-ready');
  host.querySelector<HTMLElement>('.modules')?.classList.add('is-ready');
}
