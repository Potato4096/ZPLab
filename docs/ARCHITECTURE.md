# 扎啤实验室 ZPLab · 架构设计

> 版本：v0.33.1（基础框架 + 物理力学 / 电路 / 光学 / 热学 / 声学 / 化学六板块；阶段 C1 批次 3 化学辅助小件（点滴板 6 孔通用显色 / 表面皿 / 试管架）+ 阶段 D 药匙 / 镊子实体道具，化学 28 件器材（含 7 件道具）；电路独立为 `circuits` 第 6 板块 + 阶段 A 自由沙盘 + 电路 14 件器材与 9 个探究实验 + 阶段 C1 化学 23 件器材含通用 vessel 容器几何、过滤 / 蒸发结晶 / 气体收集 / pH 试纸 + 阶段 C2 化学 35 种药品、沉淀颜色对象化、弱酸弱碱电离、氧化性酸与通用复分解 + 阶段 C3 化学新实验批次 1（金属活动性顺序、复分解沉淀颜色、Na₂CO₃/NaHCO₃ 对比、指示剂家族，共 10 个实验 + 阶段 C3 批次 2 粗盐提纯 / 溶液配制 / 中和反应综合 / 化学自由沙盘，化学共 14 个实验，v0.31.0 点滴板 / 表面皿 / 试管架共 26 件器材）；多 PCK 按需加载 + PWA；v0.33.0 阶段 D 小修：`SandboxRules.is_heatable` 放宽到带 `vessel` 的热学容器、热学酒精灯外焰对准功率 ×1.2 与叠加层「外焰加热中」、`smoke_thermal` 96 项、截图 65 场景；v0.33.1 修正氧化性酸提示语「稀稀 / 浓浓」重复文案、`smoke_chem` 552 项）  
> 引擎：Godot 4.8 · GL Compatibility · 2D 写实插画风工作台

## 1. 产品定位

对标 NOBOOK（NB 实验室）的虚拟仿真教学实验室，面向中学物理、化学教学。
核心体验：**教材同步的实验目录 → 实验台 → 拖拽真实器材 → 调参数 / 搭装置 → 运行模拟 → 观察现象 → 自动记录数据**。

与普通「单实验小工具」不同，ZPLab 是一个平台：

- **所有板块共用**：启动主页、实验库（卡片视图 + 教材目录视图）、工作台场景、器材库面板、属性面板、步骤引导、数据记录、画布交互（缩放 / 平移 / 拖放 / 撤销重做）、存档读写、主题与设置。
- **学科板块（模块）只需贡献**：器材定义 + 器材视觉 + 预设实验 + 模拟内核（Solver）+ 可选的专属属性控件。

## 2. 总体架构

```
┌────────────────────────── 应用层 app/ ──────────────────────────┐
│  main.tscn / main.gd   路由到页面，挂载全局 Toast 与 Modal 层     │
│  Autoload: EventBus（事件总线） AppState（状态/设置/模块注册表）   │
│            Router（页面路由）   Modal（全局模态框）                │
├────────────────────────── 通用 UI 层 ui/ ───────────────────────┤
│  ZpTheme（主题） UiKit（样式工厂） components/（卡片、Hero…）      │
│  pages/  home（主页） library（实验库） lab（工作台壳层）          │
├────────────────────────── 实验台通用层 lab/ ────────────────────┤
│  LabCanvas：世界坐标 / 网格 / 缩放平移 / 选择 / 拖拽 / 吸附 / 拖放 │
│  ApparatusNode：器材节点（插画、选中框、属性、标签）               │
│  ZPHistory：命令式撤销 / 重做栈                                   │
├────────────────────────── 学科模块 modules/ ────────────────────┤
│  physics/   PhysicsModule   ── 力学器材（斜面 / 小车 / 弹簧测力计）、实验与求解器 │
│  circuits/  CircuitsModule  ── 电学器材（电池 / 灯泡 / 开关 / 电表）、实验与 MNA │
│  chemistry/ ChemistryModule ── 药品库、反应规则引擎与现象求解器     │
│  optics/    OpticsModule    ── 光源 / 凸透镜 / 光屏 / 光具座与成像 │
│  thermal/   ThermalModule   ── 水 / 煤油 / 海波 / 冰、水浴热传递、酒精灯与电加热器   │
│  acoustics/ AcousticsModule ── 音叉、示波器、真空罩与抽气机   │
├────────────────────────── 资源 assets/ ─────────────────────────┤
│  brand/（Logo、Hero）  icons/（线性图标）  apparatus/（器材插画）   │
└─────────────────────────────────────────────────────────────────┘
```

**关键依赖方向**：`app → ui → lab → core ← modules`。
`lab/` 与 `ui/` 不直接 import 任何具体学科；模块通过 `LabModule` 抽象注册到 `AppState`，
由页面从 `AppState` 查询，因此新增板块无需修改通用代码。

### 为什么选 2D 工作台

- 物理（斜面、小车、电路、光具座）与化学（试管、烧杯、反应现象）的教学实验在侧视 /
  剖视的 2D 平面内即可完整表达，且插画风更贴近教材、跨平台性能好。
- 模拟内核与渲染解耦：画布坐标系即世界坐标（单位：像素，可约定 1 px = 1 mm 级尺度），
  后续物理引擎、反应引擎都在数据层运行，画布只负责呈现。
- 未来需要 3D 板块时，可新增 `lab3d/` 并在模块上声明自己使用的舞台类型，共用同一套
  壳层（器材库、属性、步骤、记录）不变。

## 3. 目录结构

```
ZPLab/
├─ project.godot
├─ README.md
├─ docs/
│  └─ ARCHITECTURE.md            # 本文档
├─ app/
│  ├─ main.tscn / main.gd        # 入口：应用主题、路由、全局浮层
│  └─ core/
│     ├─ event_bus.gd            # Autoload EventBus：全局信号（Toast、设置变化…）
│     ├─ app_state.gd            # Autoload AppState：设置持久化、模块注册表
│     ├─ router.gd               # Autoload Router：页面路由 navigate(route, params)
│     ├─ modal.gd                # Autoload Modal：全局模态对话框服务
│     └─ lab_module.gd           # class_name LabModule：学科模块接口
├─ core/
│  └─ history.gd                 # class_name ZPHistory：撤销/重做
├─ ui/
│  ├─ theme/
│  │  ├─ palette.gd              # class_name ZPPalette：色板常量
│  │  └─ zp_theme.gd             # class_name ZpTheme：构建 Theme 与类型变体
│  ├─ ui_kit.gd                  # class_name UiKit：控件/样式/图标工厂
│  ├─ components/
│  │  ├─ hero_banner.gd          # 主页渐变横幅（自绘圆角渐变与装饰）
│  │  ├─ apparatus_card.gd       # 器材库卡片（点击添加 / 拖拽到画布）
│  │  └─ experiment_card.gd      # 实验卡片
│  └─ pages/
│     ├─ home_page.gd            # 主页
│     ├─ library_page.gd         # 实验库
│     └─ lab_page.gd             # 实验工作台（壳层）
├─ lab/
│  ├─ lab_canvas.gd              # class_name LabCanvas：实验台画布（含导线层）
│  ├─ apparatus_node.gd          # class_name ApparatusNode：器材实例（插画、接线柱、发光）
│  └─ terminal_layer.gd          # 接线柱与开关状态徽标的顶层绘制
├─ modules/
│  ├─ physics/physics_module.gd  # 物理板块（力学器材、实验、求解器工厂）
│  ├─ physics/mechanics_solver.gd# 力学求解器
│  ├─ circuits/circuits_module.gd# 电路板块（电学器材、实验、求解器工厂）
│  ├─ circuits/circuit_solver.gd # 电路求解器（MNA；v0.23.0 由 physics 迁入）
│  └─ chemistry/chemistry_module.gd
├─ assets/
│  ├─ brand/                     # logo.svg、hero.svg
│  ├─ icons/                     # 线性 UI 图标（白色描边，运行时着色）
│  └─ apparatus/                 # 器材矢量插画
├─ tools/
│  ├─ qa_shot.gd                 # 开发用：启动后自动截图各页面做视觉回归
│  └─ smoke_*.gd/.tscn           # 开发用：核心 / 界面 / 力学 / 电学自检
└─ .workbuddy/                   # 本地工作记忆（已 gitignore）
```

## 4. 核心模块接口

### 4.1 LabModule（学科板块）

```gdscript
class_name LabModule extends RefCounted
var id: String                  # "physics" / "chemistry" / "optics" / "thermal"
var name: String                # "物理实验室"
var short_name: String          # "物理"
var tagline: String             # 一句话卖点
var description: String
var icon: String                # res://assets/icons/atom.svg
var accent: Color               # 板块主题色
var status: String              # "available" | "coming_soon"
var categories: Array[String]   # 器材分类，如 ["力学", "电学"] / ["热学器材", "加热器材", "测量仪器"]
var apparatus: Array[Dictionary]
var experiments: Array[Dictionary]
# 可选扩展（v0.4.0 / v0.5.0 / v0.6.0 / v0.7.0）：reagents（药品库）、describe_content() / mix_content()、
#   supports_preview()、step_checks(experiment, ctx) -> Array、demo_plan(experiment) -> Array
```

**教学能力钩子（v0.6.0）**

- `step_checks(experiment: Dictionary, ctx: Dictionary) -> Array`：返回与 `experiment.steps` 对齐的 `[{done: bool, hint: String}]`；`hint` 为未达成时的操作提示（达成时留空）。`LabPage` 提供的通用 `ctx`：`nodes / running / started / readings / series / wires / left_mode / solver`。默认返回空数组（全部手动勾选）；物理、化学、光学、热学模块分别实现自己的判定条件（通用层不出现任何学科公式或名词）。
- `demo_plan(experiment: Dictionary) -> Array`：返回声明式动作脚本，`LabPage` 按计时器依次执行。动作类型：`toast(text)`、`left_mode(mode)`、`select(def[, index])`、`set_prop(def, key, value[, index])`、`move(def, pos[, index])`、`mix(def, reagent[, index])`、`run`、`pause`、`tab(tab)`、`wait(seconds)`。演示开始前会重置到初始布局（可撤销），撤销 / 重做 / 重置 / 打开存档 / 切换实验都会自动停止演示。
- 报告导出通用侧：`core/report_writer.gd`（`ZPReport.build_html(data)` / `build_markdown(data)` / `chart_svg(series)` / `score_of(steps)` / `grade_for(percent)` / `export_report(data, dir, base_name)`）只吃 `LabPage._collect_report_data()` 组装的通用数据（标题、板块、学生抬头 `student`、步骤、器材参数、记录、`series()`），不依赖任何模块类型；v0.8.0 起 HTML 含实验信息栏、评分等级与进度条、评语及 `@media print` 打印样式。

**器材定义（apparatus）**

| 字段 | 说明 |
| --- | --- |
| `id` | 唯一标识，如 `inclined_plane` |
| `name` / `category` / `icon` | 名称、分类、插画路径 |
| `size` | 在画布上的显示尺寸（世界坐标） |
| `desc` | 说明文字 |
| `props` | 参数定义数组，每项 `{key, label, type, value, min, max, step, unit}`，`type` 目前支持 `float`、`bool`，后续可扩展 `select`、`vector2` |
| `terminals` | 可选，接线柱数组 `[{id, label, pos: Vector2（器材局部坐标）, color}]`；有接线柱的器材可在电学实验中被导线连接（v0.3.0） |

**实验预设（experiments）**

| 字段 | 说明 |
| --- | --- |
| `id` / `title` / `chapter` | 标识、标题、教材章节 |
| `difficulty` / `minutes` / `tags` | 难度、预计时长、标签 |
| `summary` / `steps` | 实验简介、步骤引导文本数组 |
| `layout` | 初始器材布局 `[{def, pos: Vector2, props: {}}]` |
| `wires` | 可选，初始导线 `[{from: 器材下标, from_terminal, to: 器材下标, to_terminal}]`（下标对应 `layout`，v0.3.0） |

