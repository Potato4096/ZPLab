import { defineConfig, type Plugin } from 'vite';
import { MODULES } from './src/data/modules.ts';
import {
  cacheNameFor,
  createPwaManifest,
  MANIFEST_FILE_NAME,
  normalizePrecachePaths,
  renderServiceWorker,
  serializeManifest,
  SW_FILE_NAME,
} from './src/pwa/offline.ts';

/** 多页站点的全部 HTML 入口；Vite 的 HTML 产物晚于普通插件写入 bundle，需显式补进预缓存清单。 */
const PWA_PAGES = ['index.html', ...MODULES.map((module) => module.page)];

/**
 * 生成 PWA 离线所需的 Web App Manifest 与 Service Worker：
 * - 构建结束前收集实际产出的全部文件（HTML、哈希后的 JS/CSS/SVG 与 manifest）写入 `dist/sw.js` 的预缓存清单；
 * - 开发服务器只响应 manifest，不生成也不注册 Service Worker。
 */
function pwaOfflinePlugin(): Plugin {
  return {
    name: 'zplab-pwa-offline',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = ((req as { url?: string }).url ?? '').split('?')[0];
        if (pathname === `/${MANIFEST_FILE_NAME}` || pathname === MANIFEST_FILE_NAME) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.end(serializeManifest(createPwaManifest('./assets/brand/favicon.svg')));
          return;
        }
        next();
      });
    },
    generateBundle(_options, bundle) {
      // 站点图标经 HTML 处理后被加上哈希并平铺到 assets/ 下，清单直接引用实际产物。
      const iconFile = Object.keys(bundle).find((name) => /(^|\/)favicon-[^/]*\.svg$/.test(name));
      if (!iconFile) {
        this.error('未找到 favicon 资源，无法生成 Web App Manifest');
        return;
      }
      const manifest = createPwaManifest(`./${iconFile}`);
      this.emitFile({ type: 'asset', fileName: MANIFEST_FILE_NAME, source: serializeManifest(manifest) });

      const precache = normalizePrecachePaths([...Object.keys(bundle), ...PWA_PAGES, MANIFEST_FILE_NAME]);
      const swSource = renderServiceWorker(precache, cacheNameFor(precache));
      this.emitFile({ type: 'asset', fileName: SW_FILE_NAME, source: swSource });
    },
  };
}

// 使用相对 base，使构建产物可以部署到任意子路径（如 GitHub Pages 的 /zplab/）。
// 多页应用：主页与每个板块各自一份 HTML 入口，入口路径由模块清单统一收集。
export default defineConfig({
  base: './',
  // 静态资源统一放在根目录 assets/ 并按用途与板块分类，由代码导入或 HTML 引用，不再使用 public 原样复制目录。
  publicDir: false,
  plugins: [pwaOfflinePlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        home: 'index.html',
        ...Object.fromEntries(MODULES.map((module) => [module.id, module.page])),
      },
    },
  },
});
