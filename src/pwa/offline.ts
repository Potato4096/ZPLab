/**
 * PWA 离线支持（纯计算、无 DOM 全局依赖）：生成 Web App Manifest 与 Service Worker 源码。
 * 构建时由 `vite.config.ts` 的插件调用，把预缓存清单与缓存版本写进 `dist/sw.js`。
 */

/** 生成的 Service Worker 文件名（与页面同级，作用域为站点根目录）。 */
export const SW_FILE_NAME = 'sw.js';
/** 生成的 Web App Manifest 文件名。 */
export const MANIFEST_FILE_NAME = 'manifest.webmanifest';
/** 离线预缓存名称前缀；激活时据此清理旧版本缓存，不碰其他来源的缓存。 */
export const OFFLINE_CACHE_PREFIX = 'zplab-precache-';
/** 离线缓存结构版本；清单格式变化时递增，旧缓存会自动失效。 */
export const OFFLINE_CACHE_SCHEMA_VERSION = 1;

export interface PwaManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

export interface PwaManifest {
  name: string;
  short_name: string;
  description: string;
  lang: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: PwaManifestIcon[];
}

/** 生成站点清单：相对路径，解析结果随部署目录（如 `/ZPLab/`）自动变化。 */
export function createPwaManifest(iconSrc: string): PwaManifest {
  return {
    name: 'ZPLab 扎啤实验室',
    short_name: 'ZPLab',
    description: '浏览器里的 2D 模拟实验平台',
    lang: 'zh-CN',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#0e1116',
    theme_color: '#0e1116',
    icons: [
      {
        src: iconSrc,
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}

export function serializeManifest(manifest: PwaManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * 规整待预缓存的构建产物列表：统一使用 `./` 相对路径、去重、排序，
 * 跳过 Service Worker 自身、source map 与越级路径。
 */
export function normalizePrecachePaths(files: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of files) {
    const normalized = raw.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
    if (!normalized) continue;
    if (normalized === SW_FILE_NAME) continue;
    if (normalized.endsWith('.map')) continue;
    if (normalized.split('/').includes('..')) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(`./${normalized}`);
  }
  return result.sort();
}

/** 清单内容的 32 位 FNV-1a 摘要；内容变化（资源哈希变化）时缓存名随之变化。 */
export function hashPrecacheList(precachePaths: readonly string[]): string {
  const content = [...precachePaths].sort().join('\n');
  let hash = 0x811c9dc5;
  for (let index = 0; index < content.length; index += 1) {
    hash ^= content.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function cacheNameFor(precachePaths: readonly string[]): string {
  return `${OFFLINE_CACHE_PREFIX}v${OFFLINE_CACHE_SCHEMA_VERSION}-${hashPrecacheList(precachePaths)}`;
}

/** 由页面地址（含子路径）推出同级的 `sw.js` 地址。 */
export function resolveServiceWorkerUrl(documentHref: string): string {
  return new URL(`./${SW_FILE_NAME}`, documentHref).href;
}

/** Service Worker 作用域：与页面同级的站点根目录（如 `.../ZPLab/`）。 */
export function resolveServiceWorkerScope(documentHref: string): string {
  return new URL('./', documentHref).href;
}

/**
 * 生成 Service Worker 源码：
 * - install：预缓存全部构建产物并跳过等待；
 * - activate：删除同前缀的旧缓存并接管页面；
 * - fetch：同源导航请求网络优先、失败回退缓存（根路径回退 `index.html`）；
 *   其余同源 GET（带哈希的打包资源）缓存优先，未命中回退网络并写入缓存。
 * 跨域请求与非 GET 请求不拦截。
 */
export function renderServiceWorker(precachePaths: readonly string[], cacheName: string): string {
  const precache = JSON.stringify([...precachePaths], null, 2);
  return `/* ZPLab 离线缓存 Service Worker —— 由构建自动生成，请勿手改。 */
const CACHE_PREFIX = ${JSON.stringify(OFFLINE_CACHE_PREFIX)};
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE = ${precache};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE.map((path) => new URL(path, self.registration.scope).href)),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const indexUrl = new URL('./index.html', self.registration.scope).href;
    const fallback = await cache.match(indexUrl);
    if (fallback) return fallback;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request).catch(() => Response.error()));
    return;
  }
  event.respondWith(cacheFirst(request).catch(() => Response.error()));
});
`;
}
