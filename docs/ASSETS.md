# 素材台账 ASSETS

> 记录全部视觉 / 字体素材的来源与许可。外部素材必须写明来源 URL、作者、许可；自绘资源写明生成脚本。

## 自绘资源（项目原创，随仓库以 MIT 方式共享）

生成脚本：`tools/gen_svg_assets.py`（常规 2x 光栅尺寸 SVG；v0.5.0 起宽幅器材如光具座用 `svg_wide` 以 4x 输出 640×128），重新生成后执行 `godot --headless --import`。

| 类别 | 路径 | 数量 | 说明 |
| --- | --- | --- | --- |
| 品牌 | `assets/brand/` | 2 | `logo.svg`（128×128 墨蓝琥珀烧瓶徽标）、`hero.svg`（1040×600 主页横幅插画） |
| 图标 | `assets/icons/` | 49 | 47 个 24 网格线性图标（白描边 2px，含 v0.3.0 `wire.svg` 波浪导线、v0.5.0 `optics.svg` 凸透镜与光线、v0.7.0 `heat.svg` 火焰热学、v0.10.0 `wave.svg` 声音波形、v0.23.0 `circuit.svg` 电路）+ 2 个 `slider_grabber*.svg` 滑块手柄 |
| 物理器材 | `assets/apparatus/` | 8 | `inclined_plane` 斜面、`cart` 小车、`spring_scale` 弹簧测力计、`battery` 电池组、`bulb` 小灯泡、`switch` 开关；v0.3.0 新增 `ammeter` 电流表（蓝色 A 徽标 + 黑 − / 红 + 接线柱）、`voltmeter` 电压表（紫色 V 徽标 + 黑 − / 红 + 接线柱） |
| 光学器材 | `assets/apparatus/` | 8 | v0.5.0 新增：`light_source` 光源（发光箭头物体，底边对齐器材中心）、`convex_lens` 凸透镜（玻璃渐变 + 镜圈 + 支架）、`screen` 光屏（白色屏面 + 底座）、`optical_bench` 光具座（宽幅 160×32 / 640×128 输出，刻度 1 小格 = 1 cm，每 5 cm 琥珀色圆点）；v0.14.0 新增：`concave_lens` 凹透镜（中间薄、边缘厚的双凹玻璃 + 支架，光学中心位于 (80, 80)）、`plane_mirror` 平面镜（竖直银镜 + 镜框 + 底座，镜面位于节点中心 x = 80）；v0.16.0 新增：`protractor` 量角器（左半圆刻度盘，直边为 x = 80、圆心 (80, 80) 即零刻度线，镜像时直边紧贴平面镜）、`laser_pen` 激光笔（银蓝笔身 + 红色笔尖与按钮，枪口约在 (141, 48)） |
| 声学器材 | `assets/apparatus/` | 8 | v0.10.0 新增：`tuning_fork` 音叉（钢制 U 形叉 + 木质底座 + 振动弧线）、`oscilloscope` 示波器（深色荧光屏 + 网格 + 旋钮与指示灯，屏幕区域用于 `wave` 叠加绘制）、`bell_jar` 真空罩（玻璃罩 + 底座 + 内置闹钟）、`air_pump` 抽气机（泵体 + 压力表 + 导气管）；v0.15.0 新增：`echo_wall` 回声墙（山崖：灰褐岩壁 + 山顶草 + 回波弧线）、`sound_meter` 声级计（手持机身 + 深绿荧光屏彩色声级条 + 话筒头）、`noise_source` 噪声源（电铃：木质底座 + 电磁线圈 + 铜色铃碗 + 小锤 + 声波弧线）、`sound_barrier` 隔音板（蓝青色板体 + 波浪吸音棉纹理 + 支架 + 声波弧线） |
| 化学器材（含试剂瓶） | `assets/apparatus/` | 21 | `beaker` 烧杯、`test_tube` 试管、`alcohol_lamp` 酒精灯、`iron_stand` 铁架台、`thermometer` 温度计（v0.4.0 起烧杯 / 试管 / 酒精灯为空器材底图，不预置液体与火焰，由 `ApparatusNode.ChemLayer` 按容器状态自绘）；v0.17.0 新增 `burette` 滴定管（64×160 竖长玻璃刻度管 + 刻度线 + 蓝色液面 + 活塞 + 尖嘴 + 液滴，`svg_portrait` 生成）、`ph_meter` pH 计（电极棒 + 圆形探头 + 带屏主机，屏上绿色「PH」字样 + 三个旋钮 + 指示灯）；v0.22.0 自由沙盘道具新增 `igniter` 点火器（蓝色手柄 + 橙色外焰 / 黄色内焰 + 按钮与滑锁）、`lamp_cap` 灯帽（磨砂玻璃罩 + 顶部圆钮 + 底沿）、`dropper` 胶头滴管（红色胶帽 + 玻璃细管与尖嘴 + 管内蓝色液柱）、`glass_rod` 玻璃棒（斜置圆头玻璃棒 + 高光）；`reagent_bottle` 试剂瓶通用底图（细口瓶 + 瓶身标签横线 + 少量蓝色液体示意，由 `ChemistryModule.bottle_def()` 动态复用为各药品试剂瓶，头顶读数胶囊显示药品名）；**v0.26.0（C1 批次 1）新增 9 张容器与量取器材底图**：`wide_mouth_bottle` 广口瓶（直筒大口 + 瓶塞，盛固体）、`conical_flask` 锥形瓶（梯形瓶身 + 细颈 + 刻度线）、`round_flask` 圆底烧瓶（球形瓶体 + 长颈）、`measuring_cylinder` 量筒（细长量筒 + 底座 + 刻度）、`gas_jar` 集气瓶（直筒玻璃瓶 + 磨砂瓶口）、`water_trough` 水槽（宽口扁平槽）、`evaporating_dish` 蒸发皿（浅弧瓷皿 + 白瓷釉面）、`funnel` 漏斗（锥形斗 + 细管，内绘白色滤纸层）、`wire_gauze` 陶土网（铁丝网 + 中央白色陶土圆片）；所有容器底图均不预置液体，由 `ChemLayer.setup_vessel()` 按 `VESSEL_PRESETS` 几何绘制液面 / 固体 / 气泡 |
| 热学器材 | `assets/apparatus/` | 1 | v0.7.0 新增 `heater` 电加热器（浸入式加热棒：钢制手柄 + 指示灯 + 发热管橙色线圈）；烧杯（水）/ 烧杯（煤油）/ 试管（海波）复用空底图 `beaker` / `test_tube`，温度计 / 酒精灯 / 铁架台复用既有插画，液面 / 固态 / 气泡 / 火焰由 `ThermalSolver` 状态驱动 `ChemLayer` 自绘 |
| 通用器材 | `assets/apparatus/` | 1 | `balance` 托盘天平（化学 / 通用） |
| 化学药品色样 | 对象属性（`modules/chemistry/chem_library.gd` / `chem_ion.gd` / `chem_formula.gd`） | 11 | 药品卡片色块、溶液与沉淀颜色取自试剂 / 离子对象属性（离子颜色与难溶物颜色在 `ChemIon.ION_DEFS`，试剂色在 `ChemLibrary`），无独立图片文件 |
| 光学光路 / 像箭头 | 运行时自绘（`lab/apparatus_node.gd` `ChemLayer` 的 `rays` / `optics_marks`） | — | 三条特殊光线、主光轴、F / F′ 标记、实像 / 虚像箭头、清晰光晕与散焦光斑全部由 `OpticsSolver` 数据驱动绘制，无图片文件 |

