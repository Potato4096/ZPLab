# 素材台账 ASSETS

> 记录全部视觉 / 字体素材的来源与许可。外部素材必须写明来源 URL、作者、许可；自绘资源写明生成脚本。

## 自绘资源（项目原创，随仓库以 MIT 方式共享）

生成脚本：`tools/gen_svg_assets.py`（2x 光栅尺寸 SVG），重新生成后执行 `godot --headless --import`。

| 类别 | 路径 | 数量 | 说明 |
| --- | --- | --- | --- |
| 品牌 | `assets/brand/` | 2 | `logo.svg`（128×128 墨蓝琥珀烧瓶徽标）、`hero.svg`（1040×600 主页横幅插画） |
| 图标 | `assets/icons/` | 45 | 43 个 24 网格线性图标（白描边 2px，含 v0.3.0 新增 `wire.svg` 波浪导线图标）+ `slider_grabber*.svg` 滑块手柄 |
| 物理器材 | `assets/apparatus/` | 8 | `inclined_plane` 斜面、`cart` 小车、`spring_scale` 弹簧测力计、`battery` 电池组、`bulb` 小灯泡、`switch` 开关；v0.3.0 新增 `ammeter` 电流表（蓝色 A 徽标 + 黑 − / 红 + 接线柱）、`voltmeter` 电压表（紫色 V 徽标 + 黑 − / 红 + 接线柱） |
| 化学器材 | `assets/apparatus/` | 5 | `beaker` 烧杯、`test_tube` 试管、`alcohol_lamp` 酒精灯、`iron_stand` 铁架台、`thermometer` 温度计（v0.4.0 起烧杯 / 试管 / 酒精灯为空器材底图，不预置液体与火焰，由 `ApparatusNode.ChemLayer` 按容器状态自绘） |
| 通用器材 | `assets/apparatus/` | 1 | `balance` 托盘天平（化学 / 通用） |
| 化学药品色样 | 代码常量（`modules/chemistry/reaction_engine.gd`） | 8 | 药品卡片色块与溶液颜色取自 `ReactionEngine` 数据表，无独立图片文件 |

## 字体

- 不打包字体文件。主题使用系统字体栈（`SystemFont`）：`Microsoft YaHei UI` → `Microsoft YaHei` → `PingFang SC` → `Noto Sans CJK SC` → `WenQuanYi Micro Hei`，随操作系统授权使用。

## 外部素材

| 文件 | 来源 URL | 作者 | 许可 | 用途 |
| --- | --- | --- | --- | --- |
| （暂无，后续补充） | | | | |

## 约定

1. 禁止使用 NOBOOK / NB 实验室等商业软件的素材、截图、商标与 UI 复刻。
2. 外部素材必须为 CC0 / OFL / MIT 等允许教育及商业复用的许可，并在此登记。
3. 许可不明或下载失败时回退自绘 SVG，不留半成品。
