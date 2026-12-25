# 扎啤实验室 ZPLab · 开发者交接文档

> **🔔 2026-12-25 全天无人值守最高优先级任务书**：[`docs/PLAN-2026-12-25.md`](PLAN-2026-12-25.md)（自由沙盘实验台与倾倒/加热/道具交互 → 电路独立成第 6 板块 `circuits` 与元件扩充 → 化学常见道具药品大扩充与交互；覆盖下方旧路线建议）。当日最新进度以 `.workbuddy/memory/STATE.md` 与 `docs/devlog/2026-12-25.md` 为准。
> **交接时间**：2026-12-24 19:15 ｜ **交接时版本**：`v0.16.0` ｜ **当前版本**：`v0.34.0`（2026-12-25 完成自由沙盘、电路独立板块与 14 件元件 / 9 实验、化学 28 器材 / 35 药品 / 14 实验、热学外焰空间关系，以及 Web 主包瘦至 2.04 MiB + 9 按需 PCK + 目录桩 + WOFF1 字体 + 自定义引擎模板，见 `docs/DECISIONS.md` D-072 ~ D-088 与 `docs/REPORT-2026-12-25.md`）｜ **交接时代码基线**：`c1fe186`（最新提交见 `git log -1`）
> **⚠️ 核心设计原则（2026-12-24 用户明确）**：所有试剂、溶液与物品都做成**独立的类**并携带现实属性，现象与反应由通用规则动态推导并配平，**不写「A 与 B 反应」这类成对定义**；新增药品只需填参数（见下方「化学 | chemistry」行与 `docs/wiki/模块开发指南.md`「化学板块的数据字段与对象模型」）。
> **上一任**：2026-12-24 无人值守开发（08:00–19:00，27 个功能提交）
> **交接对象**：接手的下一位开发者（人或 AI 编程助手）。建议先读本文 §1–§3，再按 §6 动手，§7–§8 是避坑手册。
> 原始无人值守任务书（2026-12-23 版）已被本文取代，如需查阅：`git show ba655f2:docs/HANDOFF.md`。
> 当日完整日报见 [`docs/REPORT-2026-12-24.md`](REPORT-2026-12-24.md)；进度状态见 `../.workbuddy/memory/STATE.md`。

---

> 注：仓库文档中的 `/path/to/ZPLab` 与 `/path/to/ZPLab-Web` 为脱敏后的路径占位符，使用前请替换为本机实际项目与导出目录。

## 1. 项目是什么

**扎啤实验室（ZPLab）** 是一个基于 **Godot 4.8（GL Compatibility，GDScript）** 的中学物理 / 化学虚拟仿真实验教学平台，对标 NOBOOK（NB 实验室）。
产品形态：**2D 侧视写实插画风工作台**（非 3D、非扁平极简）—— 教材同步目录 → 实验台 → 拖入真实器材 → 调参数 / 搭装置 → 运行模拟 → 观察现象 → 自动记录 → 导出实验报告。

**交接时的家底（v0.16.0）**：

| 维度 | 数字 |
| --- | --- |
| 学科板块 | 5（物理 / 化学 / 光学 / 热学 / 声学），全部开放 |
| 实验 | 25 个，全部有步骤自动判定 + 一键演示 |
| 器材定义 | 38 个（复用 31 张自绘 SVG 插画） |
| 代码 | 约 30 个 GDScript 模块（`app/` `core/` `lab/` `ui/` `modules/` `tools/`） |
| 自动化 | 9 个 headless 冒烟脚本；35 张截图回归；`tools/check_text.py` 文本巡检 |
| 文档 | README、ARCHITECTURE、DECISIONS（56 条）、ASSETS、devlog、6 页 Wiki、REPORT |

---

## 2. 三十秒跑起来

```bash
# 环境：Windows + Godot 4.8（控制台版用于命令行）；Python 3 可用（仅脚本工具用）
GODOT="D:/Program Files/Godot_v4.8-stable_win64/Godot_v4.8-stable_win64_console.exe"
PROJ="/path/to/ZPLab"

# 1. 资源导入（新拉仓库、改过 class_name 或新增 SVG 后必做）
"$GODOT" --headless --path "$PROJ" --import

# 2. 无头冒烟（逐个跑；看 *_RESULT OK 且没有 FAIL / SCRIPT ERROR / Parse Error）
"$GODOT" --headless --path "$PROJ" res://tools/smoke_optics.tscn --quit-after 300000

# 3. 文本巡检（防中文乱码污染，提交前必跑）
cd "$PROJ" && python tools/check_text.py

# 4. 截图（需要已登录的桌面会话；输出到 .godot/qa/<name>.png）
"D:/Program Files/Godot_v4.8-stable_win64/Godot_v4.8-stable_win64.exe" --path "$PROJ" -- --zp-shot=lab_optics_reflection
```

