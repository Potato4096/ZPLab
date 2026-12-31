import indexHtml from '../../index.html?raw';
import inorganicHtml from '../../inorganic.html?raw';
import mechanicsHtml from '../../mechanics.html?raw';
import electricityHtml from '../../electricity.html?raw';
import {
  OFFLINE_CACHE_PREFIX,
  OFFLINE_CACHE_SCHEMA_VERSION,
  cacheNameFor,
  createPwaManifest,
  hashPrecacheList,
  normalizePrecachePaths,
  renderServiceWorker,
  resolveServiceWorkerScope,
  resolveServiceWorkerUrl,
  serializeManifest,
} from '../../src/pwa/offline';

describe('PWA 离线支持', () => {
  it('生成的 Web App Manifest 使用相对路径并包含站点元信息与图标', () => {
    const manifest = createPwaManifest('./assets/favicon-abc123.svg');
    expect(manifest.name).toBe('ZPLab 扎啤实验室');
    expect(manifest.short_name).toBe('ZPLab');
    expect(manifest.lang).toBe('zh-CN');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#0e1116');
    expect(manifest.icons).toEqual([
      { src: './assets/favicon-abc123.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ]);

    const serialized = serializeManifest(manifest);
    expect(serialized.endsWith('\n')).toBe(true);
    expect(JSON.parse(serialized)).toEqual(manifest);
  });

  it('预缓存清单去重排序，并过滤 Service Worker 自身、source map 与越级路径', () => {
    const result = normalizePrecachePaths([
      'mechanics.html',
      'assets/home-AAA.js',
      './index.html',
      'sw.js',
      'assets/home-AAA.js.map',
      'assets\\theme-BBB.css',
      '../secret.txt',
      '/electricity.html',
      'manifest.webmanifest',
      'assets/home-AAA.js',
    ]);
    expect(result).toEqual([
      './assets/home-AAA.js',
      './assets/theme-BBB.css',
      './electricity.html',
      './index.html',
      './manifest.webmanifest',
      './mechanics.html',
    ]);
  });

  it('缓存名由清单内容决定，顺序无关且随内容变化', () => {
    const a = ['./index.html', './assets/a.js'];
    const b = ['./assets/a.js', './index.html'];
    expect(hashPrecacheList(a)).toMatch(/^[0-9a-f]{8}$/);
    expect(hashPrecacheList(a)).toBe(hashPrecacheList(b));
    expect(cacheNameFor(a)).toBe(cacheNameFor(b));
    expect(cacheNameFor(a)).toBe(`${OFFLINE_CACHE_PREFIX}v${OFFLINE_CACHE_SCHEMA_VERSION}-${hashPrecacheList(a)}`);
    expect(cacheNameFor(a)).not.toBe(cacheNameFor(['./index.html', './assets/b.js']));
  });

  it('Service Worker 源码语法合法，携带预缓存清单、缓存清理与离线回退逻辑', () => {
    const precache = normalizePrecachePaths(['index.html', 'mechanics.html', 'assets/home-AAA.js', 'assets/theme-BBB.css']);
    const cacheName = cacheNameFor(precache);
    const source = renderServiceWorker(precache, cacheName);

    // 仅解析语法，不执行 Service Worker 代码。
    expect(() => new Function(source)).not.toThrow();

    expect(source).toContain(JSON.stringify(cacheName));
    expect(source).toContain(JSON.stringify(OFFLINE_CACHE_PREFIX));
    for (const path of precache) {
      expect(source).toContain(JSON.stringify(path));
    }
    expect(source).toContain("addEventListener('install'");
    expect(source).toContain("addEventListener('activate'");
    expect(source).toContain("addEventListener('fetch'");
    expect(source).toContain('cache.addAll');
    expect(source).toContain('self.skipWaiting()');
    expect(source).toContain('self.clients.claim()');
    expect(source).toContain('caches.delete(key)');
    expect(source).toContain("new URL('./index.html', self.registration.scope)");
    expect(source).toContain("request.method !== 'GET'");
    expect(source).toContain('url.origin !== self.location.origin');
    expect(source).toContain("request.mode === 'navigate'");
    expect(source).not.toContain('"./sw.js"');
  });

  it('在不同部署路径下解析出同级的 sw.js 与作用域', () => {
    expect(resolveServiceWorkerUrl('https://potato4096.github.io/ZPLab/mechanics.html')).toBe(
      'https://potato4096.github.io/ZPLab/sw.js',
    );
    expect(resolveServiceWorkerScope('https://potato4096.github.io/ZPLab/mechanics.html')).toBe(
      'https://potato4096.github.io/ZPLab/',
    );
    expect(resolveServiceWorkerUrl('https://example.com/index.html')).toBe('https://example.com/sw.js');
    expect(resolveServiceWorkerScope('http://localhost:4173/inorganic.html')).toBe('http://localhost:4173/');
  });

  it('主页与各板块页面都声明 Web App Manifest、站点图标与主题色', () => {
    const pages: Record<string, string> = {
      'index.html': indexHtml,
      'inorganic.html': inorganicHtml,
      'mechanics.html': mechanicsHtml,
      'electricity.html': electricityHtml,
    };
    for (const [name, html] of Object.entries(pages)) {
      expect(html, name).toContain('<link rel="manifest" href="./manifest.webmanifest" />');
      expect(html, name).toContain('<link rel="icon" type="image/svg+xml" href="./assets/brand/favicon.svg" />');
      expect(html, name).toContain('<meta name="theme-color" content="#0e1116" />');
      expect(html, name).toContain('viewport-fit=cover');
    }
  });
});
