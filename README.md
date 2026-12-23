# 扎啤实验室 ZPLab

> 面向中学物理 · 化学的虚拟仿真教学实验室 —— 真实器材、真实过程、真实数据。

ZPLab 是一个基于 **Godot 4.8** 的大型虚拟实验教学平台，对标 NOBOOK（NB 实验室）。
项目采用「**通用框架 + 学科模块**」的分层架构：场景、工作台、器材库、属性面板、
实验步骤、数据记录、存档、撤销重做等能力由所有板块共用；物理、化学等学科板块以
插件式模块接入，只负责自己的器材、实验预设与模拟内核。

## 当前进度（v0.1.0 · 基础框架）

- 通用实验工作台：网格画布（缩放 / 平移 / 拖放 / 吸附）、器材库、属性 / 步骤 / 记录三栏面板、状态栏
- 完整交互：器材添加、选中、拖拽、参数调节、复制、删除、撤销 / 重做（Ctrl+Z / Ctrl+Y）
- 实验存档：保存为 `user://experiments/*.zplab`，可再次打开
- 板块注册：**物理**（示例器材与演示实验已就绪）、**化学**（即将上线）
- 自绘 SVG 视觉资源与统一主题系统（浅色教学工作台 + 深色顶栏）

## 快速开始

```bash
# 使用 Godot 4.8 打开项目（项目根目录即本目录）
godot --path . --editor
```

运行后进入主页，选择「物理实验室」即可进入实验台。

## 目录速览

```
app/        应用入口、自动加载单例（EventBus / AppState / Router / Modal）
core/       通用抽象：LabModule 模块接口、历史记录栈
ui/         主题、工厂工具、通用组件、页面、弹窗
lab/        实验台通用层：画布、器材节点
modules/    学科板块：physics/、chemistry/
assets/     自绘 SVG 资源：品牌、UI 图标、器材插画
docs/       设计文档
```

完整设计见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

## 文档与 Wiki

- [Wiki 首页](docs/wiki/Home.md) · [快速开始](docs/wiki/快速开始.md) · [用户手册](docs/wiki/用户手册.md)
- [开发指南](docs/wiki/开发指南.md) · [模块开发指南](docs/wiki/模块开发指南.md) · [常见问题](docs/wiki/常见问题.md)
- [决策记录](docs/DECISIONS.md) · [素材台账](docs/ASSETS.md) · [开发日志](docs/devlog/)

## 版本

- `0.1.0` 基础框架与通用界面