> v0.6.0（P5 教学能力）未新增图片 / 字体等素材：实验报告 HTML 的样式与 SVG 折线图由 `core/report_writer.gd` 运行时生成，图标复用既有 `book / sparkles / download` 等自绘图标。
> v0.7.0（热学板块）自绘新增 1 个图标 `assets/icons/heat.svg`（45 个线性图标 + 2 个滑块手柄 = 47）与 1 件器材插画 `assets/apparatus/heater.svg`（共 19 件器材），均由 `tools/gen_svg_assets.py` 生成并 `--import`；热学温度–时间多曲线图由 `LineChart` 与 `ZPReport.chart_svg` 运行时绘制，无新增位图或字体。

## 字体（v0.20.1 起内置开源字体，替代系统字体栈）

- 主字体：`assets/fonts/NotoSansSC-VF.woff`（Noto Sans SC Variable 的 **WOFF1 子集化版本**，v0.34.0 起由 `tools/subset_font.py` 输出 `flavor="woff"`，含 4823 个字符：项目全源码用字 + GB2312 一级 3755 字 + 希腊/上下标/箭头/数学符号区间，仅保留 `ccmp/kern/locl/liga/clig/mark/mkmk` 特性；文件 1,315.1 KiB，导入 fontdata 约 1.35 MB，保留 `wght` 字重轴与 OFL 许可名称记录，不含 OFL 保留字体名 "Source"；完整原字体备份在仓库外）。注：Godot 4.8 支持 WOFF1 不支持 WOFF2。主题用 `FontVariation.variation_opentype` 驱动 400 / 600 / 700，许可文件 `assets/fonts/LICENSE-NotoSansSC-OFL.txt`（SIL OFL 1.1 允许子集修改与再分发）。
- 回退字体：`assets/fonts/DejaVuSans.woff`（WOFF1 子集，约 70.2 KiB / fontdata 73 KB，补化学下标 `₀-₉` 与 `✦ ✕ ⚙` 等符号字形）。许可文件 `assets/fonts/LICENSE-DejaVu.txt`。
- 主题代码：`ui/theme/zp_theme.gd` 的 `_font(weight)` 返回 `FontVariation`（base + DejaVu fallback），不再使用 `SystemFont`。