模块在 `_init()` 中组装上述数据；页面通过 `AppState.get_module(id)` 读取。
模拟内核通过 `LabModule.create_solver(experiment, apparatus_nodes)` 返回 `LabSolver` 子类（`core/simulation/solver.gd`）。
`LabPage` 运行态在 `_process` 调用 `solver.step(delta)`，单步调用 `step_once(0.05)`，数据记录面板读取 `solver.readings()` 与 `solver.series()`，
画布每帧把 `solver.overlay_for(node)` 写入 `ApparatusNode.solver_overlay` 自绘受力矢量、读数与发光。求解器若实现 `set_wires(wires)`，
`LabPage` 会在 `setup()` 前传入画布实时导线表（电学求解器用它建立电路拓扑）。通用层不出现学科公式，详见 D-011 ~ D-016。

### 4.2 实验台通用层

- **LabCanvas**（继承 `Control`）：自绘圆角画布与网格；`world: Node2D` 承载所有器材，
  缩放 / 平移通过修改 `world.scale / position` 实现；负责命中检测、选择、拖拽吸附、
  接收左侧器材卡片的拖放，并发出 `apparatus_dropped`、`selection_changed`、`moved`
  等信号，由 `LabPage` 转化为撤销命令。
- **ApparatusNode**（继承 `Node2D`）：持有器材定义与实际参数值；绘制插画、选中描边与
  四角手柄、名称标签；`hit_test()` 提供命中测试。
- **ZPHistory**：`record(label, redo_fn, undo_fn)` 入栈即执行，`undo()` / `redo()` 回放；
  上限 100 步；任何回放完成后通过回调刷新属性面板与选中状态。
- **LabPage**：顶栏（返回、模块徽章、实验名、撤销重做、重置、保存、打开、运行、设置）、
  左侧器材库、中间画布、右侧「属性 / 步骤 / 记录」面板、底部状态栏。所有状态变化只通过
  这里驱动，方便后续接入模拟内核。
- **实现备忘（v0.1.0）**：撤销时节点只 `detach_node`、重做时 `attach_node` 复用同一
  `ApparatusNode` 实例，保证历史命令持有的节点引用始终有效；重置 / 打开存档会清空历史并以
  「快照 ↔ 目标布局」为单步可撤销命令入栈。`Modal` 与 Toast 层位于 CanvasLayer，需显式注入 Theme。
  端到端冒烟见 `tools/smoke_core.tscn`、`tools/smoke_ui.tscn`、`tools/smoke_sim.tscn`、`tools/smoke_circuit.tscn`、`tools/smoke_chem.tscn`、`tools/smoke_optics.tscn`、`tools/smoke_teach.tscn`、`tools/smoke_thermal.tscn`、`tools/smoke_acoustics.tscn`（共 9 个）；开发期截图共 65 个场景（`-- --zp-shot=<name>`），完整清单见本文附录「开发期截图」。
- **模拟内核接入（v0.2.0）**：`LabPage` 持有 `solver`，运行/暂停/单步按钮驱动；记录页有数据时显示 `LineChart` 折线图与最近 30 条表格，并可导出 CSV 到 `user://exports/`（UTF-8 BOM）。改参数、撤销重做、器材数量变化、重置、打开存档都会 `_stop_sim()` 释放求解器并清除叠加层（D-013）。
- **电学与端子连线（v0.3.0）**：`LabCanvas` 新增 `wire` 工具与导线层（`wires: [{from_node, from_terminal, to_node, to_terminal}]`，实时读取端点位置绘制、随节点移动自动跟随）；点击一个接线柱再点击另一个发出 `wire_requested`，右键导线发出 `wire_remove_requested`，由 `LabPage` 转为 `ZPHistory` 命令（撤销删除导线时用 `insert_wire` 放回同一字典对象）；未完成连线时 `Esc` 取消。`ApparatusNode` 持有 `terminals`（`terminal_world / hit_terminal / set_terminal_highlight`），子节点 `terminal_layer.gd` 在插画之上绘制接线柱、高亮环与开关「闭合 / 断开」徽标；发光强度来自 overlay 的 `glow` 字段（`set_glow` 绘制径向光晕并提亮插画）。`CircuitSolver` 用改进节点电压法求解，导线/闭合开关/电流表取 0.0001 Ω、电压表取 1 MΩ，`status_text` 为 通路/断路/短路，各器材在 overlay 中输出 readout / warning / glow（D-014 ~ D-016）。
- **化学离子与药品大扩充（v0.28.0，C2）**：`ChemIon.ION_DEFS` 新增阳离子 `ba / mg / al / fe3 / ag / nh4`（`nh4.ammonium`、`fe3.displaceable=false`、`fe.higher_ion="fe3"`、历史 `fe` 保留 + `fe2` 别名）与阴离子 `br / i / hco3 / so3 / ch3coo / mno4`，沉淀表补 AgCl / AgBr / AgI / Ag₂CO₃（白 / 淡黄 / 黄颜色对象）、BaSO₄ / BaCO₃ / BaSO₃、Mg(OH)₂ / MgCO₃、Al(OH)₃、Fe(OH)₃（红褐）；活动性 K > Na > Ca > Ba > Mg > Al > Zn > Fe > H > Cu > Ag。`ChemAcid` 新增 `oxidizing`（`dilute / conc`）与 `pka / weak`，`ChemBase` 新增 `pkb / weak`（pH = 0.5·(pKa − lg c) / 14 − 0.5·(pKb − lg c)）；`ChemIndicator` 新增 `ranges / has_ranges() / look_ph(ph)`（石蕊、甲基橙多区间色带，按溶液 pH 优先显色）。`ChemRules` 新增 `oxidizing_acid_and_metal`（浓酸 NO₂、稀酸 NO、Fe → Fe³⁺）、`bicarbonate_and_acid`、`sulfite_and_acid`、`ammonium_and_base`（NH₃）、`double_displacement`（通用复分解：酸 / 碱 / 盐交换离子，按阳离子沉淀表判定，双沉淀同时 ↓）与 `solution_color`；`react_core` 扩为 0–8 级优先级并保留旧状态 id 路径；`GAS_PROPS` 补 NO₂ / NO / NH₃ / SO₂。`ChemFormula` 新增 `root_formula / eq_volatile_oxide_acid / eq_sulfite_acid / eq_bicarbonate_acid / eq_ammonium_base / eq_metathesis / eq_metal_oxidizing` 并对单个醋酸根输出 CH₃COONa。`ChemLibrary` 药品 11 → 35 种；`ReactionEngine.state_ph` 拆出 `_ph_from_core` 供指示剂显色与 pH 估算共用。`smoke_chem._test_ions_c2()` 46 项，总 404 项。
- **化学新实验批次 2（v0.30.0，C3 批次 2）**：`ChemistryModule.experiments` 10 → 14（全站 42），各 5 步 `step_checks` + `demo_plan`，判定全部由通用规则、通用过程与器材读数实时推导：`pure_salt_purification`「粗盐提纯：溶解 · 过滤 · 蒸发结晶」（烧杯 `(-272,112)` 粗盐 `mix:caco3+nacl`、`(-144,112)` 蒸馏水、漏斗 `(16,-24)` + 承接烧杯 `(16,168)`、蒸发皿 `(216,88)` 对准酒精灯 `(216,192)`；判定 三组分共存 + `stirred` → 漏斗只剩不溶固体 / `filtered` → 蒸发皿含 `nacl` → `crystals` → 读数 ≥ 4 含「蒸发水」）、`prepare_solution`「配制一定溶质质量分数的氯化钠溶液」（天平 `(-232,40)`、量筒 `(-120,72)`、烧杯 `(24,168)`；判定 `load 5.0±0.051` → `reading 45.0±0.051` 且有水 → 烧杯 `nacl+water` 溶液 + `stirred` → 读数 ≥ 4 → `w = load/(load+reading)×100%` 为 10.0±0.5 且读数 ≥ 4）、`neutralization_ph`「中和反应综合探究：酚酞 · pH 计 · pH 试纸」（烧杯 `(0,70)` `naoh`、滴定管 `(-115,-75)`、pH 计 `(135,70)`、试纸 `(256,128)`；判定 酚酞 + NaOH → `saw_fade` → `saw_neutral` → `saw_acidic` → 试纸 `ph ≥ 0`）、`free_sandbox`「化学自由沙盘：自主探究」（10 瓶试剂行 `y=-240 / -80`，烧杯 `(-128,184)` / 试管 `(24,184)` / 集气瓶 `(168,184)` / 试纸 `(296,48)` / 酒精灯 `(296,184)`；开放判定 `_saw_mixed` → `_saw_effect` → `_any_tool_action` → 集气任一 `≥ 20%` → 读数 ≥ 6）。通用改动：`ReactionEngine._mix_info` 对含蒸馏水且其余组分全可溶的状态命名为「<溶质>溶液」（`kind="solution"`）；`ChemistrySolver.effective_ph(node)`（滴定模式返回实时 `_tit_ph`）；`ChemistrySolver.inherit_history(prev)` + `LabPage._create_solver()` 重建时继承 `_seen_states / _filtered_done / _evap_done / _saw_*`（重置与切换实验不继承）；`use_tool("glass_rod")` 返回 `[{node:"tool", key:"stirred", value:true}]`；`LabPage._use_tool_at` 向模块传 `{"canvas", "solver"}`；`ph_paper` 优先按 `effective_ph` 显色读数。`smoke_chem` 451 → 513 项 `CHEM ok`（`_test_c3_batch2` / `_push_sandbox_pour` / `_test_c3_page` 扩充）；`qa_shot` 新增 `lab_chem_c3_salt / lab_chem_c3_prepare / lab_chem_c3_neutral / lab_chem_c3_sandbox`（共 58 张）。

