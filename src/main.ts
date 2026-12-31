import './styles.css';
import { registerServiceWorker } from './pwa/register';
import { renderHome } from './ui/home';
import { initTheme, onThemeChange, syncThemeToggles, toggleTheme } from './ui/theme';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('缺少 #app 挂载点');
const host = app;

initTheme();
onThemeChange(() => syncThemeToggles(host));
// 主题切换按钮用事件委托统一处理。
document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (!target?.closest('[data-action="theme-toggle"]')) return;
  toggleTheme();
});

renderHome(host);
syncThemeToggles(host);
registerServiceWorker();
document.title = 'ZPLab 扎啤实验室';
window.scrollTo(0, 0);
