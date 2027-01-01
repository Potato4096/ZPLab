/** 板块独立页面入口：统一处理主题、模块挂载、加载失败提示与返回主页。 */

import { findModule } from '../data/modules';
import type { LabModule } from '../modules/types';
import { registerServiceWorker } from '../pwa/register';
import { initTheme, onThemeChange, syncPaletteToggles, syncThemeToggles, toggleColorVisionMode, toggleTheme } from './theme';

/** 主页地址：主页与各板块页面同级放在站点根目录。 */
export const HOME_PAGE = './index.html';

function showBootError(host: HTMLElement): void {
  host.innerHTML = `
    <div class="boot-error" role="alert">
      <p class="boot-error__title">实验台加载失败</p>
      <p class="boot-error__text">请检查网络连接后重试，或返回板块选择。</p>
      <a class="boot-error__link" href="${HOME_PAGE}">返回板块选择</a>
    </div>
  `;
}

/**
 * 启动一个板块页面：该页面的入口脚本已静态引入对应模块，这里只负责预加载素材并挂载实验台。
 * 返回主页通过整页跳转到 `index.html` 完成，各板块之间互不共享运行时状态。
 */
export async function startModulePage(moduleId: string, moduleDefinition: LabModule): Promise<void> {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) throw new Error('缺少 #app 挂载点');
  const host = app;

  initTheme();
  registerServiceWorker();
  onThemeChange(() => {
    syncThemeToggles(host);
    syncPaletteToggles(host);
  });
  // 实验台主题与配色切换按钮由事件委托统一处理。
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-action="theme-toggle"]')) toggleTheme();
    else if (target?.closest('[data-action="colorblind-toggle"]')) toggleColorVisionMode();
  });

  const manifest = findModule(moduleId);
  document.title = manifest ? `${manifest.title} · ZPLab 扎啤实验室` : 'ZPLab 扎啤实验室';

  try {
    await moduleDefinition.preload?.();
    host.replaceChildren();
    const root = document.createElement('div');
    root.className = 'lab-host';
    host.append(root);
    await moduleDefinition.create(root, {
      onExit: () => {
        window.location.href = HOME_PAGE;
      },
    });
    syncThemeToggles(host);
    syncPaletteToggles(host);
    window.scrollTo(0, 0);
  } catch (error) {
    console.error('实验台加载失败', error);
    showBootError(host);
  }
}
