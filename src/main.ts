import './styles.css';
import type { ModuleManifest } from './data/modules';
import { renderHome } from './ui/home';
import type { LabHandle } from './ui/lab';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('缺少 #app 挂载点');
const host = app;

let labHandle: LabHandle | null = null;
let loadToken = 0;

function showHome(): void {
  loadToken += 1;
  labHandle?.destroy();
  labHandle = null;
  renderHome(host, { onOpen: openModule });
  document.title = 'ZPLab 扎啤实验室';
  window.scrollTo(0, 0);
}

async function openModule(manifest: ModuleManifest): Promise<void> {
  if (!manifest.load) return;
  const token = ++loadToken;
  const module = await manifest.load();
  if (token !== loadToken) return;

  labHandle?.destroy();
  host.replaceChildren();
  const root = document.createElement('div');
  root.className = 'lab-host';
  host.append(root);

  labHandle = module.create(root, {
    onExit: () => showHome(),
  });
  document.title = `${manifest.title} · ZPLab 扎啤实验室`;
  window.scrollTo(0, 0);
}

showHome();
