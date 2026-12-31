/** 在主页与各板块页面注册离线缓存（Service Worker）；只在生产构建生效。 */

import { resolveServiceWorkerScope, resolveServiceWorkerUrl } from './offline';

/**
 * 注册 `./sw.js`。开发服务器不注册，避免缓存开发模块导致改代码后看到旧页面；
 * 浏览器不支持、非安全上下文或注册失败时静默跳过（不影响在线使用）。
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  const register = (): void => {
    const documentHref = document.baseURI;
    void navigator.serviceWorker
      .register(resolveServiceWorkerUrl(documentHref), { scope: resolveServiceWorkerScope(documentHref) })
      .catch((error: unknown) => {
        console.warn('离线缓存注册失败', error);
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