## 外部素材

| 文件 | 来源 URL | 作者 | 许可 | 用途 |
| --- | --- | --- | --- | --- |
| `assets/fonts/NotoSansSC-VF.woff` | Google / Adobe Noto CJK（SIL OFL 1.1）；本次取自 Windows 系统字体文件 `C:/Windows/Fonts/NotoSansSC-VF.ttf`（与 Noto CJK 开源包同源，官方发布页 https://github.com/notofonts/noto-cjk/tree/main/Sans ） | Adobe / Google（Copyright 2014-2021 Adobe, Reserved Font Name 'Source'） | SIL Open Font License 1.1（见 `LICENSE-NotoSansSC-OFL.txt`） | 全局界面与画布中文主字体（含 Web 导出） |
| `assets/fonts/DejaVuSans.woff` | https://github.com/dejavu-fonts/dejavu-fonts （v2.37.3，npm 镜像 `dejavu-fonts-ttf`） | DejaVu 贡献者（基于 Bitstream Vera 扩展） | Bitstream Vera / DejaVu Fonts License（自由再分发许可，见 `LICENSE-DejaVu.txt`） | 化学下标与特殊符号回退字体（含 Web 导出） |

## 约定

1. 禁止使用 NOBOOK / NB 实验室等商业软件的素材、截图、商标与 UI 复刻。
2. 外部素材必须为 CC0 / OFL / MIT 等允许教育及商业复用的许可，并在此登记。
3. 许可不明或下载失败时回退自绘 SVG，不留半成品。

## 更新备注

