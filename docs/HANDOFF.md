# 扎啤实验室 ZPLab · 交接文档（2026-12-24 无人值守开发）

> 本文档是给「明天早上开始的新对话」看的完整交接：背景、已确认决策、环境、现状、任务清单、工作规则。
> 实时进度以 `.workbuddy/memory/STATE.md` 为准；需求与架构以 `docs/ARCHITECTURE.md` 为准。

## 0. 一句话目标

在 **2026-12-24 08:00–18:00** 之间无人值守、持续推进 **扎啤实验室（ZPLab）**——对标 NB 实验室的中学物理/化学虚拟仿真教学平台（Godot 4.8，2D 写实插画风）。
**不设上限一路推进**：先把 P0 基础框架做扎实并演示通过，再按路线图继续 P1 物理·力学 → P2 物理·电学 → P4 化学板块；能走多远走多远，每完成一个任务立即 git commit。

## 1. 用户已确认的决策（不可擅自更改）

| 决策项 | 结论 |
| --- | --- |
| 明日目标 | **不设上限一路推进**（P0 → P1 → P2 → P4 …） |
| 美术/技术风格 | **2D 侧视写实插画风工作台**（不是 3D，不走扁平简约） |
| 自动工作时段 | **2026-12-24 08:00–18:00**，每 30 分钟唤醒一次（由外部定时任务触发新对话） |
| 素材来源 | **优先找高质量现成素材**（Godot 商店 / 互联网 CC0、免版权），不足或找不到时用自绘 SVG 补；所有外部素材必须记录来源与许可到 `docs/ASSETS.md` |
| 联网/安装 | 允许联网下载素材、查文档、用 CLI 安装 Python 库 / Godot 插件；允许使用电脑操控（最高权限）；遇到权限阻塞可跳过并记录，不要卡死 |
| Git | 在 `main` 分支直接提交；**每个任务完成即 commit**，信息用 `feat(scope): …` / `fix(scope): …` / `docs: …`；不要 amend / force push |
| 遇到疑问 | 用户全天不在。**不要停下来等用户**：按本文件与 `docs/ARCHITECTURE.md` 的原则自行决策，把决定与理由追加到 `docs/DECISIONS.md`，继续干活 |
| 模型偏好 | 首选 `deepseek v4.1 flash`；额度用尽时切换 `kimi k3.2 flash`，再不行 `mimo v2.6 pro`；都不可用则更新 STATE.md 后快速结束本次运行，等下一次唤醒重试 |

## 2. 环境与常用命令

- 工作区：`/path/to/ZPLab`（Git 仓库，`main` 分支）
- Godot：`D:\Program Files\Godot_v4.8-stable_win64\Godot_v4.8-stable_win64.exe`（GUI）与 `Godot_v4.8-stable_win64_console.exe`（控制台）。项目特征 `4.8` / `GL Compatibility`。
- 资源导入（写完 SVG/素材后必做）：
  `"/d/Program Files/Godot_v4.8-stable_win64/Godot_v4.8-stable_win64_console.exe" --headless --path "/path/to/ZPLab" --import`
- 无界面冒烟（检查脚本解析/启动报错）：`…_console.exe --headless --path "/path/to/ZPLab" --quit-after 3`（注意 `--quit-after` 单位是帧数；输出里 `SCRIPT ERROR` / `Parse Error` 即失败）
- 视觉自检（非 headless，需要桌面会话）：`…_console.exe --path "/path/to/ZPLab" -- --zp-shot=home`（截图输出 `.godot/qa/*.png`，可再用图片查看工具检查；若窗口无法创建就跳过视觉检查，改靠 headless 验证，并在 STATE 里记下）
- Godot AI MCP：会话里可能有 `mcp__godot-ai__*` 工具（当前编辑器开着本项目时可用；editor_state、editor_screenshot(source="game") 等）。不可用时不依赖它。
- 用户机器上还有 Godot 编辑器开着本项目：**不要关闭/重启用户的编辑器**，CLI 直接新开进程跑即可。
- Python：`python` 可用（Windows，Git Bash 环境）。自绘资源生成脚本：`python tools/gen_svg_assets.py`。
- `.workbuddy/` 已被 gitignore，不要删除；不要把 `.godot/` 提交进 git。