- **化学新实验批次 1（v0.29.0，C3 批次 1）**：`ChemistryModule.experiments` 6 → 10 个（全站 38），全部 4–5 步 `step_checks` + `demo_plan`，规则零改动：`metal_activity_order`「探究金属活动性顺序」（4 试管 `(-195/-65/65/195, 10)`；判定 `hcl_mg` → `hcl_zn` 且 `fe_hcl` → `mix:cu+hcl` → 记录含「生成 H₂ 体积」且读数 ≥ 4 → 手动归纳）、`precipitate_colors`「复分解反应与沉淀颜色探究」（4 烧杯 `(-225/-75/75/225, 40)`；判定 `agno3_nacl` / `agno3_na2co3` / `fecl3_naoh` 且 `naoh_cuso4` → 读数 ≥ 4）、`na2co3_nahco3_compare`「碳酸钠与碳酸氢钠的性质对比」（2 烧杯 `(-140/120, 40)`；判定 `hcl_na2co3_1` → `hcl_na2co3` → `hcl_nahco3` → 记录含「生成 CO₂ 体积」且读数 ≥ 4）、`indicator_family`「酸碱指示剂家族：石蕊 · 酚酞 · 甲基橙 · pH 试纸」（6 试管 `(-250…250, 25)`：3 支稀盐酸 + 3 支 NaOH 分别加石蕊 / 甲基橙 / 酚酞，判定 `hcl_litmus` 且 `naoh_litmus`、`hcl_methylorange` 且 `methylorange_naoh`、`naoh_phen` 且 `hcl_phen`、pH 试纸蘸取后 `ph ≥ 0`；`ph_paper` 不预置在 layout，由演示 `use_tool` 的 `auto_add` 补放）。`ChemistrySolver` 新增 `_pill_stagger(n)`（`overlay_for()` 在 `readout` 且未带 `pill_dy` 时自动赋 `pill_dy`：同排 `|Δy| ≤ 70` 且含内容物的容器按 x 排序，左右 135 px 内有相邻者时左侧第一个 0、其后交替 −32 px；纯展示层）；`LabPage._run_next_demo_action` 的 `use_tool` 支持 `auto_add: true, add_pos`（台面缺该道具时先 `_add_apparatus` 并取当前选中节点）。`smoke_chem` 新增 `_c3_rig / _test_c3_batch1 / _c3_run_demo / _test_c3_page`（内部超时 150 → 400 s），总计 451 项 `CHEM ok`；`qa_shot` 新增 `lab_chem_c3_metal / lab_chem_c3_precip / lab_chem_c3_indicator`（共 54 张）。
- **化学通用过程（v0.27.0，C1 批次 2）**：试剂对象新增物性参数 `ph / solubility / solid_name`（`ChemReagent`），`ReactionEngine` 通用推导 `state_ph / ph_kind`、`filter_split`（`kind == solid` 且 `not is_soluble()` 截留，`ChemMetal.is_soluble() = false`）、`evap_info`（`crystal_onset = clamp((1 − s/(s+10)) × 100, 8, 88)`、`dry_state`）、`gas_state / state_parts / compose_state / has_liquid` 与 `GAS_PREFIX = "gas:"` 气体状态；`ChemRules.GAS_PROPS / gas_props / collect_method` 按密度与水溶性判定向上排空气 / 向下排空气 / 排水法。`ChemistrySolver` 新增 `_evaporate_step`（`EVAP_RATE 26 %/s`，未对准 ×0.55，`evaporated` 写回属性）、`_filter_step`（`FILTER_DRAIN_DELAY 0.45 s`，`_find_receiver` 下方 ≤130 px 承接）、`_collect_gas_step`（`GAS_RANGE 210 px`、`GAS_TROUGH_RANGE 170 px`、`GAS_FILL_GAIN 8.5 %/s`，`gas_fill` 封顶 100）、`_evap_overlay / _gas_jar_overlay / _ph_color / process_summary`；`overlay_for` 支持试纸读数 + `swatch`、漏斗过滤状态、蒸发皿、集气瓶。`ChemistryModule` 新增 `ph_paper` 道具（`use_tool` 蘸取溶液写回 `ph / dipped`）、`filter_after_pour / _filter_receiver / _process_info`；`LabPage._apply_pour_state` 扩展三元状态（承接容器 / 漏斗 / 来源）与 `pour / use_tool` 演示动作；`ChemLayer` 新增 `swatch` 与 `_draw_crystals`；`smoke_chem._test_processes()` 85 项，总 358 项；截图 `lab_chem_process / lab_chem_gas`。
- **化学容器与量取器材（v0.26.0，C1 批次 1）**：通用层 `ApparatusNode.ChemLayer` 新增 `VESSEL_PRESETS`（`beaker / test_tube / wide_mouth_bottle / narrow_mouth_bottle / conical_flask / round_flask / measuring_cylinder / gas_jar / water_trough / evaporating_dish / funnel`，字段 `shape`（`rect / conical / bowl / funnel`）与 `l/cx/cy/rx/ry/top_w/stem_w/rad/fill`）与 `setup_vessel(v, filter_layer)`（接受预设键或字典，`filter_layer` 置 `filter: true`）；`_draw_vessel` 统一绘制液面（`_liquid_polygon` 按形状生成多边形，锥形 / 球形 / 漏斗随液面高度变宽）、固体堆、金属、沉淀、气泡与滤纸层（`_draw_filter_paper`），既有 `beaker / test_tube` 几何与外观保持兼容。器材定义写 `"vessel"` 即可获得轮廓，`"heatable": false` 禁直接加热、`"can_pour": false` 仅作接收端（漏斗），均由 `SandboxRules` 读取，不写死器材 id；量筒 `reading` 属性由 `ChemistrySolver.overlay_for()` 输出「量筒读数 x mL / 药品名 · x mL」。`ChemistryModule` 新增 10 件器材（广口瓶 / 细口瓶 / 锥形瓶 / 圆底烧瓶 / 量筒 / 集气瓶 / 水槽 / 蒸发皿 / 漏斗 / 陶土网），化学 22 件器材；`smoke_chem._test_glassware()` 40 项，总 273 项；截图 `lab_chem_glassware`。
- **电路新实验与试验快照（v0.25.0，B3）**：`CircuitsModule` 新增 6 个探究实验（`current_voltage` / `current_resistance` / `measure_bulb_power` / `series_voltage` / `circuit_faults` / `diode_one_way`），`chapter_order()` 扩为 5 章（入门 / 电流与电路 / 电压与电阻 / 欧姆定律 / 电功率）。`CircuitSolver` 新增 `trials`（每次 `_solve()` 记录一份快照：状态、电源电动势 / 路端电压 / 电流、定值电阻 `{r,u,i}`、滑动变阻器 `{r,slider}`、小灯泡 `{u,i,p,ratio,rated_v,rated_p}`、电压表 / 电流表读数、LED `{on,i}`、单刀双掷 `throw2`、保险丝 `{blown,i}`；跨 `refresh_live()` 保留、上限 200 份、仅 `reset()` 清空）与 `history`（`short / blown / blown_by_short / conduct / open / reverse / over_range`），对外用 `snapshot_trials()` / `snapshot_history()` 以鸭子类型供模块 `step_checks()` 读取（避免跨模块类型依赖）；同时修正 LED 导通态判定为「支路电流须明显为负（正向）否则关断」，浮空 / 被单刀双掷断开时不再误显示导通。6 个实验均配 4–5 步 `step_checks()` 与 `demo_plan()`（用既有 `set_prop / run / pause / tab` 动作完成多组调参），`smoke_circuit` 新增 rig 级与页面级两套断言共 86 项（总计 204 项 `CIR ok`）。
- **电路常见元件（v0.24.0，B2）**：`CircuitSolver` 重构为通用 MNA——元件分「电阻型列表」（`[节点a, 节点b, 电导G, kind, 节点]`）与「支路列表」（`[节点n, 节点p, 内阻, 电源E, kind, 节点]`，电池 / LED 导通共用）；新增多端元件辅助节点（滑动变阻器为每个器件分配滑片内部节点 W，A—W = max(R·s, 0.01)、B—W = max(R·(1−s), 0.01)、C/D—W ≈ 导线，`_rheostat_effective()` 按实际接线柱组合给出接入电阻）；新增 LED 分段线性迭代（导通 = Vf 正向支路串 30 Ω、截止 = 1 nS；最多 12 轮翻转至稳定，`_led_state` 缓存）；新增保险丝时域熔断（`_step(dt)` 累积 `dt·I/I额` 达 0.30 熔断，`FUSE_R = 0.02`，发出 `fault_changed`）；电铃 / 电动机按电阻负载 + 电流阈值输出 `ring / spin` 叠加层；灯泡超 1.8 倍额定追加烧毁提示。`ChemLayer` 新增 `_draw_ring / _draw_spin / _draw_led`；`ApparatusNode._refresh_state_badge()` 识别 `closed / throw2 / blown`；`LabCanvas` 支持任意工具右键删线（修复不可达分支）与连线工具悬停接线柱高亮；`LabPage` 属性面板新增「断开该器材全部导线」按钮与 `fault_changed` Toast。`CircuitsModule` 器材 14 件（`smoke_circuit` 118 项）。
- **光学板块（v0.5.0）**：新增 `modules/optics/optics_module.gd`（`OpticsModule`，id `optics`、accent `#7C3AED`、分类 `光学元件 / 光具座`；器材 `light_source` 物高 1–8 cm、`convex_lens` 焦距 5–30 cm、`screen`、`optical_bench` 640×128 宽幅光具座；3 个实验：认识光学实验器材 / 探究凸透镜成像的规律 / 测定凸透镜的焦距），在 `AppState` 注册为第 3 个板块。`LabModule` 新增 `supports_preview()`（默认 `reagents` 非空，光学覆写 `true`）；`LabCanvas` 新增 `node_moved(node)` 信号，`LabPage._on_node_moved()` 在拖动过程中实时刷新叠加层（`live_props()` 为真直接 `_apply_overlay()`，否则 `_preview_overlay()`）。`modules/optics/optics_solver.gd`（`OpticsSolver`，`live_props() = true`，`sample_interval = 0.5`）：1 cm = 8 px（光具座 640 px = 80 cm），`_compute()` 按 1/f = 1/u + 1/v 求 v（u < f 为负值虚像，u = f 不成像），m = |v|/u，像高 = m × 物高；u > 2f / u = 2f / f < u < 2f 分别判定缩小 / 等大 / 放大倒立实像，光源错侧与 u < 2 cm 给出警示；`overlay_for()` 在凸透镜节点输出 `rays`（虚线主光轴 + 三条特殊光线；虚像追加反向延长虚线）与 `optics_marks`（F / F′ 圆点、实像倒立箭头 / 虚像正立虚线箭头，`pill_dy = -36` 错开读数胶囊），在光屏节点输出像箭头（|v屏 − v| ≤ 0.35 cm 清晰光晕，否则散焦光斑 + 提示移动位置）；记录 `物距 u / 像距 v / 放大率 m / 像高 h′`，仅在 `_on_start()` 与装置签名变化时追加并累积 u–v 点。`ApparatusNode.ChemLayer` 新增射线 / 像箭头 / 散焦光斑绘制；`LineChart` 泛化为通用 x / y 轴（`series()` 可给 `x_label / x_unit / y_label`，支持负值）；`settings_dialog` 与主页页脚遍历模块注册表；`tools/smoke_optics.tscn` 覆盖公式、五种情形、叠加与实验台集成（D-021 ~ D-024）。
- **热学板块（v0.7.0）**：新增 `modules/thermal/thermal_module.gd`（`ThermalModule`，id `thermal`、accent `#EA580C`、`heat.svg`、7 件器材：烧杯（水）/ 烧杯（煤油）/ 试管（海波）/ 温度计 / 酒精灯 / 电加热器 / 铁架台，4 实验 + 步骤 + 演示脚本）与 `thermal_solver.gd`（`dT = P·dt/(c·m)`、酒精灯 240 px 内 1800 W、电加热器 190 px 内按 `power` W、水 100 ℃ / 煤油 150 ℃ 沸腾平台、海波 48 ℃ 熔化平台与 `melt`、停热 0.8 ℃/s 回落、`live_props() = true`、`overlay_for` readout/warning/glow/flame/chem{effect,color,melt}、`step_checks` 4 实验）；通用层：`LabSolver.series()` 新增 `more/legend` 多曲线协议（`LineChart` 与 `ZPReport.chart_svg` 同步支持 + 图例、Markdown 提示），器材定义新增可选 `vessel` 字段（`ApparatusNode.setup`），`ChemLayer._draw_vessel` 的 `solid` 分支按 `chem.melt` 绘制液相 + 缩小上浮的固体堆，`LabPage` 加载 / 增删 / 复制后 `_preview_overlay()`、记录页传多曲线参数、操作提示加热学一行，主页板块卡片改 `GridContainer`（> 3 两列），`AppState.APP_VERSION = "0.7.0"` 并注册第 4 板块。
- **热学二期 · 冰熔化与水浴热传递（v0.13.0）**：`ThermalModule` 新增第 8 件器材 `ice_tube` 试管（冰）（`vessel: test_tube`，mass 50–200 g 默认 100 g，初温 −10 ℃、熔点 0 ℃、可按 `freeze` 凝固）与 2 个实验：`melt_ice` 探究冰熔化时温度的变化规律（水浴法：烧杯水 200 g + 试管冰 100 g + 两支温度计，无外加热源，靠 25 ℃ 温水传热）、`bath_water` 用水浴法加热冰并认识热传递（加铁架台 + 酒精灯，热量由火焰 → 水 → 冰）；`ThermalSolver` 的 `CONTAINERS.ice_tube` 新增 `start / freeze` 字段（`name:"冰"`、`c_solid 2100`、`c_liquid 4200`、`melt 0`、`latent 40000` 教学缩放、线色 `#0D9488`），`_ensure_state()` 按 `start` 设初温；`_is_direct_target(container, source_pos, max_dist)` 规定酒精灯 / 电加热器**只直接加热量程内距其最近的容器**（水浴时外层烧杯先受热），`_net_power(container, temps)` = 直接加热功率 + 与 150 px 内相邻容器的热传递 `BATH_K·(T邻 − T自)`（`BATH_K = 45 W/℃`，成对按同一时刻温度快照计算保证对称）；`_step()` 拆为 `_step_liquid()` 与 `_step_melt()`：液相正热按 `dT = P·dt/(c·m)` 升温（到沸点锁定）、负热（向冷容器放热）按放热量降温、无净热且高于室温按 0.8 ℃/s 回落（低于室温不再跳到室温）；相变物质支持低于熔点启动升温、到 0 ℃ / 48 ℃ 熔化平台（`melt 0→1`，温度不变）、全部熔化后按液态比热升温、负热时熔液先降温再在凝固点凝固（`freeze`）、`|t| < 0.005` 归零避免 `-0.00` 显示；`melt_hold_samples()` 统计处于熔化平台的采样次数（`_melt_hold`）；`overlay_for()` 的酒精灯「加热中」与电加热器发光改按 `_is_direct_target` 判定；`step_checks()` 新增 `melt_ice` / `bath_water` 各 4 步（器材就位、吸热 / 点燃、0 ℃ 熔化平台、全部熔化后升温并记录）；`demo_plan()` 新增两段演示；`tools/smoke_thermal.gd` 新增 `_test_ice()` / `_test_bath()`、实验台预览 / 6 器材 / 8 张卡片断言，`tools/smoke_core.gd` 热学计数更新为 8 器材 / 6 实验；`qa_shot` 新增 `lab_thermal_ice`（熔化中段选中试管（冰）看 0 ℃ 平台读数）与 `lab_thermal_bath`（水浴加热中段记录页看水 / 冰双曲线）。
- **光学二期 · 凹透镜与平面镜成像（v0.14.0）**：`OpticsModule` 新增 2 件自绘器材 `concave_lens` 凹透镜（焦距 5–30 cm 可调，中间薄边缘厚）与 `plane_mirror` 平面镜（无参数），光学板块共 6 件器材 / 5 个实验；新增 `concave_lens_imaging`「探究凹透镜成像的规律」与 `plane_mirror_imaging`「探究平面镜成像的特点」（各 4 步、章节分别为「光学 · 透镜及其应用」「光学 · 光现象」，`chapter_order()` 更新为 入门 → 光现象 → 透镜及其应用），`create_solver()` 对含 `concave_lens / plane_mirror` 的装置也创建 `OpticsSolver`。`OpticsSolver` 新增 `_lens_kind`（`convex / concave`）与 `_mirror` 节点缓存：`_compute()` 优先走 `_compute_mirror()`（`v = u`、`m = 1.00`、`real = false`、`nature = "正立等大虚像"`），凹透镜走 `v = −u·f/(u+f)`、`m = f/(u+f)`（永远正立缩小虚像、像距 |v| < f），光屏叠加层对虚像提示「虚像不能用光屏承接」；`overlay_for()` 在凹透镜节点输出 `_concave_overlay()`（3 条实线：平行主光轴发散 / 过光心不偏折 / 射向 F′ 后平行射出；主光轴 + 2 条反向延长虚线；F / F′ 圆点 + 虚像虚线箭头），在平面镜节点输出 `_mirror_overlay()`（2 条入射 / 反射实线：过主光轴交点与镜面上方一点；主光轴 + 2 条镜后反向延长虚线；镜后 `x = u` 处虚像箭头），`_record_if_changed()` 统一记录 物距 u / 像距 v / 放大率 m / 像高 h′ 与 u–v 点；`step_checks()` 为两个新实验各提供 4 步判定，`demo_plan()` 提供两段演示脚本。`tools/smoke_optics.gd` 新增 `_test_concave_and_mirror()` 与两个实验的预览 / 一键演示 4 / 4 断言，`smoke_core` 光学计数改为 6 器材 / ≥5 实验；`qa_shot` 新增 `lab_optics_concave`（f = 15 cm、u = 30 cm 的凹透镜发散作图）与 `lab_optics_mirror`（平面镜成像与镜后虚像）截图。
- **学习进度记忆（v0.11.0，P5 深化）**：`AppState` 新增独立进度存档 `user://progress.cfg`（`reload_progress() / _save_progress()`，键 `module_id/experiment_id` → `{steps, total, completed, updated_at}`）与接口 `record_progress(module_id, experiment_id, steps_done, total)`（已完成不回退、步骤数取最大、实验步骤定义变化时保留完成标记并重算、无变化返回 `false` 不写盘）、`get_progress() / has_progress() / progress_key() / module_progress() / overall_progress()` 与 `clear_progress()`；`EventBus` 新增 `progress_changed(module_id, experiment_id)`（清除时为两个空串）。`LabPage._eval_steps()` 每次判定后调用 `record_progress()`（`_apply_experiment()` 进入实验即判定一次），导出报告 / 手动勾选 / 演示过程自动覆盖；`ExperimentCard` 与 `TextbookRow` 显示「进行中 x/y / 已完成」徽标与「再次实验」提示（语义色 `ZPPalette.SUCCESS / SUCCESS_SOFT`），`LibraryPage` 板块标题追加「已完成 n / m」、顶栏计数追加「已完成 n 个」并监听 `progress_changed`；`HomePage` 新增 `_build_progress()` 进度条（按全部已开放板块的步骤完成度汇总）与板块卡片「已完成 n」；`settings_dialog.gd` 新增「学习进度」汇总与清除按钮。`main.gd` 的 `_pages` 页面缓存复用时调用页面的 `on_shown()`（`HomePage` 重建内容、`LibraryPage` 刷新列表），避免再次进入仍显示旧进度。
- **继续上次实验与进度筛选（v0.12.0，P5 深化）**：`AppState` 新增 `last_experiment: Dictionary`（`{module, experiment, at}`）与 `set_last_experiment(module_id, experiment_id) / get_last_experiment()`，持久化到 `user://progress.cfg` 的 `[meta]` 段（`last_module / last_experiment / last_at`）；`_save_progress()` 在「进度为空但存在上次实验」时同样写盘，`clear_progress()` 一并清除两者；`set_last_experiment()` 校验模块已开放且实验存在、相同实验不重复写入、变化时发出 `EventBus.progress_changed`。`LabPage._apply_experiment()` 进入任意实验即调用 `set_last_experiment()`。`get_last_experiment()` 返回摘要 `{module, experiment, at, title, module_name, module_short, steps, total, completed}`（模块 / 实验失效时返回空字典）。`HomePage._build_hero()` 在有上次实验时把主按钮替换为「继续上次实验：<实验名>」（`play` / `Primary`，`_continue_last()` 直达实验台），「进入物理实验室」改为 `Dark` 次按钮；`LibraryPage` 新增「进度」筛选（`PROGRESS_FILTERS = 全部 / 未开始 / 进行中 / 已完成`，`_progress_filter` 与 `_progress_chips`，与难度筛选同排展示），`_matches()` 按 `AppState.get_progress()` 过滤，卡片与教材目录两种视图统一生效；`settings_dialog.gd` 的进度汇总追加「上次实验：<板块> · <实验>」；`qa_shot` 新增 `library_progress` 截图并在 `_seed_progress()` 中设置上次实验。
- **声学板块（v0.10.0）**：新增 `modules/acoustics/acoustics_module.gd`（`AcousticsModule`，id `acoustics`、accent `#0891B2`、分类 `声源 / 测量仪器 / 辅助器材`；4 件器材：`tuning_fork` 音叉（freq 200–1000 Hz、amp 20–100%、striking 敲击发声）、`oscilloscope` 示波器、`bell_jar` 真空罩（闹钟）（air 0–100%、ringing 闹钟响铃）、`air_pump` 抽气机（running 抽气）；3 个实验：`intro_acoustics` 认识声学实验器材、`pitch_loudness` 探究音调、响度与波形的关系、`sound_needs_medium` 探究声音的传播需要介质）；`modules/acoustics/acoustics_solver.gd`（`AcousticsSolver`，`live_props() = true`）：音叉响度 20+50×振幅、示波器 10 ms 窗口波形（cycles=f×0.01、amp 归一 0–1），只感测 320 px 内最近发声声源；真空罩空气由抽气机（220 px 内、25%/s）抽出并直接写回 `air` 属性，停止抽气保持，手动调回 100% 模拟放气；闹钟 440 Hz、最大振幅 0.85、响度 60+20·lg(air)（air ≤ 0.5% 视为真空、听不到声音、波形为直线）；`ChemLayer` 新增 `wave` 叠加在示波器屏幕区域（对齐 160 网格 x 28–132、y 59、半高 21）绘制滚动正弦曲线；`series()` 按节点是否含真空罩返回「空气含量–响度图像」或「振幅–响度图像」；3 个实验均实现 `step_checks()`（会话标记 `_saw_fork / _saw_silent / _saw_high_freq / _saw_high_amp / _saw_bell / _saw_pumped / _saw_vacuum / _saw_restored`）与 `demo_plan()`；`AppState` 注册第 5 个板块；`home_page` 板块数 > 4 时三列网格；`smoke_acoustics.tscn` 覆盖求解器、真空 / 放气、波形叠加、演示全流程与报告。
- **声学二期 · 回声测距与噪声防治（v0.15.0）**：`AcousticsModule` 新增 4 件自绘器材：`echo_wall` 回声墙（山崖，`distance` 10–120 m 步长 5 默认 30）、`sound_meter` 声级计（无参数）、`noise_source` 噪声源（电铃，`level` 40–110 dB 默认 90、`on` 开启）、`sound_barrier` 隔音板（`reduction` 10–40 dB 默认 25），声学板块共 8 件器材 / 5 个实验；新增 `echo_ranging`「回声测距与声音的反射」与 `noise_control`「探究噪声的强弱与防治」（各 5 步），`chapter_order()` 扩为 `入门 → 声现象 → 声的利用 → 噪声的危害和控制`，`create_solver()` 名单加入 4 个新 def。`AcousticsSolver` 新增 `_has_def / _first_def / _nearest_sounding / _source_db / _noise_level / _echo_distance / _barrier_reduction_at / _echo_state / _meter_state(_for)`：声源响度统一取音叉 20+50×振幅、闹钟 60+20·lg(空气)、噪声源 `level`；回声 `t = 2s/v`（v = 340 m/s）、回声响度 = 原声 − 10 dB、`s < 17 m` 提示间隔不足 0.1 s；声级计测 320 px 内最近发声体，160 px 内有隔音板时取最大 `reduction` 并从读数中扣除（下限 0 dB），等级 50 以下安静 / 50–70 一般 / 70–90 较吵 / ≥90 噪声超标，超标时给出「注意保护听力」警告；`_sample()` 在含 `echo_wall` 时只记录回声（回声距离 / 回声时间 / 回声响度），含 `noise_source / sound_meter` 时只记录噪声（噪声源声级 / 隔音板衰减 / 实测声级），其余沿用原有音叉 / 闹钟分支；`series()` 相应返回「距离–回声时间图像」（y 单位 s）或「噪声源声级–实测声级图像」（dB）；`overlay_for()` 为 4 个新器材分别输出 `_echo_overlay / _meter_overlay / _noise_overlay / _barrier_overlay`（含无声源、距离不足、超标、隔音板未靠近等 warning）；`step_checks()` 为 2 个新实验提供 5 步判定（会话标记 `_saw_echo / _saw_echo_close / _saw_echo_far / _saw_echo_80 / _saw_meter / _saw_low / _saw_loud / _saw_barrier`，数据步骤用 `_distinct_x / _distinct_points` 去重）；`demo_plan()` 新增两段演示（回声 30 → 15 → 25 → 80 m；噪声 90 → 65 → 90 dB 并 `move` 隔音板到声级计旁）。`tools/smoke_acoustics.gd` 新增 `_test_echo / _test_noise` 与两实验实验台演示断言（115 项），`smoke_core` 声学计数改为 8 器材 / ≥5 实验 / 4 章；`qa_shot` 新增 `lab_acoustics_echo / lab_acoustics_noise`。
- **光学三期 · 光的反射定律与光路可逆（v0.16.0）**：`OpticsModule` 新增 2 件自绘器材 `protractor` 量角器（左半圆刻度盘，直边紧贴平面镜、圆心对准入射点 O，0° 线即法线）与 `laser_pen` 激光笔（`angle` 入射角 10–80° 步长 5 默认 40、`reverse` 光路可逆 bool），光学共 8 件器材 / 6 个实验；新增 `law_of_reflection`「探究光的反射定律」（5 步，章「光学 · 光现象」），`create_solver()` 名单加入 `laser_pen`。`OpticsSolver` 新增反射模式（`_laser != null` 时 `_compute()` 返回 `_compute_reflection()`：`i = r`、`dev = 0`）：`_record_reflection()` 记录「入射角 i / 反射角 r / r − i」与 `_angle_points`（点集 `(i, r)`），`series()` 返回「入射角–反射角图像」（x `i` / y `r` / 单位 `°`）；`overlay_for()` 在平面镜上输出 `_reflection_mirror_overlay()`（法线虚线 + 入射 / 反射光线 + `i=…°` / `r=…°` 两条角弧 + `O` 点 + 「法线」标注 + 读数胶囊）、在激光笔上输出 `_reflection_laser_overlay()`（读数 / 缺平面镜、量角器 warning）；`reverse` 时入射与反射光路互换。通用层：`ApparatusNode.ChemLayer._draw_optics_mark()` 新增 `arc`（`x/y/r/a0/a1/label`，角弧 + 居中标签）与 `text`（`x/y/text/size/align`）图元；`step_checks()` 为 `law_of_reflection` 提供 5 步判定（器材就位 / 运行观察 / ≤30° 与 ≥50° 各一次 / ≥3 组记录 / `_saw_reverse`）；`demo_plan()` 新增一段演示（40° → 20° → 60° → 光路可逆）。素材 `gen_svg_assets.py` 新增 `protractor / laser_pen.svg`（31 件器材）；`tools/smoke_optics.gd` 新增 `_test_reflection()` 与计数更新（132 项），`smoke_core` 光学计数改 8 器材 / ≥6 实验；`qa_shot` 新增 `lab_optics_reflection / lab_optics_reverse`。
- **化学板块（v0.4.0）**：`LabModule` 新增可选 `reagents: Array[Dictionary]` 与 `describe_content(state_id)` / `mix_content(current_state, reagent_id)` 两个可选方法（默认实现不感知化学），`LabPage` 左侧面板在 `reagents` 非空时显示「器材 / 药品」切换，药品卡片 `ReagentCard` 点击后把药品交给当前选中的带 `content` 属性容器；容器定义新增参数类型 `content`（字符串状态，随 `props` 存档），属性面板显示状态名称 / 现象说明与「清空容器」。`modules/chemistry/reaction_engine.gd`（`ReactionEngine`）维护 8 种药品、状态表与两级规则（状态规则 + 两两规则），无现象组合生成 `mix:<id>+<id>` 混合状态；`ChemistrySolver` 按 `content` 输出 overlay 的 `chem`（颜色 / 效果 / 沉淀色）与酒精灯 `flame`，按酒精灯距离（≤240 px）加热（6 ℃/s 至 85 ℃）或冷却（0.8 ℃/s 回落到 25 ℃）、累加 CO₂ 体积（2.4 mL/s，加热 ×1.8），采样写入 `温度`、`生成 CO₂ 体积` 与温度–时间曲线，并覆写 `live_props() = true` 使改参数 / 加药不中断运行（D-017 ~ D-020）。`ApparatusNode` 内置 `ChemLayer` 子节点在插画之上自绘液面 / 固体 / 铁钉 / 气泡 / 沉淀 / 析出铜 / 火焰；化学器材 SVG 不预置液体与火焰，状态全部由数据驱动。化学实验 3 个：酸碱指示剂变色、碳酸钙与稀盐酸、铁与硫酸铜；`tools/smoke_chem.tscn` 覆盖规则、求解器与实验台加药 / 撤销 / 存档 / 重置。
- **化学 · 反应引擎对象化（v0.18.0，核心设计原则落地）**：所有试剂是**独立对象**而非字典表：`chem_ion.gd`（`ChemIon`：电荷、元素式、金属活动性、析氢速率、溶液 / 沉淀颜色、难溶物表 `precipitates`、微溶盐 `slightly_soluble_anions`、弱酸根 `weak_acid_root`；`ION_DEFS` 登记 H / Na / K / Ca / Cu / Fe / Zn 与 OH / Cl / NO₃ / SO₄ / CO₃）、`chem_reagent.gd`（`ChemReagent` 基类：显示与状态属性 + `chem_type() / nature() / is_soluble() / cation() / anion() / to_def()`）及其 6 个子类 `chem_acid.gd`（H⁺ + 酸根）、`chem_base.gd`（阳离子 + OH⁻，溶解度取氢氧化物难溶物表）、`chem_salt.gd`（阳离子 + 酸根，水解规则：可溶弱酸强碱盐显碱性）、`chem_metal.gd`（金属单质取对应阳离子活动性）、`chem_indicator.gd`（自带酸 / 中性 / 碱三态显色表 `look(nature)`）、`chem_water.gd`；`chem_reaction.gd`（`ChemReaction`：现象名 / 溶液色 / 叠加效果 / 产气速率与气体名 / 沉淀色 / 方程式）；`chem_formula.gd`（`ChemFormula`：电荷守恒写盐 / 碱 / 酸式盐化学式，多原子酸根计数 > 1 加括号；按原子守恒自动配平金属 + 酸、碳酸盐 + 酸（含分步）、中和、碱 + 盐、金属 + 盐、碳酸盐 + 盐六类方程式）；`chem_rules.gd`（`ChemRules`：6 条通用规则 + 优先级调度 `react_core` + 共存体系酸碱性 `nature_of`）；`chem_library.gd`（`ChemLibrary`：11 种药品对象，添加药品只需 `ChemAcid.new({...})` 等填参数）；`reaction_engine.gd` 退为门面：状态 id 解析 / 生成 / 缓存、旧 id 兼容（`LEGACY_IDS / TOKEN_ALIASES`）、`_derive()` 串联 `ChemRules` 与指示剂显色，对外 `reagents() / reagent() / state_info() / mix()` 与旧版完全一致。新增药品步骤：在对应类别对象填「id / name / formula / 类别专属参数（anion 或 cation+anion+soluble …）/ 颜色 / 说明」，反应、现象、颜色、方程式与步骤判定无需再改；新增离子在 `ION_DEFS` 登记参数即可（D-061）。
- **化学 · 用量、滴加顺序与制氢气（v0.18.0）**：新增药品 `h2so4` 稀硫酸（酸，anion=so4）、`zn` 锌粒（金属，金属活动性 4、h2_rate 2.8）、`na2co3` 碳酸钠溶液（可溶盐，cation=na + anion=co3，`gas_rate 3.0`，水解显碱性），化学共 11 种药品。`ChemRules.carbonate_and_acid(carb, acid, stage)`：可溶一元碳酸盐遇少量酸先生成碳酸氢盐中间体（`stage = 1`，无气泡，`kind = stage1`，仍显弱碱性），继续加酸到过量才放出 CO₂；不溶性碳酸盐直接放出 CO₂，若阳离子与该酸根生成的盐微溶（如 CaSO₄，`slightly_soluble_anions = {"so4": 0.65}`）则速率 ×0.65 并在说明里给出微溶覆盖钝化。状态 id 规则：可溶碳酸盐分步中间体带 `_1`（`hcl_na2co3_1`），反滴（把碳酸钠溶液滴入稀盐酸）直接到 `hcl_na2co3`。`ChemistrySolver`：`_note_transition(old, new)` 记录 `_saw_low_acid / _saw_excess_co2 / _saw_reverse_drop`，`order_summary()` 供模块步骤判定；`_sample()` 与 `overlay_for()` 的产气读数改用 `info.gas_name`（Zn + 稀硫酸显示「冒气泡 · H₂」、记录「生成 H₂ 体积」）。`ChemistryModule`：新增 `na2co3_hcl_order`「探究碳酸钠与稀盐酸反应的用量与滴加顺序」（5 步：加酸无现象 → 加酸过量冒气泡 → 反滴立即冒气泡 → 记录页有「生成 CO₂ 体积」→ 手动写方程式；布局两烧杯 `(-175, 40) na2co3` 与 `(95, 40) hcl`）与 `zn_h2so4_hydrogen`「探究锌与稀硫酸反应制取氢气」（4 步：加锌粒 → 加稀硫酸冒 H₂ → 点燃酒精灯靠近试管加热 → 记录页有「生成 H₂ 体积」；试管 + 酒精灯 + 温度计）；各有一键演示；化学 6 实验 / 全站 28 实验。通用层：`LabPage` 新增 `_demo_order`（演示开始时复制画布节点顺序快照，`_demo_node()` 优先从快照查找），修复「选中即置顶导致同名器材 index 漂移」的问题（D-062 ~ D-064）。
- **Web 网页版导出与多 PCK 拆包（v0.20.1 D-069 → v0.21.0 D-071 → v0.34.0 D-088）**：`export_presets.cfg` 共 10 组预设——主 `Web`（`build/web/index.html`，`variant/thread_support=false`，`progressive_web_app/enabled=true` 且不强制跨域隔离，自定义外壳 `html/custom_html_shell="res://web/custom_shell.html"`）与 9 个 `--export-pack` 分包：`PagePackHome / PagePackLibrary / PagePackLab`（`home.pck` 含主页与 `hero_banner` + `hero.svg`、`library.pck` 含实验库与 `textbook_row`、`lab.pck` 含 `lab/*.gd`、`lab_page.gd`、实验台卡片/图表组件与 `ZPReport`）和 `ModulePack*` 6 个学科包（`script_export_mode=1` 字节码，主包 `script_export_mode=2`）。主包 `exclude_filter` 排除 `modules/*`、`addons/*`、`tools/*`、`lab/*`、页面与实验台脚本、`hero.svg`；分包 `exclude_filter` 只排除 `addons/*,tools/*,build/*`（**不可排除 `modules/*`**，否则显式 `export_files` 也被滤掉）。全部列表由 `tools/sync_pack_presets.py` 同步。`index.pck` 实测约 **2.04 MiB**（原 4.54 MiB）。
- **多 PCK 按需挂载、目录桩与全局类缓存（v0.34.0，D-088）**：`AppState` 启动时先尝试本地注册模块脚本（桌面/编辑器直接全量同步注册，零 HTTP），主包无模块脚本时从 `ModuleCatalogData.MODULES`（由 `tools/gen_module_catalog.gd` 在 CI 生成，纯无类型数组字面量）注册 `is_catalog_stub = true` 的 `LabModule` 展示桩（含实验精简元数据、`steps`、`chapters`、`apparatus` 精简字段），首页与实验库无需下载任何学科包即可渲染全部 6 板块 42 实验与进度。`app/core/pack_loader.gd`（`AppState._pack_loader`）拉取 `packs_manifest.json`（带时间戳防缓存），下载 `packs/<key>-<sha12>.pck` 校验 `sha256` 并缓存到 `user://packs/`（哈希命中直接挂载），调用 `ProjectSettings.load_resource_pack(path, false)` 挂载并用 `.remap` 定位 `.gdc`。跨包依赖图：`main` ← `home`/`library`，`main` ← `lab` ← 各学科模块（模块脚本类型引用 `lab` 包的 `ApparatusNode / LabCanvas / SandboxRules`），因此 `AppState.ensure_module_ready()` 先 `ensure_page_ready("lab", ...)` 再挂学科包；`app/main.gd` 路由守卫对页面 PCK 与学科 PCK 并行拉取（带 `_route_seq` 竞态守卫与 `_splash` 重试按钮），进入实验后目录桩原地替换为真实模块并发 `module_registered`。由于 Godot 只启动时读一次 `global_script_class_cache.cfg` 且导出器按包过滤该表，主包导出后必须执行 `python3 tools/patch_pck_global_cache.py build/web/index.pck` 注入完整非 `addons` 全局类缓存，分包内 `class_name` 才能正确解析；跨脚本继承仍写 `extends "res://..."`。字体为 WOFF1（`NotoSansSC-VF.woff` / `DejaVuSans.woff`，Godot 4.8 不支持 WOFF2），`tools/subset_font.py` 用 fontTools 保留 `wght` 轴并裁剪 OpenType 特性。
- **实验台实时运算（v0.20.0）**：`LabSolver` 新增 `refresh_live()`（默认保存 `running` 后 `reset()`，原在运行则 `start()`；`CircuitSolver.refresh_live()` 覆写为 `_collect() + _solve()` 原地重算、清空旧读数并立即 `_emit_readings()`，保持 `running` 状态不变）。`LabPage` 在 `_apply_experiment()` 末尾直接 `_running = true; _ensure_running()`；`_ensure_running()` 幂等启动（已在运行且节点数匹配时只刷新叠加层与状态），`_pause_realtime()` 仅暂停并保留 `solver` 与叠加层，`_restart_realtime()` 重建求解器并 `start()`。统一入口 `_sync_scene_edit(rebuild_nodes)`：实时模式下若 `rebuild_nodes` 或节点数变化则 `_restart_realtime()`，否则 `set_wires()` 后按 `live_props()` 选择 `_apply_overlay()` 或 `solver.refresh_live()` 并刷新记录面板；暂停时改参数对 `set_wires` 求解器也会原地重算显示读数而不自动运行。`_apply_prop`、连线 / 删线、添加 / 删除 / 复制器材、`_after_history`、重置与读档全部走该入口；`_process(delta)` 在 `_running` 时自动补齐缺失求解器并 `solver.step(delta)` + `_apply_overlay()`。顶栏 `_btn_run` 文案为「暂停 / 继续」、`_status_label` 为「实时运行中 / 已暂停」，新增 `Space` 切换；`_step_once()` 先 `_pause_realtime()` 再 `step_once(0.05)`。一键演示 `_toggle_demo()` 调 `_reset_to_initial()` 后 `_pause_realtime()` 接管初始画面，脚本内 `"run" → _ensure_running()`、`"pause" → _pause_realtime()`（D-068）。
- **P5 深化 · 报告分页、实验日期与一键继续（v0.19.0）**：`core/report_writer.gd` 的 `build_html()` 改为多页输出：`_wrap_pages(pages, foot_prefix)` 把每页渲染为 `<section class="sheet" data-page="n"><div class="sheet-body">…</div><div class="sheet-foot">第 n / N 页</div></section>`，第 1 页 = Hero + 实验信息抬头 + 实验概述（可选）+ 步骤评分，第 2 页 = 装置与参数，第 3 页 = 数据记录与图像，第 4 页 = 说明（可选，无说明时共 3 页）；CSS 新增 `.sheet / .sheet-foot`（屏幕端白卡片 + 虚线上边框页脚）、`.sheet .card` 去边框、`@page{size:A4;margin:12mm}` 与 `@media print` 的 `break-after:page`（`.sheet:last-child` 取消）实现 A4 一页一张。新增 `ZPReport.experiment_date_of(data)`（`data.experiment_date` 优先，否则取 `generated_at` 日期）；`AppState.DEFAULTS` 新增 `experiment_date: ""`（设置弹窗「实验报告信息」新增「实验日期」输入框，留空取导出当天），`LabPage._collect_report_data()` 传入该设置，Markdown 抬头追加「实验日期：…」。`TextbookRow` / `ExperimentCard` 依据 `AppState.get_last_experiment()` 对最近进入的实验显示蓝色「上次实验」徽标（`#DBEAFE / #1D4ED8`）并把操作提示改为「继续实验」（已完成仍为「再次实验」）；`LibraryPage` 顶栏新增 `_continue_btn`「继续上次实验」按钮（`_refresh_continue_button()` 按有无上次实验显示、`_on_continue_last()` 直达实验台）；`HomePage._build_progress()` 新增「各板块」一行列出各已开放板块的 `已完成 / 总数`（强调色圆点 + 文案），`settings_dialog._module_breakdown()` 同步追加「各板块：…」；`qa_shot` 新增 `library_continue` 截图。`smoke_teach` 78 项、`smoke_ui` 65 项（D-065 ~ D-067）。
- **化学 · 酸碱中和滴定曲线（v0.17.0，P4 深化）**：`ChemistryModule` 新增 2 件自绘器材 `burette` 滴定管（竖长玻璃刻度管 + 活塞 + 尖嘴，`volume` 滴加体积 0–25 mL 步长 0.5）与 `ph_meter` pH 计（笔式电极 + 带屏主机，无参数），化学共 8 件器材 / 4 个实验；新增 `neutralization_titration`「用 pH 传感器探究酸碱中和反应」（`chapter` 为「化学 · 常见的酸和碱」，进阶，25 分钟，5 步；布局：烧杯 `content = "naoh"`、滴定管 `volume = 0`、pH 计），`create_solver()` 在含 `burette` 时也创建 `ChemistrySolver`。`ChemistrySolver` 新增中和滴定模型（常量 `TIT_NAOH_VOL = 20.0`、`TIT_NAOH_MMOL = 2.0`、`TIT_CONC = 0.10`、`TIT_PHENOL_PH = 8.2`；`_find_titration()` 找滴定管与最近的 `naoh / hcl` 容器；`_tit_volume()` 把滴定管 `volume` 限制在 0–25 mL；`_compute_titration_ph()` 按 20.0 mL 0.10 mol/L NaOH 被 0.10 mol/L HCl 滴定计算：容器同时含 `naoh + hcl` 为 7.0，仅含 `hcl` 为 1.0，否则按差值 `diff = 2.0 − 0.10·V` 取过量 OH⁻（pH = 14 + lg(diff / (20 + V))）或剩余 H⁺（pH = −lg(−diff / (20 + V))），无单位量纲的浓度比取 `log10` 后 clamp 0–14；`_refresh_titration()` 更新 `_tit_mode / _tit_parts / _tit_ph` 并记录会话标记 `_saw_basic / _saw_acidic / _saw_neutral / _saw_red_phen / _saw_fade`；`_titration_view(parts, ph)` 输出 `{name, color, note}`：酚酞 pH > 8.2 变红 `#F472B6`「酚酞变红 · 碱性」、≤ 8.2 褪为 `#E0F2FE`「酚酞褪色 · 酸性」（且记 `_saw_fade`），石蕊 < 5 红 / ≤ 8 紫 / > 8 蓝，无指示剂按酸 / 碱 / 中性给出溶液名与色）。`_step()` / `_sample()` 在滴定模式下每次滴加体积变化即推送「滴加 HCl 体积（mL）/ 溶液 pH」并追加 `(V, pH)` 点（`_tit_points`，`MAX_SERIES` 上限），`series()` 返回「溶液 pH–滴加体积图像」（`x_label = V(HCl)`、`x_unit = mL`、`y_label = pH`、`unit = ""`），`start_message()` 提示调大滴定管「滴加体积」；`overlay_for()` 在滴定模式下为滴定管输出「已滴加 x.x mL」、pH 计输出「pH x.xx · 酸性 / 中性 / 碱性」，容器输出 `_titration_view()` 的颜色与文字。`step_checks()` 为 `neutralization_titration` 提供 5 步判定（加酚酞变红 / 滴加后褪色 / 得到中性点 / 碱性且酸性都观测到 / ≥5 组不同体积数据，`_titration_info()` 优先复用 `ctx.solver` 否则临时创建求解器）；`demo_plan()` 新增一段演示（切药品页加酚酞 → 运行 → 选滴定管依次 `volume = 10 / 18 / 19.5 / 20.0 / 20.5 / 21.0` → 切记录页 → 暂停）。通用层：`LineChart.setup()` 与 `ZPReport.chart_svg()` 对 `unit == ""` 的无量纲曲线省略「/ (?)」轴标签后缀，其余图表不变。素材 `gen_svg_assets.py` 新增 `svg_portrait()` 与 `burette.svg`、`ph_meter.svg`（共 33 件器材）；`tools/smoke_chem.gd` 扩至 102 项（新增 `_test_titration()` 与 `_test_titration_page()`），`smoke_core` 化学计数改 8 器材 / ≥4 实验；`qa_shot` 新增 `lab_chem_titration / lab_chem_titration_curve`。
- **教学能力（v0.6.0，P5 首批）**：`LabSolver` 新增 `has_started()`（首次 `start / step_once` 后为 true）；`OpticsSolver` 新增 `analyse()` / `data_points()` / `step_checks(experiment_id, ctx)` 与本次运行观察标记 `_saw_at_focus / _saw_virtual / _saw_sharp / _saw_equal`；`ChemistrySolver` 新增 `seen_states()`（本次求解器生命周期内容器出现过的状态集合，改药后即时记录）；`LabPage` 新增 `_step_context() / _eval_steps() / _collect_report_data() / _export_report() / _toggle_demo() / _run_next_demo_action()`，步骤页展示进度条、`x / n` 徽标、自动判定标记与未达成提示；`ZPReport`（`core/report_writer.gd`）生成自包含 HTML（内嵌 CSS + 内联 SVG 折线图，支持负值）与 Markdown 报告到 `user://exports/`；顶栏新增 `sparkles` 演示按钮、步骤页「一键演示本实验 / 导出实验报告」、记录页「导出报告」；`tools/smoke_teach.tscn` 覆盖三板块步骤判定、报告生成与回读、页面演示全流程（D-025 ~ D-028）。