- 正常游玩：用 Godot 4.8 打开工程按 F5（主场景 `res://app/main.tscn`），或 `"..._win64.exe" --path "$PROJ"`。
- 用户数据（`user://` = `%APPDATA%\Godot\app_userdata\ZPLab\`）：`settings.cfg`、`progress.cfg`、`experiments/*.zplab`、`exports/`。
- 冒烟脚本与截图名清单见 §6.6、§10 与 [`REPORT-2026-12-24.md`](REPORT-2026-12-24.md) §3。

---

## 3. 当前交付物清单

### 3.1 五个学科板块（`modules/`）

| 板块 | id | 器材（定义） | 实验 | 核心模型与特征 |
| --- | --- | --- | --- | --- |
| 物理 | `physics` | 8：斜面、小车、弹簧测力计、电池、小灯泡、开关、电流表、电压表 | 5：`intro_mechanics` `intro_circuit` `hooke_law` `ohm_law` `series_parallel` | `MechanicsSolver`（受力分解、a/v/s、胡克定律）；`CircuitSolver`（改进节点电压法、导线层、灯泡亮度、故障提示） |
| 化学 | `chemistry` | 8：烧杯、试管、酒精灯、铁架台、温度计、天平、滴定管、pH 计；另有 11 种药品（v0.18.0 新增稀硫酸、锌粒、碳酸钠溶液） | 6：`acid_base_indicator` `ca_co3_hcl` `iron_cuso4` `neutralization_titration` `na2co3_hcl_order` `zn_h2so4_hydrogen` | **对象化反应引擎**：`ChemIon`（离子属性 / 难溶物 / 微溶盐）、`ChemReagent` + 6 个子类（`ChemAcid / ChemBase / ChemSalt / ChemMetal / ChemIndicator / ChemWater`）、`ChemRules`（6 条通用规则）、`ChemFormula`（自动写式与配平）、`ChemLibrary`（只填参数）；`ReactionEngine` 仅作兼容门面；`ChemistrySolver`（加热、温度、CO₂ / H₂ 采集、中和滴定、用量 / 滴加顺序）；`ChemLayer` 容器动画 |
| 光学 | `optics` | 8：光源、凸透镜、凹透镜、平面镜、量角器、激光笔、光屏、光具座 | 6：`intro_optics` `convex_lens_imaging` `measure_focal` `concave_lens_imaging` `plane_mirror_imaging` `law_of_reflection` | `OpticsSolver`：薄透镜 1/f = 1/u + 1/v、五种成像情形、凹透镜虚像、平面镜 v = u、激光笔反射 i = r 与 `reverse` 光路可逆；`rays / optics_marks`（含 `arc / text`） |
| 热学 | `thermal` | 8：烧杯（水）、烧杯（煤油）、试管（海波）、试管（冰）、温度计、酒精灯、电加热器、铁架台 | 6：`intro_thermal` `boil_water` `compare_heat` `melt_hypo` `melt_ice` `bath_water` | `ThermalSolver`：dT = P·dt/(c·m)、沸腾 / 熔化平台、150 px 内成对热传递、只直接加热最近容器、`series.more/legend` 多曲线 |
| 声学 | `acoustics` | 8：音叉、示波器、真空罩（闹钟）、抽气机、回声墙、声级计、噪声源、隔音板 | 5：`intro_acoustics` `pitch_loudness` `sound_needs_medium` `echo_ranging` `noise_control` | `AcousticsSolver`：响度 20 + 50×振幅、示波器 10 ms 波形、dB = 60 + 20·lg(空气)、抽气 25%/s、回声 t = 2s/v（17 m 可区分）、噪声等级与隔音板 160 px 衰减 |

### 3.2 通用层能力（`app/` `core/` `lab/` `ui/`）

- **页面**：主页（Hero、学习进度条与「各板块」统计、5 板块卡片、推荐实验）、实验库（搜索 / 板块 / 难度 / 进度筛选；卡片视图 + 教材目录双视图；顶栏「继续上次实验」与「上次实验」徽标）、实验台、设置弹窗。
- **实验台**：拖入 / 点击加器材、药品页签、选择 / 平移 / 缩放 / 适应视图、撤销重做（`ZPHistory`）、`.zplab` 保存与打开、重置、运行 / 暂停 / 单步、全屏、连线工具（电学）。
- **右侧面板**：属性（滑块 / 开关 / 复制 / 删除 / 清空容器）、步骤（自动判定 + 评分行 + 一键演示 + 导出报告）、记录（数据表 + 折线图 + 导出 CSV / 报告）。
- **教学能力**：`step_checks()` 自动判定、`demo_plan()` 一键演示、`ZPReport` HTML / Markdown 报告（学生信息、可自定义实验日期、评分等级、HTML 分页 + 页码 + A4 打印样式、内联 SVG 图）。
- **学习进度**：`user://progress.cfg`、徽标、进度条、教材目录联动、「继续上次实验」（主页 Hero + 实验库顶栏 + 卡片「上次实验」徽标 /「继续实验」）、进度筛选、按板块统计、设置弹窗清除。
- **主题**：`ui/theme/palette.gd`（`ZPPalette`）、`zp_theme.gd`（`ZpTheme.build()`）、`ui_kit.gd`（`UiKit` 工厂）；中文用系统字体栈（`SystemFont`），不打包字体。

---

## 4. 代码地图

```
ZPLab/
├─ app/
│  ├─ main.tscn / main.gd      应用入口：主题、页面路由、Toast 层、Modal 挂载、页面缓存(on_shown)
│  └─ core/
│     ├─ event_bus.gd          Autoload：toast_requested / setting_changed / progress_changed / module_registered / route_ready
│     ├─ app_state.gd          Autoload：设置、模块注册、进度、最近实验、APP_VERSION
│     ├─ router.gd             Autoload：navigate(route, params)
│     ├─ modal.gd              Autoload：open(title, content, width) / close()
│     └─ lab_module.gd         class_name LabModule：学科板块接口（数据 + 钩子）
├─ core/
│  ├─ history.gd               class_name ZPHistory：record / undo / redo
│  ├─ report_writer.gd         ZPReport：HTML / Markdown 报告与 SVG 图表
│  └─ simulation/solver.gd     class_name LabSolver：求解器基类
├─ lab/
│  ├─ apparatus_node.gd        class_name ApparatusNode：器材节点 + ChemLayer 自绘（容器、火焰、波、光路 rays、optics_marks…）
│  ├─ lab_canvas.gd            class_name LabCanvas：世界坐标系、网格、缩放、拖放、连线、选中
│  └─ terminal_layer.gd        导线 / 接线柱绘制
├─ ui/
│  ├─ theme/palette.gd, zp_theme.gd
│  ├─ ui_kit.gd                UiKit 工厂（icon / btn / label / badge / icon_btn）
│  ├─ pages/home_page.gd, library_page.gd, lab_page.gd（实验台，无 class_name！）
│  ├─ components/              apparatus_card / experiment_card / hero_banner / line_chart / reagent_card / textbook_row
│  └─ dialogs/settings_dialog.gd
├─ modules/{physics,chemistry,optics,thermal,acoustics}/
│     <m>_module.gd            器材 / 药品 / 实验 / 章序 / 步骤判定 / 演示脚本
│     <m>_solver.gd            计算 + overlay + series + step_checks（化学另有 reaction_engine.gd；物理另有 mechanics_solver.gd / circuit_solver.gd）
├─ assets/{brand,icons,apparatus}/   全部自绘 SVG（由 tools/gen_svg_assets.py 生成）
├─ tools/
│  ├─ gen_svg_assets.py        生成全部 SVG 素材（改完必须重新运行 + --import）
│  ├─ qa_shot.gd               截图脚本；场景名在 SCENES 与对应分支里添加
│  ├─ smoke_*.gd|.tscn         9 个 headless 冒烟
│  └─ check_text.py            源码 / 文档异常字符巡检
├─ docs/                       ARCHITECTURE / DECISIONS / ASSETS / devlog / REPORT / wiki / HANDOFF
├─ README.md
└─ .workbuddy/memory/          STATE.md、MEMORY.md、每日日志（已 gitignore，不提交）
```

---

## 5. 关键接口速查

### 5.1 `LabModule`（`app/core/lab_module.gd`，学科模块基类）

字段：`id / name / short_name / tagline / description / icon / accent / status / categories / apparatus / reagents / experiments`。
方法：`find_apparatus(id)`、`find_experiment(id)`、`apparatus_in(category)`、`default_props(def)`、`find_reagent(id)`。
可覆写钩子：`describe_content(state_id)`、`mix_content(current, reagent)`、`supports_preview()`、`create_solver(experiment, nodes)`、`step_checks(experiment, ctx)`、`demo_plan(experiment)`、`chapter_order()`。

- **器材定义**（`apparatus` 数组项）：`id / name / category / desc / icon / size (Vector2) / props`，可选 `vessel`、`terminals` 等。
- **props 参数项**：`key / label / type ("float"|"bool") / value / min / max / step / unit`。
- **实验定义**（`experiments` 数组项）：`id / title / chapter / difficulty / minutes / tags / summary / steps (Array[String]) / layout`；`layout` 为 `[{def, pos, props}]`（`pos` 相对画布原点）。
- **注册**：在 `app/core/app_state.gd` 的 `_register_builtin()` 中 `register_module(XxxModule.new())`，并升 `APP_VERSION`。

### 5.2 `LabSolver`（`core/simulation/solver.gd`，求解器基类）

- 生命周期：`setup(module, experiment, nodes)` → `reset()` → `start()` / `pause()` / `step(delta)` / `step_once(dt)`；`has_started()`。
- 覆写：`_on_reset()`、`_on_start()`、`_step(dt)`、`_sample()`、`overlay_for(node) -> Dictionary`、`series() -> Dictionary`、`start_message()`、`live_props()`。
- 记录：`_push(item, value, unit)`（上限 120 条）；`sample_interval` 默认 0.25 s。
- **`overlay_for(node)` 返回键**（`ChemLayer` 按此绘制）：
  - `readout`（读数胶囊文本）、`warning`（警示条文本）、`pill_dy`（读数胶囊纵向偏移 px，默认 0；防遮挡调负值如 `-36 / -52`）；
  - `rays`（光路线段数组）、`optics_marks`（`dot / arrow / label / text / arc` 标记）、`wave`（示波器波形）、`vectors`（受力矢量）、`chem`（容器内容 / 火焰 / 气泡 / 沉淀等）、`glow`、`flame`、`bulb`。
  - 具体字段以各 solver 的 `_build_*` 函数与 `lab/apparatus_node.gd` 的 `_draw_optics_mark / _draw_wave / _draw_chem` 为准。
- **`series()`**：`{title, unit, points:[Vector2], color, x_label, x_unit, y_label, y_unit, more:[{label, points, color}], legend:[{label, color}]}`。
- **`step_checks(experiment_id, ctx)`**：返回与 `experiment.steps` 等长的 `[{done, hint}]`；`ctx` 字段：`nodes / running / started / readings / series / wires / left_mode / solver`。当 `ctx.solver` 为 `null` 或节点数不一致时，模块自己 `new()` 一个求解器 `setup` 后调用 `s.step_checks(...)`（见 `OpticsModule.step_checks`）。
- **`demo_plan(experiment)` 动作**：`toast {text}`、`left_mode {mode:"reagents"}`、`select {def, index}`、`set_prop {def, key, value, index}`、`move {def, pos, index}`、`mix {def, reagent, index}`、`run`、`pause`、`tab {tab:"steps|records|props"}`、`wait {seconds}`，以及 v0.27.0 起的两个物理沙盘动作：`pour {from, from_index, to, to_index}`（构造靠近倾倒配对后走 `_on_pour_pressed`，目标为漏斗时自动触发 `filter_after_pour` 即时过滤与三元撤销）与 `use_tool {tool, tool_index, target, target_index}`（调用 `_use_tool_at` 走真实道具流程，如 pH 试纸蘸取）。非 wait 动作之间约 0.35 s 间隔。

- **化学通用过程（v0.27.0）**：试剂对象自带 `ph / solubility / solid_name`（`ChemReagent`），`ReactionEngine` 新增静态方法 `state_ph(state_id) / ph_kind(ph) / filter_split(state_id) / evap_info(state_id) / gas_state(gas_name) / state_parts / compose_state / has_liquid`；气体状态前缀 `gas:<气体名>`（如 `gas:CO₂`、`gas:H₂`），`ChemRules.gas_props(name) / collect_method(name, inverted, near_water)` 按密度与水溶性推导集气方法。集气瓶 props：`inverted`（倒放）、`gas_fill`（0–100 %）；蒸发皿 props：`evaporated`（0–100 %）；pH 试纸 props：`ph / dipped`，`use_tool("ph_paper", 溶液节点, 试纸节点)` 写回试纸读数；`ChemistrySolver.process_summary()` 汇总 `{filtered, crystals, gas, gas_method, ph, evaporated, ph_kind, gas_any}` 供步骤判定与冒烟。v0.28.0（C2）：药品库 11 → 35 种（`ChemLibrary` 只填参数）；`ChemIon.ION_DEFS` 新增 ba / mg / al / fe3 / ag / nh4 与 br / i / hco3 / so3 / ch3coo / mno4（`fe2` 别名 `fe`，`nh4.ammonium`、`fe3.displaceable=false`、`fe.higher_ion="fe3"`）；沉淀表项 `{name, color}` 驱动沉淀颜色；`ChemAcid` 新增 `pka / weak / oxidizing`、`ChemBase` 新增 `pkb / weak`；`ChemIndicator` 新增 `ranges / has_ranges() / look_ph(ph)`；`ChemRules` 新增 `oxidizing_acid_and_metal / bicarbonate_and_acid / sulfite_and_acid / ammonium_and_base / double_displacement / solution_color`（`react_core` 0–8 级优先级），`GAS_PROPS` 补 NO₂ / NO / NH₃ / SO₂；`ReactionEngine.state_ph` 拆出 `_ph_from_core` 供指示剂按 pH 显色。v0.29.0（C3 批次 1）：化学新增 4 个实验（`metal_activity_order / precipitate_colors / na2co3_nahco3_compare / indicator_family`，各 5 步 + `demo_plan`），未改规则；`ChemistrySolver.overlay_for` 自动给并排容器的读数胶囊加 `pill_dy` 错位（`_pill_stagger`，同排 135 px 内相邻时左侧第一个 0、其后交替 −32 px）；`LabPage` 演示动作 `use_tool` 新增 `auto_add / add_pos`（缺道具时自动从道具栏补放）；`smoke_chem` 451 项（内部超时 400 s）。v0.30.0（C3 批次 2）：化学新增 4 个实验（`pure_salt_purification / prepare_solution / neutralization_ph / free_sandbox`，各 5 步 + `demo_plan`）；`ReactionEngine.state_info("mix:<可溶物>+water")` 显示为「<溶质>溶液」（`kind = "solution"`）；`glass_rod` 道具新增 `stirred` 布尔属性（`use_tool` 返回单条 `tool/stirred=true` 变更，可撤销）；`ChemistrySolver.effective_ph(node)`（滴定模式下该烧杯返回实时 `_tit_ph`，`use_tool("ph_paper", tgt, tool, {"solver": solver})` 优先按它显色读数）；`ChemistrySolver.inherit_history(prev)` 由 `LabPage._create_solver()` 在重建求解器时调用，继承 `_seen_states / _filtered_done / _evap_done / _saw_*`（重置 / 切换实验不继承）；`LabPage._use_tool_at` 调 `module.use_tool` 时传 `{"canvas": canvas, "solver": solver}`；`smoke_chem` 513 项。

### 5.3 通用单例与工具

- **`AppState`**：`get_setting / set_setting`（`user://settings.cfg`）、`register_module / get_module / get_modules / available_modules`、`record_progress / get_progress / has_progress / module_progress / overall_progress / clear_progress`、`set_last_experiment / get_last_experiment`、`APP_VERSION`（发版必改）。
- **`EventBus`**：`toast(text)`、`toast_requested`、`setting_changed`、`progress_changed`、`module_registered`、`route_ready`。
- **`Router`**：`navigate("home" | "library" | "lab", {"module": id, "experiment": exp_id})`。
- **`Modal`**：`open(title, content, width)` / `close()`。
- **`ZPReport`**（`core/report_writer.gd`）：`score_of(steps)`、`grade_for(score)`、HTML / Markdown 生成。
- **`LabPage`**（`ui/pages/lab_page.gd`）：**没有 `class_name`**，判断用 `has_method()`；关键入口 `_apply_experiment()`、`_add_apparatus(def_id, pos, toast)`、`_eval_steps()`、`_run_next_demo_action()`、`_step_context()`、`_right_tab`（`props|steps|records`）、`_left_mode`（`apparatus|reagents`）。
- **`ApparatusNode`**（`lab/apparatus_node.gd`）：`setup(def)`、`set_prop / get_prop`、`hit_test`、`serialize()`、`ChemLayer` 负责一切矢量叠加绘制（`_draw_optics_mark()` 支持 `dot / arrow / label / text / arc`）。

---

## 6. 常见任务操作手册

### 6.1 新增一件器材（三件套）

1. `tools/gen_svg_assets.py`：在对应板块函数里加自绘插画（SVG viewBox 160×160 左右，中心对齐器材中心），运行 `python tools/gen_svg_assets.py` → 输出 `assets/apparatus/<id>.svg`；然后 `--headless --import`。
2. `modules/<板块>/<板块>_module.gd`：在器材数组加定义（`id / name / category / desc / icon / size / props`），并把 `id` 加进 `create_solver()` 的识别名单。
3. `modules/<板块>/<板块>_solver.gd`：`_find_nodes()` 里缓存该节点、`_compute()` / `overlay_for()` 加分支（需要新图元才动 `apparatus_node.gd`，并且尽量做成通用图元）。
4. 冒烟：在 `tools/smoke_<板块>.gd` 加 `_test_xxx()` 并把计数断言（器材数 / 左侧卡片数）改掉。
5. 文档：`docs/ASSETS.md` 器材表；`README.md` 与 `docs/wiki/Home.md` 计数；`docs/DECISIONS.md` 若涉及取舍。

### 6.2 新增一个实验（五件套）

1. 模块 `experiments` 加实验定义（`id / title / chapter / difficulty / minutes / tags / summary / steps / layout`）。
2. `step_checks()` 加该实验的分支：逐步返回 `{"done": bool, "hint": "..."}`；需要「看到过中间状态」就在求解器里加会话标记，并在 `_on_reset()` / `_on_start()` 清空。
3. `demo_plan()` 加演示动作数组（能自动走到全部步骤达成）。
4. `tools/smoke_<板块>.gd`：断言实验计数、步骤从 `k / n` 到 `n / n`、预览态只达成第 1 步、演示可走完。
5. `tools/qa_shot.gd` 加截图场景（`SCENES` 列表 + 对应分支，必要时自建分支函数），并目检 `.godot/qa/<name>.png`。

### 6.3 新增一个板块

1. 建 `modules/<id>/<id>_module.gd`（`class_name <Name>Module extends LabModule`）与 `<id>_solver.gd`（`class_name <Name>Solver extends LabSolver`）。
2. 在 `AppState._register_builtin()` 注册；在 `AppState.APP_VERSION` 升版本。
3. 主页 / 实验库对板块数量自适应（>3 两列、>4 三列，新增板块前先看 `home_page.gd` 的网格阈值逻辑）；模块图标用 `assets/icons/<name>.svg`（在 `gen_svg_assets.py` 的图标表里加）。
4. 新建 `tools/smoke_<id>.gd|.tscn`（照抄 `smoke_acoustics` 最省事），并更新 `smoke_core.gd` 的模块 / 实验计数断言。
5. 文档：README 板块表、ARCHITECTURE 实现备忘、DECISIONS、ASSETS、wiki 六页、devlog。

### 6.4 叠加层 / 通用层改动

- 新图元加在 `ChemLayer._draw_optics_mark()`（`optics_marks`）或 `_draw_*` 里，**只接受数据，不在模块里画**。
- 改完必须把所有 9 个冒烟跑一遍（通用层回归）。
- 修改 `ui/pages/*` 或 `lab/*` 后必须重拍受影响的截图并目检。

### 6.5 发一个版本（每任务必做）

1. 改 `app/core/app_state.gd` 的 `APP_VERSION`。
2. 同步：`README.md`（进度段 + 版本列表 + 计数）、`docs/ARCHITECTURE.md`（版本 / 实现备忘 / 路线图 / 截图数）、`docs/ASSETS.md`（若加素材）、`docs/DECISIONS.md`（`D-0xx` 编号延续，当前到 D-056）、`docs/devlog/<日期>.md`（追加：时间 / 任务 / 做了什么 / 决策与踩坑 / 验证结果 / Commit）、`docs/wiki/` 六页（Home 版本与计数、快速开始、用户手册、开发指南、模块开发指南、常见问题）。
3. `python tools/check_text.py` 必须 `OK`。
4. 跑完整冒烟清单 + 新截图目检。
5. `git add -A && git commit -m "feat(scope): …"`（代码与文档同一提交）；不要 amend / force push。

### 6.6 验证与截图速查

- 冒烟 9 个：`smoke_core / smoke_ui / smoke_sim / smoke_circuit / smoke_chem / smoke_optics / smoke_thermal / smoke_acoustics / smoke_teach`，场景在 `res://tools/<name>.tscn`，验收看结尾 `*_RESULT OK`。
- 截图 35 张（`tools/qa_shot.gd` 的 `SCENES`）：`home / library / library_textbook / library_progress / lab / lab_select / lab_records / lab_run / lab_settings / lab_steps / lab_steps_chem / lab_chem / lab_chem_reagents / lab_circuit / lab_parallel / lab_open / lab_optics / lab_optics_records / lab_optics_virtual / lab_optics_measure / lab_optics_concave / lab_optics_mirror / lab_optics_reflection / lab_optics_reverse / lab_thermal / lab_thermal_melt / lab_thermal_compare / lab_thermal_ice / lab_thermal_bath / lab_acoustics / lab_acoustics_vacuum / lab_acoustics_records / lab_acoustics_echo / lab_acoustics_noise`。

---

## 7. 工程约定与红线

1. **每个任务一次 commit**：`feat/fix/docs/chore(scope): 描述`，代码 + 过程文档同一个提交；不要积攒。
2. **过程记录随代码走**：devlog（追加式）、DECISIONS（编号延续）、ASSETS（素材台账）、wiki 六页、README、ARCHITECTURE。
3. **禁用商业素材**：禁止使用 NOBOOK / NB 实验室等商业软件的素材、截图、商标、UI 复刻；外部素材必须 CC0 / OFL / MIT 并登记在 `docs/ASSETS.md`；许可不明就回退自绘（目前全部为 `tools/gen_svg_assets.py` 自绘 SVG）。
4. **不打包字体**：系统字体栈 `Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Noto Sans CJK SC → WenQuanYi Micro Hei`。
5. **不动 `.workbuddy/`**（gitignore，是项目记忆与 STATE）；**不提交 `.godot/`**。
6. **不关 / 不重启用户的 Godot 编辑器**；CLI 新开进程跑。
7. **不向用户等确认**（若回到无人值守模式）：自行决策并写入 DECISIONS，不卡死。
8. **改中文文档 / 源码后必跑 `python tools/check_text.py`**：历史上多次出现非中文字符污染（孟加拉 / 乌克兰字符），靠巡检发现并重写。
9. **`project.godot` 防噪声**：Godot 编辑器有时重排 `run/main_scene` 等格式，提交前用 `git diff project.godot` 看一下，无意义改动 `git checkout -- project.godot`。
10. **通用层不写学科名词**：学科判定、公式、文案都在 `modules/`；通用层只认 `overlay` / `step_checks` / `demo_plan` 协议。新增内容优先「不改通用层」。
11. **`LabPage` 无 `class_name`**：不要写 `is LabPage` / 类型标注 `LabPage`；用 `has_method()` 或直接 `Control`。
12. **中文引号与书写**：文档用中文标点；代码 / 配置 / 命令里的引号用 ASCII 直引号。
13. **别删 `.workbuddy`**；不要在个人目录做破坏性操作；不要 force push / amend。

---

## 8. 已知坑与经验（都是踩过的）

| 现象 | 原因 / 处理 |
| --- | --- |
| 写入的中文里混入孟加拉 / 乌克兰字符 | 用 `python tools/check_text.py` 检出后逐处改写；改完再跑一次 |
| `LabPage` 解析失败：`Could not resolve class "LabPage"` | `LabPage` 没有 `class_name`，别写 `is LabPage`；用 `has_method("_add_apparatus")` 之类 |
| 冒烟脚本卡住不退出 | 以 `--script` 方式探测失败时不会退出；统一改用 `.tscn` 场景 + `--quit-after 200000`~`300000`，输出重定向到 `.godot/*.log` |
| 冒烟提前结束、演示步骤没走完 | `--quit-after` 单位是**帧**；无头高速跑帧时 3600 帧会杀掉依赖真实计时的 `demo_plan`，给到 200000+ |
| 截图读不清 / 被属性面板挡住 | 叠加层读数胶囊用 `pill_dy` 上移（`-36` / `-52` 视内容行数）；改完重拍目检 |
| 器材互相遮挡 | 平面镜实验光屏放 30 cm 而不是 20 cm（20 cm 挡住虚像箭头）；隔音板放声级计右侧 `(205, 0)` |
| 采样重复点导致「多组数据」误判 | 步骤判定按去重后的不同 x / 组合数（如 `_distinct_x` / `_distinct_points`），不要只数点数 |
| 温度两条曲线同色 | 冰曲线用 `#0D9488`，水用 `#0284C7`；`series.more` 配 `legend` |
| 熔化时固体看不见 | `ChemLayer._draw_vessel` 的 `solid` 分支按 `chem.melt` 同时画液相 + 缩小上浮的固体堆 |
| 新 SVG 不生效 | 忘了 `python tools/gen_svg_assets.py` 后 `--import`，或忘了 import |
| `project.godot` 出现莫名改动 | 编辑器保存导致；`git checkout -- project.godot` |
| headless 截图失败 | 需要已登录且未锁屏的桌面会话；失败不重试超过 2 次，改 headless 冒烟验证并记录在 STATE |
| 页面缓存数据不刷新 | 主页 / 实验库实例被缓存复用，刷新逻辑放 `on_shown()`；`main.gd` 路由切换时调用 |

---

## 9. 下一步路线（接手后从这里挑，建议按顺序）

> 详细背景与示意落点见 `docs/REPORT-2026-12-24.md` §7 与 `STATE.md`「下一步」。

| 优先级 | 任务 | 关键落点 | 验收 |
| --- | --- | --- | --- |
| 1 | ~~**化学 · 酸碱中和滴定曲线**~~ ✅ 已完成（v0.17.0，D-057 ~ D-060：`burette / ph_meter`、中和当量 pH 模型、酚酞变色、pH–体积曲线、`neutralization_titration` 5 步 + 演示、`smoke_chem` 102 项） | `chemistry_module.gd` 加滴定管 / pH 计器材；`chemistry_solver.gd` 加中和当量模型（NaOH + HCl，pH 随滴加体积 S 曲线，指示剂变色区间与突跃）；`series()` 出 pH–体积曲线；新实验 5 步 + 演示；`smoke_chem` 扩断言 | 曲线突跃、指示剂变色、步骤判定、演示走完 |
| 2 | ~~**化学 · 更多反应与药品用量**~~ ✅ 已完成（v0.18.0，D-061 ~ D-064：反应引擎对象化（`ChemIon / ChemReagent` 子类 / `ChemRules / ChemFormula / ChemLibrary`）、稀硫酸 / 锌粒 / 碳酸钠溶液、碳酸盐分步与反滴、微溶钝化、H₂ 采集、`na2co3_hcl_order` 5 步、`zn_h2so4_hydrogen` 4 步、`smoke_chem` 174 项） | `modules/chemistry/chem_*.gd`；`chemistry_module.gd`；`chemistry_solver.gd`；`lab_page.gd` `_demo_order` | 冒烟 + 截图 `lab_chem_order / lab_chem_hydrogen` |
| 3 | ~~**P5 深化 · 报告分页与实验日期 / 教材目录上次实验标记 / 卡片一键继续**~~ ✅ 已完成（v0.19.0，D-065 ~ D-067：`ZPReport.build_html` 多页 `section.sheet` + 页码 + A4 打印分页、`experiment_date_of` 与设置「实验日期」、`TextbookRow / ExperimentCard`「上次实验」徽标与「继续实验」、实验库顶栏「继续上次实验」、主页与设置按板块统计、`smoke_teach` 78 项 / `smoke_ui` 65 项 / 截图 `library_continue`） | `core/report_writer.gd`、`app/core/app_state.gd`、`ui/dialogs/settings_dialog.gd`、`ui/pages/lab_page.gd`、`ui/pages/library_page.gd`、`ui/components/textbook_row.gd`、`ui/components/experiment_card.gd`、`ui/pages/home_page.gd` | 冒烟 + 导出报告 / 实验库截图 |
| 4 | **热学 · 比热容 / 热量计算题课型 & 水浴对比** | `thermal_module.gd` / `thermal_solver.gd`、新实验 | 冒烟 + 演示 |
| 5 | **电学 · 故障综合探究 / 电功率测量 / 滑动变阻器** | `modules/physics/physics_module.gd`、`circuit_solver.gd`（改节点电压矩阵） | 冒烟 + 电路截图 |
| 6 | **光学 · 光的折射与色散（水槽 / 玻璃砖 / 三棱镜）** | `optics_module.gd`、`optics_solver.gd`（新增折射分支，沿用 `rays / optics_marks`）；`gen_svg_assets.py` 新增插画 | 冒烟 + 截图 |
| 7 | **工程化** | `tools/run_tests.sh`（批量跑 9 个冒烟）、截图对比回归、Windows 导出预设 | 一条命令全绿 |

**开工前先读**：`docs/ARCHITECTURE.md`（架构与实现备忘）、`docs/DECISIONS.md`（D-068 是最近的设计：实验台实时运算与 `refresh_live` / `_ensure_running` / `_sync_scene_edit`；D-065 ~ D-067 报告分页与一键继续，D-061 ~ D-064 化学引擎对象化与核心原则）、`docs/REPORT-2026-12-24.md`（全貌与 §8 交接后补充）、`docs/wiki/模块开发指南.md`（新增模块 / 器材 / 实验 / 化学药品的示例）。

---

## 10. 交接 Checklist

- [x] 交接前 `main` 干净，代码基线 `c1fe186`；全部代码与文档已提交。
- [x] 9 个冒烟最后一次全绿（`smoke_optics` 132 项、`smoke_acoustics` 115 项、`smoke_thermal` 88 项 …）；`check_text.py OK`。
- [x] 截图 35 张在 `.godot/qa/`（不提交，运行 `qa_shot` 可重生成）。
- [x] `tools/gen_svg_assets.py` 可一键重生成全部素材（46 图标 + 2 手柄 + 31 器材 + 2 品牌）。
- [x] 文档同步到 `v0.16.0`；`docs/HANDOFF.md`（本文）与 `docs/REPORT-2026-12-24.md` 是入口。
- [ ] 接手人：本地跑一遍 §2 的四条命令确认环境可用。
- [ ] 接手人：选定 §9 的一个任务，按 §6.5 发版流程推进。

---

## 附录 A · 给下一位开发者的提示词（可直接复制）

> 同一份提示词也单独存放在 [`docs/NEXT-DEV-PROMPT.md`](NEXT-DEV-PROMPT.md)（附带可选任务示例），方便直接复制。

````text
你是「扎啤实验室 ZPLab」的接手开发者。项目在 /path/to/ZPLab，Godot 4.8（GDScript，GL Compatibility），
是一个对标 NOBOOK 的中学物理 / 化学 2D 虚拟仿真实验教学平台，目前 v0.16.0：5 个板块（物理 / 化学 / 光学 / 热学 / 声学）、
25 个实验、38 个器材定义，架构为「通用层 app/core/lab/ui + 学科模块 modules/<id>」，全部素材自绘 SVG。

开工前先读（按顺序）：
1. docs/HANDOFF.md（交接总纲：现状、接口、常见任务操作、避坑、下一步）
2. docs/REPORT-2026-12-24.md（当日全貌与后续建议）
3. docs/ARCHITECTURE.md 与 docs/wiki/模块开发指南.md（架构与扩展方式）
4. .workbuddy/memory/STATE.md 与 docs/DECISIONS.md 最后几条（D-054~D-056）

工作约定（必须遵守）：
- 每个任务完成后立即 git commit（feat/fix/docs/chore(scope): 描述），代码与文档同一个提交；不 amend、不 force push。
- 每次提交前同步文档：docs/devlog/<日期>.md（追加）、docs/DECISIONS.md（编号延续）、docs/ASSETS.md（若新增素材）、
  README.md、docs/ARCHITECTURE.md、docs/wiki/ 六页、docs/REPORT（阶段完成时）。
- 改中文文档或源码后必跑 `python tools/check_text.py`，必须 OK（历史上有非中文字符污染）。
- 提交前跑对应冒烟：`Godot_v4.8-stable_win64_console.exe --headless --path "/path/to/ZPLab" res://tools/smoke_<板块>.tscn --quit-after 300000`，
  收尾看 `*_RESULT OK`；改动通用层（ui / lab / core / app）时 9 个冒烟全跑。
- 需要看界面时用截图：`Godot_v4.8-stable_win64.exe --path "/path/to/ZPLab" -- --zp-shot=<name>`，输出 .godot/qa/<name>.png，
  截图后用图片查看工具目检；新增截图场景加在 tools/qa_shot.gd。
- 禁止使用 NB 实验室等商业素材；外部素材必须 CC0/OFL/MIT 并登记 docs/ASSETS.md，否则自绘（tools/gen_svg_assets.py 生成后 --import）。
- 不要把学科公式 / 器材名写进通用层：判定、演示脚本、overlay 数据都在 modules/<id>/ 里完成；通用层只认协议。
- 注意：ui/pages/lab_page.gd 的 LabPage 没有 class_name，不要写 is LabPage；不要提交 .godot/；不要动 .workbuddy/（项目记忆）
  和用户已开着的 Godot 编辑器；project.godot 出现编辑器格式噪声就 git checkout -- project.godot 恢复。
- 无人值守时不要向用户提问，自行决策并写入 docs/DECISIONS.md；遇到阻塞记录下来继续下一项可做的事。

本次任务：<在这里填你的目标，例如「完成 §9 优先级 1：化学酸碱中和滴定曲线」或「速度推进 §9 全部任务」>。

推进方式：先读 §6「常见任务操作手册」选对应配方（加器材三件套 / 加实验五件套 / 加板块 / 改通用层），
实现 → 冒烟 → 截图目检 → 同步文档 → 改 app/core/app_state.gd 的 APP_VERSION → check_text → commit → 更新 STATE.md。
完成后用中文简要汇报：改了什么、验证结果（冒烟项数 / 截图路径）、commit hash、下一步建议。
````

---

## 附录 B · 本次交接的提交锚点

- 最后功能提交：`d93256f`（v0.16.0 光学三期）
- 收尾报告提交：`c1fe186`（`docs/REPORT-2026-12-24.md` + README 导航）
- 当日完整提交历史：`git log --oneline --reverse`（27 个提交，v0.1.0 → v0.16.0）
- 原 2026-12-24 无人值守任务书：`git show ba655f2:docs/HANDOFF.md`

---

## 附：2026-12-25 追加备忘（v0.31.0，C1 批次 3）

- 化学 26 件器材：在 v0.27.0 的容器 / pH 试纸基础上新增 **点滴板** `spot_plate`（`wells` 属性 `spot::s1|…|s6`，胶头滴管逐孔取样：新药品 → 下一空孔，指示剂 → 最近非空孔，通用 `mix_states / state_info` 显色；`ChemistrySolver._spot_overlay()` 输出 `chem.wells`，`ChemLayer._draw_vessel` 的 `spot_plate` 分支绘制色滴）、**表面皿** `watch_glass`（`bowl` 浅弧，通用容器）、**试管架** `test_tube_rack`。
- 冒烟 `smoke_chem` 531 项；截图共 59 张（新增 `lab_chem_c1_aux`）；`AppState.APP_VERSION = "0.31.0"`。 此后 v0.32.0（D-084）又新增 **药匙** `scoop` / **镊子** `tweezers` 两件道具（`use_tool` → `_solid_tool_use()`：试剂瓶取药写 `tool.state`，容器加入走 `ReactionEngine.mix()` 并清空 `state`、置 `used`；分工由 `kind == "solid"` / `role == "金属"` 推导；属性定义 `hint` 字段供道具提示语；`_any_tool_action` 计入 `used`；`free_sandbox` 已预置两件道具；化学 28 件器材 / 道具 7 件，`smoke_chem` 551 项，截图 60 张，`APP_VERSION = "0.32.0"`）。