## 3. 当前仓库状态（截至 2026-12-23 深夜）

已提交：
- `48cfbe3` chore: 初始化 ZPLab Godot 工程与 Godot AI 插件（`addons/godot_ai`、`project.godot`、`icon.svg`、`.gitignore`、`.editorconfig`）
- `d1d79f6` docs: 补充架构设计、目录结构与路线图（`README.md`、`docs/ARCHITECTURE.md`）

**尚未提交的进行中文件**：
- `tools/gen_svg_assets.py` —— 自绘素材生成脚本，已完成编写但**还没运行**。内含：40 个 UI 线性图标（`assets/icons/*.svg` + 滑块手柄）、`assets/brand/logo.svg`、`assets/brand/hero.svg`、12 个器材插画（`assets/apparatus/`：inclined_plane、cart、spring_scale、battery、bulb、switch、beaker、test_tube、alcohol_lamp、iron_stand、thermometer、balance）。其中物理 6 件、化学 5 件 + 天平（通用/化学）。

**还没有任何应用代码**：`app/`、`core/`、`ui/`、`lab/`、`modules/`、`tools/qa_shot.gd` 均未创建；`project.godot` 未改（`run/main_scene` 尚未设置）。

现有 `project.godot` 关键点：`config/name="ZPLab"`、`features=("4.8","GL Compatibility")`、autoload 仅有 `_mcp_game_helper`、stretch mode `canvas_items` / aspect `expand`。主场景需新建为 `res://app/main.tscn` 并写入 `run/main_scene`。

> 注意：`tools/gen_svg_assets.py` 由昨晚的助手写好后用户喊停，**未经验证**（Python 字符串拼接可能有语法或格式错误）。第一步先运行它并检查产出 SVG 是否合法（用 `python tools/gen_svg_assets.py`，报错就修；再用 Godot 导入验证能加载）。

## 4. 详细任务清单（按顺序推进，每项完成即提交）

> 括号内为建议 commit 信息。每完成一项：改 `STATE.md` → `git add -A && git commit` → 再开始下一项。
> 验收以「headless 启动无脚本错误 + qa 截图可看（桌面会话可用时）」为准。

### 阶段 P0 · 基础框架（必须先完成）

**T01 生成并导入自绘素材**（`feat(assets): 生成品牌、图标与器材矢量资源`）
- 运行 `tools/gen_svg_assets.py` 生成全部 SVG；`--import` 导入；确认 `assets/icons` 图标、`assets/brand`、`assets/apparatus` 可被 Godot 加载（可写临时脚本或看 `.godot/imported` 生成）。
- 保留生成脚本以便复现。

**T02 主题与 UI 工厂**（`feat(ui): 建立 ZP 主题、色板与 UiKit`）
- 新建 `ui/theme/palette.gd`（`class_name ZPPalette`，色板常量）、`ui/theme/zp_theme.gd`（`class_name ZpTheme`，`static func build() -> Theme`，构建 Label/Button/PanelContainer/LineEdit/HSlider/ScrollBar 等样式与类型变体：H1/H2/H3/Caption/Muted/Overline，Primary/Soft/Ghost/Dark/DarkIcon/Icon/Chip/Tab 等按钮，Card/SideLeft/SideRight/TopBar/StatusBar/OverlayBar/Toast/Dialog 等面板）、`ui/ui_kit.gd`（`class_name UiKit`：色板快捷访问、图标加载 `icon(name, color, size)`、`btn(text, icon_name, variation)`、`label(text, variation)`、`badge(text, bg, fg)`、`icon_btn(icon_name, tooltip)` 等工厂）。
- 设计规范见 `docs/ARCHITECTURE.md` 第 5 节（浅色教学风 `#EEF2F7/#FFFFFF`、墨蓝顶栏 `#0F1B2D`、品牌琥珀 `#F59E0B`、物理蓝 `#2563EB`、化学绿 `#10B981`；字体用 `SystemFont` 中文栈：Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Noto Sans CJK SC → WenQuanYi Micro Hei；圆角卡片 16/按钮 10/画布 14）。
- 图标为白色描边 48px，运行时用 `modulate` 着色；`icon()` 用 `ImageTexture` 或 `Texture2D` + `modulate` 均可（按钮图标颜色也可通过主题 `icon_normal_color` 等设置）。