### 4.3 存档格式（`.zplab`，JSON）

```json
{
  "format": "zplab",
  "version": 1,
  "module": "physics",
  "experiment_id": "intro_mechanics",
  "title": "认识力学实验器材",
  "saved_at": "2026-12-23 22:10:00",
  "apparatus": [
    {"def": "inclined_plane", "pos": [-120, 60], "props": {"angle": 30.0}}
  ],
  "wires": [
    {"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "b"}
  ]
}
```

`wires` 自 v0.3.0 起写入，`from` / `to` 为 `apparatus` 数组下标；旧存档缺少该字段时按无导线加载，兼容。

存放于 `user://experiments/`（Windows：`%APPDATA%\Godot\app_userdata\ZPLab\experiments`）。

## 5. 视觉与交互规范

- **色板**：应用底色 `#EEF2F7`，面板 `#FFFFFF`，顶栏墨蓝 `#0F1B2D`，品牌琥珀 `#F59E0B`；
  物理蓝 `#2563EB`、化学绿 `#10B981`。文字三级：`#172033 / #5C6B80 / #93A1B5`。
- **字体（v0.20.1 D-069 → v0.34.0 WOFF1）**：内置开源字体 `ZpTheme._font(weight)` 返回 `FontVariation`（`base_font = res://assets/fonts/NotoSansSC-VF.woff`，按 `wght` 轴设置 400 / 600 / 700 字重，`fallbacks = [res://assets/fonts/DejaVuSans.woff]` 补充化学下标与符号字形），替代依赖操作系统的 `SystemFont`（微软雅黑），保证桌面与 Web 导出显示一致；字体文件为 WOFF1 子集（WOFF1 + 精简 layout features，fontdata 合计约 1.42 MB）。
- **圆角**：卡片 16、按钮 10、画布 14；阴影统一 `rgba(15,27,45,0.06)` 低对比。
- **图标**：24×24 网格、2px 圆头描边、白色（2x 光栅导入），通过 `modulate` 着色。
- **器材插画**：160×160 逻辑网格（2x 光栅）扁平写实插画，柔和渐变 + 细高光。
- **快捷键**：`Ctrl+Z` 撤销、`Ctrl+Y / Ctrl+Shift+Z` 重做、`Ctrl+S` 保存、`Delete` 删除选中、`Esc` 取消选中 / 关闭弹窗。