- v0.34.0（2026-12-25）：两份内置字体由 `.ttf` 改为 **WOFF1**（`NotoSansSC-VF.woff` / `DejaVuSans.woff`，`tools/subset_font.py` 重新生成），许可不变；主 `Web` 预设将 `assets/brand/hero.svg` 移入独立的 `home.pck`（`PagePackHome`），其余器材与图标 `.ctex` 仍保留在主包供按需挂载的各模块直接使用；未新增 SVG / 位图（器材插画仍 61 件、图标仍 49 个）。
- v0.33.0（2026-12-25）：阶段 D 小修（热学接入外焰空间关系、`is_heatable` 放宽到带 `vessel` 的容器）为纯物理判定、求解器功率系数与叠加层文案改动，复用既有 `alcohol_lamp.svg / beaker.svg / test_tube.svg / thermometer.svg` 与读数胶囊运行时绘制，未新增或修改任何 SVG、位图与字体；器材插画仍为 61 件、图标仍为 47 个线性图标 + 2 个滑块手柄 = 49。
- v0.31.0（2026-12-25）：C1 批次 3 化学辅助小件自绘新增 3 张器材插画 `assets/apparatus/spot_plate.svg`（白瓷 6 孔比色板，6 孔圆心对齐网格 (-42/-15)、(0/-15)、(42/-15)、(-42/17)、(0/17)、(42/17)）、`watch_glass.svg`（浅弧形玻璃表面皿 + 皿沿高光）、`test_tube_rack.svg`（木质试管架 + 4 孔），均由 `tools/gen_svg_assets.py` 生成并 `--import`（器材插画 56 → 59；图标仍为 47 个线性图标 + 2 个滑块手柄 = 49）；点滴板孔穴色滴（`ChemLayer._draw_vessel` 的 `spot_plate` 分支）为运行时矢量自绘，无新增位图或字体。
- v0.27.0（2026-12-25）：化学通用过程自绘新增 1 张器材插画 `assets/apparatus/ph_paper.svg`（黄色试纸条 + 底部六色 pH 比色卡，`tools/gen_svg_assets.py` 生成并 `--import`；器材插画共 56 件；图标仍为 47 个线性图标 + 2 个滑块手柄 = 49）；pH 试纸色块（`swatch`）与蒸发皿菱形晶体堆（`_draw_crystals`）为 `ChemLayer` 运行时矢量自绘，无新增位图或字体。
- v0.26.0（2026-12-25）：化学容器与量取器材（C1 批次 1）自绘新增 9 张器材插画 `assets/apparatus/wide_mouth_bottle.svg`（广口瓶）、`conical_flask.svg`（锥形瓶）、`round_flask.svg`（圆底烧瓶）、`measuring_cylinder.svg`（量筒）、`gas_jar.svg`（集气瓶）、`water_trough.svg`（水槽）、`evaporating_dish.svg`（蒸发皿）、`funnel.svg`（漏斗 + 滤纸）、`wire_gauze.svg`（陶土网），均由 `tools/gen_svg_assets.py` 生成并 `--import`（器材插画共 55 件；图标 47 个线性图标 + 2 个滑块手柄 = 49；细口瓶复用既有 `reagent_bottle.svg`）；液面 / 滤纸层 / 沉淀 / 气泡 / 金属为 `ChemLayer._draw_vessel` 运行时矢量自绘，无新增位图或字体。
- v0.24.0（2026-12-25）：电路常见元件自绘新增 8 件器材插画 `assets/apparatus/resistor.svg`（米色电阻体 + 四色环 + 两引线）、`rheostat.svg`（瓷管电阻丝 + 滑杆滑片 + 下 A/B 上 C/D 四接线柱）、`switch_dpdt.svg`（底座 + 刀闸 + 三接线柱）、`power_supply.svg`（深色面板 + 绿色数码屏 + 橙色旋钮 + 提手）、`led.svg`（红色灯珠 + 平边阴极 + 双发射箭头）、`bell.svg`（电磁线圈 + 金色铃碗 + 小锤 + 木底座）、`motor.svg`（电机筒 + 转子 + 扇叶 + 底座）、`fuse.svg`（玻璃管 + 金属端帽 + 熔丝）（共 46 件器材插画；图标仍为 47 个线性图标 + 2 个滑块手柄 = 49），均由 `tools/gen_svg_assets.py` 以 `svg_wide` 生成并 `--import`；电铃声波、电动机旋转扇叶、LED 光晕与滑片指针为 `ChemLayer` 运行时矢量自绘（overlay `ring / spin / led` 与 `optics_marks`），无新增位图或字体。
- v0.23.0（2026-12-25）：电路独立板块自绘新增 1 个线性图标 `assets/icons/circuit.svg`（电路板 / 导线与灯泡符号，用于主页板块卡片、Hero 次按钮与 wiki；图标 46 → 47 个线性图标 + 2 个滑块手柄 = 49），由 `tools/gen_svg_assets.py` 生成并经 `--import`；电学 5 件器材插画 `battery / bulb / switch / ammeter / voltmeter.svg` 复用既有自绘资产未改动，无新增位图或字体。
- v0.22.0（2026-12-25）：自由沙盘自绘新增 5 件化学插画 `assets/apparatus/igniter.svg`、`assets/apparatus/lamp_cap.svg`、`assets/apparatus/dropper.svg`、`assets/apparatus/glass_rod.svg`、`assets/apparatus/reagent_bottle.svg`（共 38 件器材插画；图标仍为 46 个线性图标 + 2 个滑块手柄 = 48），均由 `tools/gen_svg_assets.py` 生成并经 XML 校验与 `--import`；倾倒箭头、口部虚线、贝塞尔液流为 `LabCanvas` 运行时矢量自绘，无新增位图或字体。
- v0.20.1（2026-12-24）：首次引入外部字体素材（SIL OFL 1.1 的 Noto Sans SC 可变字体 + DejaVu Sans 回退），替代原系统 `SystemFont` 字体栈，使 Web 导出与无雅黑环境中文正常显示，并补齐化学下标与符号字形；许可全文已放入 `assets/fonts/` 并随仓库分发。
- v0.20.0（2026-12-24）：实验台实时运行为纯交互与求解器调度逻辑改动，复用现有 `play / pause / chevron_right` 图标与顶栏按钮样式，未新增或修改任何 SVG、位图与字体；器材插画仍为 33 件。
- v0.19.0（2026-12-24）：P5 深化（报告分页与实验日期 / 上次实验徽标 / 一键继续 / 按板块统计）为纯数据与界面逻辑改动，复用现有 `play / star / clock / chevron_right` 等图标与报告内联 CSS，未新增或修改任何 SVG、位图与字体；器材插画仍为 33 件。
- v0.18.0（2026-12-24）：化学引擎对象化与 2 个新实验纯粹为数据 / 规则与界面逻辑改动（稀硫酸 / 锌粒 / 碳酸钠溶液色样由对象属性给出，H₂ 气泡与读数胶囊沿用 `ChemLayer` 气泡 / `_draw_pill` 运行时绘制），未新增或修改任何 SVG、位图与字体；器材插画仍为 33 件。
- v0.17.0（2026-12-24）：化学 · 酸碱中和滴定自绘新增 2 件器材插画 `assets/apparatus/burette.svg`（64×160 竖长玻璃刻度管，`svg_portrait` 生成）、`assets/apparatus/ph_meter.svg`（电极棒 + 带屏主机），共 33 件器材（图标仍为 46 个线性图标 + 2 个滑块手柄 = 48），均由 `tools/gen_svg_assets.py` 生成并 `--import`；液面 / 酚酞变红与褪色、滴定管读数、pH 计读数与 pH–滴加体积曲线均为 `ChemistrySolver` 数据驱动的 `ChemLayer` 自绘与 `LineChart` 运行时绘制，无新增位图或字体。
- v0.16.0（2026-12-24）：光学三期自绘新增 2 件器材插画 `assets/apparatus/protractor.svg`、`assets/apparatus/laser_pen.svg`（共 31 件器材；图标仍为 46 个线性图标 + 2 个滑块手柄 = 48），均由 `tools/gen_svg_assets.py` 生成并 `--import`；反射光线、法线虚线、角弧与 `i / r` 文字标签为 `OpticsSolver` 数据驱动的运行时矢量自绘（`ChemLayer` 的 `rays` / `optics_marks`，新增 `arc` / `text` 图元），无新增位图或字体。
- v0.8.0（2026-12-24）：报告 2.0 未引入新的外部素材或字体，全部沿用自绘 SVG 与系统字体栈。
- v0.9.0（2026-12-24）：教材同步目录视图复用现有模块图标（atom / flask / optics / heat）与自绘图标（clock / chevron_right），未新增素材。
- v0.10.0（2026-12-24）：声学板块自绘新增 1 个图标 `assets/icons/wave.svg`（46 个线性图标 + 2 个滑块手柄 = 48）与 4 件器材插画 `tuning_fork / oscilloscope / bell_jar / air_pump.svg`（共 23 件器材），均由 `tools/gen_svg_assets.py` 生成并 `--import`；示波器波形由 `ChemLayer._draw_wave` 运行时矢量自绘，无新增位图或字体。
- v0.11.0（2026-12-24）：学习进度记忆为纯逻辑与界面改动（复用现有 `star / clock / trash` 图标），未新增素材或字体。
- v0.12.0（2026-12-24）：继续上次实验与进度筛选复用现有 `play / atom / library / chevron_right` 图标，未新增素材、位图或字体。
- v0.13.0（2026-12-24）：热学二期（试管（冰）与水浴热传递）复用现有 `assets/apparatus/test_tube.svg`、`beaker.svg`、`thermometer.svg`、`alcohol_lamp.svg`、`iron_stand.svg` 与 `heat.svg` 图标，未新增素材、位图或字体；冰堆 / 冰水液面与温度–时间双曲线均为运行时矢量自绘。
- v0.15.0（2026-12-24）：声学二期自绘新增 4 件器材插画 `assets/apparatus/echo_wall.svg`、`assets/apparatus/sound_meter.svg`、`assets/apparatus/noise_source.svg`、`assets/apparatus/sound_barrier.svg`（共 29 件器材；图标仍为 46 个线性图标 + 2 个滑块手柄 = 48），均由 `tools/gen_svg_assets.py` 生成并 `--import`；回声读数、声级计条形读数、噪声等级与隔音提示均为 `AcousticsSolver` overlay 文本（既有读数胶囊），无新增位图、字体或运行时矢量图元。
- v0.14.0（2026-12-24）：光学二期自绘新增 2 件器材插画 `assets/apparatus/concave_lens.svg`、`assets/apparatus/plane_mirror.svg`（共 25 件器材；图标仍为 46 个线性图标 + 2 个滑块手柄 = 48），均由 `tools/gen_svg_assets.py` 生成并 `--import`；凹透镜发散光线、平面镜入射 / 反射光线、反向延长虚线与虚像箭头均为 `OpticsSolver` 数据驱动的运行时矢量自绘（`ChemLayer` 的 `rays` / `optics_marks`），无新增位图或字体。
- v0.28.0（2026-12-25）：C2 化学药品大扩充（11 → 35 种药品、新增离子与多区间指示剂）全部复用既有试剂瓶 / 通用容器绘制与色样，无新增 SVG、位图或字体素材。
- v0.29.0（2026-12-25）：C3 批次 1 化学新实验（金属活动性顺序 / 复分解沉淀颜色 / Na₂CO₃ 与 NaHCO₃ 对比 / 指示剂家族）为纯数据与求解器展示改动，复用既有 `test_tube / beaker / ph_paper` 插画与 `ChemLayer` 运行时绘制（液面、气泡、沉淀、晶体堆、试纸色块），未新增或修改任何 SVG、位图与字体；器材插画仍为 56 件、图标 47 + 2 手柄 = 49。
- v0.30.0（2026-12-25）：C3 批次 2 化学新实验（粗盐提纯 / 溶液配制 / 中和反应综合 / 化学自由沙盘）为实验数据、求解器与布局调整，复用既有 `beaker / test_tube / funnel / evaporating_dish / alcohol_lamp / balance / measuring_cylinder / burette / ph_meter / ph_paper / reagent_bottle / glass_rod / gas_jar` 插画与 `ChemLayer` 运行时绘制（液面、滤纸、晶体堆、气泡、沉淀、试纸色块），未新增或修改任何 SVG、位图与字体；器材插画仍为 56 件、图标 47 + 2 手柄 = 49。
- v0.32.0（2026-12-25）：药匙 / 镊子自绘新增 2 张器材插画 `assets/apparatus/scoop.svg`（白色瓷勺 + 勺中白色药粉堆，`tools/gen_svg_assets.py` 生成）、`assets/apparatus/tweezers.svg`（不锈钢尖头镊 + 顶部握柄 + 防滑纹），器材插画 59 → 61（图标仍为 47 个线性图标 + 2 个滑块手柄 = 49），全部为项目自绘（`tools/gen_svg_assets.py`），运行生成后 `--import`；道具液中固体 / 已取用等状态显示沿用属性面板与 `ChemLayer` 运行时矢量绘制，无新增位图或字体。