**T03 核心单例与模块接口**（`feat(core): 新增事件总线、应用状态、路由、模态与历史栈`）
- `app/core/event_bus.gd`（Autoload `EventBus`：`toast_requested(text)`、`setting_changed(key, value)` 等信号）
- `app/core/app_state.gd`（Autoload `AppState`：`version="0.1.0"`、设置项 `show_grid/snap_to_grid/animations` 的 `user://settings.cfg` 读写、`set_setting(key, value)`、模块注册表 `register_module(m)` / `get_module(id)` / `module_order`，启动时注册 PhysicsModule、ChemistryModule）
- `app/core/router.gd`（Autoload `Router`：`route_changed(route, params)`、`navigate(route, params={})`、`current_route`）
- `app/core/modal.gd`（Autoload `Modal`：`attach(canvas_layer)`、`open(title, content:Control, width:=460)`、`close()`，自建半透明遮罩 + 居中 Dialog 卡片）
- `app/core/lab_module.gd`（`class_name LabModule extends RefCounted`：字段 `id/name/short_name/tagline/description/icon/accent/status/categories/apparatus/experiments`，方法 `find_apparatus(id)`、`find_experiment(id)`、`apparatus_in(category)`）
- `core/history.gd`（`class_name ZPHistory extends RefCounted`：`record(label, redo_fn, undo_fn)` 入栈并执行、`undo()`、`redo()`、`can_undo/can_redo`、上限 100、变化信号 `changed`）
- 模块接口与数据结构严格按 `docs/ARCHITECTURE.md` 第 4.1 节。

**T04 应用入口、主页与实验库**（`feat(ui): 搭建应用入口、主页与实验库页面`）
- `app/main.tscn`（根 Control 全屏 + 脚本 `app/main.gd`，含 `PageHost`、`ToastLayer`）：`_ready` 设置 `theme = ZpTheme.build()`、注册模块、连接 `Router.route_changed` 切换页面、显示 Toast；`project.godot` 写入 `run/main_scene="res://app/main.tscn"`、窗口 1440×900（windowed）、保留 `_mcp_game_helper`。
- `ui/pages/home_page.gd`：顶栏品牌区（Logo + 「扎啤实验室」+ 副标题 + 实验库/设置按钮）；Hero 横幅（`ui/components/hero_banner.gd` 自绘墨蓝渐变圆角 + `assets/brand/hero.svg` + 标题「把整个实验室搬进屏幕」+ 主/次按钮：进入物理实验室、浏览实验库）；板块卡片（物理·可进入；化学·即将上线，点击 toast 提示）；「推荐实验」卡片网格（来自模块注册表，点击进入实验台并加载该实验布局）；通用能力小标签条；页脚版本信息。
- `ui/pages/library_page.gd`：返回按钮、标题「实验库」、搜索框（按标题/标签/章节过滤）、模块筛选 Chips（全部/物理/化学）、难度 Chips；实验卡片网格（`ui/components/experiment_card.gd`：标题、章节、难度、时长、简介、标签、状态）；点击可用实验跳转 `Router.navigate("lab", {"module": id, "experiment": exp_id})`；化学实验显示「即将上线」禁用样式。
- 页面切换加 0.15~0.2s 淡入（尊重 `animations` 设置）。
- `assets/brand/hero.svg` 是昨晚写的，如观感不好可调整或改用器材 SVG 组合。

