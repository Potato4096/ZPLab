/** 主页：展示可进入的实验板块与项目声明，每个可用的板块链接到自己的独立 HTML 页面。 */

import { MODULES, type ModuleManifest } from '../data/modules';
import { ICON } from './icons';

/** 源码仓库与 GitHub Pages 在线地址（页脚声明与页头徽标使用）。 */
export const REPO_URL = 'https://github.com/Potato4096/ZPLab';
export const SITE_URL = 'https://potato4096.github.io/ZPLab/';

/** 各板块当前可以动手做的实验内容，仅用于主页卡片展示，不参与任何模拟计算。 */
const EXPERIMENT_HIGHLIGHTS: Readonly<Record<string, readonly string[]>> = {
  inorganic: ['溶液配制与倾倒混合', '酸碱中和与放热', '沉淀生成与气泡逸出', '试剂瓶取用与浓度'],
  mechanics: ['斜面受力与摩擦', '弹簧振子与胡克定律', '速度与加速度测量', '动能与势能转化'],
  electricity: ['串联与并联电路', '电流、电压与电阻', '滑动变阻器调光', '电功率与电动机'],
};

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

function highlightsHtml(module: ModuleManifest): string {
  const items = EXPERIMENT_HIGHLIGHTS[module.id] ?? [];
  if (items.length === 0) return '';
  return `
    <ul class="module-card__highlights" aria-label="可做的实验">
      ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
    </ul>
  `;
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
      <a class="module-card module-card--available" href="./${escapeHtml(module.page)}" data-module="${escapeHtml(module.id)}" style="--card-i:${index}">
        ${top}
        ${highlightsHtml(module)}
        <span class="module-card__cta"><span class="module-card__cta-text">进入实验台</span><span class="module-card__arrow" aria-hidden="true">→</span></span>
      </a>
    `;
  }
  return `
    <div class="module-card module-card--planned" aria-disabled="true" style="--card-i:${index}">
      ${top}
      ${highlightsHtml(module)}
      <span class="module-card__cta module-card__cta--muted">即将开放</span>
    </div>
  `;
}

export function renderHome(host: HTMLElement): void {
  const availableCount = MODULES.filter((module) => module.status === 'available').length;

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
            <button class="theme-toggle theme-toggle--palette" type="button" data-action="colorblind-toggle" aria-pressed="false" aria-label="开启色弱友好配色" title="开启色弱友好配色">${ICON.colorblind}</button>
            <button class="theme-toggle" type="button" data-action="theme-toggle" aria-label="切换亮暗主题">${ICON.sun}</button>
            <span class="home-header__badge">开源 · GPL-3.0</span>
          </div>
        </header>

        <section class="hero">
          <p class="hero__eyebrow"><span class="hero__pulse"></span>浏览器里的 2D 模拟实验平台</p>
          <h1 class="hero__title">打开浏览器，<br /><span>直接做实验。</span></h1>
          <p class="hero__lead">
            化学、力学、电学三个实验台已经开放。自由摆放器材，拖动、混合、倾倒、连线——物理与化学结果由引擎按基本定律实时计算，不是预设动画，也不是规则表。
          </p>
          <ul class="hero__points">
            <li>引擎优先，结果真实</li>
            <li>物品自由摆放与交互</li>
            <li>无需注册，数据只存本机</li>
          </ul>
        </section>

        <section class="modules" aria-labelledby="modules-heading">
          <div class="modules__head">
            <h2 id="modules-heading">选择实验台，马上开始实验</h2>
            <span class="modules__sub">${availableCount} 个板块已开放 · 独立页面 · 从空白或教材同步实验开始</span>
          </div>
          <div class="module-grid">
            ${MODULES.map((module, index) => cardHtml(module, index)).join('')}
          </div>
        </section>

        <footer class="home-footer">
          <div class="home-footer__grid">
            <div class="home-footer__col">
              <h2 class="home-footer__title">项目与在线访问</h2>
              <div class="home-footer__links">
                <a class="home-footer__link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">
                  <span class="home-footer__label">仓库地址</span>
                  <span class="home-footer__url">github.com/Potato4096/ZPLab</span>
                </a>
                <a class="home-footer__link" href="${SITE_URL}" target="_blank" rel="noopener noreferrer">
                  <span class="home-footer__label">在线体验 · GitHub Pages</span>
                  <span class="home-footer__url">potato4096.github.io/ZPLab/</span>
                </a>
              </div>
            </div>
            <div class="home-footer__col">
              <h2 class="home-footer__title">开源声明</h2>
              <p class="home-footer__text">
                ZPLab 扎啤实验室以
                <a class="home-footer__inline-link" href="${REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">GPL-3.0</a>
                许可开源，可自由使用、修改与再分发；转载或发布衍生作品须继续以 GPL-3.0 开放源代码，并保留版权与许可声明。
              </p>
            </div>
          </div>
          <p class="home-footer__note">
            本站通过 GitHub Pages 发布，由 GitHub Actions 自动构建部署，不提供任何在线接口；实验数据仅保存在你的浏览器本地。程序按「现状」提供，不附带任何明示或暗示的担保。
          </p>
        </footer>
      </div>
    </div>
  `;

  host.querySelector<HTMLElement>('.hero')?.classList.add('is-ready');
  host.querySelector<HTMLElement>('.modules')?.classList.add('is-ready');
}