## 6. 分阶段路线图

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| **P0 基础框架** | 主题 / 主页 / 实验库 / 工作台壳层 / 画布交互 / 属性面板 / 撤销重做 / 存档 / 模块注册 / 示例器材 | ✅ 已完成（v0.1.0，2026-12-24） |
| **P1 物理 · 力学** | 模拟内核（斜面小车、弹簧测力计）、受力分析叠加、实时数据记录与图表 | ✅ 已完成（v0.2.0，2026-12-24） |
| **P2 物理 · 电学** | 电路求解器、端子连线、灯泡亮度、电表读数、故障模拟、数据导出 | ✅ 已完成（v0.3.0，2026-12-24） |
| **P3 物理 · 光学** | 凸透镜成像求解器、三条特殊光线与光路叠加、光屏清晰度、u–v 图像记录 | ✅ 已完成（v0.5.0，2026-12-24） |
| **P3 延伸 · 热学** | 水 / 煤油 / 海波、酒精灯与电加热器、沸腾 / 熔化平台、比热容对比多曲线温度–时间图像、4 个实验接入步骤判定与演示 | ✅ 已完成（v0.7.0，2026-12-24） |
| **P4 化学板块** | 器材（试管、烧杯、酒精灯、铁架台…）、反应规则引擎、现象动画（变色、沉淀、气泡）、药品库 | ✅ 已完成（v0.4.0，2026-12-24） |
| **P5 教学能力** | 步骤自动判定与进度、实验报告导出（HTML + Markdown + SVG 图像）、一键示例演示（15 个实验） | ✅ 首批已完成（v0.6.0，2026-12-24） |
| **P5 深化 · 报告 2.0** | 实验报告抬头（学校 / 班级 / 姓名）、步骤评分与等级、进度条与评语、打印样式、步骤页评分行、设置弹窗学生信息 | ✅ 已完成（v0.8.0，2026-12-24） |
| **P5 深化 · 教材同步目录** | 实验库「卡片视图 / 教材目录」切换；`LabModule.chapter_order()` 教材章序；板块 → 章节 → 实验行（`TextbookRow`）分组；筛选联动；`qa_shot` 新增 `library_textbook` | ✅ 已完成（v0.9.0，2026-12-24） |
| **P3 延伸 · 声学** | 独立声学板块（音叉 / 示波器 / 真空罩 / 抽气机）、示波器波形叠加、抽气与传声介质求解器、3 个实验步骤判定与一键演示 | ✅ 已完成（v0.10.0，2026-12-24） |
| **P5 深化 · 学习进度记忆** | `AppState` 进度存档 `user://progress.cfg`、实验步骤自动记录与不回退、实验库卡片 / 教材目录 / 主页徽标与进度条、设置弹窗清除、缓存页面 `on_shown()` 刷新 | ✅ 已完成（v0.11.0，2026-12-24） |
| **P5 深化 · 继续上次实验与进度筛选** | `progress.cfg [meta]` 记录最近实验、主页 Hero「继续上次实验」入口、实验库「进度」筛选（未开始 / 进行中 / 已完成）与教材目录联动、设置弹窗汇总 | ✅ 已完成（v0.12.0，2026-12-24） |
| **P3 延伸 · 热学二期** | 试管（冰）器材、水浴 / 热传递模型（`BATH_K·ΔT`，直接加热最近容器）、冰 0 ℃ 熔化平台与凝固、`melt_ice / bath_water` 2 个新实验（步骤判定 + 演示）、水与冰双曲线对比 | ✅ 已完成（v0.13.0，2026-12-24） |
| **P3 延伸 · 光学二期** | 凹透镜器材（焦距可调）与发散作图（反向延长线、正立缩小虚像）、平面镜器材与成像（`v = u`、等大虚像、镜后反向延长虚线、光屏承接不到）、`concave_lens_imaging / plane_mirror_imaging` 2 个新实验（步骤判定 + 演示）、章序新增「光学 · 光现象」 | ✅ 已完成（v0.14.0，2026-12-24） |
| **P3 延伸 · 声学二期** | 回声墙（山崖）器材（`t = 2s/v`、17 m 可区分阈值、回声衰减 10 dB）、声级计 / 噪声源（电铃）/ 隔音板（分贝等级、160 px 隔音衰减）、`echo_ranging / noise_control` 2 个新实验（各 5 步判定 + 演示）、章序扩为 4 章 | ✅ 已完成（v0.15.0，2026-12-24） |
| **P3 延伸 · 光学三期** | 量角器 / 激光笔器材、光的反射定律求解（i = r、法线与角弧叠加）、光路可逆（光路互换）、`law_of_reflection` 5 步实验 + 演示、i–r 图像 | ✅ 已完成（v0.16.0，2026-12-24） |
| **P4 深化 · 中和滴定曲线** | 滴定管 / pH 计器材、20 mL 0.10 mol/L NaOH 被 0.10 mol/L HCl 滴定的当量 pH 模型（S 形突跃）、酚酞 / 石蕊变色区间、pH–滴加体积图像、`neutralization_titration` 5 步实验 + 演示 | ✅ 已完成（v0.17.0，2026-12-24） |
| **P4 深化 · 化学引擎对象化与用量** | 试剂 / 离子对象化（`ChemIon / ChemReagent` 6 子类 / `ChemRules / ChemFormula / ChemLibrary`）、稀硫酸 / 锌粒 / 碳酸钠溶液、分步反应与反滴、H₂ 采集、`na2co3_hcl_order / zn_h2so4_hydrogen` 2 个实验 + 演示 | ✅ 已完成（v0.18.0，2026-12-24） |
| **P5 深化 · 报告分页与一键继续** | 报告 HTML 分页（4 页 / 3 页 + 页码 + A4 打印分页）、实验日期可自定义（设置 / HTML / Markdown）、教材目录与卡片「上次实验」徽标与「继续实验」、实验库顶栏「继续上次实验」按钮、主页与设置按板块进度统计 | ✅ 已完成（v0.19.0，2026-12-24） |
| **实验台实时运算** | 进入实验台立即运行、参数 / 导线 / 器材改动即时重算（`refresh_live` / `_sync_scene_edit`）、暂停继续与空格快捷键、电路原地重解保持会话 | ✅ 已完成（v0.20.0，2026-12-24） |
| **阶段 D 小修 · 热学外焰对准（v0.33.0）** | `SandboxRules.is_heatable` 放宽到 `vessel` 容器、热学接入 `heat_alignment`（对准 ×1.2、「外焰加热中」）、`smoke_thermal` 96 项、截图 `lab_thermal_flame` | ✅ 已完成（v0.33.0，2026-12-25） |
| **Web 多 PCK 深度拆分与自定义引擎模板（v0.34.0）** | `index.pck` 2.04 MiB、3 页面独立 PCK + 6 学科 PCK、目录桩零下载渲染首页/实验库、WOFF1 字体、排除 `addons` + `dev_helper` 守卫、自定义 HTML 启动外壳、`patch_pck_global_cache.py` 全局类缓存回填、CI 编译裁剪 Web 模板（关 3D/2D 物理/音频解码/网络等 56 模块，`size` + `thin` LTO）并缓存 | ✅ 已完成（v0.34.0，2026-12-25，自定义模板首次编译体积以 CI 实测为准） |
| **下一阶段候选** | 热学比热容计算题课型、电学故障综合探究、滑动变阻器、光的折射与色散、化学氧化还原 / 浓度稀释、工程化批量测试 | 规划中 |