**T05 实验台工作区**（`feat(lab): 实现实验台画布、器材交互与工作台壳层`）
- `lab/apparatus_node.gd`（`class_name ApparatusNode extends Node2D`）：`setup(def)` 从定义创建 Sprite2D（SVG 纹理按 `def.size` 适配居中）；`props` 存实际参数值；`set_selected(v)`、`hit_test(world_point)`（矩形按尺寸加约 6px 余量）、`set_prop(key, value)`、`serialize()`；`_draw` 始终绘制名称小字（选中时琥珀色加粗），选中时画圆角琥珀描边 + 四角白色小方块手柄 + 轻微高亮底色。
- `lab/lab_canvas.gd`（`class_name LabCanvas extends Control`）：自绘圆角画布底色（`#F8FAFC` + 边框）与网格（细线 32px `#E6ECF4`、主网格 160px `#D3DDE9`）；`world: Node2D` 承载器材，世界原点初始在画布中心（画布尺寸变化时保持中心，用 `pan` 偏移记录）；滚轮以指针为中心缩放（0.4–2.2×，限制范围）；中键拖动或「平移工具」左键拖动平移；左键（选择工具）点击器材选中、拖动移动（吸附 8px，可开关）、点空白取消选中；`_can_drop_data/_drop_data` 接收左侧器材卡片拖放（`{"kind":"apparatus_def","id":...}`），发 `apparatus_dropped(def_id, world_pos)`；信号 `selection_changed(node)`、`apparatus_count_changed(count)`、`zoom_changed(z)`、`drag_finished(node, from_pos, to_pos)`；方法 `add_apparatus(def_id, pos)`、`remove_node(node)`、`duplicate_node(node)`、`serialize() -> Array`、`clear()`、`zoom_in()/zoom_out()/reset_view()`、`set_grid_visible/set_snap_enabled`、`screen_to_world()`；`tool` 属性 `"select"/"pan"`；空状态提示（居中虚线卡片「从左侧拖入器材开始实验」）由页面或画布提供。
- `lab/lab_page.gd`：全屏页面，`func setup(params: Dictionary)` 接收 `{module, experiment}`：
  - 顶栏（墨蓝 58px）：返回（回主页）、品牌小 Logo、模块徽章（色点+名称）、实验标题、撤销/重做、重置、保存、打开、运行/暂停（琥珀主按钮）、全屏、设置
  - 左侧器材库（292px）：标题+数量、搜索框、分类 Chips、两列器材卡片网格（`ui/components/apparatus_card.gd`：插画 60px、名称、分类；悬浮高亮、点击添加、支持 `_get_drag_data` 拖拽预览）、底部提示
  - 中间：`LabCanvas`（外留 12px 边距）+ 画布左上浮动工具条（选择/平移/放大/缩小/适应视图/显示网格开关，使用 `OverlayBar` 面板）
  - 右侧面板（316px）：三个切换页签「属性 / 步骤 / 记录」。属性页：未选中时显示实验概述（标题、简介、模块、操作提示）；选中时显示器材图标、名称、分类、说明、可编辑参数（`type="float"` 用 HSlider + 数值标签，拖动结束记录一步撤销；`type="bool"` 用开关按钮；index.html 的 `unit` 显示单位）、底部「复制」「删除」按钮。步骤页：实验 `steps` 编号列表（可点击勾选完成状态，仅本地状态）。记录页：数据表格表头（序号/项目/数值/单位）+ 空状态说明（「模拟内核接入后自动记录」）+ 禁用的导出按钮。
  - 底部状态栏：状态点+文本（就绪/运行中）、模块与实验名、吸附状态、缩放百分比、器材数量
  - 交互逻辑：添加/移动/删除/复制/改参数/重置都经 `ZPHistory` 记录；`Ctrl+Z` 撤销、`Ctrl+Y`（或 Ctrl+Shift+Z）重做、`Ctrl+S` 保存、`Delete/Backspace` 删除选中、`Esc` 取消选中或关弹窗；撤销重做后刷新属性面板与选中框
  - 保存：写入 `user://experiments/<安全文件名>.zplab`（JSON 格式见架构文档 4.3），Toast 提示；打开：`Modal.open` 列出 `user://experiments/*.zplab`，点击加载并覆盖当前画布（可撤销或先确认）。重置：确认后恢复初始布局。
  - 运行按钮：当前阶段先做壳（切换运行/暂停外观、状态栏「运行中」、首次点击 Toast「模拟内核将在后续任务中接入」）；P1 阶段替换为真正驱动 Solver。
  - 设置：`ui/dialogs/settings_dialog.gd` 生成设置内容（网格/吸附开关、关于信息：版本、引擎、板块状态），放在 `Modal.open` 中；变更即时写 `AppState.set_setting` 并由 `EventBus.setting_changed` 驱动画布与页面。
