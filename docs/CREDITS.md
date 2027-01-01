# 素材与数据来源

本项目优先使用程序化生成或自绘资源，外部素材只接受 CC0、公共领域或明确允许再分发与商用的许可，并逐条记录在此。

## 图形与图标

| 资源 | 位置 | 作者 | 许可 | 说明 |
| --- | --- | --- | --- | --- |
| ZPLab 站点图标 | `assets/brand/favicon.svg` | ZPLab contributors | GPL-3.0-or-later | 手写 SVG，烧杯造型的扎啤杯，自绘；同时作为 Web App Manifest 图标（`manifest.webmanifest`） |
| 实验器皿与学科元件造型 | `assets/shapes/chemistry/*.svg`、`assets/shapes/mechanics/*.svg`、`assets/shapes/electricity/*.svg` | ZPLab contributors | GPL-3.0-or-later | 自绘 SVG：14 种化学器皿与工具（含 100 mL 试剂瓶 `reagent-bottle.svg`、胶头滴管 `dropper.svg`、漏斗 `funnel.svg`、药匙 `spatula.svg`）、6 件力学器材与 17 个电学素材（9 种基础元件与开关闭合态、导线接线夹 `wire-clip.svg`，以及电池组 `battery-pack`、发光二极管 `led`、电动机 `motor` 与转子 `motor-rotor`、滑动变阻器 `rheostat` 与滑片 `rheostat-slider`、电阻箱 `resistance-box` 与旋钮 `resistance-dial`），按主题语义配色变量与内腔分层编写 |
| 界面图标 | `assets/ui/*.svg` | ZPLab contributors | GPL-3.0-or-later | 自绘 SVG 线框图标，`currentColor` 描边，覆盖工具栏、模拟播放控制、主题、板块入口、属性栏操作与存档（`save.svg` 软盘、`close.svg` 叉号、`copy.svg` 复制、`sound-on.svg` 扬声器与声波、`sound-off.svg` 扬声器与叉号、`textbook.svg` 打开的书本、`colorblind.svg` 眼睛图标） |

## 音频

无外部音频文件。所有音效由 `src/audio/sfx.ts` 通过 WebAudio 振荡器与指数包络实时合成（`add` / `remove` / `pour` / `switch` / `play` / `pause` / `reset`），不加载也不分发任何录音或采样素材；若将来引入外部音频，须在此登记来源与许可。

## 数据

- **物质热力学数据**（`src/data/substances.ts`）：标准生成焓 ΔfH°、标准生成吉布斯自由能 ΔfG°（298.15 K，kJ/mol）、摩尔质量、密度与溶度积 / 酸解离常数整理自公开教科书与 NIST Chemistry WebBook、CRC Handbook of Chemistry and Physics 等常用标准参考数据，由 ZPLab contributors 手工核对录入并保留约 0.1 kJ/mol 的展示精度；仅记录物质自身性质，不含受版权保护的数据库整表；元素原子量采用 IUPAC 常规值（`src/chem/formula.ts`）。

## 字体

使用系统字体栈，不内嵌第三方字体。