## 7. 工程约定

- 每个任务完成后执行 `git commit`，提交信息使用 `feat/fix/docs/chore(scope): 描述`。
- 新增学科模块不修改通用层；需要扩展通用层时优先在 `LabModule` / 器材定义上增加字段。
- UI 文案统一简体中文；代码标识符英文；GDScript 使用静态类型与 `class_name` 复用。
- 资源文件名小写下划线；图标与插画统一自绘 SVG，避免版权风险；2x 光栅保证缩放清晰。
- 视觉改动后运行 `tools/qa_shot.gd` 截图检查各页面（见 `docs/ARCHITECTURE.md` 附录）。

## 附录：开发期截图（共 64 个场景，见 `tools/qa_shot.gd`）

```bash
# 主页 / 实验库
godot --path . -- --zp-shot=home                 # 主页（预置学习进度后展示「继续上次实验」按钮与各板块统计）
godot --path . -- --zp-shot=library              # 实验库（卡片视图 + 搜索 / 板块 / 难度 / 进度筛选）
godot --path . -- --zp-shot=library_progress     # 实验库：进度筛选「进行中」+ 卡片进度徽标
godot --path . -- --zp-shot=library_textbook     # 实验库：教材目录视图（板块 → 章节 → 实验行，含完成徽标）
godot --path . -- --zp-shot=library_continue     # 实验库：顶栏「继续上次实验」+ 卡片「上次实验」徽标 /「继续实验」

# 通用实验台
godot --path . -- --zp-shot=lab                  # 实验台（力学入门，自动选中第一件器材）
godot --path . -- --zp-shot=lab_select           # 实验台：选中斜面（属性面板 + 受力）
godot --path . -- --zp-shot=lab_settings         # 实验台：设置弹窗（实验报告信息 / 学习进度汇总）
godot --path . -- --zp-shot=lab_run              # 实验台：运行中小车沿斜面下滑（受力矢量 + 速度读数）
godot --path . -- --zp-shot=lab_records          # 实验台：记录页数据表 + 折线图
godot --path . -- --zp-shot=lab_steps            # 光学步骤页：运行并改变物距后自动判定进度
godot --path . -- --zp-shot=lab_steps_chem       # 化学步骤页：加药 + 点燃酒精灯 + 运行后的自动判定进度

# 电路实验室（v0.23.0 独立板块 circuits）
godot --path . -- --zp-shot=lab_circuit          # 电路：欧姆定律（串联电路、电表读数、导线与接线柱）
godot --path . -- --zp-shot=lab_parallel         # 电路：并联电路（干路 / 支路电流）
godot --path . -- --zp-shot=lab_open             # 电路：开关断开（断路提示）
godot --path . -- --zp-shot=lab_circuit_components  # 电路元件（一）：学生电源 + 单刀双掷开关 + 滑动变阻器 + 定值电阻 + 发光二极管
godot --path . -- --zp-shot=lab_circuit_actuators   # 电路元件（二）：电池组 + 开关 + 保险丝 + 电铃 + 电动机
godot --path . -- --zp-shot=lab_circuit_voltage      # 探究电流与电压的关系（选中学生电源调压）
godot --path . -- --zp-shot=lab_circuit_resistance   # 探究电流与电阻的关系（选中滑动变阻器）
godot --path . -- --zp-shot=lab_circuit_power        # 测量小灯泡的电功率（选中滑动变阻器）
godot --path . -- --zp-shot=lab_circuit_series_voltage  # 串联电路电压规律（选中电压表）
godot --path . -- --zp-shot=lab_circuit_faults       # 电路故障：闭合短接开关 → 保险丝熔断
godot --path . -- --zp-shot=lab_circuit_diode        # 发光二极管单向导电（单刀双掷切换，选中开关）

# 化学 · 原有 / 滴定 / 用量与顺序
godot --path . -- --zp-shot=lab_chem             # 化学：碳酸钙与稀盐酸（试管气泡 + 酒精灯加热 + 温度计）
godot --path . -- --zp-shot=lab_chem_reagents    # 化学：药品库页签 + 指示剂变色
godot --path . -- --zp-shot=lab_chem_records     # 化学：记录页温度表 + 温度–时间曲线
godot --path . -- --zp-shot=lab_chem_titration        # 中和滴定：滴加 19.5 mL · pH 11.10 · 酚酞变红（选中滴定管）
godot --path . -- --zp-shot=lab_chem_titration_curve  # 中和滴定：滴加 21.0 mL 过量 · pH 2.61 · 酚酞褪色 + pH–体积曲线
godot --path . -- --zp-shot=lab_chem_order       # 用量与滴加顺序（两杯都冒 CO₂ 气泡，属性面板最简方程式）
godot --path . -- --zp-shot=lab_chem_hydrogen    # 锌与稀硫酸制氢气（加热中加速，读数「冒气泡 · H₂」）

# 化学 · 自由沙盘（阶段 A）
godot --path . -- --zp-shot=lab_sandbox_pour     # 两容器靠近 → 浮出「倾倒」操作条与方向
godot --path . -- --zp-shot=lab_sandbox_heat     # 试管拖到酒精灯外焰上方 → 加热关联与升温
godot --path . -- --zp-shot=lab_sandbox_tools    # 器材库「道具」分类 + 胶头滴管吸取稀盐酸
godot --path . -- --zp-shot=lab_sandbox_bottle   # 自由摆放的碳酸钠试剂瓶靠近稀盐酸烧杯 → 出现倾倒选项

# 化学 · 常见器材 / 通用过程（阶段 C1）
godot --path . -- --zp-shot=lab_chem_glassware   # 常见容器几何：锥形瓶 / 圆底烧瓶 / 量筒读数 / 集气瓶 / 蒸发皿 / 漏斗 / 水槽 / 广口细口瓶 / 陶土网
godot --path . -- --zp-shot=lab_chem_process     # 过滤（漏斗滤纸 + 承接烧杯）/ pH 试纸显色 / 蒸发皿析晶
godot --path . -- --zp-shot=lab_chem_gas         # 气体收集：倒放集气瓶 H₂ / 向上排空气 CO₂ / 水槽排水法
godot --path . -- --zp-shot=lab_chem_c1_aux      # 点滴板 6 孔显色 + 表面皿 + 试管架 + 胶头滴管

# 化学 · 新实验（阶段 C3）与药匙镊子（v0.32.0）
godot --path . -- --zp-shot=lab_chem_c3_metal     # 金属活动性顺序（四试管镁 / 锌 / 铁 / 铜 + 稀盐酸）
godot --path . -- --zp-shot=lab_chem_c3_precip    # 复分解沉淀颜色（白 / 蓝 / 红褐）
godot --path . -- --zp-shot=lab_chem_c3_indicator # 指示剂家族（石蕊 / 甲基橙 / 酚酞 + pH 试纸）
godot --path . -- --zp-shot=lab_chem_c3_salt      # 粗盐提纯（溶解 → 过滤 → 蒸发结晶）
godot --path . -- --zp-shot=lab_chem_c3_prepare   # 配制一定溶质质量分数的氯化钠溶液（天平 + 量筒 + 玻璃棒）
godot --path . -- --zp-shot=lab_chem_c3_neutral   # 中和反应综合（滴加 + pH 试纸）
godot --path . -- --zp-shot=lab_chem_c3_sandbox   # 化学自由沙盘（动态试剂瓶 + 道具）
godot --path . -- --zp-shot=lab_chem_solid_tools  # 药匙取碳酸钙 / 镊子夹锌粒加入稀盐酸

# 光学
godot --path . -- --zp-shot=lab_optics           # 光学：凸透镜成像（三条特殊光线 + 清晰实像）
godot --path . -- --zp-shot=lab_optics_virtual   # 光学：u < f 虚像虚线箭头
godot --path . -- --zp-shot=lab_optics_records   # 光学：记录页 u–v 图像
godot --path . -- --zp-shot=lab_optics_measure   # 光学：光屏偏离像距的模糊与提示
godot --path . -- --zp-shot=lab_optics_concave   # 光学二期：凹透镜发散作图 + 正立缩小虚像
godot --path . -- --zp-shot=lab_optics_mirror    # 光学二期：平面镜成像（镜后正立等大虚像）
godot --path . -- --zp-shot=lab_optics_reflection  # 光学三期：i = 50° 反射定律（法线 + 光线 + 角弧）
godot --path . -- --zp-shot=lab_optics_reverse     # 光学三期：光路可逆 + 记录页 i–r 图像

# 热学
godot --path . -- --zp-shot=lab_thermal          # 热学：水沸腾（气泡 + 沸腾读数 + 温度平台）
godot --path . -- --zp-shot=lab_thermal_melt     # 热学：海波熔化（48 ℃ 平台 + 熔化进度）
godot --path . -- --zp-shot=lab_thermal_compare  # 热学：水与煤油对比（双曲线 + 图例）
godot --path . -- --zp-shot=lab_thermal_ice      # 热学二期：水浴法冰熔化中段（0 ℃ 平台 + 熔化进度）
godot --path . -- --zp-shot=lab_thermal_bath     # 热学二期：酒精灯水浴加热冰（水 / 冰双曲线）
godot --path . -- --zp-shot=lab_thermal_flame    # 阶段 D（v0.33.0）：烧杯吸附到酒精灯外焰上 →「外焰加热中」

# 声学
godot --path . -- --zp-shot=lab_acoustics         # 声学：音叉发声 + 示波器正弦波形 + 属性面板
godot --path . -- --zp-shot=lab_acoustics_vacuum  # 声学：真空罩抽成真空（听不到声音、波形为直线）
godot --path . -- --zp-shot=lab_acoustics_records # 声学：记录页振幅–响度图像与数据表
godot --path . -- --zp-shot=lab_acoustics_echo    # 声学二期：回声墙 80 m · 回声 0.47 s · 40 dB
godot --path . -- --zp-shot=lab_acoustics_noise   # 声学二期：噪声源 90 dB → 隔音板衰减 → 65 dB
```