- `ui/components/apparatus_card.gd`、`ui/components/experiment_card.gd`、`ui/components/hero_banner.gd`。
- 精简版交互亮点（正反馈）：添加器材时 0.15s 缩放/弹入（可关）；Toast 提示「已添加 斜面」。

**T06 学科模块与示例数据**（`feat(modules): 接入物理与化学板块注册及演示实验`）
- `modules/physics/physics_module.gd`（`class_name PhysicsModule extends LabModule`）：`id="physics"` 名称「物理实验室」、状态 `available`、强调色 `#2563EB`、图标 `res://assets/icons/atom.svg`、分类 `["力学","电学"]`（可扩展）、器材：
  - 力学：斜面（参数 倾角 5–60° 默认 30、摩擦系数 0–0.8 默认 0.2）、小车（质量 0.1–5kg 默认 0.5）、弹簧测力计（量程 1–10N 默认 5、分度值 0.1/0.2/0.5 默认 0.2）
  - 电学：电池组（电压 1.5–12V 默认 3、内阻 0–2Ω 默认 0.5）、小灯泡（额定电压 1.5–12V 默认 2.5、额定功率 0.1–5W 默认 0.75）、开关（闭合 bool 默认 false）
  - 预设实验（至少 3 个）：`intro_mechanics`「认识力学实验器材」（斜面+小车+弹簧测力计布局）、`intro_circuit`「认识电学实验器材」（电池+灯泡+开关布局）、`hooke_law`「探究弹簧弹力与形变量的关系」或「探究小车速度随时间变化的规律」（先做布局+步骤，P1 接入计算）。每个实验含 `id/title/chapter/difficulty/minutes/tags/summary/steps/layout`。
- `modules/chemistry/chemistry_module.gd`（`class_name ChemistryModule`）：状态 `coming_soon`、强调色 `#10B981`、图标 flask；规划器材列表（烧杯、试管、酒精灯、铁架台、温度计、托盘天平，使用已生成插画），`experiments` 可为空或放 1–2 个「即将上线」预告项；主页点击时提示「化学板块正在建设中」。
- 主页/实验库/实验台全部数据驱动，不硬编码学科。

**T07 视觉与冒烟验证**（`chore(qa): 增加页面截图自检并修正界面问题`）
- `tools/qa_shot.gd`：当启动参数含 `--zp-shot=home|library|lab|lab_select|lab_settings` 时，自动导航并在渲染数帧后把视口截图存到 `res://.godot/qa/<name>.png`（用 `get_viewport().get_texture().get_image().save_png(...)` + `await RenderingServer.frame_post_draw`），打印 `QA_SHOT <绝对路径>` 后退出；`main.gd` 仅在检测到该参数时才加载它。lab 场景自动加载物理模块第一个演示实验；`lab_select` 额外选中第一件器材并展示属性面板。
- 用图片查看工具实际查看截图，修掉明显的布局截断、文字溢出、对比度不足、默认控件漏样式（如滚动条、LineEdit 聚焦框）等问题。若桌面窗口不可用，至少保证 headless 启动无报错，并在 STATE.md 说明。

**T08 P0 收尾**（`docs: 更新 README 与架构文档至 v0.1.0 状态`）
- 跑通 `home / library / lab / lab_select / 撤销重做 / 保存后再加载` 的自动化或手工脚本化验证（可写 `tools/smoke_test.gd` 在 headless 下实例化页面并断言关键节点存在、调用添加/删除/保存/撤销方法不报错）；截图存档到 `.godot/qa/`；更新 README 进度与 ARCHITECTURE 路线图状态；**补齐 `docs/wiki/` 全部页面与 `docs/devlog/2026-12-24.md`**；`STATE.md` 标记 P0 完成。

**T00 过程记录与 Wiki 骨架**（随第一个任务一起建立，`docs: 建立开发日志与 Wiki 骨架`）
- 创建 `docs/wiki/Home.md`、`快速开始.md`、`用户手册.md`、`开发指南.md`、`模块开发指南.md`、`常见问题.md` 的初始版本（可先写框架与已确定的内容，随开发持续填充）；创建 `docs/devlog/2026-12-24.md`（先写一条「今日计划」）；创建 `docs/DECISIONS.md`、`docs/ASSETS.md` 初始条目；README 增加 Wiki 导航链接。

