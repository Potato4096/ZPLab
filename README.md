# ZPLab 扎啤实验室

浏览器里的 2D 模拟实验平台。像在真实实验室里一样自由摆放物品、拖动容器倾倒液体、放大观察容器里的变化；物理与化学结果由引擎按基本定律计算，而不是预先写死的动画。

- 纯前端、纯 2D，所有内容在浏览器本地运行与存储
- 无需注册登录，无需后端
- 首次打开后缓存构建产物，断网也能继续使用（PWA 离线，支持安装到桌面/主屏幕）
- 开源（GPL-3.0），可直接部署到 GitHub Pages
- 面向初中、高中物理与化学

## 当前状态

项目处于起步阶段，脚手架与文档已就绪，核心引擎与实验台正在按 [路线图](docs/ROADMAP.md) 推进。功能完成情况以路线图和 [CHANGELOG](docs/CHANGELOG.md) 为准。

在线体验：<https://potato4096.github.io/ZPLab/>（每次推送到 `main` 后由 GitHub Actions 自动检查、测试、构建并部署）。

## 快速开始

需要 Node.js 20 或更高版本。

```bash
npm install
npm run dev       # 启动本地开发服务器
npm run build     # 类型检查并构建到 dist/
npm run preview   # 本地预览构建产物
npm test          # 运行单元测试
npm run typecheck # 仅类型检查
```

如果安装依赖较慢，可临时指定镜像源：`npm install --registry=https://registry.npmmirror.com`。

## 目录结构

```
index.html            主页入口
inorganic.html        无机化学板块页面
mechanics.html        力学板块页面
electricity.html      电学板块页面
assets/               独立 SVG 资源：ui/ 界面图标、brand/ 站点图标、shapes/chemistry|mechanics|electricity/ 各板块物品造型
src/
  entries/            各板块页面入口脚本
  core/               时间步循环、事件总线、单位、命令撤销栈、场景模型
  chem/               物质库、热力学、自动配平、平衡与动力学、相变
  mechanics/          力学求解器、场景绑定与模拟控制
  electricity/        电路元件规格、接线柱几何与电学求解器（MNA）
  render/             Canvas 渲染与相机
  audio/              WebAudio 程序化音效、开关与音量设置（无音频文件，可在工具栏关闭或调节音量）
  pwa/                构建期生成 manifest 与 Service Worker 预缓存（生产环境注册，离线可用）
  interaction/        指针、拾取、拖拽、吸附、倾倒判定
  modules/            学科模块（力学、电学、无机化学等）
  ui/                 主页、板块页面启动、工具栏、面板
  storage/            IndexedDB / localStorage
  data/               静态数据
tests/                Vitest 单元测试
docs/                 架构、路线图、任务、ADR、变更日志
```

站点为多页应用：主页与每个学科板块各自一份独立 HTML，互不挤在同一个页面里；各板块页面可单独访问，只加载自己的入口脚本与模块代码。构建时自动生成 `manifest.webmanifest` 与 `sw.js`，首次在线打开后全部页面与资源进入浏览器缓存，断网仍可使用；开发模式不注册 Service Worker。

## 文档

- [架构说明](docs/ARCHITECTURE.md)
- [路线图与待办](docs/ROADMAP.md)
- [变更日志](docs/CHANGELOG.md)
- [架构决策记录](docs/adr/)
- [任务记录](docs/tasks/)
- [素材与数据来源](docs/CREDITS.md)

## 设计原则

1. **引擎优先**：先定义基本定律与求解器，再让交互层驱动它们；不用 if-else 规则表冒充规律。
2. **结果真实**：相同初始条件下得到与真实世界一致的结果。可以为好操作做吸附、提示、自动瞄准，但不篡改计算。
3. **用户自由**：物品可任意摆放、组合；预设实验只提供分步引导，可以随时跳过。
4. **离线优先**：不依赖任何在线接口，实验数据保存在本机浏览器中。
5. **全平台**：鼠标、触控、触控笔统一处理，手机、平板、桌面均可使用。

## 许可

[GPL-3.0-or-later](LICENSE) © ZPLab contributors

本项目以 GNU 通用公共许可证第 3 版（或更高版本）开源：可自由使用、修改与再分发，但转载或发布衍生作品时须同样以 GPL-3.0 开放源代码，并保留版权与许可声明。详见 [LICENSE](LICENSE)。
