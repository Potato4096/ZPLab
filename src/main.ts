import './styles.css';
import type { ModuleManifest } from './data/modules';
import { renderHome } from './ui/home';
import type { LabHandle } from './ui/lab';
import { initTheme, onThemeChange, syncThemeToggles, toggleTheme } from './ui/theme';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('缺少 #app 挂载点');
const host = app;

let labHandle: LabHandle | null = null;
let loadToken = 0;

initTheme();
onThemeChange(() => syncThemeToggles(host));
// 主页与实验台共用同一个主题切换按钮，用事件委托统一处理。
document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (!target?.closest('[data-action="theme-toggle"]')) return;
  toggleTheme();
});

function showHome(): void {
  loadToken += 1;
  labHandle?.destroy();
  labHandle = null;
  renderHome(host, { onOpen: openModule });
  syncThemeToggles(host);
  document.title = 'ZPLab 扎啤实验室';
  window.scrollTo(0, 0);
}

async function openModule(manifest: ModuleManifest): Promise<void> {
  if (!manifest.load) return;
  const token = ++loadToken;
  const module = await manifest.load();
  if (token !== loadToken) return;
  await module.preload?.();
  if (token !== loadToken) return;

  labHandle?.destroy();
  host.replaceChildren();
  const root = document.createElement('div');
  root.className = 'lab-host';
  host.append(root);

  labHandle = module.create(root, {
    onExit: () => showHome(),
  });
  syncThemeToggles(host);
  document.title = `${manifest.title} · ZPLab 扎啤实验室`;
  window.scrollTo(0, 0);
}

showHome();