### 阶段 P1 · 物理模拟内核（P0 完成后按时间推进）

- `core/simulation/solver.gd`（`class_name LabSolver` 或接口约定：`setup(module, experiment, nodes)`、`step(delta)`、`readings()`、信号/属性 `running`、`reset()`）；在 `LabPage` 运行按钮与 `_process` 中驱动，暂停/重置/单步都要可用；`AppState.modules` 与 `LabModule.create_solver(...)` 可选实现。
- **力学**：斜面+小车（重力分解、支持力、摩擦力、加速度、v-t 数据）、弹簧测力计（胡克定律 F=kx、量程超限提示、读数指针随受力变化）；画布上可选显示受力箭头/速度矢量（简单 2D 矢量绘制）；参数面板与模拟双向绑定；运行后将数据按时间写入「记录」页（表格 + 简易折线图可后续）。
- **电学**：简单串/并联电路求解（欧姆定律；电池电压内阻、灯泡电阻由额定值计算、开关通断、电流表/电压表读数可选）；小灯泡亮度随功率变化（自发光/透明度）；导线连接可先做简化「插槽连线」（点击端子连到另一端子）而不是自由拖线，后续再升级。
- 每完成一个子能力就单独提交并更新文档与 STATE。

### 阶段 P2/P4 · 继续推进（时间允许时）

- P2：物理电学完整化（电压表/电流表器材、故障模拟如断路短路、电路数据记录与导出 CSV）。
- P3（若有余力）：光学（光具座/凸透镜成像）或热学。
- P4 化学：把 `ChemistryModule` 从 `coming_soon` 升级为 `available`；器材（试管、烧杯、酒精灯、铁架台、温度计、天平）可拖入；药品库面板；反应规则引擎（如碳酸钙+稀盐酸产生 CO2 气泡、酸碱指示剂变色、沉淀生成）；现象动画与数据记录。
- 任何时刻优先保证 `main` 可启动、可演示；半成品入口要隐藏或标注「即将上线」。

### 收尾（18:00 最后一次运行，或全部目标完成时）

- 确认工作区干净（`git status` 无未提交改动），所有测试通过。
- 写 `docs/REPORT-2026-12-24.md`：完成的功能清单（对应提交）、如何运行与操作、截图路径、遇到的问题与跳过项、后续建议。
- 更新 `README.md` 进度与 `docs/ARCHITECTURE.md` 路线图状态。
- `STATE.md` 顶部写 `STATUS: FINISHED`，并保留后续待办。

## 4.5 过程记录与文档 / Wiki（用户明确要求：开发时同时记录过程，完善 doc 和 wiki）

每完成一个任务（提交代码的同一个 commit 里），必须同步产出过程记录，**代码和文档一起提交**：

- **开发日志** `docs/devlog/2026-12-24.md`（每天一个文件，追加式）：每条记录包含 时间、任务号、做了什么、关键决策/踩坑、验证方式与结果、对应 commit hash。每次唤醒结束时至少补一条。
- **决策记录** `docs/DECISIONS.md`：每个自行拍板的设计/技术选择一行一条（背景 → 决定 → 理由 → 影响），陌生后来者可追溯。
- **素材台账** `docs/ASSETS.md`：所有外部素材与字体的来源、作者、许可；自绘资源也列出生成脚本位置。
- **Wiki** `docs/wiki/`（Markdown，随仓库提交）：
  - `Home.md`（目录导航 + 项目一句话简介 + 当前版本与进度）
  - `快速开始.md`（环境、启动方式、操作与快捷键）
  - `用户手册.md`（主页、实验库、实验台、器材库、属性/步骤/记录、保存打开；随功能持续补充）
  - `开发指南.md`（目录结构、分层约定、运行与 headless/截图验证命令、提交规范）
  - `模块开发指南.md`（`LabModule` / 器材定义 / 实验预设 / Solver 接口；以物理模块为示例，写完 P1 后更新为真实接口）
  - `常见问题.md`（导入失败、字体、截图权限、日志位置等）