截图输出到 `.godot/qa/*.png`（已忽略提交）。仅开发自测用，正常启动不触发。

- **热学接入外焰空间关系（v0.33.0，D-086）**：`SandboxRules.is_heatable()` 由「必须有 `content`」放宽为「`content` 属性或器材定义声明 `vessel` 几何，且 `heatable` 不为 false」（热学烧杯 / 试管也有 `vessel`，量筒 / 集气瓶 / 点滴板 / 漏斗等 `heatable:false` 仍不可加热；酒精灯本身无 `vessel` 不受影响）；`LabPage._on_drag_finished` 的吸附逻辑无需改动即对热学容器生效。`ThermalSolver` 新增 `LAMP_ALIGN_BONUS = 1.2` 与 `_lamp_aligned(lamp, container)`（复用 `SandboxRules.heat_alignment`，与化学同一套「容器底部–外焰中点」判定）：`_power_for()` 中酒精灯对「最近且外焰对准」的容器按 1800 × 1.2 = 2160 W 计，旁置未对准仍 1800 W，功率 / 温度 / 沸腾 / 熔化全部沿用原公式；`overlay_for()` 酒精灯加热中且最近容器 aligned 时读数「外焰加热中」，否则沿用「加热中」；器材定义 `alcohol_lamp.desc` 补充吸附与外焰说明。`smoke_thermal._test_alignment()` 8 项（`is_heatable`、旁置 1800 W +「加热中」、`nearest_lit_lamp`、吸附后 aligned 强度 1.0、2160 W、「外焰加热中」、2 s 对准 45.6 ℃ > 旁置 42.1 ℃、拖远功率 0 +「已点燃」），总计 96 项 `THERM ok`；新增截图 `lab_thermal_flame`（共 65 场景）。
- **药匙 / 镊子实体道具（v0.32.0，D-084）**：`ChemistryModule` 新增 `scoop` 药匙、`tweezers` 镊子（化学 26 → 28 件，其中道具 5 → 7 件）：`tool_kind` + 属性 `state`（内容类型，所取固体，带 `hint` 提示语）+ `used`（bool，已取用）。`use_tool("scoop" / "tweezers")` 走 `_solid_tool_use()`：目标为试剂瓶（`def.has("bottle_of")`）且道具 `state` 为空时取药写回 `state = 试剂 id`（试剂瓶不减少）；目标为容器时 `ReactionEngine.mix(容器状态, 所取试剂)` 通用规则加入，返回三条变更 `target.content / tool.state="" / tool.used=true`。取药分工只由试剂对象属性推导：药匙 = `kind == "solid"` 且 `role != "金属"`，镊子 = `role == "金属"`；不匹配给出改用另一件道具或滴管的提示；盛气体的容器拒绝加入。`_any_tool_action` 计入两件道具 `used`；`free_sandbox` 布局追加 `scoop (-252, 40)`、`tweezers (-252, 172)`。通用层：`LabPage._build_prop_row` 道具空 `state` 提示语改为读取属性定义 `hint`（缺省沿用滴管文案），`_bool_text` 新增 `used`（已取用 / 未取用）。自绘 SVG 2 张（`scoop / tweezers`，器材插画 61）；`smoke_chem._test_solid_tools()` 20 项，总计 551 项 `CHEM ok`；截图 `lab_chem_solid_tools`（共 60 张）。
- **化学辅助小件（v0.31.0，C1 批次 3）**：`ChemistryModule` 新增 3 件器材（化学 23 → 26 件）：**点滴板** `spot_plate`（`vessel: "spot_plate"`，属性 `wells` 内容类型编码 `spot::s1|…|s6`，`heatable / can_pour / can_receive = false`，不当作普通整杯容器）、**表面皿** `watch_glass`（`vessel: "watch_glass"`，`ChemLayer.VESSEL_PRESETS` 浅弧 `bowl` 几何）、**试管架** `test_tube_rack`（无参数摆放件）。`use_tool("dropper")` 命中 `vessel == "spot_plate"` 时：空滴管拒绝；非指示剂药品滴入下一个空孔，指示剂（按试剂对象 `role == "指示剂"` 判定）滴入最近一次有样品的孔穴，孔内状态由 `ReactionEngine.mix_states` 推导、颜色 / 现象由 `state_info` 通用属性给出；6 孔满拒绝并提示清空；`describe_content("spot::…")` 返回「N 孔已滴加」+ 各孔名称。`ChemistrySolver.overlay_for()` 对点滴板早退走 `_spot_overlay()`（输出 `readout` 与 `chem.wells[{x,y,r,color,state}]`，写入 `_seen_states`）；`ChemLayer._draw_vessel` 的 `spot_plate` 分支按 `chem.wells` 在 SVG 白瓷底图上绘制色滴 / 孔沿 / 高光。自绘 SVG 3 张（`spot_plate / watch_glass / test_tube_rack`，器材插画 59 件）；`smoke_chem._test_c1_batch3()` 18 项，总计 531 项 `CHEM ok`；截图 `lab_chem_c1_aux`（共 59 张）。
