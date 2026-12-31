# T28 PWA 离线访问

## 目标

- 首次在线访问后，把主页与各板块页面的构建产物预缓存到浏览器；之后断网仍可打开主页与任意已缓存板块继续做实验。
- 构建时自动生成 Web App Manifest（站点名称、主题色、独立窗口显示、站点图标）与 Service Worker，不引入任何运行时依赖或后端服务。
- 适配 GitHub Pages 子路径部署（如 `/ZPLab/`）：清单、缓存地址与作用域全部基于相对路径推导。
- 升级部署后自动替换旧缓存；开发服务器不注册 Service Worker，避免调试时看到旧代码。

## 实现要点

- 离线工具模块 `src/pwa/offline.ts`（纯计算、无 DOM 依赖，可直接单测）：
  - `createPwaManifest(iconSrc)` / `serializeManifest`：生成 `manifest.webmanifest`，`name` 为「ZPLab 扎啤实验室」、`short_name` 为「ZPLab」、`lang: zh-CN`、`start_url: './'`、`scope: './'`、`display: 'standalone'`、`theme_color` / `background_color` 为 `#0e1116`，图标使用站点 SVG 图标（`sizes: 'any'`、`type: 'image/svg+xml'`）。
  - `normalizePrecachePaths`：把构建产物路径统一为 `./` 相对路径，去重排序，跳过 `sw.js`、`.map` 与 `..` 越级路径。
  - `hashPrecacheList` / `cacheNameFor`：对排序后的预缓存清单做 32 位 FNV-1a 摘要，缓存名形如 `zplab-precache-v1-<8 位十六进制>`；资源哈希变化时清单变化、缓存名随之变化，`OFFLINE_CACHE_SCHEMA_VERSION` 用于清单格式升级。
  - `resolveServiceWorkerUrl` / `resolveServiceWorkerScope`：由页面地址推出同级 `sw.js` 与同目录作用域（`/ZPLab/mechanics.html` → `/ZPLab/sw.js` 与 `/ZPLab/`）。
  - `renderServiceWorker(precache, cacheName)`：生成 `sw.js` 源码。`install` 阶段 `cache.addAll` 预缓存全部条目后 `skipWaiting()`；`activate` 阶段删除同前缀的旧缓存并 `clients.claim()`；`fetch` 阶段只处理同源 GET——页面导航请求网络优先、失败回退缓存（带查询参数时忽略查询串，缓存未命中时回退 `index.html`），其余同源 GET（带哈希的 JS / CSS / SVG 等）缓存优先、未命中走网络并写入运行时缓存；非 GET 与跨域请求不拦截。
- 构建插件（`vite.config.ts` 的 `pwaOfflinePlugin`）：
  - `generateBundle` 阶段从产物中查找带哈希的站点图标 `assets/favicon-*.svg` 并写入 manifest；把全部产物、主页与板块 HTML 入口（Vite 的 HTML 产物晚于用户插件写入 bundle，故显式补入）与 manifest 一起作为预缓存清单，写入 `dist/sw.js`。
  - 开发服务器通过中间件响应 `/manifest.webmanifest`（构建目录不生成 `sw.js`）。
- 页面声明：`index.html`、`inorganic.html`、`mechanics.html`、`electricity.html` 均新增 `<link rel="manifest" href="./manifest.webmanifest" />`（沿用已有的 `theme-color`、`favicon` 与 `viewport-fit=cover`）。
- 注册模块 `src/pwa/register.ts`：`registerServiceWorker()` 仅在 `import.meta.env.PROD` 且浏览器支持 `navigator.serviceWorker` 时，在页面加载完成后注册 `./sw.js`（作用域 `./`）；不支持、非安全上下文或注册失败时仅 `console.warn`，不影响在线使用。主页入口 `src/main.ts` 与板块入口 `src/ui/module-page.ts` 在初始化主题后调用。
- 升级策略：页面 HTML 采用网络优先并在联网时回写缓存，带哈希资源缓存优先；发布新版本后 `sw.js` 内容随清单变化，浏览器安装新 Worker 并清理旧缓存缓存，已打开的旧页面在下次导航（或刷新）后切到新版本。
- 不引入新依赖、新图片或音频：清单复用既有自绘站点图标 `assets/brand/favicon.svg`（构建后带哈希）。

## 验收标准

- [x] 生产构建产出 `dist/manifest.webmanifest` 与 `dist/sw.js`；manifest 字段完整且图标指向实际存在的哈希图标，`sw.js` 的预缓存清单包含主页与三个板块 HTML、全部哈希 JS / CSS / SVG 与 manifest，不包含 `sw.js` 自身。
- [x] 首次在线打开站点后 Service Worker 安装、激活并接管页面，生成唯一 `zplab-precache-v1-<hash>` 缓存（共 13 项）。
- [x] 断网后仍可打开电学、无机化学、力学页面并正常挂载实验台画布；带查询参数刷新页面正常；打开根路径 `/ZPLab/` 时缓存未命中 `index.html` 仍可回退主页并渲染板块卡片。
- [x] 根路径预览与 `/ZPLab/` 子路径部署两种方式下端到端均通过（各 17/17），离线期间无未捕获异常与 `console.error`。
- [x] 开发模式不注册 Service Worker；浏览器不支持或注册失败时静默降级。
- [x] 单元测试：`tests/pwa/offline.test.ts` 6 条覆盖 manifest 生成与序列化、预缓存清单过滤去重排序、缓存名摘要与版本前缀、Service Worker 源码语法与关键分支（安装 / 激活清理 / 离线回退 / 同源过滤）、子路径地址解析以及四个页面声明 manifest；总计 310 条 / 33 个文件全部通过。
- [x] `npm run typecheck` 通过；`npm run build` 成功。

## 变更文件

- `src/pwa/offline.ts`（新增）、`src/pwa/register.ts`（新增）
- `vite.config.ts`、`src/main.ts`、`src/ui/module-page.ts`
- `index.html`、`inorganic.html`、`mechanics.html`、`electricity.html`
- 测试：`tests/pwa/offline.test.ts`（新增）
- 文档：`docs/tasks/T28-PWA离线访问.md`（新增）、`docs/tasks/README.md`、`docs/ROADMAP.md`、`docs/CHANGELOG.md`、`docs/ARCHITECTURE.md`、`docs/CREDITS.md`、`README.md`

## 状态

已完成。

已知取舍：

- 首次访问必须先联网完成预缓存；离线时未访问过的部署版本或未缓存的非导航请求仍会失败（导航会回退缓存中的 `index.html`）。
- 清单只提供 SVG 图标（`sizes: 'any'`），未额外绘制 192 / 512 px PNG 图标；桌面与 Android 可识别，部分要求位图图标的安装提示可能不出现，但不影响离线缓存功能本身。
- 缓存更新采用「下次联网导航时安装新 Service Worker 并清理旧缓存」策略，不做后台定时更新或更新提示条；已打开页面不强制刷新。
- Service Worker 只在 HTTPS 或 `localhost` 等安全上下文注册；通过 `file://` 直接打开或普通 HTTP 局域网地址访问时仅保留在线功能。
- 除构建产物外不做运行时页面数据缓存（实验数据本身已由 IndexedDB / localStorage 持久化）。