- **功能/路线图同步**：`README.md`、`docs/ARCHITECTURE.md` 的进度与路线图状态、`docs/REPORT-2026-12-24.md` 在阶段完成时更新；`docs/wiki/Home.md` 保持与代码一致。
- 过程记录要写「为什么」和「验证结果」，不要粘贴大段代码或工具原始输出。

## 5. 素材获取规范（用户要求：优先找高质量现成素材）

1. 先看现有自绘 SVG 是否够用；追求更高质量时优先从 **CC0 / 免版权** 来源找实物风格的器材图（例如 Kenney、OpenGameArt、Wikimedia Commons、SVG Repo 等），也可查询 Godot Asset Library；用 `curl` / WebFetch 下载，注意体积与格式（SVG 可直接用，PNG 尽量透明底、分辨率 ≥ 512px）。
2. **禁止**直接使用 NOBOOK / NB 实验室或其它商业软件的素材、截图、商标、UI 复刻；只做功能与体验层面的参考。
3. 每个外部素材都必须写入 `docs/ASSETS.md`：文件名、来源 URL、作者、许可协议（必须允许教育/商业复用；不确定就不用）。字体同理（若引入外部字体需说明许可）。
4. 下载失败/许可不明 → 直接回退到自绘 SVG，不要卡住。
5. 新的自绘资源继续更新 `tools/gen_svg_assets.py` 以保持可复现。

## 6. 每次唤醒（新对话）的标准动作

1. 读 `.workbuddy/memory/STATE.md`、`.workbuddy/memory/MEMORY.md`、`docs/HANDOFF.md`（本文档）与本日工作日志。
2. 若 STATE 顶部为 `STATUS: FINISHED` 或 `STATUS: STOPPED`：什么都不做，直接简短说明后结束。
3. 若存在 `LOCK_UNTIL` 晚于当前时间的运行中标记且未过期（< 25 分钟）：说明「上一轮仍在进行中」并退出，不并发写入。
4. 把 `LOCK_UNTIL` 设为当前时间 + 25 分钟，写入开始时间；`git status` 看工作区是否干净（不干净先判断是否上一轮中断留下，验证后继续或提交）。
5. 从 STATE.md 的「下一步」与本文档任务清单中选择**下一个未完成任务**，小步执行：实现 → 验证（headless / 截图）→ 更新 STATE.md（已完成、下一步、阻塞项、时间）→ **写过程记录**（`docs/devlog/2026-12-24.md` 追加、必要的 `docs/DECISIONS.md`/`docs/ASSETS.md`/`docs/wiki/`/README/ARCHITECTURE 更新）→ `git add -A && git commit`（代码与文档同一提交）。
6. 单次运行内可连续完成多个任务；接近 18:00 或上下文/额度受限时，把当前半成品整理到可提交状态（或明确回滚未验证的坏改动），更新 STATE，再做收尾动作。
7. 不向用户提问；不执行破坏性操作（不 `rm -rf` 个人目录、不 force push、不改 `.workbuddy` 之外的用户私有文件）。
8. 所有权限阻塞、失败尝试都记入 `STATE.md` 的「阻塞/跳过」区，然后继续下一个可做的任务。

## 7. 风险与注意

- **桌面会话**：视觉截图依赖已登录且未锁屏的桌面会话；若截图失败，不要反复尝试超过 2 次，记录后改用 headless 冒烟验证继续开发。
- **Godot 导入**：新资源或新 class_name 后先跑 `--import` 再运行/测试，否则 `class_name` 缓存可能缺失。
- **GDScript 4.8 注意**：`@onready`、类型化数组、lambda 捕获循环变量、`Callable` 存进 Dictionary、`Theme.set_type_variation` 用法按 4.x 语法；避免 `await` 在 `_ready` 里漏写导致时序问题。
- **中文渲染**：系统字体栈 `SystemFont` 在 Windows 上通常可用微软雅黑；若某处缺字，加 `"Microsoft YaHei"` 回退。
- **保存路径**：`user://` 在 Windows 为 `%APPDATA%\Godot\app_userdata\ZPLab\`。
- **时间**：定时任务只覆盖 08:00–18:00；18:00 之后不会再被唤醒，务必在最后一次运行完成收尾报告。
