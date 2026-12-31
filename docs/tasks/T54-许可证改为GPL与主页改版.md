# T54 许可证改为 GPL-3.0 与主页改版

## 目标

- 项目许可证由 MIT 调整为 GPL-3.0-or-later，根目录 `LICENSE` 存放 GPL-3.0 官方全文，项目元信息与文档同步。
- 主页改版：实验内容成为首屏主体，板块卡片展示可做的实验与醒目的进入按钮。
- 页头与页脚标注源码仓库地址、GitHub Pages 在线地址、GPL-3.0 许可声明与数据本地保存 / 无担保说明。

## 验收标准

- [x] `LICENSE` 为 GPL-3.0 官方全文（674 行，未改动原文），`package.json` 与 `package-lock.json` 根包 `license` 均为 `GPL-3.0-or-later`。
- [x] README、`docs/CREDITS.md` 许可列同步为 GPL-3.0-or-later；新增 ADR 0005 记录许可调整并注明取代 ADR 0001 第 6 条，ADR 索引与 0001 状态行同步标注。
- [x] 主页页头徽标显示「开源 · GPL-3.0」；页脚「项目与在线访问」列出仓库地址 `https://github.com/Potato4096/ZPLab` 与 GitHub Pages 地址 `https://potato4096.github.io/ZPLab/`，新标签打开并带 `rel="noopener noreferrer"`。
- [x] 页脚「开源声明」注明 GPL-3.0 许可及衍生作品须继续开源，并链接仓库 `LICENSE`；底部说明注明本站由 GitHub Pages 发布、GitHub Actions 自动构建部署、无在线接口、数据仅存浏览器本地且不附带担保。
- [x] 首页首屏（1440×1000）同时可见介绍与三张实验板块卡片；每张卡片展示 4 项可做的实验内容与通栏「进入实验台 →」按钮。
- [x] 亮 / 暗主题与 390×844 手机窄屏均无横向溢出，手机为单列布局；点击卡片正常进入对应实验台页面。
- [x] `npx tsc --noEmit`、`npx vitest run`（412 条 / 41 个文件）、`npm run build` 通过；无头 Edge 端到端 6/6 通过，全程无脚本异常。

## 实现要点

- 许可证：`LICENSE` 替换为 GNU GPL v3 原文；`package.json`、`package-lock.json` 根包许可改为 `GPL-3.0-or-later`；新增 `docs/adr/0005-许可证调整为GPL-3.0.md`。
- 主页（`src/ui/home.ts`）：
  - 导出 `REPO_URL`、`SITE_URL` 常量；新增 `EXPERIMENT_HIGHLIGHTS` 映射，按板块列出 4 项当前可做的实验（化学：器皿取用与溶液配制、量筒量取与倾倒转移、容器容量与液面观察、初中化学基础操作；力学：斜面受力与摩擦、弹簧振子与胡克定律、速度与加速度测量、动能与势能转化；电学：串联与并联电路、电流、电压与电阻、滑动变阻器调光、电功率与电动机）。
  - 卡片在描述下渲染 `.module-card__highlights` 胶囊列表，底部为通栏按钮式 `.module-card__cta`；主标题改为「打开浏览器，直接做实验。」，简介与板块小标题同步强调实验，板块数由 `MODULES` 实时统计。
  - 页脚改为两栏：项目与在线访问（仓库、GitHub Pages 链接）与开源声明（GPL-3.0 文本及 `LICENSE` 链接），底部为托管与数据声明；页头徽标改为「开源 · GPL-3.0」。
- 样式（`src/styles.css`）：压缩首屏 hero 的留白与标题字号，板块卡片最小高度 300 → 356 px、内边距 22 px、标题 24 px、板块图标 96 px；新增实验内容胶囊、通栏按钮与悬浮高亮、页脚两栏与说明区样式；900 px 以下单列、680 px 以下页脚单栏，沿用亮暗主题变量。

## 变更文件

- `LICENSE`、`package.json`、`package-lock.json`、`README.md`
- `src/ui/home.ts`、`src/styles.css`
- `docs/CREDITS.md`、`docs/adr/0001-技术栈与部署.md`、`docs/adr/README.md`、新增 `docs/adr/0005-许可证调整为GPL-3.0.md`
- `docs/ARCHITECTURE.md`、`docs/ROADMAP.md`、`docs/CHANGELOG.md`、`docs/tasks/README.md`、新增本任务文档

## 状态

已完成。

## 已知取舍

- 主页卡片列出的实验内容以当前已接入实验台的能力为准：化学引擎 T48 / T49 尚未接入实验台（T22），因此化学卡片仅列器皿、溶液配制与倾倒转移等现有操作，不写中和、沉淀等现象。
- 仓库地址与 GitHub Pages 地址直接写在 `src/ui/home.ts` 常量中；若仓库改名或绑定自定义域名需同步修改。
- 历史提交与旧任务文档中的 MIT 记录保持原样，不追改历史。
