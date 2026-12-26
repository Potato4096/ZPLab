# 决策记录 DECISIONS

> 自行拍板的设计/技术选择逐条记录：背景 → 决定 → 理由 → 影响。新条目追加在末尾。

## D-001 自绘 SVG 优先，外部素材作为补充
- **背景**：用户要求优先找高质量现成免费素材，同时禁止使用 NB 实验室等商业素材；无人值守期间下载渠道与许可校验成本高。
- **决定**：视觉资源先以 `tools/gen_svg_assets.py` 自绘的 2x 光栅 SVG 为基线完成 P0；后续有明确收益时再补充 CC0 素材并登记到 `docs/ASSETS.md`。
- **理由**：保证离线、无版权风险、风格统一。
- **影响**：所有 SVG 可随时由脚本复现，修改样式只需改脚本重跑并 `--import`。

## D-002 图标采用白色描边 + 运行时 modulate 着色
- **背景**：同一套线性图标需要用在墨蓝顶栏（白色）、浅色面板（墨蓝 / 灰）、主按钮（白色）等不同背景。
- **决定**：图标 SVG 统一 `#FFFFFF` 描边，UI 中用 `UiKit.icon(name, color, size)` 加载并按需 `modulate`。
- **理由**：一套资源适配所有场景，按钮图标颜色由 `ZpTheme` 的 `icon_normal_color` 等控制。
- **影响**：新增图标只需在生成脚本里加一条路径定义，无需多色变体。

## D-003 字体使用 SystemFont 中文栈，不打包字体文件
- **背景**：需要简体中文清晰渲染，同时避免引入体积大、许可见外核对的字体文件。
- **决定**：主题中以 `SystemFont` 配置回退栈：`Microsoft YaHei UI / Microsoft YaHei / PingFang SC / Noto Sans CJK SC / WenQuanYi Micro Hei`。
- **理由**：Windows 自带微软雅黑，跨平台也有回退；无需管理字体许可。
- **影响**：若某平台缺字，记入 `docs/wiki/常见问题.md`。

## D-004 存档格式 `.zplab` 采用 JSON，存放于 `user://experiments/`
- **背景**：需要可读、可迁移、便于手工调试的存档。
- **决定**：遵循 `docs/ARCHITECTURE.md` 4.3 节：`format / version / module / experiment_id / title / saved_at / apparatus[{def, pos, props}]`；文件名使用实验标题的安全名，重名覆盖。
- **理由**：格式简单、可直接文本查看，后续模拟内核需要持久化时升 version 增加字段即可。
- **影响**：Windows 下路径为 `%APPDATA%\Godot\app_userdata\ZPLab\experiments\`。

## D-005 运行按钮在 P0 只做壳，P1 接入 Solver
- **背景**：模拟内核不在 P0 范围，但界面需要完整工作流占位。
- **决定**：运行按钮切换运行 / 暂停外观与状态栏文本，首次点击提示「模拟内核将在后续任务中接入」；`LabModule.create_solver()` 预留接口，P1 实现。
- **理由**：先把壳层做稳，P1 只需在 `LabPage` 的 `_process` 里驱动 `solver.step(delta)` 并读取 `solver.readings`。
- **影响**：P1 替换运行逻辑时不需改动布局与状态栏结构。

## D-006 撤销/重做命令必须操作对象引用，不依赖捕获的局部变量
- **背景**：实测 Godot 4.8 的 lambda 按值捕获局部变量（Dictionary/Array 也得到副本），若命令闭包直接修改外层数字或容器，外部看不到变化。
- **决定**：`ZPHistory.record(label, redo, undo)` 入栈时先执行 `redo`（带 `_applying` 守卫）；所有命令闭包只调用 `ApparatusNode` / `LabCanvas` / `LabPage` 等对象上的方法或修改其属性，不捕获并改写外层原始变量。
- **理由**：对象引用天然共享，撤销/重做与直接操作走同一条代码路径，避免状态不同步。
- **影响**：`LabPage` 中「添加 / 删除 / 复制 / 移动 / 改参数 / 重置」统一写成 `history.record(label, func(): do_xxx(), func(): undo_xxx())`。

## D-007 化学模块以 coming_soon 状态注册并保留完整数据结构
- **背景**：P4 才实现化学反应引擎，但主页与实验库需要展示化学板块入口且通用层不能写死学科。
- **决定**：`ChemistryModule` 与物理模块同样继承 `LabModule`，`status="coming_soon"`，先填 6 件规划器材与 2 个预告实验；界面按 `is_available()` 显示「即将上线」禁用样式，点击只弹 Toast 提示。
- **理由**：数据驱动让主页 / 实验库 / 工作台无需改代码即可在 P4 升级为可用。
- **影响**：后续升级只需改 `status` 与实现器材交互、反应规则。

## D-008 页面懒加载并缓存实例，路由切换用淡入过渡
- **背景**：主页 / 实验库 / 实验台均为纯代码构建的 Control 页面，重复构建成本高且需要统一入口。
- **决定**：`app/main.gd` 维护路由此表与页面缓存（`home` / `library` / `lab`），首次进入时 `load(脚本).new()`；切换时移出旧页面、加入新页面并调用可选 `setup(params)`；`animations` 开启时做 0.16s 淡入。
- **理由**：页面间解耦，后续新增页面只需注册一条路由；实验台 `setup({module, experiment})` 与 CACHE 复用兼容。
- **影响**：页面脚本需继承 `Control` 并在 `_ready` 中自行铺满并构建界面；需要响应当前参数时实现 `setup(params)`。

## D-009 画布交互细节：吸附 8px、缩放 0.4–2.2×、节点撤销用 detach/attach
- **背景**：实验台需要稳定的撤销重做语义与直观的缩放平移；重建节点会让已入栈的命令闭包引用失效。
- **决定**：拖动吸附步长 8px（世界坐标），网格绘制 32px 细线 / 160px 主线（缩放小到不可读时自动省略细网格）；滚轮以指针为中心缩放并限制在 0.4–2.2×；撤销删除/添加时对同一 `ApparatusNode` 实例执行 `detach_node` / `attach_node` 而不销毁。
- **理由**：节点身份稳定，所有历史命令都可以安全地持有节点引用；重置/打开这类整体替换操作则清空历史后以「快照」为单步命令入栈。
- **影响**：新增涉及删除节点的操作必须走 detach/attach；`LabCanvas.restore` 只接受 `Vector2` 或 `[x, y]` 两种坐标形式。

## D-010 弹窗与 Toast 显式注入主题，不依赖控件树继承
- **背景**：`Modal` 与 Toast 层挂在 `CanvasLayer` 下，不是主界面 Control 的后代，拿不到 `main.gd` 设置的 Theme，实测弹窗回落为默认深色主题。
- **决定**：`Modal.attach()` 内为弹窗根节点设置 `ZpTheme.build()`；`main.gd` 创建 Toast 容器时同样赋值 `theme`。
- **理由**：CanvasLayer 上的全局浮层与页面视觉统一，且 Modal 作为 Autoload 可独立工作。
- **影响**：后续新增挂载在 CanvasLayer 上的全局控件时，必须显式设置主题。

## D-011 模拟求解器统一继承 LabSolver，模块只实现学科逻辑
- **背景**：P1 起实验台需要统一的运行、暂停、单步、采样与记录能力，而各学科求解逻辑差异很大。
- **决定**：`core/simulation/solver.gd` 定义 `LabSolver` 基类与协议（`setup / reset / start / pause / step / step_once / readings / series / overlay_for`），基类负责时间步进（单步上限 0.05 s）、按 `sample_interval` 采样、记录上限 120 条；学科模块实现 `_on_reset / _on_start / _step / _sample / series / overlay_for`，`LabModule.create_solver()` 返回实例或 `null`。
- **理由**：通用层只依赖稳定协议，电学 / 化学 / 光学后续只需新增求解器子类；暂停、单步、记录与叠加显示一次实现全学科复用。
- **影响**：`LabPage` 中运行按钮、单步按钮、`_process` 驱动、记录页与 CSV 导出均不出现学科公式；`solver == null` 时（如尚未接入内核的电学实验）给出 Toast 提示并保持就绪状态。

## D-012 受力矢量与读数通过 overlay 字典交给 ApparatusNode 自绘
- **背景**：受力箭头需要跟随器材位置与选中框，且不同器材的矢量数量、颜色、标签不同。
- **决定**：`LabSolver.overlay_for(node)` 返回 `{readout, warning, vectors: [{origin, dir, frac, label, color}]}`；`LabPage` 每帧 / 单步后写入 `node.set_solver_overlay()`，由 `ApparatusNode._draw()` 在器材局部坐标绘制箭头、读数胶囊与超量程红色警示；未 `start()` 前返回空字典。
- **理由**：Node2D 的局部坐标天然随拖动、缩放、弹入动画同步，画布层无需感知学科；叠加层与器材生命周期一致，节点删除时自动消失。
- **影响**：箭头长度由 `frac` 线性映射（16 + 32×frac），标签带白色描边；后续电学电流方向、化学气泡文字可复用同一通道或扩展字段。

## D-013 实验台状态变化时自动暂停并释放求解器
- **背景**：求解器创建时缓存器材引用与参数（如倾角、摩擦系数、质量）；运行中改参数、撤销重做、增删器材或打开存档会让结果失真。
- **决定**：`_apply_prop`（含滑块拖动结束、开关切换）、`_after_history`（撤销 / 重做）、器材数量变化（`_process` 对比 `solver.nodes.size()` 与 `canvas.get_nodes().size()`）、重置与打开存档时调用 `_stop_sim()`：暂停、置空 `solver`、清除所有叠加层并刷新记录页；改参数与撤销时 Toast 提示「实验台已变化，模拟已暂停」。暂停（保留现场）不释放求解器，再次点击运行可继续。
- **理由**：宁可要求用户重新点击运行，也不展示与当前装置不符的读数；释放求解器后下次运行按最新器材与参数重建。
- **影响**：后续电学接线变化同样应走 `_stop_sim()`；暂停与停止的语义保持区分。

## D-014 导线用「端子对」数据模型，绘制层实时读端点
- **背景**：电学实验需要把器材的接线柱连起来，且器材可自由拖动、缩放、撤销删除；若把导线画成静态几何路径，移动器材后需要同步更新，容易失效。
- **决定**：器材定义新增可选 `terminals: [{id, label, pos, color}]`（局部坐标）；`LabCanvas.wires` 只存 `{from_node, from_terminal, to_node, to_terminal}`（节点引用 + 端子 id），不存坐标。画布 `_draw()` 在 `queue_redraw` 时实时代入 `node.terminal_world(id)` 绘制；节点被移出画布时导线保留在列表中但不参与绘制与求解（`_live_wires()`），撤销删除节点后导线自动恢复。接线用「连线」工具依次点击两个接线柱（`wire_requested`），删除用右键点击导线（`wire_remove_requested`），由 `LabPage` 转为可撤销命令；撤销删线用 `insert_wire` 放回同一字典对象。存档写入 `wires: [{from, from_terminal, to, to_terminal}]`（器材下标），旧存档缺省为空。
- **理由**：导线天然跟随器材；数据模型与物理拓扑一一对应；不新增 Node 即可获得完整撤销 / 重做与存档能力。
- **影响**：新增可连线器材只需在定义里写 `terminals`；电学求解器通过可选 `set_wires(wires)` 接收实时导线表，通用层仍不感知学科。

## D-015 电路求解采用改进节点电压法（MNA），静态电路只求解一次
- **背景**：串联、并联、混联、电表内阻、短路 / 断路都需要统一而准确的求解，手写串并联化简规则容易漏情况且多电源 / 电表非理想时失效；同时电学是静态电路，不存在随时间演化的状态。
- **决定**：`modules/physics/circuit_solver.gd`（`CircuitSolver extends LabSolver`）用并查集把导线连通的接线柱合并为电路节点，元件建模为：电池 = 电动势 E 串联内阻 r 的支路（增加支路电流未知量）、灯泡 = R = U额² / P额、闭合开关与电流表 = 0.0001 Ω、电压表 = 1 MΩ，对每个连通分量取参考节点后做列主元高斯消元。结果在 `_on_start()` 求解一次，`overlay_for` 给出 readout / warning / glow，记录在开始时写入一组（运行期间不重复采样）。拓扑识别：每只灯泡电流都等于电源电流判为串联，多灯电流相等且小于干路电流判为并联，否则混联。短路判据：`Rext = U端 / I < 0.15 Ω` 或电池两接线柱被导线并为同一节点；断路判据：所有电池电流绝对值 < 1e-4 A。
- **理由**：MNA 对串 / 并联 / 混联 / 多电源统一成立；数值规模小（十几阶）可直接高斯消元，无外部依赖；把「电路静态」的语义写进求解器，避免记录页出现大量重复行。
- **影响**：后续加入电阻箱、滑动变阻器（按参数实时改 R）或电源反向只需扩展元件建模；`start_message()` 让求解器向通用层提供开始运行的 Toast 文案（通路 / 断路 / 短路）。

## D-016 电学现象通过 overlay 的 glow 字段与 TerminalLayer 呈现
- **背景**：灯泡亮度与开关通断需要随求解结果变化，但插画是静态 SVG；`ApparatusNode._draw()` 位于 Sprite2D 子节点之前，无法在插画之上画接线柱。
- **决定**：扩展 overlay 字典新增 `glow`（0~1.3，按 P / P额 线性映射并钳制）；`ApparatusNode.set_glow()` 在 `_draw()` 先画 5 层暖黄径向光晕（位于插画之后），并提亮 `_sprite.modulate`。接线柱、待连线高亮环与开关「闭合 / 断开」徽标交给子节点 `lab/terminal_layer.gd` 绘制（排在 Sprite2D 之后，天然位于插画上层）；开关 `closed` 属性变化或重建时刷新徽标，并在闭合时轻微染色插画。
- **理由**：不改动通用求解器接口结构（glow 是 overlay 可选字段，缺省 0），也不引入额外的着色器或贴图切换；节点局部坐标自动跟随拖动与缩放。
- **影响**：后续化学变色 / 气泡等叠加现象可继续扩展 overlay 字段（如 tint / particles），由 ApparatusNode 统一渲染。

## D-017 化学模块通过 LabModule 的可选字段与方法接入，通用层不出现化学名词
- **背景**：P4 需要药品库、容器状态与加药混合能力，但架构约定通用层（`ui/`、`lab/`）不得硬编码具体学科；后续 P3 光学等也可能有「内容物」概念。
- **决定**：`LabModule` 新增可选 `reagents: Array[Dictionary]`（默认空）与两个可选方法 `describe_content(state_id) -> Dictionary`、`mix_content(current_state, reagent_id) -> Dictionary`（默认返回空描述 / 不支持混合）。`ChemistryModule` 覆写两者并委托 `ReactionEngine`。`LabPage` 仅在 `module.reagents` 非空时显示左侧「器材 / 药品」切换、`ReagentCard` 卡片与「加入药品」历史命令（撤销 / 重做走 `_apply_prop` 同一条路径）。
- **理由**：数据驱动 —— 通用层只认「药品库 + 容器内容方法」，化学板块从 `coming_soon` 升级为 `available` 未改动物理模块与主页 / 实验库代码。
- **影响**：容器内容作为 `props.content`（字符串状态）自然获得撤销重做、复制、重置与存档能力；新增反应只改 `ReactionEngine` 数据表。

## D-018 容器状态用字符串状态表 + 两级规则推导，无现象组合记为 mix:<id>+<id>
- **背景**：烧杯 / 试管需要记录「里面有什么」，并支持先加 A 再加 B 或先 B 后 A、继续追加药品以及指示剂先变色再被中和等链式变化；同时状态要能随存档序列化。
- **决定**：`modules/chemistry/reaction_engine.gd`（`ReactionEngine`，纯静态数据与函数）：8 种药品各自是一个基础状态，状态表 `_states()` 描述名称、液体颜色、现象 `effect`（`""` 液体 / `solid` 白色固体 / `metal` 铁钉 / `bubbles` 气泡 / `precipitate` 蓝色沉淀 / `copper` 析出铜）、`gas_rate`、`precip_color`、`note`（含化学方程式）与组成 `parts`。混合 `mix(current, reagent)` 优先级：① 状态规则 `STATE_RULES`（如 `hcl_litmus` + `naoh` → `naoh_litmus`、`naoh_phen` + `hcl` → `hcl_phen`）② 两两规则 `PAIR_RULES`（与加入顺序无关，按 `parts` 判定，如 `caco3 + hcl → caco3_hcl`、`fe + cuso4 → fe_cuso4`）③ 无现象组合生成 `mix:<按字母序 id 用 + 连接>`（如 `mix:cuso4+hcl+water`），名称 / 颜色 / 说明由 `state_info()` 动态解析。
- **理由**：字符串状态可直接进 JSON 存档与历史快照；两级规则让「指示剂变色后再加酸碱」自然成立；`mix:` 语法保证任意药品组合都有确定的可序列化状态。
- **影响**：规则表现偏示意级（未知组合只记共存、不计算浓度与平衡）；新增反应只追加表项；测试见 `tools/smoke_chem.gd` `_test_rules()`。

## D-019 化学现象由 ApparatusNode.ChemLayer 自绘，器材 SVG 不预置液体与火焰
- **背景**：原化学器材 SVG 自带蓝色 / 绿色液体与火焰，无法呈现「空容器」「变色」「气泡」「沉淀」；父节点 `_draw()` 位于 Sprite2D 子节点之下，无法覆盖在插画之上。
- **决定**：`tools/gen_svg_assets.py` 中烧杯、试管、酒精灯改为空器材底图（仅玻璃 / 灯体 / 灯芯 / 刻度 / 高光），重新生成并导入。`ApparatusNode` 新增内嵌子类 `ChemLayer extends Node2D`，作为 `_sprite` 之后的子节点（位于插画之上、接线柱层之下）；`set_solver_overlay()` 把 overlay 同步给它，`_process` 推进 `phase` 并重绘。`ChemLayer` 按器材 `size` 与轮廓（烧杯 x±40u / 底 56u，试管 x±16u / 底 48u 并旋转 −16°）先铺浅色玻璃内腔遮住底图，再按 `chem.effect` 绘制：液体填色与液面高光、白色固体堆、金属铁钉、气泡（12 个白色圆 + 蓝色描边按相位上升）、蓝色絮状沉淀、铁钉表面红色铜、酒精灯三层火焰（外焰 / 内焰 / 光晕，随相位摇曳）。
- **理由**：状态与视觉一一对应，空容器即为空；全部为矢量绘制，无新增位图资源；不修改 `LabSolver` 既有字段，仅在 overlay 中新增可选 `chem` / `flame`；`ApparatusNode` 本身仍不引用任何化学类。
- **影响**：`overlay["chem"]` 是通用现象协议（`effect, color, precip_color`），后续学科可复用；改 `ChemLayer` 时注意它在 `_draw` 中用节点局部坐标，器材大小变化（如试管 90×150）会按 `min(w,h)/160` 自动缩放。

## D-020 化学求解器实时读取属性、未运行也预览现象；加热与采样模型
- **背景**：加药、加水、点燃 / 熄灭酒精灯都应立即看到现象与温度读数，而物理求解器在参数或器材变化时需要暂停以防读数失真（D-013）；两者语义不同。
- **决定**：`LabSolver` 新增 `live_props() -> bool`（默认 `false`），`ChemistrySolver` 覆写为 `true`：`LabPage._apply_prop` 在求解器 `live_props()` 为真时只刷新叠加层而不 `_stop_sim()`，因此运行中加药 / 点灯会继续采样；`_supports_content_preview()`（`module.reagents` 非空）时，改属性、撤销重做后会调用 `_preview_overlay()` 预创建 `ChemistrySolver` 并渲染叠加层，未运行即可看到颜色 / 气泡 / 火焰；`_toggle_run` / `_step_once` / `_preview_overlay` 在 `solver.nodes.size()` 与画布器材数不一致时重建求解器。`ChemistrySolver` 模型：初始温度 25 ℃；容器距任一点燃酒精灯 ≤ 240 px 视为加热，+6 ℃/s 至上限 85 ℃，否则 −0.8 ℃/s 回落；含气泡状态产生 CO₂ 2.4 mL/s，加热时 ×1.8；每 0.25 s 采样写入 `「<容器名>温度」`（℃）与 `生成 CO₂ 体积`（mL），并把首个容器的温度写入 `series()` 供折线图；温度计 overlay 显示 280 px 内最近容器的温度。
- **理由**：化学现象是状态映射而非随时间演化的物理量，实时读取属性最直观；预览求解器让「加药即见现象」；温度 / 气体体积用简单线性模型满足中学定量观察即可。
- **影响**：`_stop_sim()` 仍用于重置 / 打开存档 / 删除等场景；清理叠加层后 `_after_history` 会重新预览；物理 / 电学 `live_props()` 为 `false`，行为与 v0.3.0 完全一致（`smoke_sim` / `smoke_circuit` 回归通过）。


## D-021 光学独立成板块 OpticsModule，并在 LabModule 增加通用预览钩子 supports_preview()
- **背景**：`docs/ARCHITECTURE.md` 路线图把光学列在 P3，但 `PhysicsModule` 已有 8 件力学 / 电学器材，继续把光学器材塞进物理板块会让 `create_solver` 与分类体系越来越拥挤；同时光学与化学一样需要「未运行也能看到叠加现象（光路）」，而 v0.4.0 的预览条件写死为 `module.reagents` 非空。
- **决定**：新增 `modules/optics/optics_module.gd`（`OpticsModule extends LabModule`，`id="optics"`，名称「光学实验室」，accent `#7C3AED`，分类 `["光学元件", "光具座"]`，4 件器材 + 3 个实验），在 `AppState._register_builtin()` 注册为第 3 个板块；`LabModule` 新增 `supports_preview() -> bool`（默认 `return not reagents.is_empty()`，`OpticsModule` 覆写为 `true`），`LabPage._supports_content_preview()` 改为 `module.supports_preview()`。
- **理由**：以最小改动验证「新增板块不改通用层」——主页、实验库、工作台、记录页、CSV 导出全部零修改接入；预览语义从「化学药品库」抽象为模块能力。
- **影响**：主页 / 实验库 / 设置弹窗 / 主页页脚均改为遍历 `AppState.get_modules()` 渲染板块数量与状态；`smoke_core` 模块数断言更新为 3。后续新增热学、声学等板块按 `OpticsModule` 模式接入。

## D-022 光学坐标与薄透镜模型约定：1 cm = 8 px、符号约定与五种成像情形
- **背景**：光具座实验需要「像素位置 ↔ 厘米刻度」稳定对应，且画布恢复初始布局时会按 8 px 网格吸附节点坐标。
- **决定**：`OpticsSolver` 采用 `PX_PER_CM = V_PX_PER_CM = 8.0`，光具座尺寸 640×128 px 对应 80 cm（1 小格 = 1 cm），所有实验布局坐标取 8 的倍数（30 cm = 240 px、20 cm = 160 px、15 cm = 120 px、10 cm = 80 px、5 cm = 40 px）；光轴为凸透镜节点中心所在的水平线；光源必须在透镜左侧（否则 `wrong_side` 警示），u < 2 cm 视为过近；`u - f` 绝对值 ≤ 0.35 cm 判为 `at_focus` 不成像；否则 `v = u·f/(u−f)`（u > f 时 v > 0 为右侧倒立实像，u < f 时 v < 0 为同侧正立虚像），`m = |v|/u`，像高 = m × 物高；光屏清晰判据 `|v_screen − v| ≤ 0.35 cm`。
- **理由**：8 px/cm 让 1 cm 刻度与吸附网格天然对齐；首版 8.5 px/cm 时 255 px 被吸附为 256 px，导致测定焦距实验像距显示 19.9 cm 而非 20.0 cm。符号约定直接写进记录（虚像像距为负），便于学生理解实 / 虚像。
- **影响**：布局坐标若新增实验需保持 8 的倍数（或以 0.5 cm 为最小步长）；`overlay_for` 输出读数与提示全部由 `_compute()` 单一入口派生，`live_props()` 为 `true`，运行中移动器材 / 改焦距即时更新。

## D-023 光线与像叠加复用 ChemLayer 扩展字段（rays / optics_marks / pill_dy），LineChart 泛化为通用坐标轴
- **背景**：光学光路跨越多个器材（光源 → 透镜 → 光屏），但现有叠加层挂在单个 `ApparatusNode` 上；读数胶囊固定绘制在节点上方，光源 / 透镜 / 光屏距离较近（120–240 px）时互相遮挡；原 `LineChart` 只支持「t 为横轴、非负纵轴」。
- **决定**：所有光线与像标记统一以凸透镜节点局部坐标（原点 = 光心）输出到透镜 overlay 的 `rays: [{points, color, width, dashed, arrow}]` 与 `optics_marks: [{type:"arrow"|"dot", x, y, h, color, alpha, dashed, blur, glow, label}]`，由 `ApparatusNode.ChemLayer._draw()` 在插画之上绘制（实线 / 虚线折线、箭头头部、散焦光晕、焦点圆点与文字）；光屏节点输出自己的 `optics_marks`（清晰光晕 / 散焦光斑，像高显示封顶 46 px，真实像高见读数与记录）。实像倒立在光轴下方、虚像正立在光轴上方，约定 `h > 0` 为屏幕坐标向下；衬线方向由 `h` 符号决定。overlay 新增可选 `pill_dy` 微调读数 / 警示胶囊纵向位置（透镜 `-36`）。`LineChart.setup()` 增加可选 `x_label / x_unit / y_label`（默认 `t / s / v`，向后兼容），自动计算 x / y 范围并支持负值，绘制零线与范围标注；`series()` 通过 `x_label / x_unit / y_label` 提供轴信息。
- **理由**：不改动 `LabSolver` 既有字段，`rays` / `optics_marks` 为通用矢量叠加协议（后续热学箭头、声波可复用）；单点锚定的局部坐标自动跟随拖动与缩放；通用图表可直接显示 u–v 曲线（含虚像负值）。
- **影响**：`ChemLayer` 中 `chem` 为空时不再直接 return，先画 rays / marks 再画 chem；`_draw_optics_mark` 与 `_draw_ray` 只使用 ZPPalette / ZpTheme 字体，不引入新资源。

## D-024 拖动过程实时刷新叠加：LabCanvas.node_moved + LabPage._on_node_moved；光学记录只在装置变化时追加
- **背景**：化学 / 光学预览求解器只在 `_apply_prop` 与 `_after_history` 时刷新，拖动器材过程中叠加层停留在旧位置；光学装置静止时若每 0.5 s 无条件写记录会产生大量重复行。
- **决定**：`LabCanvas` 新增信号 `node_moved(node)`，在左键拖动节点位置变化时发出；`LabPage._on_node_moved()` 在未运行时若 `solver.live_props()` 为真则 `_apply_overlay()`，否则在 `_supports_content_preview()` 时 `_preview_overlay()`；`_on_drag_finished()` 在记录移动历史后同样刷新一次预览。`OpticsSolver` 采样周期 0.5 s，`_on_start()` 立即写入初始 4 项记录（物距 u / 像距 v / 放大率 m / 像高 h′）与首个 u–v 点，之后仅在状态签名 `{state, u, v, m, h, sharp}` 变化时追加记录与数据点；u=f 不成像或布局非法时不写记录，`series()` 少于 2 点返回空字典。
- **理由**：拖动光源 / 光屏或酒精灯时现象与光路即时跟随，符合「看到即所得」；记录对应每次有意义的装置状态，u–v 曲线描绘同一透镜在不同物距下的像距变化（如 u=30→v=15、u=20→v=20、u=15→v=30）。
- **影响**：运行中仍由 `_process` 每帧 `step` + `_apply_overlay` 刷新；`live_props()` 为 false 的力学 / 电学求解器不受 `_on_node_moved` 影响，回归测试全部通过。

## D-025 步骤自动判定由学科模块 `step_checks(experiment, ctx)` 提供，通用层只传上下文与展示进度
- **背景**：P5 要求「步骤自动打勾（如光学 u=2f 清晰成像、u<f 虚像；化学产生气泡）」并展示进度。让通用层判断学科条件会破坏分层；把条件写进实验数据 DSL 又需要提前设计一门规则语言，成本高且表达力有限。
- **决定**：`LabModule` 新增可选钩子 `step_checks(experiment, ctx) -> Array`，返回与 `experiment.steps` 对齐的 `[{done, hint}]`；`LabPage._step_context()` 只提供通用上下文（`nodes / running / started / readings / series / wires / left_mode / solver`）。物理、化学、光学模块各自实现条件；难点在求解器补充会话内观察标记（`OpticsSolver._saw_at_focus / _saw_virtual / _saw_sharp / _saw_equal` 与 `data_points()`、`ChemistrySolver.seen_states()`）。自动达成的步骤在 UI 中锁定不可手动取消（避免与判定冲突），未达成步骤展示 `hint` 提示，其余步骤仍可点击手动勾选；`LabPage._process` 在步骤页可见时每 0.25 s 评估一次，判定签名变化才重建面板。
- **理由**：与 v0.4.0 的 `reagents / mix_content` 同样走「模块提供语义、通用层只编排」；步骤文案保持纯字符串不改数据格式，向后兼容 `smoke_ui` 等既有测试。
- **影响**：观察类条件依赖本次求解器会话（重置 / 打开存档 / 停止后重建求解器会清空记忆，重新操作即可）；`ChemistrySolver.overlay_for()` 在返回前同步记录 `_seen_states`，否则未运行时加药后又改药会丢失「曾变红」这一事实。新板块只需实现 `step_checks` 即可获得进度条、自动打勾与报告中的「自动判定」标记。

## D-026 实验报告导出器 `ZPReport`（`core/report_writer.gd`）：自包含 HTML（内联 CSS + SVG 折线图）+ Markdown
- **背景**：P5 要求实验报告导出（Markdown / HTML，含布局、参数、记录表与图表）；桌面端需能直接打开查看、打印或转发。
- **决定**：新增纯静态类 `ZPReport`：`build_html(data)` 产出单文件 HTML（内联 CSS、内嵌 `<svg>` 折线图（复用与 `LineChart` 相同的坐标轴与负值处理逻辑）、步骤表带「自动判定」标签与未达成提示、器材参数表、记录表）；`build_markdown(data)` 产出 Markdown（`- [x]` 勾选列表、装置 / 数据表）；`export_report(data, dir, base_name)` 同时写出两份文件并返回路径。`LabPage._collect_report_data()` 把当前步骤（自动 + 手动）、器材坐标与格式化参数、`solver.readings()` 与 `solver.series()` 组装为通用字典；步骤页底部与记录页各提供导出入口，CSV 导出保持不变。文件写入 `user://exports/<实验名>_报告_<日期_时间>.html|.md`。
- **理由**：HTML 自包含（无外部字体 / 脚本 / 图片依赖）离线可用、可直接打印为 PDF；Markdown 便于粘贴到笔记或作业系统；报告器不引用任何模块类型，新增学科无需改报告代码。
- **影响**：`export_report` 测试写入 `user://exports/_smoke_teach/` 并回读校验后删除；未运行时也可导出（记录部分显示提示文案）。

## D-027 一键示例演示采用声明式动作脚本 `demo_plan(experiment)`，演示前重置初始布局且不污染撤销栈
- **背景**：P5 要求「一键示例演示（自动按预设演示步骤执行 / 引导）」。若把脚本写成 GDScript 闭包会与模块数据耦合、难以在无界面测试中审计；若每个动作都入撤销栈，用户点撤销会逐步倒放演示，体验怪异。
- **决定**：模块返回动作字典数组（`toast / wait / tab / left_mode / select / set_prop / move / mix / run / pause`），`LabPage` 用 `_process` 计时器顺序执行（非 wait 动作间隔 0.35 s）。启动演示时先 `_reset_to_initial()` 进入干净初态（记为一步可撤销的「重置实验」），随后动作直接操作节点 / 调用 `_apply_prop`，不入撤销栈；撤销 / 重做 / 重置 / 打开存档 / 切换实验 / 再次点击演示按钮都会 `_stop_demo()`。顶栏新增 `sparkles` 图标按钮与步骤页「一键演示本实验」按钮，演示中按钮文字变「停止演示」且图标高亮琥珀色。
- **理由**：声明式脚本可被自检直接驱动真实实验台验证（`smoke_teach` 测了光学 `intro_optics` 9.3 s 全流程与化学步骤达成）；`run` 复用 `_toggle_run()` 保证 Toast、记录与暂停逻辑一致；`wait` 时长按采样周期留足余量（光学 ≥0.6 s、化学 ≥0.7 s）。
- **影响**：当前为 11 个实验各写了演示脚本（物理 5、化学 3、光学 3）；`mix` 动作复用 `module.mix_content()`，`select` 支持 `index` 选第 n 个同类器材（如第二只烧杯）。`smoke_teach` 中若某实验脚本改动导致时长 > 18 s 需同步调整超时。

## D-028 版本号升至 v0.6.0，P5 教学能力作为独立阶段首批交付
- **背景**：路线图 P5 包含「教材同步目录、步骤评分、实验报告导出、账号与云同步」。在无人值守单轮内先交付核心教学闭环（判定 + 报告 + 演示），其余项需要产品决策或云服务，留待后续。
- **决定**：`AppState.APP_VERSION = "0.6.0"`；README / ARCHITECTURE / Wiki 同步标注 P5 首批已完成，路线图将 P5 拆为「首批已完成」与「P5 深化 · P3 延伸（规划中）」两行。不新增外部依赖与素材。
- **影响**：`smoke_teach` 成为第 7 个自检入口；后续若实现步骤评分，可在 `step_checks` 的 `hint` 上扩展权重字段；教材同步目录需要新的数据源，建议单独阶段设计。

## D-029 热学独立成板块 `ThermalModule`（第 4 个板块），验证「新增板块不改通用层」
- **背景**：P3 延伸可选热学 / 声学，热学（加热、沸腾、熔化、比热容）实验现象直观、与课标「物态变化 / 内能」直接对应，且能复用现有的容器 / 加热 / 测量器材形态与 `ChemLayer` 叠加协议。
- **决定**：新增 `modules/thermal/thermal_module.gd`（`ThermalModule extends LabModule`：id `thermal`、名称「热学实验室」、accent `#EA580C`、icon `res://assets/icons/heat.svg`、categories `["热学器材","加热器材","测量仪器"]`），`AppState._register_builtin()` 追加注册为第 4 个板块；7 件器材：`water_beaker`「烧杯（水）」、`oil_beaker`「烧杯（煤油）」、`hypo_tube`「试管（海波）」、`thermometer`「温度计」（量程 50–200 ℃）、`alcohol_lamp`「酒精灯」、`heater`「电加热器」（功率 50–900 W，步进 50）、`iron_stand`「铁架台」。4 个实验：认识热学实验器材、探究水沸腾时温度变化的特点、比较水与煤油的比热容、探究海波熔化时温度的变化规律；`supports_preview()` 返回 `true`；`step_checks()` 优先复用 `ctx.solver`（若为 `ThermalSolver` 且节点数一致），否则新建临时求解器并 `setup` 后转调。通用层不含热学常量 / 名词（`AppState` 仅多一行注册）。
- **理由**：与光学、化学一致，新学科以独立模块目录接入；`LabPage` 的学科提示行由页面通用文案给出，主页板块卡片自动随注册表增长。
- **影响**：`smoke_core` 断言模块数由 3 改为 4，并校验 `thermal` 的 7 器材 / ≥4 实验 / `water_beaker` 含 `mass` 且 `vessel == "beaker"` / `boil_water` 标题 / 图标与 `heater.svg` 存在；后续新增声学等板块照此模式。

## D-030 `ThermalSolver` 教学模型：吸热升温、沸点 / 熔点平台与冷却回落
- **背景**：热学实验的读数与现象（温度上升快慢、沸腾温度不变、熔化温度不变）需要定量可信但无需工业级精度的模型，且要支持「改质量 / 功率即时生效」。
- **决定**：新增 `modules/thermal/thermal_solver.gd`（`ThermalSolver extends LabSolver`，`live_props() = true`）：`CONTAINERS` 定义三种容器——`water_beaker`（液体比热容 c = 4200 J/(kg·℃)，沸点 100 ℃，色 `#93C5FD`）、`oil_beaker`（c = 2100，沸点 150 ℃，色 `#FCD34D`）、`hypo_tube`（固态 c = 1700 / 液态 c = 2100，熔点 48 ℃，熔化热 1.0×10⁵ J/kg，色 `#C4B5FD`）；初温 25 ℃；`dT = P·dt/(c·m)`，dt = 0.25 s；热源：点燃的酒精灯对 240 px 内容器等效 1800 W，电加热器对 190 px 内容器按其 `power`（W）供热，多热源功率相加；液体达沸点后锁定温度只累计 `_boil_hold` 并标记 `boiling`；海波达 48 ℃ 后按 `P·dt/latent` 推进熔化比例 `melt`（0→1），期间温度不变，全部熔化后按液态比热容升温；停止加热后按 0.8 ℃/s 回落，熔化中停热则按 0.04/s 回退（重新凝固）。`overlay_for()` 输出：酒精灯火焰 / 加热中；电加热器「加热中 · N W」+ `glow`；温度计 280 px 内最近容器示数（超量程给 `warning`）；容器读数 `"%.1f ℃"` / `"%.1f ℃ · 沸腾"`（附提示「沸腾中 · 持续吸热温度不变」）/ `"%.1f ℃ · 熔化 N%"`，`chem.effect` 为 `bubbles`（沸腾）、`solid`（熔化中，附 `melt` 数值）或空。`readings` 记录 `"<容器名>温度"`，沸腾时附带沸腾读数；`step_checks()` 用会话标记 `_saw_heat / _saw_cooling / _saw_temp_gap / _boiled / _melt_started / _melt_done / _liquid_rose / _boil_hold` 判定 4 个实验（`boil_water` 第 4 步为手动思考题）。
- **理由**：`c·m·ΔT` 与 `P·dt` 是初中物理的核心关系，取常见真实比热容与酒精灯 / 电加热器功率量级，学生能观察到「质量越大升温越慢」「功率越大升温越快」「煤油比水升温快」「沸腾 / 熔化吸热温度不变」「停止加热温度回落」；0.25 s 步长与 `live_props()` 一致，改质量 / 功率时升温曲线斜率立刻改变。
- **影响**：`MAX_SERIES = 160` 足以覆盖约 40 s 记录；`boil_water` 第 3 步要求 `_boil_hold >= 4`（约 4 次 0.25 s 采样，即沸腾后保持约 1 s）；`compare_heat` 第 3 步要求两杯温差 ≥ 5 ℃ 且记录数 ≥ 20；若后续加入冰熔化 / 水浴加热，只需在 `CONTAINERS` 与实验中追加条目。

## D-031 `series()` 扩展 `more` / `legend` 多曲线协议，`LineChart` 与 `ZPReport.chart_svg` 同步支持
- **背景**：「比较水与煤油的比热容」需要在同一张温度–时间图上绘制两条曲线并区分颜色；原有 `series()` 只返回单条 `points`，报告 SVG 也只画一条 `<polyline>`。
- **决定**：`LabSolver.series()` 可额外返回 `more: [{points, color}]` 与 `legend: [标签, ...]`（顺序与主曲线 + `more` 对应）；`LineChart.setup()` 末尾追加两个可选参数 `p_more: Array = []`、`p_legend: Array = []`（向后兼容），新增 `_all_series()` 合并全部序列计算 x / y 范围，右上角从右向左绘制图例（色线 + 圆点 + 文字），数据点 > 40 时每 3 点绘制一个圆点；`ZPReport.chart_svg()` 同样绘制多条 `<polyline>` 与图例（宽度按 `lbl.length()*11` 估算），`build_markdown()` 的图表行追加「，同图含 N 条对比曲线」；`LabPage` 记录页把 `series.get("more", [])` 与 `series.get("legend", [])` 传入。
- **理由**：对比实验需要同图对照；协议保持向后兼容，化学 / 光学 / 物理的单曲线记录页无需改动。
- **影响**：`ThermalSolver.series()` 单容器返回基础字典，多容器返回 `more` + `legend`，标题用 `"与".join(names)`（如「水与煤油温度–时间图像」）；`smoke_thermal` 断言 `chart_svg` 含两条 polyline 与 `#2563eb` / `#ea580c` 色值（`Color.to_html(false)` 为小写十六进制，断言需 `to_lower()`）。

## D-032 器材定义新增可选 `vessel` 字段；熔化中 `solid` 效果叠加 `melt` 数值绘制
- **背景**：原先 `ApparatusNode` 用 `def_id in ["beaker", "test_tube"]` 判断容器轮廓，热学板块用 `water_beaker` / `hypo_tube` 等新 id 无法套用，通用层不应写死化学 id；海波熔化中 `chem.effect = "solid"` 会在 `_draw_vessel` 直接绘制白色固体堆并提前返回，看不到液相与熔化程度的视觉变化。
- **决定**：器材定义新增可选字段 `vessel`（`"beaker"` / `"test_tube"`），`ApparatusNode.setup()` 写入 `_fx_layer.vessel = str(def.get("vessel", def_id if def_id in ["beaker", "test_tube"] else ""))`（兼容旧化学定义）；`ThermalSolver.overlay_for()` 熔化中在 `chem` 附带 `melt`（0–1）；`ChemLayer._draw_vessel()` 的 `effect == "solid"` 分支在 `melt > 0` 时先按熔化比例绘制底部液体（位置色半透明），再把白色固体堆半径缩为 `w*0.34*(1-0.66*melt)` 并浮在液面上方。
- **理由**：`vessel` 是纯几何外观字段，化学与热学共用同一套容器绘制；`melt` 让现象动画能表现「固体越来越少、液体越来越多」，而不仅是读数百分比。
- **影响**：`LabPage` 在 `_apply_experiment()` 末尾、`_add_apparatus / _delete_selected / _duplicate_selected` 后也调用 `_preview_overlay()`（未运行时加载 / 增删 / 复制即可看到初始读数，拖动和改参数已有 `_on_node_moved` / `_apply_prop` 覆盖）；`modules/thermal/thermal_module.gd` 中三个容器器材均显式声明 `vessel`。

## D-033 版本升至 v0.7.0；主页板块卡片超过 3 个自动两列网格
- **背景**：第 4 个板块注册后主页 `_build_modules()` 的单行卡片溢出，最右侧「热学实验室」被截断；`AppState.APP_VERSION` 需反映新阶段。
- **决定**：`AppState.APP_VERSION = "0.7.0"`；`home_page.gd` 的 `_build_modules()` 改为 `GridContainer`（模块数 > 3 时 `columns = 2`，否则单行 `maxi(size, 1)`，h/v separation 16），页脚文案改为动态「已开放 N 个板块 · 更多将陆续上线」；Hero 副标题改为「从力学、电学、光学、热学到化学」。同步更新 README / ARCHITECTURE / wiki 六页、`docs/ASSETS.md`（图标 47、器材 19，新增 `heat.svg` 与 `heater.svg`）与 `docs/devlog/2026-12-24.md`；`tools/qa_shot.gd` 新增 `lab_thermal / lab_thermal_melt / lab_thermal_compare`，`tools/smoke_thermal.tscn` 成为第 8 个自检入口。
- **理由**：两列网格在 4 个板块时 2×2 排布完整可见，将来 5–6 个板块也不会溢出；版本号沿用 0.x 递增惯例。
- **影响**：`smoke_core` 断言模块数为 4；主页 / 实验库（15 个实验）截图需随板块数增长复检；文档中的自检 / 截图计数更新为 8 个冒烟、22 张截图。

## D-034 实验报告 2.0：学生信息抬头 + 步骤评分等级 + 打印样式
- **背景**：v0.6.0 的实验报告只列步骤完成数与数据，缺少学生信息抬头、完成质量评价与打印适配，不便于直接作为纸质 / PDF 作业提交。
- **决定**：`AppState.DEFAULTS` 新增 `school / student_class / student_name` 三个字符串设置（存 `user://settings.cfg`），设置弹窗新增「实验报告信息」三项输入（失焦 / 回车写入）；`LabPage._collect_report_data()` 附带 `student: {school, class, name}`；`ZPReport` 新增静态 `score_of(steps)`（完成度百分比即百分制得分，返回 `{done, total, percent, points, grade, comment}`）与 `grade_for(percent)`（100 优秀 / ≥80 良好 / ≥60 合格 / 其余待完成）；HTML 新增信息栏网格（未填写显示「—」）、步骤卡评分徽标 / 等级 / 进度条 / 评语与 `@media print` 样式；Markdown 同步输出抬头、`- 评分：**x / 100**（等级，完成度 x%）` 与评价；实验台步骤页在进度条下加「完成度 x%」与「x 分 · 等级」徽标。
- **理由**：评分与等级由通用侧 `ZPReport` 统一提供，步骤页与导出报告使用同一 `grade_for()` 保证口径一致；完成度即得分是最直观、可解释的评分规则（不计过程性扣分，避免无依据）。学生信息属于本机报告偏好，放 `settings.cfg` 即可，不引入账号体系。
- **影响**：`smoke_teach` 新增评分折算 / 等级边界 / 抬头 / 打印样式 / 空白抬头 / 页面导出评分等断言；HTML 表格列宽调整避免「序号」表头换行；`README / ARCHITECTURE / 用户手册 / 模块开发指南 / Home / devlog` 同步。

## D-035 版本升至 v0.8.0
- **背景**：完成 P5 深化第一批（报告 2.0）后进入新小版本。
- **决定**：`AppState.APP_VERSION = "0.8.0"`，README / ARCHITECTURE / wiki 当前进度与路线图同步。
- **理由**：报告格式与设置项均为向后兼容的新增字段（旧报告 data 缺 `student` 时显示「—」），按 0.x 递增。
- **影响**：设置弹窗「关于」显示 v0.8.0；既有 8 个冒烟与 22 张截图路径不变。

## D-036 实验库「教材同步目录」：视图切换 + 通用 `chapter_order()` 钩子
- **背景**：实验库原只有按声明顺序平铺的卡片网格，15 个实验跨 4 板块 5+ 章，学生难以按教材进度依次学习；各模块实验声明顺序又是按开发批次穿插（物理力学 / 电学交替、热学熔化与沸腾相邻），直接分组会章序错乱。
- **决定**：`LabModule` 新增可选 `chapter_order() -> Array`（返回章节名顺序，通用层不硬编码学科）；物理、化学、光学、热学模块分别按教材进度覆写；实验库顶栏新增「卡片视图 / 教材目录」Chips 切换（`_view = "grid" | "textbook"`），教材视图按「板块 → 章节卡（第 NN 章）→ `TextbookRow` 实验行」渲染，筛选与搜索共用 `_matches()`；新增组件 `ui/components/textbook_row.gd`（`class_name TextbookRow`，样式与悬停描边复用 `ExperimentCard` 风格）；`tools/qa_shot.gd` 新增 `library_textbook`。
- **理由**：章序是学科知识而非通用规则，放模块覆写最干净；视图状态做页面内部状态（不落盘）保持简单；实验行用横向紧凑行而非卡片，让一章内多实验纵向排列更接近教材目录，同时保留难度 / 时长 / 开始入口。
- **影响**：`smoke_ui` 增加教材视图 8 项断言（行数、分组数、章序、章节编号、筛选空状态、恢复、切回卡片）；`README / ARCHITECTURE / 用户手册 / 模块开发指南 / Home / devlog` 同步；版本升至 v0.9.0。

## D-037 声学独立成第 5 个板块；示波器波形走 `wave` 叠加层
- **背景**：P3 路线图第一批是声学（音叉 / 示波器 / 声音传播需要介质），需要一个新的学科模型与一种新的画布叠加（正弦波形），且不能为此在通用层写死声学名词。
- **决定**：新增 `modules/acoustics/acoustics_module.gd`（id `acoustics`，名称「声学实验室」，accent `#0891B2`，图标 `assets/icons/wave.svg`，4 件器材 3 个实验）与 `acoustics_solver.gd`；`ApparatusNode.ChemLayer` 新增 `overlay["wave"] = {active, freq, amp(0–1), color}` 字段，`_draw_wave()` 按 160 网格的示波器屏幕区域（x 28–132、中心 y 59、半高 21）绘制 72 段正弦折线（cycles = freq×0.01 对应 10 ms 窗口，y 随 `phase` 滚动），无信号 / 真空时画一条暗绿直线；`ApparatusNode._process` 在 overlay 含 `chem` 或 `wave` 时推进 `_fx_phase`。自绘 1 个图标 + 4 件器材插画并 `--import`。
- **理由**：声学的现象核心是「波形」，用示波器屏幕上的矢量波形表达最直观；沿用既有 `overlay_for()` → `ChemLayer` 通道，`lab/` 与 `ui/` 无需知道声学概念，再次验证「新增板块不改通用层」。
- **影响**：`AppState` 只增加一行 `register_module(AcousticsModule.new())` 并将 `APP_VERSION` 升至 `0.10.0`；示波器插画屏幕坐标与 `_draw_wave()` 常量必须保持一致（后续若改插画需同步）；`wave` 协议与 `chem` 相互独立，可共存。

## D-038 声学模型：音叉响度、真空罩空气含量与抽气机
- **背景**：初中声学两个核心结论——音调由频率决定、响度与振幅有关；声音的传播需要介质（真空不能传声）。模型要能用手册量级、可观察、可复现。
- **决定**：`AcousticsSolver`（`live_props() = true`）：
  - 音叉 `freq` 200–1000 Hz、`amp`（振幅）20–100%、`striking` 发声；响度 dB = 20 + 50×amp（30–70 dB）；示波器感测 320 px 内最近的发声音叉 / 响铃真空罩，波形 `amp` 归一化（音叉 = amp/100；闹钟 = 0.85×空气比例），频率直接决定屏幕波形疏密。
  - 真空罩 `air` 0–100%、`ringing` 响铃；闹钟频率固定 440 Hz；响度 dB = 60 + 20·lg(air/100)（air 为比例），`air/100 ≤ 0.005`（≤0.5%）视为真空：响度 0、示波器「真空 · 无波形」直线、真空罩红色警示「真空 · 听不到声音」。
  - 抽气机 `running` 且距真空罩 ≤ 220 px 时以 25%/s 抽气（100%→0 约 4 s），停止后保持；空气值直接写回节点属性 `air`（求解器与属性面板 / 存档 / 撤销共用同一数据源），把空气滑回 100% 即模拟放气；距离过远时提示「请把抽气机靠近真空罩」。
- **理由**：dB 对空气比例取对数与真实声压级趋势一致（空气减半约 −6 dB），同时 100%→0 的 4 秒过程在自动演示中足够观察；把 `air` 写回节点属性避免求解器内部状态与面板显示 / 存档不一致（冒烟中段曾出现面板 45% 与叠加 1% 不同步，改为写回后消除）。
- **影响**：`readings` 仅在声源发声时采样（音叉：音叉频率 / 振幅 / 响度；闹钟：罩内空气 / 声音响度），无声源时不产生空记录；`air` 是求解器唯一会改写的器材属性，仍可被撤销 / 重做与存档恢复。

## D-039 声学步骤判定与曲线：会话标记 + 按场景选择曲线
- **背景**：3 个声学实验需要自动判定「改变过频率 / 振幅」「停止发声波形消失」「抽到真空」「放气恢复」等过程性操作；同时记得要给出可导出的图像。
- **决定**：`AcousticsSolver` 维护会话标记 `_saw_fork / _saw_silent / _saw_high_freq(freq ≥ 500) / _saw_high_amp(amp ≥ 80%) / _saw_bell / _saw_pumped(air ≤ 80%) / _saw_vacuum(air ≤ 0.5%) / _saw_restored(真空后 air ≥ 90%)`，在 `_on_start()` 清空；`intro_acoustics` 4 步、`pitch_loudness` 5 步、`sound_needs_medium` 5 步均由 `step_checks()` 判定；`series()` 若节点含真空罩返回「空气含量–响度图像」、否则返回「振幅–响度图像」（≥ 2 点才返回，与光学一致），`LabModule` 的 `module.step_checks()` 复用运行中的求解器、未运行时建临时求解器（与热学同模式）。
- **理由**：过程性目标（调过高频、看过真空、放气恢复）只能靠会话标记；曲线按场景自动选择避免同一实验出现两条无关图像。
- **影响**：冒烟断言需注意第 5 步「图像记录」在运行约 1 s 后即可达成，不能再用「总达成数 == 2」判断早期进度（改为逐项断言）；`pitch_loudness` 演示脚本把频率调到 640 Hz、振幅调到 90% / 35% 以产生 4 个不同数据点；`sound_needs_medium` 抽气等待合计约 4 s 再触发真空提示。

## D-040 版本升至 v0.10.0；主页板块超过 4 个自动三列
- **背景**：注册第 5 个板块后，主页两列网格变成 3 行，900px 高窗口首屏只能显示 4 张半卡片、第 5 张被截断；Hero 副标题也只提到「热学到化学」。
- **决定**：`AppState.APP_VERSION = "0.10.0"`；`home_page.gd` 板块网格 `columns = 3`（模块数 > 4 时）、> 3 时 2 列、否则单行；Hero 副标题改为「从力学、电学、光学、热学、声学到化学」；`smoke_core` 断言 5 个模块并校验声学模块数据，`smoke_ui` 教材目录分组断言改为 5；`qa_shot` 新增 `lab_acoustics / lab_acoustics_vacuum / lab_acoustics_records` 共 26 张截图。
- **理由**：3 列 × 2 行让 5 个板块卡片与「推荐实验」标题重新回到首屏；将来 6 个板块恰好 3×2 完整，第 7 个才会换行。
- **影响**：`smoke_acoustics.tscn` 成为第 9 个冒烟入口；文档中的板块 / 实验 / 图标 / 器材数量同步为 5 板块 18 实验、48 图标、23 件器材。

## D-041 学习进度独立存档与记录规则（v0.11.0）
- **背景**：教材同步目录上线后，每个实验的完成情况仍无记忆；实验库卡片、教材目录与主页无法体现「进行中 / 已完成」，学生换班或重新打开后看不到进度。
- **决定**：
  - 进度单独存 `user://progress.cfg`（不混入 `settings.cfg`），键为 `module_id/experiment_id`，值为 `{steps, total, completed, updated_at}`；`AppState` 提供 `record_progress / get_progress / has_progress / module_progress / overall_progress / clear_progress`，进度变化发出 `EventBus.progress_changed`。
  - 记录时机：`LabPage._eval_steps()` 在步骤自动判定 / 手动勾选 / 一键演示 / 导出报告后调用 `record_progress()`；`_apply_experiment()` 进入实验时判定一次（若已有自动步骤满足即计入「已开始」）。无变化时 `record_progress()` 返回 `false`，不写盘、不发信号。
  - 合并规则：「已完成」一旦达成永久保留（不回退）；步骤数取历史最大值；若实验步骤定义变化（`total` 不同），保留完成标记并按新定义重算步骤数；步骤数为 0 不建档。
  - 只记录步骤完成度，不自动恢复装置布局（存档仍由「保存 / 打开」`.zplab` 负责），避免进入实验时覆盖用户手动摆放的器材。
- **理由**：进度是跨实验的轻量状态，独立文件便于清除与测试（`clear_progress()` 同时删除文件）；不回退可防止拖一下器材后步骤判定抖动导致完成记录丢失；步骤数取最大等价于「曾达到过的最好成绩」，符合教材目录的完成徽标语义。
- **影响**：`AppState.reload_progress()` 在 `_ready()` 中加载；冒烟测试与 `qa_shot` 需先 `clear_progress()` 建立干净基线，`qa_shot` 对 `home / library_textbook` 预置示例进度并在截图后清除。

## D-042 缓存页面 `on_shown()` 刷新与进度徽标视觉（v0.11.0）
- **背景**：`main.gd` 用 `_pages` 缓存页面实例（只在首次进入时 `new()` 并触发 `_ready()`），实验台完成步骤后返回主页 / 实验库时，缓存的页面不会重新构建，学习进度条与徽标仍是旧值。
- **决定**：
  - `main.gd` 记录 `reused`（命中 `_pages` 缓存），`_show_page()` 后在 `reused and page.has_method("on_shown")` 时调用 `page.on_shown()`；`HomePage.on_shown()` 清空子节点后 `_build()` 重建，`LibraryPage.on_shown()` 调用 `_refresh()`；实验台仍走原有 `setup(params)` 重新加载实验。
  - 新增语义色 `ZPPalette.SUCCESS (#059669) / SUCCESS_SOFT (#D1FAE5)` 专用于「已完成」徽标与计数，与化学学科绿区分；「进行中 x/y」沿用琥珀色。
  - 标点与文案：已完成实验的操作提示由「开始实验」改为「再次实验」；实验库顶栏计数在有完成项时显示「共 N 个实验，显示 M 个 · 已完成 K 个」；主页进度条按 `overall_progress()` 的步骤完成度填充，未开始时提示「尚未开始实验 · 共 N 个实验，完成步骤进度会自动记录」。
  - 版本升至 v0.11.0；`qa_shot` 每次运行先 `AppState.clear_progress()`，`home / library_textbook` 预置 5 个板块混合进度（2 个已完成 + 3 个进行中），截图后清除，保证截图可复现。
- **理由**：`on_shown()` 是通用钩子（通用层只按方法名调用，不认识具体页面类型），后续其它缓存页面需要刷新时可复用；语义色集中到色板避免页面散落硬编码绿值。
- **影响**：`smoke_ui` 的进度断言依赖 `on_shown()` 刷新的缓存页面能显示最新徽标；若将来取消页面缓存，`on_shown()` 调用点随之删除即可，不影响页面其余逻辑。

## D-043 「继续上次实验」存于 progress.cfg 的 [meta] 段，入口放主页 Hero 主按钮（v0.12.0）
- **背景**：v0.11.0 已有学习进度记录，但学生回到主页后仍要从板块卡片或实验库重新找实验；需要一个「继续上次实验」直达入口。备选方案：从 `progress` 中按 `updated_at` 最新一条推导；或在存档中单独记录最近进入的实验。
- **决定**：
  - `user://progress.cfg` 增加 `[meta]` 段（`last_module / last_experiment / last_at`），`AppState` 新增 `last_experiment` 与 `set_last_experiment(module_id, experiment_id) / get_last_experiment()`；`_save_progress()` 在「进度为空但存在上次实验」时也写盘，`clear_progress()` 一并清除两者。
  - 记录时机：`LabPage._apply_experiment()` 进入任意实验即调用 `set_last_experiment()`（不要求已达成步骤）；模块未开放或实验不存在时忽略；与当前记录相同返回 `false` 不重复写盘；变化时发 `EventBus.progress_changed`。
  - `get_last_experiment()` 返回摘要 `{module, experiment, at, title, module_name, module_short, steps, total, completed}`；模块 / 实验失效时返回空字典。
  - 入口：`HomePage._build_hero()` 在有上次实验时把主按钮替换为「继续上次实验：<实验名>」（`play` / `Primary`），「进入物理实验室」降为 `Dark` 次按钮，点击经 `_continue_last()` 直达实验台；设置弹窗进度汇总追加「上次实验：<板块> · <实验>」。
- **理由**：不从 `progress` 推导，是因为「刚进入但尚未达成任何步骤」的实验也算上次实验（`record_progress()` 在步骤数为 0 时不建档），且 `updated_at` 只精确到秒、测试里批量写入容易并列；独立 `[meta]` 语义明确、清除与向后兼容都简单（旧 `progress.cfg` 无该段即视为无上次实验）。入口放 Hero 而不是进度卡片，是因为进度卡片位于首屏下方需滚动，Hero 与「进入物理实验室 / 浏览实验库」同一视觉层级、最显眼。
- **影响**：`smoke_ui` 新增 15 项断言（含「仅有 meta 时也持久化」与点击继续按钮进入热学 `boil_water`）；`qa_shot._seed_progress()` 把 `thermal/boil_water` 设为上次实验，`home.png` 展示继续按钮，`lab_settings.png` 汇总含上次实验；版本升至 v0.12.0。

## D-044 实验库「进度」筛选与难度筛选同排展示，三态与徽标口径一致（v0.12.0）
- **背景**：实验库已有 18 个实验，学生需要快速找出「还没做」「做到一半」的实验；v0.11.0 已有每个实验的进度数据但只能看不能筛。
- **决定**：
  - `LibraryPage` 新增 `PROGRESS_FILTERS = ["全部", "未开始", "进行中", "已完成"]`、`_progress_filter` 与 `_progress_chips`，与难度筛选放在同一行（中间用竖分隔线隔开），不新增第三行筛选卡片。
  - `_matches()` 按 `AppState.get_progress()` 过滤：未开始 = 无进度记录；进行中 = 有记录且 `completed` 为假；已完成 = `completed` 为真。卡片视图与教材目录视图共用 `_matches()` / `_refresh()`，自动同时生效。
  - 顶栏计数保持原格式「共 N 个实验，显示 M 个 · 已完成 K 个」，K 为当前显示结果中的已完成数；筛选不重置学科 / 难度 / 搜索条件。
- **理由**：同排展示节省纵向空间（1440 宽窗口一行约 700 px 足够），首屏仍能完整看到实验卡片；三态口径与卡片徽标一致（有记录即「进行中」，与 `record_progress()` 建档规则一致），避免出现「显示进行中徽标却被筛到未开始」的矛盾；「全部」为默认值，不影响既有筛选与测试。
- **影响**：`smoke_ui` 断言已完成 1 / 进行中 1 / 未开始 = 总数 − 2、教材目录同步、清除恢复；`qa_shot` 新增 `library_progress`（预置 5 板块进度后切到「进行中」），截图总数 27 张。

## D-045 水浴热传递采用成对温差传热模型，加热源只直接加热最近的容器（v0.13.0）
- **背景**：热学二期要支持「冰熔化（水浴法）」和「热传递」教学场景：试管里的冰不直接接触火焰，而是靠烧杯中的水传热。原有求解器对所有 240 px 内的容器直接加 1800 W，冰会被酒精灯直接加热而失去水浴意义；同时容器之间没有热交换。
- **决定**：
  - `ThermalSolver` 新增 `_is_direct_target(container, source_pos, max_dist)`：酒精灯 / 电加热器只直接加热量程内距其最近的容器（水浴时外层烧杯更近，先受热）；`overlay_for()` 的「加热中」与 `glow` 同步按该规则判定。
  - 新增热传递：相距 `BATH_RANGE = 150 px` 内的容器按温差交换热量 `P = BATH_K·(T邻 − T自)`（`BATH_K = 45 W/℃`），每步先用同一时刻温度快照算出各容器的净功率，再分别积分，保证一对容器吸放热对称、能量守恒。
  - 液相支持负净功率（向冷容器放热按 `P·dt/(c·m)` 降温），无净热时只在高于室温时按 0.8 ℃/s 回落（不再把低于室温的液体跳回 25 ℃）。
- **理由**：只需一个「最近容器」规则，不改器材定义、不引入新属性，学生把试管拖到烧杯旁（150 px 内）就自动组成水浴装置，拖远即断开；`BATH_K` 与酒精灯 / 电加热器功率同属教学加速比例（冰 100 g 在 25 ℃ 水浴中约 7.5 s 全部熔化），课堂 10 秒级演示可完整看到升温 → 平台 → 再升温。
- **影响**：原有 4 个热学实验都只有一个容器靠近热源（比较吸热能力的双烧杯相距 330 px），数值与旧版一致，`smoke_thermal` 原有断言全部通过；新增 `_test_ice / _test_bath` 专门断言「酒精灯只直接加热烧杯、不直接加热冰」与「远离烧杯的冰保持 -10 ℃」。

## D-046 冰的相变参数与「0 ℃ 平台 + 可凝固」：作为海波之外的第二类晶体熔化样本（v0.13.0）
- **背景**：教材中晶体熔化常用海波（48 ℃）与冰（0 ℃）对比；冰的初温低于室温、熔化点在 0 ℃，原有的「容器一律 25 ℃ 初温、停热向 25 ℃ 回落」假设不成立。
- **决定**：
  - `CONTAINERS.ice_tube`：`name:"冰"`、`kind:"melt"`、`c_solid 2100`、`c_liquid 4200`、`melt 0.0`、`latent 40000`（教学缩放）、`start:-10.0`、`freeze:true`、液色 `#7DD3FC`、线色 `#0D9488`（与水 `#2563EB`、煤油 `#EA580C` 区分）。
  - `_ensure_state()` 按 `start` 设初温；`_step_melt()` 统一处理固 / 液 / 熔化平台：低于熔点启动升温 → 到熔点按潜热推进 `melt` 并锁定温度 → 全部熔化后按液态比热升温；负净热时熔液先降温，对 `freeze` 物质在凝固点重新凝固；`can_freeze` 物质在热平衡（净热为 0）时保持状态不自行凝固，避免水浴平衡点抖动；`|t| < 0.005` 归零避免 `-0.00` 显示。
- **理由**：`latent 40000` 与 `BATH_K 45` 搭配使 100 g 冰在 25 ℃、200 g 水浴中约 7.5 s 熔化（1.75 s 升到 0 ℃），完整演示 15 s 内可见「升温 → 0 ℃ 平台 → 熔化完再升温」；海波不改动（仍 48 ℃、无 `freeze`、无 `start`，停热仍缓慢凝固），旧行为与测试不受影响。
- **影响**：`overlay_for()` 中冰在熔化前显示白色冰堆（`solid` + `melt`）、熔化中显示「0.0 ℃ · 熔化 xx%」与缩小冰堆、全部熔化后显示液态水；`series()` 自动输出「水与冰温度–时间图像」双曲线（冰为 `more[0]`）；`melt_hold_samples()` 供步骤判定「熔化平台已观察」。

## D-047 热学二期交付为 2 个新实验 + 2 张截图，不新增自绘素材（v0.13.0）
- **背景**：热学板块原有 4 个实验覆盖沸腾、比热容、海波熔化；冰熔化既可单独用水浴完成（只需温水），也可配合酒精灯组成水浴加热装置，两种课型都常见。
- **决定**：
  - 新增 `melt_ice`「探究冰熔化时温度的变化规律」（烧杯水 200 g + 试管冰 100 g + 两支温度计，无热源，靠 25 ℃ 水浴传热）与 `bath_water`「用水浴法加热冰并认识热传递」（加铁架台与酒精灯；酒精灯只直接加热烧杯，热量经水传给冰）；两实验均 4 步、接入 `step_checks()` 与 `demo_plan()`，章节同属「热学 · 物态变化」。
  - 试管（冰）复用现有 `assets/apparatus/test_tube.svg` 与 `vessel: test_tube`，器材库由 7 张卡片增至 8 张；不新增 SVG / 位图 / 字体。
  - `qa_shot` 新增 `lab_thermal_ice`（熔化中段选中试管看 0 ℃ 平台与熔化进度）与 `lab_thermal_bath`（水浴加热中段记录页看水 / 冰双曲线）。
- **理由**：两个实验共用同一套装置布局（`bath_water` 仅多铁架台与酒精灯），学生先观察「温水就能让冰熔化」再理解「火焰 → 水 → 冰」的热传递链条；不加新插画避免素材膨胀，冰的视觉差异由状态驱动的冰堆 / 淡蓝液面体现。
- **影响**：`AppState.APP_VERSION = "0.13.0"`；全站共 5 板块 20 个实验；`smoke_thermal` 扩充断言全部通过，`smoke_core` 热学计数改为 8 器材 / ≥6 实验，其余 7 个冒烟无回归；`qa_shot` 截图增至 29 张。

## D-048 光学二期：凹透镜、平面镜并入 OpticsModule 与 OpticsSolver，按器材类型分派（v0.14.0）
- **背景**：光学板块已有凸透镜成像（1/f = 1/u + 1/v）。教材还要求「凹透镜对光线有发散作用」与「平面镜成像特点」，两者都需要在光具座 / 画布上作图并与凸透镜共用同一套拖动、预览、运行记录与报告导出能力。
- **决定**：
  - 不新建板块、不拆求解器：`OpticsModule` 新增 `concave_lens`（焦距 5–30 cm 可调）与 `plane_mirror`（无参数）两件器材，`create_solver()` 对 `light_source + convex_lens / concave_lens / plane_mirror` 都返回 `OpticsSolver`。
  - `OpticsSolver` 缓存 `_lens_kind`（`convex / concave`）与 `_mirror`：`_compute()` 在有平面镜时走 `_compute_mirror()`（`v = u`、`m = 1.00`、`real = false`、`nature = "正立等大虚像"`）；凹透镜按负焦距代入成像公式，等价于 `v = −u·f/(u+f)`、`m = f/(u+f) < 1`，恒为正立缩小虚像且 |v| < f；凸透镜逻辑一字未改，原有 3 个实验与全部旧断言通过。
  - 1 cm = 8 px 与「光源在透镜 / 镜面左侧」的约定沿用，光具座同一坐标系统一表达 u / v；两种新情形均 `real = false`，光屏叠加层统一给出「虚像不能用光屏承接」并分别提示「凹透镜成虚像，光屏上无像」「平面镜成虚像，光屏上无像」。
- **理由**：平面镜成像本质是轴对称成像（v = u），凹透镜成像是负焦距薄透镜成像，二者与既有数据结构（u / v / m / h′、u–v 图像、虚实像标记）完全兼容；合并在同一求解器中只需少量分支即可复用实时预览、拖动刷新、记录采样、步骤判定与一键演示（继续验证通用层不出现光学名词）。
- **影响**：`smoke_optics` 新增 `_test_concave_and_mirror()`（30 余项：公式、光线条数、标记、警示、记录、步骤、演示）；`smoke_core` 光学计数改为 6 器材 / ≥5 实验；`qa_shot` 截图增至 31 张。

## D-049 凹透镜与平面镜的光路作图协议：沿用 rays / optics_marks，用虚线区分「反向延长线」（v0.14.0）
- **背景**：`ApparatusNode.ChemLayer` 已能按 `rays`（`points / color / width / dashed / arrow`）与 `optics_marks`（`dot / arrow`、`dashed / label / glow / blur`）绘制任意光路，无需为新课型新增渲染协议。
- **决定**：
  - 凹透镜：3 条实线（平行主光轴入射后沿「过同侧焦点 F」的方向发散、过光心不偏折、射向另一侧焦点 F′ 的光线出射后平行主光轴）+ 主光轴虚线 + 2 条从透镜到虚像顶端的反向延长虚线；`optics_marks` 输出 F / F′ 圆点与正立虚线「虚像」箭头（`h < 0`）。
  - 平面镜：2 条实线（物体顶端 → 主光轴交点 O → 按 x 分量反向反射；物体顶端 → 镜面上方 M 点 → 反射）+ 主光轴虚线 + O / M 到镜后虚像顶端的反向延长虚线；镜后 `x = u` 处输出正立虚线「虚像」箭头。
  - 凹透镜与平面镜的读数胶囊同样使用 `pill_dy = -36` 上移，避免与光源读数重叠。
- **理由**：出射方向用解析几何直接给出（不依赖角度迭代），反向延长虚线在物理上严格通过虚像顶端，学生一眼可看出「虚像是折射 / 反射光线的反向延长线交点」；零新增渲染代码。
- **影响**：`_build_concave_rays / _build_concave_marks / _build_mirror_rays / _build_mirror_marks` 四个纯函数；截图 `lab_optics_concave`（f = 15 cm、u = 30 cm → v = −10.0 cm、m = 0.33）与 `lab_optics_mirror`（u = 20 cm → v = 20.0 cm、m = 1.00，镜后虚像箭头在光屏前可见）目检通过。

## D-050 光学二期实验与布局取舍：各 1 个 4 步实验，平面镜光屏后移避开虚像箭头（v0.14.0）
- **背景**：需要让两个新器材进入实验库、教材目录并支持步骤判定与一键演示；同时截图中器材位置不能互相遮挡。
- **决定**：
  - 新增 `concave_lens_imaging`「探究凹透镜成像的规律」（f = 10 cm，初始光源在 −30 cm → 移到 u = f = 10 cm 看 v = −5.0 cm、m = 0.50 → 移到 u = 20 cm 看 v = −6.7 cm、|v| 仍 < f）与 `plane_mirror_imaging`「探究平面镜成像的特点」（初始物距 20 cm → 10 cm → 30 cm，验证像距 = 物距、m = 1.00、像与物等大，光屏承接不到）；各 4 步，`step_checks()` 与 `demo_plan()` 同步实现；教材章序改为 入门 → 光现象 → 透镜及其应用。
  - 平面镜实验的光屏放在镜后 30 cm（240 px）而不是 20 cm：20 cm 恰是虚像位置，光屏会挡住镜后「虚像」箭头；凹透镜实验光源初始放在 30 cm，虚像（−7.5 cm 或 f = 15 时 −10 cm）落在透镜左侧空白处不与光源重叠。
  - 新器材沿用 `gen_svg_assets.py` 自绘（`concave_lens.svg` 双凹玻璃 + 支架、`plane_mirror.svg` 竖直银镜 + 镜框 + 底座），不引入外部素材。
- **理由**：每个器材配一个典型探究实验即可覆盖课标要求，避免实验库过度膨胀；平面镜光屏后移后一次截图同时看到「镜后反向延长虚线 → 虚像箭头 → 光屏承接不到」。
- **影响**：`AppState.APP_VERSION = "0.14.0"`；全站 22 个实验（光学 5）；`smoke_optics` 110 项通过，其余 8 个冒烟全部 OK，`check_text.py OK`；`qa_shot` 31 张。


## D-051 声学二期：回声墙、声级计、噪声源、隔音板并入 AcousticsModule 与 AcousticsSolver（v0.15.0）
- **背景**：声学板块已有音叉 / 示波器 / 真空罩 / 抽气机与 3 个实验，教材还要求「声的利用（回声测距）」与「噪声的危害和控制（分贝、减弱噪声途径）」。需求是纯声学延伸，沿用同一求解器与叠加层即可。
- **决定**：
  - 不新建板块、不拆求解器：`AcousticsModule` 新增 `echo_wall`（`distance` 10–120 m 步长 5 默认 30）、`sound_meter`（无参数）、`noise_source`（`level` 40–110 dB 默认 90、`on` 开启）、`sound_barrier`（`reduction` 10–40 dB 默认 25）；`create_solver()` 名单补上 4 个 def，声学 8 件器材 / 5 个实验。
  - 回声采用「障碍物距离属性」而非画布像素距离：`t = 2s/v`（v = 340 m/s），回声响度 = 原声 − 10 dB（原声按音叉 20+50×振幅 / 闹钟 60+20·lg(空气)），`s < 17 m`（t < 0.1 s）提示与原声混在一起；回声墙需在声源 320 px 内（沿用 `PX_RANGE`）。这样滑块一改就能在 0.06–0.71 s 范围内精确验证公式，不受 2D 缩放影响。
  - 噪声采用「声级计 320 px 内最近声源 + 隔音板 160 px 内最大衰减」的 2D 投影规则：实测声级 = max(0, 声源声级 − 隔音板 reduction)，阈值 50 / 70 / 90 dB 对应 安静 / 一般 / 较吵 / 噪声超标，≥90 dB 给出保护听力警告；声源可为噪声源（`on`）、音叉或闹钟（消音时不发声）。
  - `_sample()` 按装置分派：含 `echo_wall` 只记回声三项，含 `noise_source / sound_meter` 只记噪声三项，避免新实验被原有音叉采样污染；其余装置走原有分支。`series()` 同步返回「距离–回声时间图像」（y 单位 s）或「噪声源声级–实测声级图像」（dB）。
- **理由**：新能力完全复用既有 overlay 读数胶囊（无需新增渲染原语），且保持「通用层不出现声学名词」；属性距离让教学公式可被直接读数验证，隔音板距离阈值（160 px）与抽气机（220 px）一样是可视化操作模型。
- **影响**：`AppState.APP_VERSION = "0.15.0"`；全站 5 板块 24 个实验（声学 5）；`smoke_acoustics` 扩至 115 项，`smoke_core` 声学计数改 8 器材 / ≥5 实验 / 4 章，其余 7 个冒烟全部 OK；`qa_shot` 33 张。

## D-052 声学二期步骤判定与演示脚本：5 步含数据去重计数，演示按「超标 → 治理」顺序（v0.15.0）
- **背景**：两个新实验都需要自动判定与一键演示；同时读数采样每 0.25 s 一次会产生重复点，若只数点数会在单一距离 / 单一状态下误判「已采集多组数据」。
- **决定**：
  - `echo_ranging`（5 步）：器材就位 → 运行且音叉发声并记录 → 距离 < 17 m 与 ≥ 17 m 都观测到（`_saw_echo_close & _saw_echo_far`）→ 观测 80 m（`_saw_echo_80`）→ 记录图像（`_distinct_x >= 3` 且 ≥ 9 条读数）。演示顺序 30 → 15 → 25 → 80 m，其中 15 m 时提示「回声与原声混在一起」。
  - `noise_control`（5 步）：器材就位 → 开启噪声源读到 ≥ 90 dB（`_saw_loud`）→ 声级降到 70 dB 以下（`_saw_low`，65 dB）→ 调回 90 dB 且隔音板靠近声级计（`_saw_barrier`：raw ≥ 85、reduction > 0、eff < raw）→ 记录图像（不同 (raw, eff) 组合 ≥ 3 且 ≥ 9 条读数）。演示顺序 90 → 65 → 90 dB（此时提升到第 3 组数据）+ `move` 隔音板到声级计旁（`Vector2(205, 0)`，距声级计约 146 px ≤ 160）。
  - 隔音板位置在截图中取声级计右侧 `(205, 0)` 而不是正下方：同排两枚读数胶囊高度错开，且不遮挡声级计本体；`(60, 150)` 会让隔音板胶囊压在声级计图标上（首版截图发现后调整）。
- **理由**：去重计数让步骤 5 真正代表「多组不同条件的数据」，阈值 3 组与演示脚本一致；演示按「先超标、再治理」的顺序完整走完 5 步，并验证 `move` 动作在 `live_props()` 求解器中即时生效。
- **影响**：`smoke_acoustics` 新增隔音板 160/170 px 边界、隔音 40 dB 下限 0 dB、声源 > 320 px 无声源、等级阈值等断言；`qa_shot` 新增 `lab_acoustics_echo / lab_acoustics_noise`，其中 `lab_acoustics_noise` 选中声级计展示「65 dB · 一般 · 降 25 dB」与隔音板「遮蔽中 −25 dB」。

## D-053 声学二期截图为 2 张单页特写，不新增独立素材与通用层改动（v0.15.0）
- **背景**：演示完两个新实验后需要视觉回归证据；仓库已有 31 张截图，全量重拍耗时且本轮只需检查新页面、实验库与主页数量变化。
- **决定**：`qa_shot` 新增 `lab_acoustics_echo`（回声墙 80 m，选中回声墙展示距离滑块与读数「距声源 80 m · 回声 0.47 s · 40 dB」）与 `lab_acoustics_noise`（噪声源 90 dB 开启 + 隔音板移到声级计右侧，选中声级计展示「65 dB · 一般 · 降 25 dB」）；另重拍 `library`（24 个实验）与 `home` 确认首页无溢出。四件新器材由 `gen_svg_assets.py` 自绘（共 29 件器材），未引入外部素材或字体。
- **理由**：两个新实验各一张典型状态截图足以覆盖新增读数、滑块与隔音生效的视觉验证；不修改 `lab/`、`ui/` 通用层，验证「新增学科内容不改通用层」约束依旧成立。
- **影响**：`qa_shot` 共 33 张；`check_text.py OK`；截图目检通过。

## D-054 光学三期：激光笔驱动反射求解，`reverse` 做光路可逆（v0.16.0）
- **背景**：光学板块已有透镜成像 / 平面镜成像，但教材「光的反射定律」需要可调入射角、可看角弧与法线的反射光路，「光路可逆」也需要可视化。平面镜 `plane_mirror` 已存在，只缺读数角度与光路互换能力。
- **决定**：
  - 不拆求解器：`OpticsSolver` 新增 `_laser` / `_protractor` 缓存节点，`_compute()` 开头 `_laser != null` 时走 `_compute_reflection()`（`state` 为 `ok / no_mirror`，`i = r = angle`、`reverse`、`dev = 0.0`），`_find_nodes()` 识别 `laser_pen` 与 `protractor`；`overlay_for()` / `_record_if_changed()` / `series()` / `start_message()` 同步分派。无激光笔时原有透镜 / 平面镜路径保持不变。
  - 反射模型用镜像光路解析式：以平面镜入射点 O 为原点，入射方向 `d_in = (−cos a, −sin a)`、反射方向 `d_out = (−cos a, +sin a)`（a 为入射角弧度，10°–80°，长 `REFL_LEN = 176`）；法线为从 O 指向左侧的虚线（长 `REFL_NORMAL_LEN = 150`）；`reverse = true` 时两条光的起止点互换，即入射沿原反射光路、反射沿原入射光路射出。
  - 平面镜始终是反射面（不在装置里的平面镜视为缺器材）：缺平面镜时 `no_mirror`，画布给出警示与提示，不会误判为可反射。
  - 记录「入射角 i / 反射角 r / r − i」三项，点集 `(i, r)` 上限 `MAX_SERIES`，`series()` 返回「入射角–反射角图像」（x / y 轴标签 `i / r`，单位 `°`），使 i = r 在图像上表现为 y = x 直线；`_saw_reverse` 标记本次会话是否打开过光路可逆。
- **理由**：`reverse` 只是一个布尔属性，互换的是同一个几何方程的入射 / 反射端点，不需要第二套公式；`_saw_reverse` 让「光路可逆」成为可自动判定的步骤；用激光笔而非新增光源，避免与凸透镜实验的 `light_source` 抢 `_find_nodes` 判定。
- **影响**：`AppState.APP_VERSION = "0.16.0"`；全站 5 板块 25 个实验（光学 6）；`smoke_optics` / `smoke_core` 计数同步更新。

## D-055 `ChemLayer` 叠加层新增 `arc` 与 `text` 两种 `optics_marks` 图元（v0.16.0）
- **背景**：反射定律需要在 O 点两侧画出带 `i=40° / r=40°` 标签的角弧，并在法线旁标注「法线」文字；既有 `optics_marks` 只有 `arrow / dot / label`，无法表达角弧与自由文字。
- **决定**：
  - `arc` 图元字段：`x / y`（圆心，此处为入射点 O）、`r`（半径，反射用 46）、`a0 / a1`（起止角，以 PI 为法线方向，两侧分别展开）、`color`、`width`，标签画在中角方向 `r + 15` 处并支持 `label / color`。
  - `text` 图元字段：`x / y / text / size / color / align`（`align == "center"` 时水平居中，`draw_string_outline` + `draw_string` 保证在亮色器材底上可读）。
  - 两种图元都只被 `OpticsSolver._build_reflection_marks()` 使用；`rays / arrow / dot / label` 的既有行为不变，物理 / 声学 / 化学叠加层零改动。
- **理由**：把「画弧 + 写字」下沉为通用图元而不是在求解器里拼多条短折线，求解器只输出数据（角度、标签），渲染仍集中在 `lab/apparatus_node.gd`，符合「模块不碰绘制」的分层约定。
- **影响**：`lab/apparatus_node.gd` 的 `_draw_optics_mark()` 增加两个分支；`docs/wiki/开发指南.md` 与 `docs/ARCHITECTURE.md` 的实现备忘已记录图元字段。

## D-056 光学三期实验、演示与截图：5 步含可逆开关，`pill_dy = -52` 避开属性面板（v0.16.0）
- **背景**：需要为反射定律配一个进入实验库 / 教材目录、可自动判定、可一键演示、可截图回归的典型实验；首版截图发现读数胶囊被右侧属性面板截断。
- **决定**：
  - 新增实验 `law_of_reflection`「探究光的反射定律」（`chapter` 为「光学 · 光现象」）：布局为量角器 `(64, 72)`、平面镜 `(64, 72)`、激光笔 `(-105, -41)` 带 `angle 40 / reverse false`；5 步：器材就位 → 运行且无缺镜警告 → 入射角调到 30° 以下（记录中 `i ≤ 30.5`）→ 调到 50° 以上（`i ≥ 49.5`）→ 累积至少 3 组且打开过光路可逆。演示顺序：40° → 20° → 60° → `reverse = true` → 切记录页 → 暂停。
  - `protractor` 设为无参数器材（只作视觉基准与量角参考），量角器圆心与平面镜镜面中点对齐在 `(64, 72)`，所以量角器直边与镜面重合、零刻度线（法线方向）竖直向上。
  - 读数胶囊 `pill_dy = -52.0`：反射实验读数有 `i = …° · r = …°` 两行长度，`0.0` 时在 1120×720 窗口会被属性面板盖住左半，上移到属性面板标题下方后完整可读；`lab_optics_reflection` 截图在 `pill_dy` 修正后重拍。
  - 截图新增 `lab_optics_reflection`（入射角 50°、选中激光笔看属性面板的滑块与开关）与 `lab_optics_reverse`（20° + 光路可逆，切到记录页看 i / r / r − i 与 i–r 图）。
- **理由**：步骤 3 / 4 用「≤ 30.5° 与 ≥ 49.5°」而不是精确等于演示值，允许学生自由拖动滑块只要覆盖「小角度 / 大角度」两端即可，与凸透镜「五种成像情形」的判定风格一致；可逆开关单独成步，确保学生亲手操作一次。
- **影响**：`tools/smoke_optics.gd` 扩至 132 项（新增 `_test_reflection()`：i = 40 读数、法线虚线 + 两条箭头实线、40° 角弧分居两侧、激光笔 readout、O 点端点、20° / 60° 均 r = i、可逆时方向互换、缺镜 warning、i / r / r − i 记录、点集 `(40,40)(20,20)(60,60)`、轴标签、4 / 5 → 5 / 5、预览态仅第 1 步），`tools/smoke_core.gd` 光学计数改 8 器材 / ≥6 实验；`qa_shot` 共 35 张。

## D-057 化学 · 中和滴定模型：20.0 mL 0.10 mol/L NaOH 被 0.10 mol/L HCl 滴定，按过量 OH⁻ / 剩余 H⁺ 求 pH（v0.17.0）
- **背景**：化学板块已有反应规则与温度 / CO₂ 采集，但缺少教材「酸和碱的中和反应 / 用 pH 传感器探究中和反应」的定量曲线；需要滴定管与 pH 计两件新器材、可调滴加体积、pH 随体积变化的 S 形突跃、指示剂变色区间与自动记录。
- **决定**：
  - `ChemistryModule` 新增 `burette` 滴定管（`volume` 滴加体积 0–25 mL 步长 0.5，默认 0）与 `ph_meter` pH 计（无参数），化学共 8 件器材 / 4 个实验；`create_solver()` 在含 `burette` 时也创建 `ChemistrySolver`。
  - 滴定模型常量 `TIT_NAOH_VOL = 20.0`、`TIT_NAOH_MMOL = 2.0`、`TIT_CONC = 0.10`、`TIT_PHENOL_PH = 8.2`；`_find_titration()` 找滴定管与最近的 `naoh / hcl` 容器（两者都没有时不进入滴定模式，沿用原加热逻辑）。
  - `_compute_titration_ph()`：20.0 mL 0.10 mol/L NaOH（2.0 mmol）被 0.10 mol/L HCl 滴定，`diff = 2.0 − 0.10·V`；容器同时含 `naoh + hcl` 为 7.0，仅含 `hcl` 为 1.0；`diff > 0` 按过量 OH⁻ `pH = 14 + lg(diff / (20 + V))`，否则按剩余 H⁺ `pH = −lg(−diff / (20 + V))`；`diff == 0`（V = 20.0 mL）为 7.00，结果 clamp 到 0–14。典型读数：0 mL → 13.00、19.5 mL → 11.10、20.0 mL → 7.00、20.5 mL → 2.91、21.0 mL → 2.61。
  - `_titration_view(parts, ph)` 输出 `{name, color, note}`：含酚酞且 pH > 8.2 为红色 `#F472B6`「酚酞变红 · 碱性」，pH ≤ 8.2 褪为 `#E0F2FE`「酚酞褪色 · 酸性」并记 `_saw_fade`；石蕊 < 5 红 `#EF4444` / ≤ 8 紫 `#A78BFA` / > 8 蓝 `#3B82F6`；无指示剂按酸性 `#93C5FD`「稀盐酸 · 酸性」/ 中性 `#E0F2FE`「氯化钠溶液 · 中性」/ 碱性 `#BAE6FD`「氢氧化钠溶液 · 碱性」区分。
  - 会话标记在 `_refresh_titration()` 内统一更新（`_step()` 先调用它，`overlay_for()` 被调用时也同步），`_on_reset()` 清空 `_tit_points / _tit_last_v / _tit_ph / _tit_mode` 与全部 `_saw_*`；滴定模式下 `_step()` / `_sample()` 只在滴加体积变化时推送「滴加 HCl 体积（mL）/ 溶液 pH」并追加 `(V, pH)` 数据点（上限 `MAX_SERIES`）。
- **理由**：把滴加体积做成滴定管的 `volume` 属性（滑块拖动即精确可验）而不是动画滴落，便于学生做「每加 0.5 mL 记一次」的定量实验；强酸 / 强碱的过量近似在中学范围内足够，`diff == 0` 显式返回 7.0 避免 `log(0)`；无滴定管或容器不含 `naoh / hcl` 时完全不影响原有加热 / 温度 / CO₂ 逻辑。
- **影响**：`AppState.APP_VERSION = "0.17.0"`；全站 5 板块 26 个实验（化学 4）；`tools/smoke_chem.gd` 扩至 102 项（新增 `_test_titration()` 覆盖公式、变色、读数、曲线与 5 步判定，`_test_titration_page()` 覆盖实验台预览 / 演示 5 / 5 / 曲线 ≥5 组），`tools/smoke_core.gd` 化学计数改 8 器材 / ≥4 实验。

## D-058 滴定曲线与无量纲轴标签：`series()` 返回 `unit = ""`，`LineChart` / `ZPReport` 省略单位后缀（v0.17.0）
- **背景**：pH 没有单位，而 `LineChart.setup()` 与 `ZPReport.chart_svg()` 原先把 y 轴标题一律拼成「y_label / (unit)」，会出现「pH / ()」这样的空单位后缀。
- **决定**：
  - `ChemistrySolver.series()` 在滴定模式且 `_tit_points.size() >= 2` 时返回 `{title: "溶液 pH–滴加体积图像", unit: "", points: _tit_points, color: Color("#10B981"), x_label: "V(HCl)", x_unit: "mL", y_label: "pH"}`；点数不足 2 时返回 `{}`。
  - `LineChart.setup()` 底部轴标签行改为 `y_label if unit == "" else "%s / (%s)" % [y_label, unit]`；`core/report_writer.gd` 的 `ZPReport.chart_svg()` 同步改为 `var y_title := y_label if unit == "" else "%s / %s" % [y_label, unit]`，并输出 `%s   %s ~ %s %s` 形式。
- **理由**：保持 `series()` 协议不变，空字符串是对既有 `unit` 字段的自然解释；有单位的图（热学 `℃`、光学 `cm`、反射 `°` 等）行为完全不变。
- **影响**：`ui/components/line_chart.gd` 与 `core/report_writer.gd` 各改 1 行；`smoke_chem` 断言滴定曲线轴标签 `V(HCl) / mL / pH` 与记录页数据表。

## D-059 中和滴定实验、步骤判定与演示脚本：5 步覆盖「指示剂变色 → 中性点 → 突跃 → 多组数据」（v0.17.0）
- **背景**：新实验需进入实验库与教材目录（章「化学 · 常见的酸和碱」），支持步骤自动判定与一键示例演示，并在未运行时即可预览现象。
- **决定**：
  - 实验 `neutralization_titration`「用 pH 传感器探究酸碱中和反应」（进阶，25 分钟，5 步），初始布局：烧杯 `(10, 70)` `content = "naoh"`、滴定管 `(-95, -75)` `volume = 0`、pH 计 `(135, 70)`。
  - `step_checks()` 的 5 步：① 器材就位且加入酚酞变红（`_saw_red_phen`）② 滴加后酚酞褪色（`_saw_fade`）③ 观测到中性点（`_saw_neutral`，pH 6.5–7.5）④ 碱性（pH ≥ 10）与酸性（pH ≤ 4）都观测到（`_saw_basic and _saw_acidic`）⑤ 至少 5 组不同滴加体积的数据（`distinct >= 5`，按 `snapped(0.01)` 去重）。`_titration_info(experiment, ctx)` 优先复用 `ctx.solver`，否则临时 `ChemistrySolver.new()` 按当前节点计算，使预览态步骤 1 也能正确判定。
  - `demo_plan()`：切药品页 → `mix` 酚酞 → `run` → 选滴定管依次 `set_prop` `volume = 10 / 18 / 19.5 / 20.0 / 20.5 / 21.0` → 切记录页 → `pause`。
  - `overlay_for()` 滴定模式：滴定管读数「已滴加 x.x mL」，pH 计读数「pH x.xx · 酸性 / 中性 / 碱性」（pH < 6.8 酸性、> 7.2 碱性），容器 `chem` 取 `_titration_view()` 的 `color` 与 `name`。
- **理由**：5 组不同体积（含恰在中性的 20.0 mL）才能画出 S 形曲线并覆盖突跃两端；阈值用 pH ≥ 10 / ≤ 4 而不写死 13 / 2，允许学生从 0 逐步滴到 21 mL 时在较低过量端也达标；演示按体积单调递增，符合真实滴定操作；演示会重置布局重建节点，`smoke_chem` 的页面测试在演示结束后重新遍历 `canvas.get_nodes()` 取节点引用，避免 `previously freed`。
- **影响**：`smoke_chem` 新增 `_test_titration()` 与 `_test_titration_page()`（断言 pH 13.00 / 11.10 / 7.00 / 2.91 / 2.61、酚酞由 `#F472B6`「酚酞变红 · 碱性」到 `#E0F2FE`「酚酞褪色 · 酸性」、5 步判定、预览态 3 件器材并仅第 1 步达成、点击 `_toggle_demo` 后 5 / 5、暂停后曲线 ≥5 组、最终读数「pH 2.61 · 酸性」「酚酞褪色 · 酸性」「已滴加 21.0 mL」）。

## D-060 滴定素材与截图：新增 `burette / ph_meter` 自绘 SVG 与 `lab_chem_titration(_curve)` 两张截图（v0.17.0）
- **背景**：两件新器材与新实验需要视觉回归证据，并遵守「全部自绘、不引入商业素材」。
- **决定**：
  - `tools/gen_svg_assets.py` 新增 `svg_portrait(body, w=64, h=160, scale=2, defs="")`，并用它绘制 `burette.svg`（竖长玻璃刻度管 + 刻度线 + 蓝色液面 + 活塞 + 尖嘴 + 液滴）；`ph_meter.svg` 用 `svg_art` 绘制（电极棒 + 圆形探头 + 带屏主机，屏上绿色「PH」字样 + 三个旋钮 + 指示灯）。素材共 33 件器材、图标仍为 48。
  - `qa_shot.gd` 新增 `lab_chem_titration`（滴加 19.5 mL、选中滴定管看 `volume` 滑块与「已滴加 19.5 mL」读数）与 `lab_chem_titration_curve`（滴加 20.0 / 20.5 / 21.0 mL 后切到记录页看「溶液 pH–滴加体积图像」与记录表）。
  - 首版 `lab_chem_titration_curve` 中酚酞褪色调 `#F8FAFC` 与浅灰玻璃底几乎一致、液面看不清，改为 `#E0F2FE` 后重拍并同步断言。
- **理由**：`#E0F2FE` 保留「无色溶液」的观感，又与玻璃底形成可辨边界；滴定管用 64×160 竖长画幅贴合细长造型，`svg_portrait` 沿用 2x 光栅约定；两张截图分别覆盖滴定中段（碱性、酚酞红）与过量后（酸性、褪色、曲线突跃）。
- **影响**：`docs/ASSETS.md` 器材总数改 33（化学 7）；`qa_shot` 共 37 张；`smoke_core` / `smoke_chem` 计数断言同步。

## D-061 核心设计原则：试剂 / 离子做成独立对象类，现象与反应由现实规则动态推导（v0.18.0）
- **背景**：用户明确项目核心设计原则——「根据现实的规则来计算现象，所有试剂溶液或其他物品等全部做成独立的类，包含需要用到的属性，动态计算发生的反应，而不是直接定义哪些试剂溶液会和哪些发生反应」。旧版 `reaction_engine.gd` 虽然已是「参数表 + 通用规则」，但仍是单文件字典 + 静态函数，药品与离子只是字典条目而非对象，不满足「独立类」的要求。
- **决定**：
  - **离子对象**：`modules/chemistry/chem_ion.gd`（`ChemIon`）封装电荷、元素式、离子符号、金属活动性（H = 2.0 基准）、析氢速率 `h2_rate`、溶液 / 析出物颜色、难溶物表 `precipitates`（如 Cu²⁺ 的 OH⁻ 蓝色絮状沉淀、CO₃²⁻ 蓝色沉淀）、微溶盐表 `slightly_soluble_anions`（Ca²⁺ 与 SO₄²⁻ → 系数 0.65）、弱酸根 `weak_acid_root`、多原子标记 `polyatomic`；`ION_DEFS` 登记 H⁺ / Na⁺ / K⁺ / Ca²⁺ / Cu²⁺ / Fe²⁺ / Zn²⁺ 与 OH⁻ / Cl⁻ / NO₃⁻ / SO₄²⁻ / CO₃²⁻。
  - **试剂对象**：`chem_reagent.gd`（`ChemReagent` 基类：显示字段 + 状态字段 + `chem_type() / nature() / is_soluble() / cation() / anion() / to_def()`）与 6 个独立类文件：`chem_acid.gd`（`ChemAcid`，H⁺ + 酸根，显酸性）、`chem_base.gd`（`ChemBase`，阳离子 + OH⁻，溶解度由氢氧化物难溶物表决定）、`chem_salt.gd`（`ChemSalt`，阳离子 + 酸根 + 溶解性，`nature()` 按水解规则：可溶弱酸强碱盐显碱性，如 Na₂CO₃）、`chem_metal.gd`（`ChemMetal`，活动性 / 析氢速率取金属阳离子参数）、`chem_indicator.gd`（`ChemIndicator`，自带酸 / 中性 / 碱三态显色表，`look(nature)` 查表）、`chem_water.gd`（`ChemWater`，溶剂）。
  - **反应结果与规则**：`chem_reaction.gd`（`ChemReaction`：现象名、溶液色、叠加效果、产气速率 / 气体名、沉淀色、配平方程式、`to_info()`）；`chem_formula.gd`（`ChemFormula`：电荷守恒写化学式 + 按原子守恒配平六类方程式）；`chem_rules.gd`（`ChemRules`：金属 + 酸、碳酸盐 + 酸（含分步）、酸 + 碱、碱 + 盐、金属 + 盐、碳酸盐 + 盐六条通用规则 + `react_core()` 优先级调度 + `nature_of()` 共存酸碱性）。
  - **药品库**：`chem_library.gd`（`ChemLibrary`）只做参数化实例化，共 11 种药品；添加新药品 = `ChemAcid.new({...})` / `ChemSalt.new({...})` 等填参数，**不写任何反应对**；添加新离子 = 在 `ION_DEFS` 填参数。
  - **门面兼容**：`reaction_engine.gd`（`ReactionEngine`）保留全部对外静态接口（`reagents() / reagent() / state_info() / mix() / display_name() / inds_of() / core_of()`）与旧状态 id（`LEGACY_IDS / TOKEN_ALIASES`），内部委托 `ChemLibrary` 与 `ChemRules`；`ChemistrySolver` / `ChemistryModule` / 界面卡片不改接口。
- **理由**：规则与数据分离后，新药品只填客观属性即可参与所有已有规则（自检用从未定义过的 K₂CO₃ / HNO₃ / CuCl₂ / CaCl₂ 验证了中和、金属 + 酸、碳酸盐分步、碱 + 盐沉淀、碳酸盐沉淀、置换、水解全部自动成立）；对象自带属性也让判定更贴近现实（如溶解度由离子对决定，而非按药品写分支）；门面保持兼容使旧存档、旧测试与界面零回归。
- **影响**：`modules/chemistry/` 新增 9 个 `.gd`（含 `.uid`）；`tools/smoke_chem.gd` 新增 `_test_oo()`（对象类型、离子组成、活动性、水解、6 类动态规则与未定义试剂自动推导），共 174 项；其余 8 个冒烟 OK。**本原则为项目长期约定**，已写入 `.workbuddy/memory/MEMORY.md` 与 `docs/ARCHITECTURE.md`：后续新增物品 / 板块优先采用「独立对象类 + 现实属性参数 + 通用规则」，不在模块里写「A 与 B 反应」这类成对特例。

## D-062 用量与滴加顺序规则：可溶一元碳酸盐分步、反滴与微溶钝化都走参数（v0.18.0）
- **背景**：补充化学药品（稀硫酸、锌粒、碳酸钠溶液）与「药品用量 / 滴加顺序」课型：向 Na₂CO₃ 溶液逐滴加盐酸，酸不足时无明显现象、过量才放出 CO₂；反滴（Na₂CO₃ 滴入盐酸）立即产气；CaCO₃ 与稀硫酸反应因 CaSO₄ 微溶覆盖而变慢。
- **决定**：
  - `ChemLibrary` 新增 `h2so4` 稀硫酸（`ChemAcid`，anion = so4）、`zn` 锌粒（`ChemMetal`，活动性 4、`h2_rate 2.8`）、`na2co3` 碳酸钠溶液（`ChemSalt`：cation = na、anion = co3、`soluble = true`、`gas_rate 3.0`；`nature()` 由水解规则得 `base`）；药品库共 11 种。
  - `ChemRules.carbonate_and_acid(carb, acid, stage)`：可溶一元碳酸盐（`soluble && cation.charge == 1`）且 `stage == 1` 时先按 `ChemFormula.eq_carbonate_stage1` 生成碳酸氢盐（无气泡、`kind = "stage1"`、`effect = ""`，仍显弱碱性）；否则按 `eq_carbonate_acid` 放出 CO₂。速率 = `carb.gas_rate × cat.slightly_soluble_factor(an.key)`：CaSO₄ 微溶（0.65）使 CaCO₃ + 稀硫酸速率为 1.56 mL/s 并在说明里写明微溶覆盖钝化。
  - 状态 id：分步中间体仍用 `_canonical_id(parts, 1)` 追加 `_1`（`hcl_na2co3_1` / `h2so4_na2co3_1`）；`mix()` 中「可溶一元碳酸盐 + 少量酸」只置 `new_stage = 1`，继续加酸时 `probe.reacted` 或 `new_stage == 1` 决定规范 id（到 `hcl_na2co3`）；反滴（容器为酸，加入 `na2co3`）不经过中间体，直接得 `hcl_na2co3`。
  - `ChemistrySolver`：新增 `_note_transition(old, new)` 在 `_step()` 与 `overlay_for()` 状态变化时记录 `_saw_low_acid`（进入 `hcl_na2co3_1`）、`_saw_excess_co2`（`hcl_na2co3_1 → hcl_na2co3`）、`_saw_reverse_drop`（`hcl → hcl_na2co3`）；`order_summary()` 暴露给模块步骤判定；`_sample()` 与 `overlay_for()` 产气读数改用 `info.gas_name`（「生成 H₂ 体积」「冒气泡 · H₂」）。
- **理由**：分步与反滴是离子反应顺序的自然结果（CO₃²⁻ 先结合 H⁺ 成 HCO₃⁻，再结合一个 H⁺ 才放出 CO₂），用 `stage` 与状态迁移判定而不为 Na₂CO₃ 写特例；微溶覆盖用离子对的 `slightly_soluble_anions` 系数表达，换成其它微溶盐也能复用。
- **影响**：化学药品 11 种；`smoke_chem` 的 `_test_rules / _test_hydrogen_gas / _test_order` 覆盖硫酸 / 锌 / 碳酸钠、分步与反滴、1.56 mL/s 钝化；旧有断言不变全部通过。

## D-063 化学式与方程式生成修复：多原子酸根加括号、碳酸盐 + 酸按原子守恒求最简系数（v0.18.0）
- **背景**：对象化后用从未定义过的试剂自测（K₂CO₃ + HNO₃、Zn + HNO₃）暴露两处原引擎遗留缺陷：① `_salt_formula` 直接拼接「阳离子 + 个数 + 酸根 + 个数」，多原子酸根个数 > 1 时输出 `ZnNO₃₂` 这类错误式子；② `_eq_carbonate_acid` 的系数推导对一价阳离子碳酸盐会多出前导系数 2（实际生成 `2Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑`，原子不守恒；旧测试用 `contains` 恰好被前缀掩盖）。
- **决定**：
  - `ChemIon` 增加 `polyatomic` 标记（OH⁻ / NO₃⁻ / SO₄²⁻ / CO₃²⁻ 为 true）；`ChemFormula.ion_part(ion, count)` 在 `polyatomic && count > 1` 时输出 `(NO₃)₂` 形式，`salt_formula` 改用它。
  - `ChemFormula.eq_carbonate_acid` 改为按 H / C / 阳离子 / 酸根四种守恒在 `k2 ∈ [1, 24]` 内搜索最小整数解后约分：`H：a·k2 = 2·k4`、`C：mc·k1 = k4`、`阳离子：kc·k1 = sm·k3`、`酸根：k2 = sa·k3`。
- **理由**：化学式与方程式必须按守恒律生成，才配得上「对象化 + 规则引擎」；旧实现把系数凑巧写成了只对二价阳离子碳酸盐成立的形式。
- **影响**：`CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑`、`Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑`、`CaCO₃ + H₂SO₄ → CaSO₄ + H₂O + CO₂↑`、`Zn + 2HNO₃ → Zn(NO₃)₂ + H₂↑`、`K₂CO₃ + 2HNO₃ → 2KNO₃ + H₂O + CO₂↑` 等均正确；旧冒烟 162 项与新增 12 项（`_test_oo()`）全部通过。

## D-064 化学新实验「用量与滴加顺序」「锌与稀硫酸制氢气」、演示节点快照与截图（v0.18.0）
- **背景**：新药品与新规则需要落到课型、步骤判定、一键演示与视觉回归；同时补 P5 的一键演示稳定性问题。
- **决定**：
  - 新实验 `na2co3_hcl_order`「探究碳酸钠与稀盐酸反应的用量与滴加顺序」（章「化学 · 酸碱盐」，进阶，20 分钟，5 步：碳酸钠溶液加入稀盐酸无明显现象 → 继续加至过量冒气泡 → 反滴立即冒气泡 → 运行并记录「生成 CO₂ 体积」→ 手写方程式手动勾选；布局两烧杯 `(-175, 40) na2co3` 与 `(95, 40) hcl`，间距 270 px 避免读数胶囊重叠）。
  - 新实验 `zn_h2so4_hydrogen`「探究锌与稀硫酸反应制取氢气」（章「化学 · 金属与金属材料」，进阶，20 分钟，4 步：加入锌粒 → 加入稀硫酸冒 H₂ 气泡 → 点燃酒精灯并移到试管附近（≤ 240 px）加热 → 运行记录「生成 H₂ 体积」；布局试管 `(0, 0)`、酒精灯 `(-170, 40)`、温度计 `(130, -10)`）。
  - 两个实验各配 `demo_plan`（切药品页 → 加药 → 吐司说明 → `run` → 切记录页 → `pause`），`step_checks()` 通过 `_order_info()`（复用 `ctx.solver` 的 `order_summary()`）判定。
  - 通用层：`LabPage` 新增 `_demo_order`，`_toggle_demo()` / `_run_next_demo_action()` 在演示开始时对 `canvas.get_nodes()` 拍快照，`_demo_node(def_id, index)` 优先从快照按 `def_id + index` 取节点；解决「选中器材会置顶节点、导致演示脚本里同名烧杯的 `index` 漂移」的问题。
  - 版本 `AppState.APP_VERSION = "0.18.0"`；`qa_shot.gd` 新增 `lab_chem_order`（左杯碳酸钠 + 两次盐酸、右杯盐酸 + 碳酸钠，都冒 CO₂ 气泡，选中左杯看面板方程式）与 `lab_chem_hydrogen`（锌粒 + 稀硫酸，点燃并移近酒精灯，选中试管看「冒气泡 · H₂」与温度 37.2 ℃）；截图共 39 张。
  - 首次截图发现两只烧杯读数胶囊因 210 px 间距重叠，调整实验布局为 270 px 后重拍。
- **理由**：5 步 / 4 步把「用量、滴加顺序、金属活动性、加热加快」这些变量都落到可观测现象上；演示节点快照是通用层修复，后续任何含多件同名器材的演示都受益。
- **影响**：全站 5 板块 28 个实验（化学 6）、化学 11 种药品 / 8 件器材；`smoke_chem` 174 项全部通过（`_test_order()`、`_test_hydrogen_gas()`、`_test_order_page()`、`_test_hydrogen_page()` 含演示 5 / 5 与 4 / 4）；其余 8 个冒烟 OK；`check_text.py OK`。

## D-065 实验报告分页与实验日期可自定义（v0.19.0）
- **背景**：v0.8.0 的 HTML 报告是单页连续卡片流，打印 / 另存 PDF 时各节随意跨页、没有页码；抬头「实验日期」固定取导出当天，不能填写实际上课日期。
- **决定**：
  - `ZPReport.build_html()` 改为多页 `section.sheet`：第 1 页 Hero + 实验信息抬头 + 实验概述（可选）+ 步骤评分；第 2 页 装置与参数；第 3 页 数据记录与图像；第 4 页 说明（可选，无说明时共 3 页）。`_wrap_pages(pages, foot_prefix)` 统一生成页脚「第 n / N 页」。
  - 屏幕端 `.sheet` 独立白卡片（圆角 + 浅阴影 + 虚线上边框页脚），`.sheet .card` 去边框；打印端 `@page{size:A4;margin:12mm}` + `@media print` 中 `.sheet{break-after:page;page-break-after:always}` 且 `.sheet:last-child` 取消，实现一页一张。
  - 新增 `ZPReport.experiment_date_of(data)`：优先 `data.experiment_date`（非空），否则回退 `generated_at` 的日期部分；`AppState.DEFAULTS` 新增 `experiment_date: ""`，设置弹窗「实验报告信息」增加「实验日期」输入框（占位提示「留空则取导出当天，如 2026-12-24」），`LabPage._collect_report_data()` 传入该设置；Markdown 抬头追加「实验日期：…」。
- **理由**：报告要能被直接打印成学案 / 归档，分页与页码比连续长页更符合教师使用习惯；用 `break-after` 显式分页而不是依赖内容自动折页，测试可断言页数与页码且打印结果稳定。实验日期与学校 / 班级 / 姓名同属抬头信息，放进同一设置区、留空自动回退，向后兼容旧报告数据。
- **影响**：`smoke_teach` 新增 5 项（4 页含页码、3 页无说明、A4 分页规则、`experiment_date_of` 优先 / 回退、自定义日期写入 HTML 与 Markdown）；原有报告断言（`class="info"`、评分 / 进度条 / 打印样式等）全部保持通过；样例报告以 Edge 无头渲染目检通过。

## D-066 上次实验徽标与「继续上次实验」一键入口（v0.19.0）
- **背景**：v0.12.0 已有 `progress.cfg [meta]` 记录最近实验，但只有主页 Hero 用了它；在实验库里学生仍需靠进度徽标自行寻找上次实验。
- **决定**：
  - `TextbookRow` 与 `ExperimentCard` 通过 `AppState.get_last_experiment()` 判断是否为最近实验，是则显示蓝色「上次实验」徽标（`#DBEAFE / #1D4ED8`）；操作提示依次为：已完成「再次实验」→ 进行中或为上次实验「继续实验」→ 其余「开始实验」。
  - `LibraryPage` 顶栏新增 `_continue_btn`「继续上次实验」（`play` / `Soft`），`_refresh()` 调用 `_refresh_continue_button()` 按有无上次实验显示并设置 tooltip「继续上次实验：板块 · 实验名」，`_on_continue_last()` 直接 `Router.navigate("lab", {module, experiment})`。
- **理由**：把「上次实验」做成徽标 + 顶部一键按钮，和卡片已有的点击进入行为互补：卡片上看得到状态，顶栏随时一键直达；复用既有 `progress_changed → _refresh()` 链路，清除进度后按钮与徽标自动消失，无需新事件。
- **影响**：`smoke_ui` 新增 5 项（顶栏按钮可见与文案、卡片视图徽标 +「继续实验」、教材目录视图徽标 +「继续实验」、点击按钮直达热学 `boil_water`）；`qa_shot` 新增 `library_continue` 截图（顶栏按钮 + 卡片「已完成 / 再次实验」），`library_textbook` 同步重拍。

## D-067 学习进度按板块统计（v0.19.0）
- **背景**：主页「学习进度」卡片与设置弹窗此前只给出全局「已开始 / 已完成 / 共 n 个」汇总，看不出哪个板块薄弱。
- **决定**：`HomePage._build_progress()` 卡片改为 `vbox`（主进度条行 + 新增「各板块」行），遍历 `AppState.available_modules()`，用板块强调色圆点 + `"{short_name} {completed} / {total}"` 展示 `module_progress()` 结果；`settings_dialog._progress_summary()` 追加 `_module_breakdown()`，在有进度记录时输出「各板块：物理 a / n · 化学 b / m …」。
- **理由**：`module_progress()` 早已存在（v0.11.0），只差呈现；不新增数据结构，主页与设置共用同一汇总口径，清除进度后自动归零。
- **影响**：`smoke_ui` 新增 1 项（主页显示「各板块」与「化学 1 / 6」「物理 0 / 5」）；`home.png`、`lab_settings.png` 重拍目检通过（设置弹窗可见「实验日期」输入框与「各板块：物理 0 / 5 · 化学 0 / 6 · 光学 0 / 6 · 热学 0 / 6 · 声学 0 / 5」）；版本升至 v0.19.0，截图共 40 张。

## D-068 实验台全面改为实时运算（v0.20.0）
- **背景**：此前实验台遵循「放置器材 → 点击运行 → 修改参数自动停止并清空叠加层 → 再次点击运行」的离散模拟流程。用户明确要求改为实时进行运算实验，而不是单击按钮后再开始，更接近真实实验台「通电即亮、加热即升温、改参数即变」的体验。
- **决定**：
  - 进入实验台（`_apply_experiment`）立即 `_running = true` 并调用幂等 `_ensure_running()` 创建并启动求解器；顶栏主按钮常态为「暂停」，点击或按 `Space` 在 `_pause_realtime()`（保留求解器、读数与叠加层）与 `_ensure_running()` 间切换；状态标签为「实时运行中 / 已暂停」。
  - 所有器材 / 参数 / 导线 / 历史栈变动统一走 `_sync_scene_edit(rebuild_nodes)`：节点数变化或 `rebuild_nodes=true`（增删器材、撤销重做、重置、读档）时重建求解器并立即继续运行；仅参数或导线变化时，电路调用 `CircuitSolver.refresh_live()` 原地重解（不清空会话时间、不改变运行状态），其它非 `live_props` 求解器调 `LabSolver.refresh_live()`（`reset + start`，保留原运行状态），`live_props`（化学）直接刷新叠加层。
  - `_process(delta)` 在 `_running` 时不再弹「模拟已暂停」提示，而是自动补齐求解器并持续 `solver.step(delta)` + `_apply_overlay()`。
  - 单步 `_step_once()` 先暂停再推进 0.05 s；一键演示开始时先 `_pause_realtime()` 停稳在初始画面，之后完全由演示脚本里的 `run / pause` 动作通过 `_ensure_running()` / `_pause_realtime()` 接管。
- **理由**：实时运算的关键是「区分运行开关与参数变更」——旧代码用 `_stop_sim()` 同时处理两者，导致任何改动都退回「就绪」态。拆分为幂等 `_ensure_running()` 与 `_pause_realtime()` 后，外部重复触发启动不会误暂停，参数变动也能保持运行状态。电路是静态求解，覆写 `refresh_live()` 原地重算可以避免拨动开关时读数被清空重计。
- **影响**：更新 `smoke_ui / sim / circuit / chem / optics / teach / thermal` 中依赖手动 `_toggle_run` 启动和「改参数停止并释放求解器」的断言；`qa_shot` 全部 `_toggle_run` 调用改为 `_ensure_running`（原先把已自动运行的实验台暂停了）。`LabPage._stop_sim()` 保留为兼容方法（置 `_running=false` 并释放求解器，不会被自动重启）。重拍 5 张实验台截图确认「实时运行中」与实时数据曲线正常。


## D-069 内置开源中文字体与 Web 网页版导出（v0.20.1）
- **背景**：用户要求「导出 web 看一看效果，桌面上创建一个新文件夹存放」。首次导出到 `/path/to/ZPLab-Web/` 后，浏览器里全部中文变成方框（带十六进制字形编码的缺字框）：原因是主题用的是 `SystemFont`（微软雅黑 / 苹方 / 文泉驿系统字体栈），浏览器沙箱内没有 Windows 系统字体。同时原 Noto 字体不含化学下标 `₀-₉` 与部分图标字符（`✦ ✕ ⚙ ▸ ▾`）。
- **决定**：
  - 主题 `ui/theme/zp_theme.gd` 的 `_font(weight)` 改为构建 `FontVariation`：`base_font` 为打包的 `assets/fonts/NotoSansSC-VF.ttf`（Noto Sans SC Variable，SIL Open Font License 1.1，Copyright Adobe），通过 `variation_opentype = {TextServer.name_to_tag("wght"): weight}` 驱动 400 / 600 / 700 字重；`fallbacks = [_fallback_font]` 指向打包的 `assets/fonts/DejaVuSans.ttf`（补充化学下标与符号字形），DejaVu `allow_system_fallback = true`。字体与两份许可文本（`LICENSE-NotoSansSC-OFL.txt`、`LICENSE-DejaVu.txt`）都随仓库提交并在 `docs/ASSETS.md` 登记。
  - `export_presets.cfg` 配置 `Web` 预设（不入库，见 `.gitignore` 外的工作区配置约定），关闭线程支持（`variant/thread_support=false`），`export_path` 指向 `../ZPLab-Web/index.html`。导出目录放一键预览脚本 `start_preview.bat`（`python -m http.server 8080` 并打开浏览器）。
- **理由**：Web 沙箱与跨平台桌面都不能保证微软雅黑存在；自带 SIL OFL 1.1 字体 + 回退字体一次解决 Web 中文方框、下标/符号缺字与跨平台字形不一致三个问题。关闭 Web 线程支持可免去部署方的跨域隔离响应头配置，学校机房 / 普通静态空间直接可用。
- **踩坑与 Web 验证经验**：
  - 浏览器复用 `--user-data-dir` 时曾把此前中断下载的残缺 `index.wasm` 缓存住，后续请求拿到 `304 Not Modified` 直接加载坏文件报 `CompileError: section was shorter than expected`；验证脚本必须每次使用全新 profile 目录并 `Network.setCacheDisabled(true)`。
  - CDP 目标列表里 `type == "page"` 的第一个可能是 Edge 自动打开的 `edge://sync-confirmation-dialog/` 标签页，必须按 `url` 过滤游戏地址（或监听并关闭同步弹窗），否则脚本会连到错误页面。
  - 无头 Edge 使用 SwiftShader 软渲染（`--use-angle=swiftshader`）时，进入实验台偶发 WebGL 上下文丢失与 `object does not belong to this context` 刷屏；改用硬件 ANGLE D3D11（`--use-gl=angle --use-angle=d3d11`）后零报错、`webglcontextlost` 未触发。
- **影响**：`APP_VERSION = "0.20.1"`；`index.pck` 约 16.5 MB（内嵌 17.7 MB TTF 源经压缩后打包）；9 个冒烟 OK、`check_text.py OK`；桌面 `home / lab` 与 Edge Web 端首页、实验台实时运算（小车速度连续变化）截图目检全部通过。


## D-070 GitHub Actions 自动构建 Web 并发布到 gh-pages 分支（GitHub Pages）
- **背景**：用户已将仓库发布到 GitHub（`Potato4096/ZPLab`），要求「创建 GitHub Actions 配置文件，push 后自动编译为静态网页，放在独立的 gh-pages 分支中，并启用 GitHub Pages」。
- **决定**：
  - 新增 `.github/workflows/deploy-pages.yml`：触发条件为 `push` 到 `main` 分支和 `workflow_dispatch`（避免每次任意分支 push 都覆盖线上站点）；权限 `contents: write`；并发组 `pages` 取消进行中旧任务。
  - 导出预设 `export_presets.cfg` 改为 `export_path="build/web/index.html"`（相对路径，不含任何本机用户名/目录），从 `.gitignore` 移除并正式入库，本地与 CI 共用同一份 Web 预设；`build/` 目录本身已在 `.gitignore` 中。其它密钥/环境文件（`.env*`、`*.pem`、`*.key`）继续保持忽略。
  - Runner（`ubuntu-latest`）安装 Godot `4.8-stable` Linux 单线程无头导出环境：通过 `actions/cache@v4` 缓存 `~/godot-bin` 与 `~/.local/share/godot/export_templates/4.8.stable`；未命中缓存时从 GitHub Releases 下载（失败自动回退到官方对象存储镜像），TPZ 内只解压 `web_nothreads_release.zip` 与 `web_nothreads_debug.zip` 后删除原包节省磁盘。执行 `godot --headless --path . --import` 后执行 `godot --headless --path . --export-release "Web" build/web/index.html`（注意必须预先 `mkdir -p build/web`，否则 Godot 报「目标文件夹不存在或无法访问」）。
  - 产物写入 `.nojekyll` 后使用 `peaceiris/actions-gh-pages@v4` 发布到 `gh-pages` 分支（`force_orphan: true`，不累积大体积 wasm 历史）；Pages 站点源设置为 `gh-pages` 分支 `/ (root)`（`build_type=legacy`），单线程 `variant/thread_support=false` 使站点在 GitHub Pages 默认响应头下即可直接运行，无需跨域隔离头。
- **验证与注意**：本地用相同导出命令实测生成完整 `index.html / index.js / index.wasm / index.pck`；`gh` CLI 已具备 `repo` 与 `workflow` 权限可直接推送工作流与调用 Pages API。GitHub Pages 首次上线有数分钟 CDN 传播延迟；更新后浏览器若缓存旧包可按 `Ctrl+F5` 强刷。


## D-071 字体子集化、PWA 缓存与多 PCK 模块资源包按需挂载（v0.21.0）
- **背景**：GitHub Pages 上线后用户提出「可以不打包成 PCK，而是以独立资源的形式，这样按需求加载也快的多」，并在询问方案后选择 **1+2（字体瘦身 + PWA 缓存 + 多 PCK 按需挂载）**。
- **技术核实**：
  - Godot 4.8 官方 Web 导出器没有「不输出 PCK、导出散文件目录」的选项；Web 引擎的 `res://` 走虚拟文件系统（PCK 挂载），启动前必须下载挂载主 `index.pck`，散文件不会自动按需 HTTP 拉取。因此真正的按需加载采用**多 PCK 资源包**（`--export-pack` 导出分包，运行时 `ProjectSettings.load_resource_pack` 挂载）。
  - 原 16.5 MB 主 PCK 中约 16 MB 来自 17.7 MB 的 `NotoSansSC-VF.ttf`；模块代码本身很小（5 个包每个 48–90 KB）。实测访问 GitHub Pages 跨境链路瓶颈在网络带宽（单流约 0.03 MB/s），减少首屏字节数才是有效杠杆。
- **决定**：
  - 字体子集：`tools/subset_font.py`（依赖 fontTools）按「项目源码全部字符 + GB2312 一级常用汉字 3755 字 + ASCII/拉丁/希腊/上下标/箭头/数学符号」裁剪，保留 `fvar` 的 `wght` 轴（100–900）与 OFL 名称记录；裁剪后约 **2.01 MB**，字体探针与桌面 `home`、Web 端均无缺字。原始完整字体备份在仓库外私有目录，不入 git。
  - 分包预设：`export_presets.cfg` 主 `Web` 预设 `exclude_filter` 排除 5 个 `modules/<mod>/*` 与 `tools/*`（主 PCK 从 16.5 MB 降至约 **4.3 MB**）；新增 5 个 `ModulePack*` 预设（`export_filter="resources"`、`export_files` 为各模块 `.gd` 列表、`script_export_mode=1` 纯文本脚本）。`tools/sync_pack_presets.py` 同步文件列表并规范化预设关键字段，CI 每次导出前强制执行，防止本地 Godot 编辑器内存旧配置覆盖或新增脚本漏打包。
  - 运行时加载：`app/core/pack_loader.gd` 负责绝对 URL 转换（`JavaScriptBridge` 取 `origin + 目录`）、拉取 `packs_manifest.json`（`{version, packs: {<id>: {file, sha256, size}}}`）、并发去重下载（`HTTPRequest` 内存字节 + `HashingContext` sha256 校验）、落盘到 `user://packs/<hash 文件名>.pck`（命中本地 sha256 缓存则免下载，支持离线复用）、`ProjectSettings.load_resource_pack(path, false)` 挂载并 `can_instantiate()` 验证。`AppState` 提供 `ensure_module_ready()` 异步接口与后台预取；`main.gd` 路由守卫带 `_route_seq` 序号防竞态，进入含 `module` 参数的路由前先确保模块就绪；首页主按钮在未预取完时也会等待按需加载。PWA 开启（`ensure_cross_origin_isolation_headers=false`），由 Godot Service Worker 缓存主包与 wasm（每次构建 `CACHE_VERSION` 变化自动换缓存名）。
- **踩坑与分包编码约束（重要）**：
  - Web 端 `HTTPRequest.request()` 只接受带 scheme 的绝对 URL，传相对路径报 `Invalid URL scheme: ''`；且同步返回非 OK 时不发 `request_completed` 信号，必须立即检查返回值退出。
  - 附加 PCK 挂载时 **Godot 不会合并其 `global_script_class_cache` 到运行时全局类表**：包内兄弟脚本不能用裸 `class_name` 标识符互引，统一用 `const X = preload("res://...")` 与路径字符串 `extends "res://..."`（主包基类如 `LabModule / LabSolver` 在全局表中，可正常作类型注解）。
  - 注入的 `const X` **不得与父类同名常量冲突**（否则报 `The member "X" already exists in parent class ...`）：父类已有的常量直接继承复用，不重复声明。
  - 脚本内引用**自身 `class_name`**（如静态工厂 `-> ChemIon`、`ChemIon.new()`）在全局类表缺失时也会失败，且不能 preload 自身形成环：静态方法改为不写返回类型注解 + 裸 `new()`；调用处对应把 `:=` 改为 `=` 避免从 Variant 推断类型报错。
- **影响与验证**：`APP_VERSION` 升至 `0.21.0`；桌面/编辑器因为模块文件本地存在仍同步注册全部 5 模块，9 个冒烟全部 OK；本地 Web 导出 + Edge CDP 实测 5 个模块包全部 `script_ok=true`、零脚本错误，首页显示全部 5 板块卡片，点击主按钮进入实验台「实时运行中」且小车速度连续变化。


## D-072 实验台自由沙盘：通用空间关系层 + 靠近倾倒 + 酒精灯吸附加热（v0.22.0）
- **背景**：用户要求把实验台重设计为类似 NB 实验室的自由沙盘：药品瓶与器材可自由摆放，不同物品按实际位置产生关联（试管拖到酒精灯上即可加热、烧杯靠近出现倾倒选项），并用道具直接操控物品。
- **决定**：
  - **通用层只做几何，学科层只做反应**：新增 `lab/sandbox_rules.gd`（`SandboxRules`，全局类、仅依赖 `ApparatusNode` 的位置 / `size` / `props` / `def`）统一给出倾倒配对、加热对准、道具命中等判定；是否真的能倾倒、混合出什么、能否加热分别由 `def.can_pour / can_receive / heatable`（缺省 true）和模块钩子决定。倾倒转移不写死任何药品组合，`LabModule.mix_states_content()` 默认不支持，化学覆写为 `ReactionEngine.mix_states()`（把来源状态各组成按 `mix()` 通用规则逐个并入，沿用 `ChemRules`）。
  - **倾倒交互**：两盛液容器口部距离 ≤ 235 px 且高度差 ≤ 115 px 时，画布绘出橙黄色虚线箭头，浮层操作条显示「把 A 倒入 B」主按钮（每 0.08 s 刷新，拖动中与演示中隐藏）。点击后一次撤销记录同时把源 `content` 置空、目标写为生成物，并播放 0.72 s 倾斜 + 液流动画；无变化只 toast 提示不记历史。
  - **加热位置关联**：可加热容器拖到点燃酒精灯附近松手（水平 ±125 px、灯中心上方 175 px 至下方 20 px）自动吸附到 `snap_heat_pos()`（容器底部位于外焰中部），记录为一次可撤销移动并 toast 提示。加热判定保留既有 240 px 距离规则以保证旧实验/演示兼容，仅新增 `heat_alignment()`（水平 ≤ 64 px 且底部距焰心 ≤ 36 px 判定 aligned）用于「外焰加热中」的读数与警告增强。
  - 版本号从 v0.22.0 起递增；A4 道具操控预留 `LabModule.use_tool()` 与 `SandboxRules.tool_target_at()`。
- **影响与验证**：新增 `smoke_chem._test_sandbox()` 23 项覆盖状态级倾倒守恒、空间阈值、操作条显隐、撤销恢复与吸附加热，`smoke_chem / smoke_ui / smoke_core / smoke_thermal` 均 OK、`check_text OK`；新增 QA 截图 `lab_sandbox_pour / lab_sandbox_heat` 目检通过。


## D-073 自由沙盘道具协议：模块声明结果、通用层落账撤销（A4）
- **背景**：沙盘里需要「用道具直接操控物品」——点火器 / 火柴点燃酒精灯、灯帽盖灭、胶头滴管吸取并滴加液体、玻璃棒搅拌等，且不能把每个道具交互写成 UI 里的硬编码分支。
- **决定**：
  - 器材定义以 `tool_kind` 标记道具（化学：`igniter / lamp_cap / dropper / glass_rod`，「道具」分类）；道具节点不带 `content`，因此不参与倾倒配对与加热吸附。
  - `LabModule.use_tool(tool_kind, target, tool, ctx)` 为通用钩子：学科模块只返回 `{ok, message, changes: [{node: "target"|"tool", key, value}]}`，不直接修改节点；`LabPage._use_tool_at()` 在道具拖放松手时用 `SandboxRules.tool_target_at()` 命中目标，调用模块，随后把全部 `changes` 合并为**一条**撤销记录（批量 `set_prop` + `_sync_scene_edit(false)`），并让道具回到拖放前的位置（不占历史）。道具拖到空白处只提示不生效。
  - 胶头滴管用独立属性 `state`（类型 `content`，仅用于显示与清空）保存所吸取的液体：拖到盛液容器上「吸取」，再拖到另一容器上以 `ReactionEngine.mix_states()` 逐滴加入；滴管可重复滴加（不自动清空）。属性面板对道具的 content 行给出专门引导文案与「清空」按钮；`ChemistrySolver.overlay_for()` 为滴管提供「空滴管 / 已吸取 …」读数胶囊。
  - 新增 4 件自绘道具插画（`igniter / lamp_cap / dropper / glass_rod`），由 `tools/gen_svg_assets.py` 生成。
- **影响与验证**：`ChemistryModule` 器材 8 → 12 件、分类 3 个；`smoke_chem` 新增 `_test_tools()` 18 项（协议 8 + 页面拖放 / 自动回位 / 撤销 10），`smoke_chem / smoke_core / smoke_ui` 均 OK；新增截图 `lab_sandbox_tools` 目检通过。


## D-074 药品瓶实体：动态试剂瓶定义与「来源不减少」的倾倒守恒（A5）
- **背景**：用户要求实验台像 NB 实验室一样能自由摆放药品瓶；药品瓶应是可按位置参与倾倒的实体，而不是只能在左侧列表点击的抽象条目。
- **决定**：
  - 试剂瓶不逐个人工定义，而由 `ChemistryModule.bottle_def(reagent_id)` 依据药品库动态生成（`id = bottle_<药品>`、`bottle_of`、`can_pour=true / can_receive=false / heatable=false / reusable_source=true`），并覆写 `find_apparatus()` 解析 `bottle_` 前缀；`module.apparatus` 列表不含试剂瓶，避免左侧器材库膨胀。所有药品（含后续阶段 C 新增）自动获得可摆放的试剂瓶与 1 张通用底图 `reagent_bottle.svg`。
  - 放置途径两条：① 药品页签未选中容器（或选中试剂瓶）时点击药品卡片 → 在画布空位放置；② 按住药品卡片拖到画布落点（`ReagentCard._get_drag_data()` 返回 `{kind:"reagent", id}`，`LabCanvas` 新增 `reagent_dropped`）。`ReagentCard` 改为鼠标松开才触发单击加入，避免拖拽时误加。选中容器后单击药品仍直接加入（兼容原有实验与演示）。
  - 倾倒守恒修正：`reusable_source` 来源（试剂瓶）倾倒后瓶内药品不减少，只更新目标容器；普通容器之间倾倒仍清空来源。撤销 / 重做还原目标状态（及非复用来源的原有状态）。操作条 / 历史文案优先用 `short_name`；属性面板对试剂瓶只展示说明；液流颜色取瓶内药品色；瓶顶读数胶囊显示药品名。
- **影响与验证**：化学器材仍 12 件 + 动态试剂瓶；新增 `smoke_chem._test_bottles()` 16 项（定义、解析、拖放接收、放置、倾倒冒气泡、瓶不减少、撤销 / 重做、拖放放置），集成用例 3 项；`smoke_chem / smoke_ui / smoke_core / smoke_teach` 均 OK，`check_text OK`；新增截图 `lab_sandbox_bottle` 目检通过。


## D-075 电路拆分为独立第 6 板块 `circuits`（v0.23.0，B1）
- **背景**：用户要求把电学从「物理实验室」中拆出来成为独立板块，并以此承接后续常见电路元件大扩充；同时必须保留原有电学实验 id（`intro_circuit / ohm_law / series_parallel`），避免 `user://progress.cfg` 里已有学习进度失效。
- **决定**：
  - 新建 `modules/circuits/`：`circuits_module.gd`（`class_name CircuitsModule`，id `circuits`、名称「电路实验室」、简称「电路」、accent `#D97706`、图标自绘 `assets/icons/circuit.svg`、分类 `["电学"]`），把电池组 / 小灯泡 / 开关 / 电流表 / 电压表 5 件器材与 3 个实验（id 原样保留、标题文案沿用）及其 `step_checks / demo_plan` 整体迁入；`circuit_solver.gd`（`CircuitSolver`，MNA）从 `modules/physics/` 移动到 `modules/circuits/`，保持 `const CircuitSolver = preload("res://modules/circuits/circuit_solver.gd")` 的分包写法。
  - `PhysicsModule` 收敛为力学板块（3 件力学器材 + 2 个力学实验，`categories = ["力学"]`，文案改为「力学虚拟实验室」并指引「电路实验室」），不再依赖 `CircuitSolver`。
  - `AppState`：`MODULE_SCRIPT_PATHS` 新增 `"circuits"`，`MODULE_LOAD_ORDER = ["physics", "circuits", "chemistry", "optics", "thermal", "acoustics"]`（电路排第 2 位，主页第 2 张卡即电路），`APP_VERSION = "0.23.0"`。
  - 多 PCK 分包接线一次改齐：`tools/sync_pack_presets.py` 的 `MODULES` 加 `("circuits", "ModulePackCircuits")`；`export_presets.cfg` 新增独占 index 的 `[preset.6]` + `[preset.6.options]`（`name="ModulePackCircuits"`、platform `Web`、`export_path="build/web/packs/circuits.pck"`），运行 `python tools/sync_pack_presets.py` 自动同步主包 `exclude_filter`（排除 `modules/circuits/*`）与各包 `export_files`；`.github/workflows/deploy-pages.yml` 三处同步（`PRESETS` 加 `[circuits]`、`for mod in ...` 加 `circuits`、Python manifest 元组加 `"circuits"`）。
  - 主页：Hero 副标题改为「力学、电路、光学、热学、声学到化学」；新增 `_on_module_hero_pressed(module_id)` 通用入口；无上次实验时主按钮仍为「进入物理实验室」并加次按钮「进入电路实验室」，有上次实验时次按钮改「进入电路实验室」。板块卡片沿用 >4 三列布局（6 卡片 3×2 首屏完整可见）。
  - 冒烟：`smoke_core` 改 6 板块（physics 3 器材 / 2 实验、circuits 5 器材 / 3 实验、`find_experiment("ohm_law")` 在 physics 为空）；`smoke_circuit` 改用 `CircuitsModule.new()` 与 `module="circuits"` 路由；`smoke_ui / smoke_teach / qa_shot` 路由改 `circuits`，进度种子覆盖 6 板块。旧 `physics/<电学实验>` 进度键不再对应（实验 id 保持不变是优先保护目标，旧电学进度为新键 `circuits/<实验id>`）。
- **影响与验证**：全站仍为 28 个实验（物理 2 + 电路 3 + 化学 6 + 光学 6 + 热学 6 + 声学 5），板块 5 → 6；9 个冒烟（core / ui / sim / circuit / chem / optics / teach / thermal / acoustics）全部 OK，`check_text OK`，`sync_pack_presets` 后无剩余 diff；重拍 `home / library / lab_circuit / lab_open` 目检通过（6 卡片三列两行、筛选条出现「电路」、电路实验台标题「电路 · 探究电流与电压、电阻的关系」与读数正常）。Web 6 包导出验证留给收尾阶段复跑。

## D-076 电路常见元件扩充：通用 MNA 多端 / 非线性 / 时域元件模型与交互（v0.24.0，B2）
- **背景**：电路板块独立后需要补齐中学电学常见元件（定值电阻、滑动变阻器、学生电源、单刀双掷开关、小灯泡多规格、发光二极管、电铃、电动机、保险丝）并全部接入实时求解与可视化；核心原则要求按元件属性与物理规则计算，不按具体实验写死。
- **决定**：
  - **既有电池组定位**：`battery` 保留为「电池组」，电压 1.5–12 V 步长 0.5 V（相当于 1–8 节 1.5 V 干电池串联可调）+ 内阻可调，因此不另设重复的固定节数电池组；新增 `power_supply` 学生电源（0–12 V 步长 0.1 V 连续可调、内阻 0.1–2 Ω）。小灯泡多规格：既有 `bulb`（额定 1.5–12 V / 0.1–5 W 可调）保留，新增 `bulb_small` 小灯泡（小功率，默认 2.5 V 0.3 W、0.05–3 W 可调）；实际功率超过额定功率 1.06 倍警示，超过 1.8 倍追加「可能烧毁灯丝」提示（不做永久损坏，保持实时参数可逆）。
  - **滑动变阻器四端几何模型**（`rheostat`，4 个接线柱：下 A/B 接电阻丝两端，上 C/D 与滑片滑杆直连）：求解时分配一个内部辅助节点 W（滑片），接入三条电阻支路：A—W = max(R·s, 0.01 Ω)、B—W = max(R·(1−s), 0.01 Ω)、C—W 与 D—W = 极小电阻（≈导线），`R = max_resistance`，`s = slider`（0–1）。接入电阻读数按实际有用到导线的接线柱组合计算：A + 上方 → R·s；B + 上方 → R·(1−s)；A + B → 全部电阻 R（滑片不参与）；仅上方 → ≈0。画布在滑片位置叠加琥珀色圆点与「滑片 xx%」文字（复用 `optics_marks`）。采用辅助节点而非公式替换，可同时支持多种接法、与其它元件混联并自动满足基尔霍夫定律。
  - **单刀双掷开关**（`switch_dpdt`，端子 A 公共 / 1（b）/ 2（c））：属性 `throw2: bool` 选中触点 1 或 2，被选触点与公共端以 SMALL_R 导通，另一路开路；状态徽标显示「掷向 1 / 掷向 2」，接通触点叠加琥珀色圆点。
  - **发光二极管分段线性迭代**（`led`，端子 + 阳极 / − 阴极，属性 `forward_voltage` 默认 2.0 V）：导通态建模为正向电压源 Vf 串动态电阻 30 Ω（MNA 附加支路，支路电流为负表示正向导通），截止态为 1 nS 电阻（≈断路）；每次求解最多 12 轮「求解 → 检查（截止时若 Va−Vc > Vf+0.002 则导通；导通时若支路电流反向则关断）」直到状态稳定，并把导通状态缓存到 `_led_state` 作为下次刷新的初值（防抖动）；同一套迭代框架可用于后续其它分段线性器件。读数：导通「正向导通 · I = xx mA」（超过 50 mA 警示）、反向偏置「反向截止 · 不发光」、电压不足「未导通 · 不发光」；导通时叠加红色光晕。
  - **保险丝时域熔断**（`fuse`，额定 0.1–5 A，`blown` 状态）：正常时等效 0.02 Ω 电阻（避免与导线同值导致矩阵病态），熔断后不接入网络（断路）。`_step(dt)` 中若 `I > 1.02 × I额` 则按 `dt × (I / I额)` 累积「熔断能量」，累积达 0.30 时把节点 `blown` 置 true、发出 `fault_changed` 信号（`LabPage` 接为 Toast）并原地重解；电流回落时累积值按 `dt × 0.5` 衰减。熔断只在实时运行推进时间时发生（纯参数刷新不会瞬间熔断，仍显示「电流超额定值，保险丝将熔断」警示）；属性面板把「熔断」关掉即更换恢复。短路保护场景中先按外电阻判定短路，熔断后自然变为断路。
  - **电铃 / 电动机**（`bell` 默认 20 Ω、`motor` 默认 10 Ω，电阻可调）：按电阻负载求解；电铃电流 > 0.03 A 时 `ring.active = true`（`ChemLayer._draw_ring` 画扩散声波弧），电动机电流 > 0.02 A 时 `spin.active = true`（`_draw_spin` 画旋转扇叶，转速随电流映射 0.4–5），并分别显示「响铃中 / 未通电」「转动中 / 静止」与电流读数。
  - **通用层增强**：`LabCanvas` 修复右键删线（原实现嵌在 `MOUSE_BUTTON_LEFT` 分支内永不触发，现移到按钮入口最先处理、任意工具生效）并增加连线工具悬停接线柱高亮（`_update_wire_hover`，指到端点即提示可吸附）；`LabPage` 属性面板对有导线的器材提供「断开该器材全部导线」一键按钮（一条撤销记录，`_disconnect_node_wires`）；`_bool_text` 与 `ApparatusNode._refresh_state_badge` 扩展识别 `throw2 / blown`。
- **影响与验证**：`CircuitsModule` 器材 5 → 14 件（仍 3 个实验，B3 再扩充实验）；`smoke_circuit` 扩至 118 项（新增 9 组、约 60 项断言）全部 OK，`smoke_core` / `smoke_ui` 计数同步后 9 个冒烟全 OK，`check_text OK`；新增截图 `lab_circuit_components / lab_circuit_actuators`（共 42 张）目检通过；`APP_VERSION = "0.24.0"`。


## D-077 电路探究式实验：求解器试验快照 `trials` / 会话事件 `history` 与六个新实验（v0.25.0，B3）
- **背景**：B2 已把电路器材扩至 14 件，但实验仍只有 3 个。B3 需要新增 5–6 个「探究型」实验（测多组数据、验证规律、故障诊断、单向导电），而 `CircuitSolver` 的 `readings` 在每次 `refresh_live()` 都会清空、只反映当前状态，无法判断「学生是否换过 3 种电压 / 电阻」「滑片是否调回使电压保持 2.0 V」「是否发生过短路后熔断再恢复」。同时发现一个 LED 模型边界问题：已导通的 LED 被单刀双掷开关断开处于浮空状态时，支路电流为 0 不满足「反向才关断」，会被误判为仍导通并显示 `正向导通 · I = 0.0 mA`。
- **决定**：
  - **试验快照 `trials`（通用数据轨迹方案）**：`CircuitSolver._solve()` 末尾调用 `_record_trial()` 追加一份快照（`status / e / u_term / i_src / resistors[{r,u,i}] / rheostats[{r,slider}] / bulbs[{u,i,p,ratio,rated_v,rated_p}] / voltmeters[{u}] / ammeters[{i}] / leds[{on,i}] / dpdt[{throw2}] / fuses[{blown,i}] / switches[bool]`）。`trials` 跨 `refresh_live()` 保留（改参数、改滑片、掷开关、换保险丝都会自然追加新快照），仅在 `_on_reset()`（重置 / 重新 setup）清空，上限 200 份。这样任何探究实验都只需在模块 `step_checks()` 中对快照列表做通用统计（按电压容差分组求 U/I 比值、按电阻去重检查 I·R、检查 U1+U2≈U 与 U1/U2≈R1/R2、检查 LED 正向导通 / 反向截止 / 低压不导通），不需要为每个实验在求解器里加专用标记。
  - **会话事件 `history`**：`{short, blown, blown_by_short, conduct, open, reverse, over_range}`，在 `_solve()`（短路 / 通路 / 断路 / 电表接反 / 超量程）与 `_step()`（保险丝熔断次数与是否由短路引起）中累计，同样仅 `reset()` 清空；供故障诊断类实验判定「发生过短路 → 熔断 → 断路」等跨时序事件。
  - **模块侧鸭子类型读取**：`CircuitsModule` 不直接引用 `CircuitSolver` 类型，而通过 `ctx.solver.has_method("snapshot_trials")` 调 `snapshot_trials()` / `snapshot_history()`，保持 `circuits_module.gd` 与求解器可分别演进并满足多 PCK 约束。
  - **LED 浮空关断修正**：导通态判定由「支路电流 > 1e-5（反向）才关断」改为「支路电流 > -1e-5（不是明显正向电流）即关断」——正向导通电流为负（约 -0.02 A 量级）保持导通，被断开浮空（电流 0）或反偏时关断，读数回落为「未导通 · 不发光」。
  - **六个新实验**（电路板块 3 → 9，全站 28 → 34；`chapter_order()` 扩为 5 章：入门 / 电流与电路 / 电压与电阻 / 欧姆定律 / 电功率；旧实验 id 与标题不变）：`current_voltage`（5 步，学生电源 3.0→1.5/2.5/3.5/4.5 V，U/I 比值不变 + ≥4 组）、`current_resistance`（4 步，E = 4.0 V、r = 0.2 Ω、目标 U = 2.0 V；R = 10/5/15/20 Ω 对应滑片 0.50/0.24/0.74/0.99）、`measure_bulb_power`（5 步，小灯泡 2.5 V 0.3 W，滑片 0.20 达额定、0.80 变暗、0.05 超额定）、`series_voltage`（5 步，10 Ω + 20 Ω → 30 Ω，两只电压表分测 U1/U2，验证 U = U1 + U2 与分压比）、`circuit_faults`（5 步，电池 2.5 V / r 0.5 Ω + 主开关 + 0.5 A 保险丝 + 小灯泡 2.5 V 0.75 W + 并联短接开关；短接时 I ≈ 4.8 A，保险丝约 0.03 s 熔断；断开短接开关并关闭「熔断」恢复）、`diode_one_way`（5 步含 1 步手动思考题，5 V 电源 + 100 Ω 限流 + 单刀双掷 + 正向 / 反向 LED 各一，1.5 V 时正向也不导通）。
  - **演示脚本沿用既有动作集**：全部通过 `set_prop / select / run / pause / tab / toast / wait` 完成，不新增 `LabPage` 动作类型，保持通用层稳定；`smoke_teach` 中原有电学检查无改动。
- **影响与验证**：`CircuitsModule` 实验 3 → 9，全站 34 个实验；`smoke_circuit` 新增 6 个实验 rig 级断言（布局件数 / 导线数、逐步推进、LED 浮空关断、故障时序）与页面级一键演示断言（载入件数、实时运行、演示播放完毕自动暂停、自动步骤达成数、快照份数），共 204 项 `CIR ok` 全部通过；`smoke_core` / `smoke_ui` / `smoke_teach` OK、`check_text OK`；新增 6 张截图 `lab_circuit_voltage / lab_circuit_resistance / lab_circuit_power / lab_circuit_series_voltage / lab_circuit_faults / lab_circuit_diode`（共 48 张），首轮目检后调整了 `current_resistance / measure_bulb_power` 的电压表位置与 `circuit_faults` 的电池 / 开关位置以消除读数胶囊互相遮挡；`APP_VERSION = "0.25.0"`；无新增 SVG 素材。


## D-078 化学容器与量取器材：通用 `vessel` 容器几何表、`filter` 层与量筒读数（v0.26.0，C1 批次 1）
- **背景**：阶段 C 要补足中学化学常见仪器（广口瓶 / 细口瓶 / 锥形瓶 / 圆底烧瓶 / 量筒 / 集气瓶 / 水槽 / 蒸发皿 / 漏斗 + 滤纸 / 陶土网），且后续批次还要做过滤（漏斗截留不溶物、滤液下滴）、蒸发结晶（蒸发皿加热析出晶体）、气体收集（集气瓶 / 水槽排水法）与 pH 试纸；若沿用旧 `"vessel": "beaker" | "test_tube"` 二元分支，每加一种容器都要改通用层渲染。同时量筒需要「液面读数」这类与器形绑定的显示。
- **决定**：
  - **容器几何数据化**：`ChemLayer` 新增 `VESSEL_PRESETS`（11 个预设：`beaker / test_tube / wide_mouth_bottle / narrow_mouth_bottle / conical_flask / round_flask / measuring_cylinder / gas_jar / water_trough / evaporating_dish / funnel`）与 `setup_vessel(v: Variant, filter_layer: bool = false)`，器材定义 `"vessel"` 可写预设键或直接传字典（新器材无需改通用层）；几何字段 `shape`（`rect / conical / bowl / funnel`）+ `l / r / t / b / rad / cx / cy / rx / ry / bhi / cone_b / top_w / stem_w / fill / filter`。`_draw_vessel` 重构为按 `vessel_geom` 绘制：液面走 `_liquid_polygon()`（矩形 / 锥形 / 球形 / 漏斗各自生成多边形，液量按 `fill` 分数从底部向上填充），固体堆 / 金属 / 沉淀 / 气泡 / 火焰继续复用原有逻辑并以容器有效宽高（`ew / el`）适配漏斗细管；旧 `beaker / test_tube` 的几何与外观保持兼容（热学与既有化学实验不受影响）。
  - **滤纸层**：`filter: true`（或定义里 `"filter": true`，构造时与 `vessel_geom["filter"]` 取或）时 `_draw_filter_paper()` 在漏斗锥斗内绘制白色梯形滤纸与折线纹理；本批次只做外观与能力预留，过滤 / 滤液穿透规则留给 C1 批次 2 按溶解性参数实现。
  - **能力完全由定义 flag 决定**：新增 `heatable: false`（量筒 / 集气瓶 / 水槽 / 漏斗 / 广口瓶 / 细口瓶不可直接加热；锥形瓶 / 圆底烧瓶 / 蒸发皿可拖到外焰加热）、`can_pour: false`（漏斗只作接收端，不参与「把漏斗倒入…」）、`can_receive` 缺省 true；`SandboxRules.is_heatable()` 已按 `def.heatable` 读取，倾倒配对沿用 `can_pour / can_receive`，不写死任何器材 id。
  - **量筒读数**：器材定义新增 `reading` 属性（`float`，0–100 mL，步长 0.5，标签「液面读数」）；`ChemistrySolver.overlay_for()` 对空量筒返回「量筒读数 x mL」、盛液时返回「药品名 · x mL」，不参与反应计算（量取仅作读数演示，后续「配制溶液」实验可在此基础上扩展）。
  - **新增 10 件器材**（`ChemistryModule` 化学 12 → 22 件）：广口瓶 / 细口瓶（`常用仪器`）、锥形瓶 / 圆底烧瓶 / 量筒 / 陶土网（`测量与加热`）、集气瓶 / 水槽 / 蒸发皿 / 漏斗（按教材归入 `常用仪器` 或 `测量与加热`），细口瓶复用 `reagent_bottle.svg`，其余 9 张由 `tools/gen_svg_assets.py` 自绘并 `--import`（器材插画 46 → 55）。
- **影响与验证**：化学器材 12 → 22 件；`smoke_chem` 新增 `_test_glassware()` 40 项（定义 / 图标 / 几何预设 / 加热与倾倒能力 / 漏斗仅接收 / 量筒读数 / 锥形瓶外焰加热 / 页面级量筒→锥形瓶倾倒与撤销 / 添加漏斗与陶土网），总计 273 项 `CHEM ok` 全部通过；其余 8 个冒烟 OK、`check_text OK`、`sync_pack_presets` 无 diff；新增截图 `lab_chem_glassware`（共 49 张）目检通过；`APP_VERSION = "0.26.0"`。

## D-079 化学通用过程：pH 估算与 pH 试纸、溶解性过滤、蒸发结晶、气体收集（v0.27.0，C1 批次 2）
- **背景**：C1 批次 1 补齐了容器（漏斗 / 蒸发皿 / 集气瓶 / 水槽 / 量筒），本批次让这些容器具备真实用途，并补齐 pH 试纸；核心原则仍是「对象带属性、规则通用推导」，禁止为「哪种药品 + 哪种器材」写死结果。
- **决定**：
  - **试剂对象新增物性参数**：`ChemReagent` 增加 `ph`（该物质水溶液大致 pH，默认 7.0）、`solubility`（g/100 g 水，默认 36.0）、`solid_name`（干态 / 晶体名称）；`ChemLibrary` 为已有试剂填参：稀盐酸 / 稀硫酸 `ph 1.0`、NaOH `13.0`、CuSO₄ `4.5 / 溶解度 20.0 / 硫酸铜晶体`、CaCO₃ `0.0014 / 碳酸钙固体`、Na₂CO₃ `11.0 / 21.5 / 碳酸钠晶体（纯碱）`。新增试剂只需填参数即可自动获得 pH / 过滤 / 结晶行为。
  - **溶液 pH 通用推导**：`ReactionEngine.state_ph(state_id)` 依状态内各试剂对象推导：单一酸 / 碱取自身 `ph`；中和 / 沉淀 / 置换产物（`kind ∈ neutral / precipitate / copper`）与含指示剂的中和溶液按中性 7.0；`hcl_na2co3_1` 碳酸氢盐中间体 8.0；酸过量冒气泡状态仍按酸 `ph`；`ph_kind(ph)` 以 `<6.8 酸性 / >7.2 碱性 / 其余中性` 输出文案。
  - **pH 试纸道具**：新增第 5 件道具 `ph_paper`（chemical 器材 22 → 23 件，category 道具），props `ph`（0–14，步长 0.1）与 `dipped`（bool）；`ChemistryModule.use_tool("ph_paper", target, tool)` 通用蘸取规则——目标为空 / 气体 / 固体时报错或提示，只有溶液才写回试纸 `ph / dipped` 并提示「pH ≈ x.x（酸性/中性/碱性）」；`ChemistrySolver.overlay_for()` 对试纸输出读数与 `swatch {color}` 色块（`_ph_color(ph)` 按 `_PH_STOPS` 红→橙→黄→绿→青→蓝→紫 分段线性插值）；`ChemLayer` 新增通用 `swatch` 绘制（右下角小色卡），任何叠加层可用；`LabPage._bool_text` 识别 `dipped`。
  - **过滤（通用溶解性拆分）**：`ReactionEngine.filter_split(state_id)` 把 `kind == "solid"` 且 `not is_soluble()` 的物质判为截留固体，其余（液体 / 可溶盐 / 可溶物）为滤液，返回 `{ok, retained, filtrate, retained_state, filtrate_state, has_solid, has_liquid}`；`ChemMetal.is_soluble()` 恒 false（金属单质截留）。两条路径：① 页面「把 X 倒入漏斗」时 `ChemistryModule.filter_after_pour()` 立即拆分并给出承接容器（水平 ≤100 px、容器位于漏斗下方 130 px 内），`LabPage._apply_pour_state` 扩展为三元状态（承接容器 / 漏斗 / 来源），撤销 / 重做一次三节点守恒，历史名「过滤 A → B」；② 求解器 `_filter_step()` 对直接放进漏斗的混合液按 `FILTER_DRAIN_DELAY = 0.45 s` 动态下滴（滤液与承接容器内容物再走 `mix_states`），无承接容器时只显示「待过滤」警示、不转移。
  - **蒸发结晶**：`ReactionEngine.evap_info(state_id)` 返回 `{ok, has_water, has_solute, dry_state, crystal_onset, crystal_color, crystal_name, solution_color}`，析晶起始百分比 `onset = clamp((1 − s/(s+10)) × 100, 8, 88)` 由溶质对象 `solubility` 推导（溶解度越大越早析晶）；求解器 `_evaporate_step()` 在蒸发皿内有水且被点燃的酒精灯外焰对准加热时以 `EVAP_RATE = 26 %/s` 蒸发（未对准 ×0.55，`evaporated` 0–100 % 写回属性），过 onset 后按线性比例给 `chem.crystals`（`ChemLayer._draw_crystals` 绘制菱形晶体堆），蒸干后 `content` 变为干态（`dry_state`；纯水蒸干为空容器），读数「已蒸发 x% · 析出晶体 / 已蒸干」，液面填充 `fill = max(0.03, 0.52 × (1 − ev))`；向蒸干后的蒸发皿再加溶液自动从 0 重新计。简化边界：溶解度按固定参考温度，未建溶解度–温度曲线。
  - **气体收集**：`ChemRules.GAS_PROPS` 登记气体属性（CO₂：密度 1.53、水溶性 1.0；H₂：0.09、0.02）与 `gas_props(name)`；`collect_method(gas_name, inverted, near_water)` 通用判定：集气瓶邻近盛水水槽（≤`GAS_TROUGH_RANGE = 170 px`）→ 排水法（水溶性 ≤0.3 才合适）；倒放 → 向下排空气法（密度 <1 才合适）；正放 → 向上排空气法（密度 >1 才合适，密度 <1 时提示倒放）。新增气体状态前缀 `gas:<气体名>`（如 `gas:CO₂`、`gas:H₂`），`ReactionEngine.state_info()` 直接由气体属性返回，`SandboxRules.is_pour_source()` 对 `gas:` 前缀返回 false（瓶内气体不可倾倒）。集气瓶 props 新增 `inverted`（倒放）与 `gas_fill`（0–100 %）；求解器 `_collect_gas_step()` 对 `GAS_RANGE = 210 px` 内产气容器（`state_info.gas_rate > 0`，受热 ×`HEAT_SPEEDUP`）旁的集气瓶按方案累积 `gas_fill += GAS_FILL_GAIN × dt`（封顶 100，集满显示「已集满（方法）」；方案不合适只警示不累积）。简化边界：不建导管与气体实际流动 / 逸散，集气瓶只需放在产气容器附近；集气瓶倒放只体现为属性与判定，不做瓶体翻转绘制。
  - **过程摘要与演示动作**：`ChemistrySolver.process_summary()` 汇总 `{filtered, crystals, gas, gas_method, ph, evaporated, ph_kind, gas_any}` 供步骤判定与冒烟；`LabPage._run_next_demo_action` 新增两个通用动作 `pour {from, from_index, to, to_index}`（构造 `_sandbox_pair` 后调用 `_on_pour_pressed`，走真实倾倒 + 过滤即时拆分）与 `use_tool {tool, tool_index, target, target_index}`（调用 `_use_tool_at`，走真实道具流程）。
  - **素材**：`tools/gen_svg_assets.py` 新增自绘 `assets/apparatus/ph_paper.svg`（试纸条 + 底部六色比色卡），器材插画 55 → 56，已 `--import`。
- **影响与验证**：化学器材 22 → 23 件（道具 4 → 5）；`smoke_chem` 新增 `_test_processes()` 共 85 项，总计 358 项 `CHEM ok` 全部通过；9 个冒烟全 OK、`check_text OK`、`sync_pack_presets` 无 diff；新增截图 `lab_chem_process / lab_chem_gas`（共 51 张）目检通过；`APP_VERSION = "0.27.0"`。

## D-080 化学离子与药品大扩充：沉淀颜色对象化、弱酸弱碱电离、氧化性酸与通用复分解（v0.28.0，C2）

- **背景**：C1 已完成容器 / 通用过程，本批次按任务书 C2 把药品库从 11 种扩到 35 种，并让新离子、新沉淀、弱电解质、氧化性酸、铵盐 / 酸式盐 / 亚硫酸盐、复分解沉淀都走「对象属性 + 通用规则」推导，不写任何「A 与 B 才反应」的成对定义。
- **决定**：
  - **离子表扩充（`ChemIon.ION_DEFS`）**：阳离子新增 `ba / mg / al / fe3 / ag / nh4`；阴离子新增 `br / i / hco3 / so3 / ch3coo / mno4`。历史 `fe` 仍是 Fe²⁺，`get_ion` 提供 `fe2 → fe` 别名避免破坏旧状态 id / 旧测试；`nh4` 用 `ammonium` 属性标记（不是金属、不参与置换）；`fe3` 标 `displaceable=false` 且 `activity=0`（变价离子走氧化还原，不参与简单金属置换），并为 `fe` 增加 `higher_ion="fe3"`（氧化性酸把 Fe 氧化为 Fe³⁺）。金属活动性：K 6.5 > Na 6.0 > Ca 5.0 > Ba 4.8 > Mg 4.6 > Al 4.2 > Zn 4.0 > Fe 3.0 > H 2.0 > Cu 1.0 > Ag 0.2；Mg / Al 有较高析氢速率（5.0 / 3.2），Cu / Ag 为 0。
  - **沉淀颜色对象化**：`precipitates` 项延续 `{name, color}` 结构，新增 AgCl 白 `#F8FAFC`、AgBr 淡黄 `#FDE68A`、AgI 黄 `#FACC15`、Ag₂CO₃ 淡黄、BaSO₄ / BaCO₃ / BaSO₃ 白、Mg(OH)₂ / MgCO₃ 白、Al(OH)₃ 白、Fe(OH)₃ 红褐 `#B45309`；沉淀现象的名称与 `precip_color` 全部取自该表。
  - **弱电解质参数**：`ChemAcid` 增加 `pka / weak`，`ChemBase` 增加 `pkb / weak`；给出 pKa / pKb 时按近似公式 `pH = 0.5·(pKa − lg c)` 与 `pH = 14 − 0.5·(pKb − lg c)`（默认 c = 0.1 mol/L）计算对象自身 `ph`：醋酸 pKa 4.76 → 2.88，氨水 pKb 4.75 → 11.13；石灰水按饱和稀溶液直接填 12.4。`state_ph` 拆出 `_ph_from_core(core, stage, kind)` 供指示剂显色与 pH 试纸共用，避免与 `state_info` 递归。
  - **氧化性酸**：`ChemAcid.oxidizing` 取 `"" / "dilute" / "conc"`（稀硝酸 dilute、浓硝酸 conc）；`ChemRules.oxidizing_acid_and_metal` 对 `activity > 0.1` 的金属生效，浓酸 `M + 2c·HNO₃ → M(NO₃)_c + c·NO₂↑ + c·H₂O`，稀酸 `3M + 4c·HNO₃ → 3M(NO₃)_c + c·NO↑ + 2c·H₂O`（按最大公约数约分，Fe 经 `higher_ion` 生成 Fe(NO₃)₃）。**简化边界**：不模拟常温钝化（Al / Fe 与冷浓硝酸也按反应处理），NO₂ / NO 只作为气体状态与收集方法属性，不建后续氧化吸收链。
  - **新增通用规则（`ChemRules`）**：`bicarbonate_and_acid`（HCO₃⁻ + H⁺ → 盐 + H₂O + CO₂↑）、`sulfite_and_acid`（SO₃²⁻ + 酸 → 盐 + H₂O + SO₂↑，与碳酸盐共用通式 `eq_volatile_oxide_acid`）、`ammonium_and_base`（NH₄⁺ + OH⁻ → 盐 + NH₃↑ + H₂O，不依赖具体碱）、`double_displacement`（酸 + 盐 / 盐 + 盐 / 碱 + 盐·碳酸盐·亚硫酸盐·酸式碳酸盐 交换离子，只要任一产物在阳离子沉淀表内即反应；两种产物都沉淀时同时标 ↓，如 Ba(OH)₂ + CuSO₄）。`react_core` 顺序：0 氧化性酸 + 金属 → 1 金属 + 酸 → 2 碳酸盐 / 碳酸氢盐 / 亚硫酸盐 + 酸 → 3 中和 → 4 铵盐 + 碱 → 5 碱 + 盐（保留旧 id 与旧优先级）→ 6 置换 → 7 碳酸盐 + 盐（保留旧 id）→ 8 通用复分解。`base_and_salt` 在「碱阳离子也会与盐阴离子沉淀」时让位给通用复分解；`metal_and_salt` 增加 `displaceable / metal_name / 同元素` 保护（Fe + FeCl₃ 这类变价氧化还原不在简化模型内）。**简化边界**：AgOH 及其分解不建模，故 AgNO₃ 与 NaOH 不产生沉淀。
  - **药品库 35 种（`ChemLibrary` 只填参数）**：原有 11 种 + 新酸 3（稀硝酸 / 浓硝酸 / 醋酸）、新碱 4（KOH / 澄清石灰水 / Ba(OH)₂ / 氨水）、新盐 12（NaCl / KCl / AgNO₃ / BaCl₂ / Na₂SO₄ / Na₂SO₃ / NaHCO₃ / FeCl₃ / FeSO₄ / MgCl₂ / (NH₄)₂SO₄ / KMnO₄）、新金属 4（镁条 / 铝片 / 铜片 / 银片）、新指示剂 1（甲基橙）；颜色与溶解度 / solid_name 均填参数（KMnO₄ `#9333EA`、FeCl₃ `#FBBF24`、FeSO₄ `#86EFAC`）。
  - **多区间指示剂**：`ChemIndicator` 增加 `ranges: [{max_ph, name, color, note}]`、`has_ranges()`、`look_ph(ph)`；石蕊配置 pH < 5 红 / 5–8 紫 / > 8 蓝，甲基橙 < 3.1 红 / 3.1–4.4 橙 / > 4.4 黄；`ReactionEngine._apply_indicator` 在指示剂有 ranges 时优先按 `_ph_from_core` 计算出的 pH 查色（因此 FeCl₃ 溶液虽按中性盐处理，但自身 ph 2.2 使石蕊变红），无 ranges 的酚酞仍按酸碱性三态查表。
  - **其他**：`ChemRules.GAS_PROPS` 补 NO₂ / NO / NH₃ / SO₂（密度与水溶性驱动收集方法）；新增 `solution_color(cat, an)` 取饱和度更高的离子作为反应后溶液颜色；`ChemFormula.salt_formula` 对单个醋酸根按习惯写法把有机基团放前（CH₃COONa、CH₃COOH）；新增 `eq_metal_oxidizing / eq_bicarbonate_acid / eq_ammonium_base / eq_metathesis / eq_volatile_oxide_acid / root_formula`。
  - **素材**：无新增 SVG（35 种药品共用既有试剂瓶与通用容器绘制，`bottle_<id>` 动态试剂瓶自动覆盖新药品）。
- **影响与验证**：药品库 11 → 35 种；`smoke_chem` 新增 `_test_ions_c2()` 46 项，总计 404 项 `CHEM ok` 全部通过；9 个冒烟（core / ui / sim / circuit / chem / optics / teach / thermal / acoustics）全部 OK；`python tools/check_text.py OK`；`python tools/sync_pack_presets.py` 无 diff；`AppState.APP_VERSION = "0.28.0"`；本批未新增截图（化学页药品卡片增多只影响列表滚动，待 C3 新实验统一补拍）。


## D-081 化学新实验批次 1：金属活动性顺序、复分解沉淀颜色、Na₂CO₃/NaHCO₃ 对比、指示剂家族（v0.29.0，C3 批次 1）

- **背景**：C1 / C2 已备齐容器、通用过程、离子沉淀颜色、弱电解质与多区间指示剂。本批次按任务书阶段 C3 新增 4 个探究实验（化学 6 → 10、全站 34 → 38），全部 5 步自动判定 + 一键演示 + 冒烟；反应一律走既有 `ChemRules / ChemIon / ChemLibrary` 通用推导，**未新增「A 与 B 反应」成对定义，未改任何反应规则或求解器计算公式**。
- **决定**：
  - **`metal_activity_order`「探究金属活动性顺序」**（化学 · 金属与金属材料，5 步）：四支空试管 `(-195,10) / (-65,10) / (65,10) / (195,10)`；判定「四支试管分别含 `hcl_mg`」→「`hcl_zn` 且 `fe_hcl`」→「`mix:cu+hcl`（铜在氢之后，不置换酸中氢，无现象记混合液）」→ 记录页含「生成 H₂ 体积」且读数 ≥ 4 → 归纳活动性（手动勾选）。演示 37 个动作：逐支加金属与稀盐酸、运行、提示。
  - **`precipitate_colors`「复分解反应与沉淀颜色探究」**（化学 · 酸碱盐，5 步）：四只空烧杯 `(-225,40) / (-75,40) / (75,40) / (225,40)`；判定 `agno3_nacl`（白色 AgCl）→ `agno3_na2co3`（淡黄色 Ag₂CO₃）→ `fecl3_naoh`（红褐色 Fe(OH)₃）且 `naoh_cuso4`（蓝色 Cu(OH)₂）→ 记录读数 ≥ 4 → 归纳复分解条件（手动勾选）。颜色全部来自 `ChemIon.ION_DEFS` 沉淀表 `{name, color}`，模块不写颜色值。
  - **`na2co3_nahco3_compare`「碳酸钠与碳酸氢钠的性质对比」**（化学 · 酸碱盐，5 步）：两只空烧杯 `(-140,40) / (120,40)`；判定 `hcl_na2co3_1`（Na₂CO₃ 先加少量酸无现象，生成 NaHCO₃ 中间体）→ `hcl_na2co3`（继续加酸过量冒 CO₂）→ `hcl_nahco3`（NaHCO₃ 遇酸立即放气）→ 记录页含「生成 CO₂ 体积」且读数 ≥ 4。同样只用 `_saw` 判定历史状态，无专用规则。
  - **`indicator_family`「酸碱指示剂家族：石蕊 · 酚酞 · 甲基橙 · pH 试纸」**（化学 · 常见的酸和碱，5 步）：**设计取舍**——最初设想两只烧杯分装混合，但后加试剂会替换状态 id（例如往 `naoh_litmus` 里再加酸会变成 `mix:...` / 新状态），已完成状态无法稳定留存；改为六支空试管 `(-250…250, 25)`：前 3 支稀盐酸、后 3 支 NaOH，分别加入石蕊 / 甲基橙 / 酚酞，稳定留下 `hcl_litmus / hcl_methylorange / hcl_phen / naoh_litmus / methylorange_naoh / naoh_phen` 六个状态；判定三对变色 + pH 试纸蘸取 `ph ≥ 0`。**`ph_paper` 不预置在 layout**（否则与试管标签 / 读数胶囊拥挤），步骤文案提示从左侧「器材 → 道具」拖出；演示脚本用 `use_tool` 的 `auto_add` 自动把试纸放到 `(0, 180)` 并蘸取第 1 支试管。
  - **通用层·同排读数胶囊错位 `pill_dy`**：`ChemistrySolver.overlay_for()` 在输出含 `readout` 且未自带 `pill_dy` 的结果时调用 `_pill_stagger(n)`：收集本次 `nodes` 中带 `content` 且非空、同排（`|Δy| ≤ 70`）、非 `gas_fill / evaporated / filter` 的容器，追加自身后按 x 排序；统计自身左右各 135 px 内相邻容器数（左侧第一个内层循环按间距累加，间距 < 135 px 继续计数），`left + right < 1` 返回 0，否则 `left % 2 == 1` 返回 `-32.0`、否则 `0.0`（即最左的容器保持原位、其后交替下移 32 px）。纯展示层，不改任何读数与判定；**首版踩坑**：最初用 `cluster.find(n)` 在 `push_front` 后查找自身导致越界 `Out of bounds get index` 脚本报错（已改为左右计数 + `is_same` 判定，复测 0 脚本错误）。
  - **演示动作扩展**：`LabPage._run_next_demo_action` 的 `use_tool` 支持可选 `auto_add: true` 与 `add_pos`：道具不在台面时先 `_add_apparatus(tool, add_pos, false)` 再从当前选中节点取道具；旧脚本不带该字段时行为不变。
  - **冒烟与截图**：`tools/smoke_chem.gd` 新增 `_c3_rig()`（按 layout 直接 `_make_node + setup` 建节点）、`_test_c3_batch1()`（四实验 rig 级状态 / 步骤判定；pH 试纸用 `_make_node("ph_paper")` 并 `nodes.append` 后再 `setup`，否则不在求解器跟踪内 `overlay_for` 返回空）、`_c3_run_demo()` 与 `_test_c3_page()`（`main.tscn` 进入实验台跑一键演示，校验自动演示 5/5 与最终状态集合、记录关键词、试纸 `dipped` 且 `ph < 3`）；内部超时 150 → 400 s（演示带真实计时）。`tools/qa_shot.gd` 新增 `lab_chem_c3_metal / lab_chem_c3_precip / lab_chem_c3_indicator`（直接预置各容器 `content` 与试纸 pH 1.0 / dipped，取消选中后拍）。**踩坑**：状态 id 按参与药品字母序（FeCl₃ + NaOH → `fecl3_naoh`，CuSO₄ + NaOH → `naoh_cuso4`），首版 `cuso4_naoh` 导致演示校验失败已改。
  - **素材**：无新增 SVG（复用既有试管 / 烧杯 / pH 试纸插画与 `ChemLayer` 运行时绘制）。
- **影响与验证**：化学 10 个实验 / 全站 38 个实验；`smoke_chem` 451 项 `CHEM ok`（`CHEM_RESULT OK`，+47）；其余 8 个冒烟（core / ui / sim / circuit / optics / teach / thermal / acoustics）全部 OK、`python tools/check_text.py OK`、`python tools/sync_pack_presets.py` 无 diff；3 张新截图目检通过（金属活动性 4 试管错位胶囊；沉淀颜色 白 / 淡黄 / 红褐 / 蓝；指示剂 6 试管 红 / 红 / 无色 / 蓝 / 黄 / 粉 + 试纸 `pH 1.0 · 酸性` 红色块），共 54 张；`AppState.APP_VERSION = "0.29.0"`。


## D-082 化学新实验批次 2：粗盐提纯 / 溶液配制 / 中和反应综合 / 化学自由沙盘 + 求解器历史继承（v0.30.0，C3 批次 2）

- **背景**：C1 / C2 / C3 批次 1 已备齐容器与量取器材、通用过滤 / 蒸发结晶 / 气体收集 / pH 试纸、35 种药品与 10 个化学实验。本批次按任务书阶段 C3 第二批新增 4 个实验（化学 10 → 14、全站 38 → 42），覆盖定量配制与开放沙盘；全部判定由通用规则、通用过程与器材读数推导，不为任何具体实验写死反应或结论。
- **决定**：
  - **`pure_salt_purification`「粗盐提纯：溶解 · 过滤 · 蒸发结晶」**（化学 · 酸碱盐，5 步）：烧杯 `(-272,112)` 盛粗盐 `mix:caco3+nacl`、烧杯 `(-144,112)` 蒸馏水、漏斗 `(16,-24)` + 承接烧杯 `(16,168)`、蒸发皿 `(216,88)` 正对酒精灯 `(216,192)`（`heat_alignment` dx=0、dy≈2.6 满足 aligned）。判定：① `mix:caco3+nacl+water` 三组分共存且玻璃棒 `stirred`；② 过滤完成（`_filter_done`：漏斗只剩不溶固体，或 `process_summary.filtered`）；③ 蒸发皿中状态含 `nacl`（`_dish_contains`）；④ `crystals`（外焰约 3.85 s 蒸干）；⑤ 读数 ≥ 4 且含「蒸发水」（读数项「蒸发皿蒸发水分」）。演示 32 个动作：倒水 → `use_tool glass_rod auto_add` 搅拌 → 移动烧杯到漏斗旁倾倒（`filter_after_pour` 即时拆分） → 承接烧杯移到蒸发皿旁倾倒 → 点灯 → 运行约 4.3 s → 记录页。
  - **`prepare_solution`「配制一定溶质质量分数的氯化钠溶液」**（化学 · 酸碱盐，5 步）：托盘天平 `(-232,40)`、量筒 `(-120,72)`、烧杯 `(24,168)`。判定：① `balance.load` 5.0 ± 0.051；② 量筒 `reading` 45.0 ± 0.051 且曾有水；③ 烧杯中出现含 `nacl + water` 的溶液且玻璃棒 `stirred`；④ 读数 ≥ 4；⑤ 由读数实时计算 `w = load ÷ (load + reading) × 100%` 为 10.0 ± 0.5 且读数 ≥ 4（把量筒读数改成 50.0 时自动回到未达成）。量筒倾倒后 `reading` 保留，便于对照计算；页面倾倒不重置 `reading` 属于已知简化。
  - **`neutralization_ph`「中和反应综合探究：酚酞 · pH 计 · pH 试纸」**（化学 · 常见的酸和碱，5 步）：沿用滴定模型：烧杯 `(0,70)` 盛 `naoh`、滴定管 `(-115,-75)`、pH 计 `(135,70)`、pH 试纸 `(256,128)`。判定：① 曾有酚酞 + NaOH；② `saw_fade`；③ `saw_neutral`（20.0 mL，pH 7.00）；④ `saw_acidic`（21.0 mL，pH ≈ 2.61）；⑤ 试纸 `ph ≥ 0`。**`ChemistrySolver.effective_ph(node)`**：滴定模式下被滴定烧杯返回实时 `_tit_ph`，`use_tool("ph_paper", tgt, tool, {"solver": solver})` 优先采用（否则会读静态 `naoh_phen` 的估算值 13.0）。
  - **`free_sandbox`「化学自由沙盘：自主探究」**（化学 · 酸碱盐，5 步）：开放沙盘不设单一流程，5 条通用达成条件：① 当前或历史状态 `state_parts ≥ 2`（`_saw_mixed`）；② 出现 `bubbles / precipitate / copper` 或指示剂变色（`_saw_effect`）；③ 任一 `_any_tool_action`（试纸 dipped / 玻璃棒 stirred / 滴管吸液 / 酒精灯 lit）；④ 集气瓶任一气体 `fill ≥ 20%`；⑤ 读数 ≥ 6。布局：10 瓶（`bottle_hcl / h2so4 / naoh / caco3 / na2co3 / cuso4 / agno3 / nacl / zn / phenolphthalein`）两行 `y=-240 / -80`，烧杯 `(-128,184)`、试管 `(24,184)`、集气瓶 `(168,184)`、pH 试纸 `(296,48)`、酒精灯 `(296,184)`（器材行 y 统一 184，避免试管读数胶囊压到第二排试剂瓶标题）。演示：移动试剂瓶倾倒（CaCO₃ + HCl → `caco3_hcl` 产气并集气；CuSO₄ + NaOH → `naoh_cuso4` 蓝色沉淀）、试纸蘸取（pH 7.0）。
  - **通用层·求解器历史继承**：`ChemistrySolver.inherit_history(prev)` 合并 `_seen_states / _filtered_done / _evap_done / _saw_red_phen / _saw_fade / _saw_neutral / _saw_basic / _saw_acidic / _saw_low_acid / _saw_excess_co2 / _saw_reverse_drop`；`LabPage._create_solver()` 记录旧 solver，`setup` 后若新 solver 有 `inherit_history` 则调用。重置（`_reset_to_initial` 先 `solver = null`）与切换实验不继承，保持「重置 = 从零判定」。动机：调试粗盐提纯演示时发现首次 `run` 重建求解器把三组分混合液的历史冲掉、第 1 步回退；此机制同时修复手动操作（首次运行前完成溶解与过滤）与演示两条路径。
  - **通用规则·可溶物 + 水显示溶液**：`ReactionEngine._mix_info` 在含蒸馏水且其余组分按 `ChemReagent.solubility` 全部可溶时返回「<溶质>溶液」（`kind = "solution"`，名称去掉「溶液」后缀再拼接），使 `mix:nacl+water`、`mix:cuso4+water` 等显示为「氯化钠溶液」「硫酸铜溶液」；含不溶固体时不改名（粗盐悬浊液保留通用混合提示）。
  - **玻璃棒 `stirred`**：`glass_rod` 道具定义新增 `{"key": "stirred", "label": "已搅拌", "type": "bool"}`，`use_tool("glass_rod")` 返回 `[{node:"tool", key:"stirred", value:true}]` 并提示「用玻璃棒搅拌，使溶液混合均匀、加速溶解」——只记录标记、不改化学状态，可撤销 / 可存档；旧冒烟断言由「空 changes」更新为「目标状态不变 + 单条 stirred 变更」。
  - **模块上下文**：`LabPage._use_tool_at` 调 `module.use_tool(tool_kind, target, tool, {"canvas": canvas, "solver": solver})`（此前传空字典），供化学模块按实时求解器状态读数；旧模块忽略 `_ctx` 不受影响。
  - **演示 `pour` 约束**：`SandboxRules.pour_score ≥ 0`（口部 `mouth_world` 距离 ≤ 235 px、高差 ≤ 115 px）且 `mix_states_content` 有变化才会执行；演示脚本据此设置移动落点（粗盐烧杯 `(160,-56)`、量筒 `(-64,104)`、承接烧杯 `(72,112)`、试剂瓶 `(-52,64)/(92,64)/(-212,72)/(-252,148)`）。
  - **冒烟与截图**：`smoke_chem` 计数 10 → 14（`_test_rules` / `_test_c3_batch1` 两处）；新增 `_test_c3_batch2`（4 实验 rig 级：三组分混合态 + 过滤截留 / 滤液守恒、蒸干留 NaCl、天平 / 量筒读数与质量分数随读数变化、滴定三态 + `effective_ph` + 试纸实时读数、沙盘 5 条开放条件）与 `_push_sandbox_pour`；`_c3_run_demo` 行数据补 `stirred / load / reading / gas_fill / evaporated` 字段，`_test_c3_page` 增补 4 个演示用例（粗盐、配制、中和、沙盘：集气 ≥ 20%、记录 ≥ 6、试纸中性 7.0）。`tools/qa_shot.gd` 新增 `lab_chem_c3_salt / lab_chem_c3_prepare / lab_chem_c3_neutral / lab_chem_c3_sandbox`（预置内容与试纸状态，取消选中后拍）。
  - **素材**：无新增 SVG（复用既有器材插画与 `ChemLayer` 运行时绘制）。
- **影响与验证**：化学 14 个实验 / 全站 42 个实验；`smoke_chem` 513 项 `CHEM ok`（`CHEM_RESULT OK`，+62）；其余 8 个冒烟（core / ui / sim / circuit / optics / teach / thermal / acoustics）全部 OK、`python tools/check_text.py OK`、`python tools/sync_pack_presets.py` 无 diff；4 张新截图目检通过（共 58 张）；`AppState.APP_VERSION = "0.30.0"`。


## D-083 化学辅助小件（C1 批次 3）：点滴板 6 孔通用显色、表面皿、试管架（v0.31.0）

- **背景**：阶段 C1 批次 1 / 2 已完成 10 件容器与量取器材、通用过滤 / 蒸发结晶 / 气体收集 / pH 试纸；批次 3 为任务书「辅助小件（视进度选做）」——表面皿 / 点滴板（少量指示剂显色对比）/ 试管架。本轮为 13:10 余力轮，在阶段 C3 与收尾之间的空档落地，不改变任何既有实验、规则与进度存档。
- **决定**：
  - **新增 3 件器材（化学 23 → 26 件）**：**点滴板** `spot_plate`（`vessel: "spot_plate"`，属性 `wells` 内容类型编码 `spot::s1|…|s6`；`heatable / can_pour / can_receive = false`）、**表面皿** `watch_glass`（`vessel: "watch_glass"`，`bowl` 浅弧几何 `rx 48 / ry 34 / cy 2 / fill 0.32`，可倾倒、可接收、可拖到外焰加热）、**试管架** `test_tube_rack`（无参数摆放辅助件）。
  - **点滴板通用显色协议**：`use_tool("dropper")` 在目标 `vessel == "spot_plate"` 时启用——空滴管拒绝并提示先吸液；**非指示剂药品滴入下一个空孔**，**指示剂（`ReactionEngine.reagent(id).role == "指示剂"`，由试剂对象 role 判定，不列 id 白名单）滴入最近一次有样品的孔穴**；孔内状态由 `ReactionEngine.mix_states(当前孔状态, 滴管 held)` 推导、颜色由 `state_info(state).color` 给出（点色 / 沉淀色 / 指示剂区间变色全部沿用既有通用规则）；6 孔满后拒绝并提示属性面板清空；`describe_content("spot::…")` 给出「N 孔已滴加」+ 各孔名称供面板与报告显示。
  - **为何不用 `content` 属性**：若用 `content`，点滴板会被 `SandboxRules` 与 `ChemistrySolver` 当作普通整杯容器（可被整杯倾倒、参与加热升温 / 过滤承接 / 气体收集），语义错误。使用独立 `wells` 键后只有滴管取样这一条交互入口，`overlay_for` 在普通容器判断前按 `vessel == "spot_plate"` 早退走 `_spot_overlay()`，不影响其它容器逻辑；`wells` 仍为 `content` 类型可被 `_apply_prop / 撤销 / 存档 / 报告` 通用处理。
  - **叠加绘制**：`ChemLayer._draw_vessel` 支持 `shape == "spot_plate"`——按 `chem.wells` 的网格坐标在 SVG 白瓷底图的 6 个孔穴上绘制色滴圆、孔沿与高光（通用层只认数据）。
  - **素材**：`tools/gen_svg_assets.py` 自绘 3 张 SVG（`spot_plate / watch_glass / test_tube_rack`，器材插画 56 → 59，图标仍 47 + 2 手柄 = 49），全部项目自绘。
  - **简化边界**：点滴板只做显色对比，不做点滴板上的继续加热、气体收集或整杯倾倒；试管架为纯摆放件不提供夹持物理；表面皿可作通用容器，但未强制「盖在烧杯口」的防尘盖交互。
- **影响与验证**：化学 26 件器材（14 个实验 / 35 种药品不变）；`smoke_chem` 新增 `_test_c1_batch3()` 18 项，总计 531 项 `CHEM ok` 全部通过（`CHEM_RESULT OK`）；其余 8 个冒烟全部 OK；`python tools/check_text.py OK`；`python tools/sync_pack_presets.py` 无 diff；新增截图 `lab_chem_c1_aux`（共 59 张）目检通过；`AppState.APP_VERSION = "0.31.0"`。

## D-084 药匙与镊子实体道具：从固体试剂瓶取药再放入容器（v0.32.0）

- **背景**：阶段 A4 要求的 5 类工具中，点火器 / 灯帽 / 胶头滴管 / 玻璃棒 / pH 试纸已在 v0.22.0 ~ v0.27.0 落地，**药匙 / 镊子**一直缺位——固体只能通过「选中容器后点药品卡片」加入，缺少「用工具取药」的实体道具体验。本轮为 14:00 余力轮（阶段 A/B/C 与 C1 批次 3 均已完成），补齐该道具，不改任何既有实验、规则与存档。
- **决定**：
  - **两件新道具（化学 26 → 28 件，其中道具 5 → 7 件）**：**药匙** `scoop`、**镊子** `tweezers`，均 `category: "道具"`、带 `tool_kind`、属性 `state`（内容类型，取的固体）与 `used`（bool，是否已取用过，供步骤判定与存档）；`size` 分别 70×140 / 64×140。自绘 SVG `assets/apparatus/scoop.svg`（瓷勺 + 白色药粉）、`tweezers.svg`（不锈钢尖头镊）。
  - **两步交互（取药 → 放入）**：`ChemistryModule.use_tool` 新增 `scoop / tweezers` 分支走 `_solid_tool_use(tool_kind, tgt, tool_node)`：
    - ① 目标为试剂瓶（`def.has("bottle_of")`）：空匙 / 空镊才能取药（已有固体时提示先加入容器）；取药只写入道具 `state = 试剂 id`，**试剂瓶不减少**（与 A5 药剂瓶 reusable_source 一致）。
    - ② 目标为容器（`props.has("content")`）：`state` 为空提示先取药；容器盛气体（`gas:` 前缀）拒绝；否则 `ReactionEngine.mix(容器状态, 取到的药品)` 走既有通用规则（金属活动性、复分解、碳酸盐分气、指示剂显色、氧化性酸……），返回三条变更 `target.content = 新状态`、`tool.state = ""`（一份用完）、`tool.used = true`，整组成为一条撤销记录。
  - **分工由试剂对象自身属性推导，不写死药品 id**：`scoop` 取「`kind == "solid"` 且 `role != "金属"`」的粉末 / 颗粒固体（碳酸钙等）；`tweezers` 取「`role == "金属"`」的块状金属（镁条 / 铝片 / 锌粒 / 铁钉 / 铜片 / 银片）。不匹配时给出指向另一件道具或胶头滴管的提示（如「药匙不能取金属锌粒（提示用镊子）」「镊子不能夹碳酸钙（提示用药匙）」「药匙只能取固体药品（液体改用胶头滴管）」）。
  - **通用层小改**：`LabPage._build_prop_row` 对道具空 `state` 的提示语改为读取属性定义中的 `hint` 字段（缺省仍为滴管提示「拖到盛有液体的容器上松手即可吸取」）；`_bool_text` 新增 `used` →「已取用 / 未取用」。这样学科相关的提示文案留在模块定义里，通用层不写化学名词。
  - **自由沙盘**：`free_sandbox` 布局追加 `scoop (-252, 40)`、`tweezers (-252, 172)`（底部与既有器材齐平、不改变 `fit_view` 取景），简介与第 3 步文案同步提及药匙 / 镊子；`_any_tool_action` 把「药匙 / 镊子 `used == true`」计为道具操作（开放任务第 3 条）。
  - **简化边界**：只做「一勺 / 一块」的定量加入（不设质量 / 块数累积）；药匙不能从容器里的固体堆再取药，只能从试剂瓶取；取药 / 放入不做时间延迟动画（与滴管一致）。
- **影响与验证**：化学 28 件器材（14 个实验 / 35 种药品不变）；`smoke_chem` 新增 `_test_solid_tools()` 20 项（道具属性、空匙拒绝、取药、已有固体拒绝、取液拒绝、药匙不取金属、加入稀盐酸生成 `caco3_hcl` 并清空 + `used`、镊子取锌粒、镊子不夹碳酸钙、锌粒入稀盐酸 `hcl_zn` 产 H₂、加入空烧杯、集气瓶拒绝、`_any_tool_action` 两项、页面级取药 → 加入 → 两次撤销），总计 551 项 `CHEM ok` 全部通过（`CHEM_RESULT OK`，+20）；其余 8 个冒烟全部 OK；`python tools/check_text.py OK`；`python tools/sync_pack_presets.py` 无 diff；新增截图 `lab_chem_solid_tools` 并重拍 `lab_chem_c3_sandbox`（共 60 张）目检通过；`AppState.APP_VERSION = "0.32.0"`。


## D-085 余力小项：Wiki 协议字段补全（`hint` / `tool_kind` / 容器能力）与截图目录 64 场景全量登记

- **背景**：阶段 A/B/C 与 C1 批次 3、药匙镊子（v0.32.0）均已交付，处于 14:30 余力小项窗口（距 17:30 收尾线尚早）。审计发现两处文档缺口：① `docs/wiki/模块开发指南.md` 的器材定义字段表仍停留在 v0.26.0 之前——缺少 v0.32.0 新增的属性级 `hint` 字段、`tool_kind` 道具协议与 `heatable / can_pour / can_receive` 容器能力字段的说明，新开发者照表加道具会漏字段；② `docs/ARCHITECTURE.md` 附录「开发期截图」只列到 v0.15.0 时期的 31 个场景，而 `tools/qa_shot.gd` 实际已有 64 个场景分支（缺 `lab_sandbox_*`、电路元件 / B3 六实验、C1–C3 化学新截图等 33 个），无法作为截图回归清单使用。
- **决定**：
  - 仅改文档，不改代码、不升 `APP_VERSION`（保持 v0.32.0，无行为变化、无需重跑冒烟）。
  - `docs/wiki/模块开发指南.md` §2 器材定义表：`props` 行补充属性项可选 `hint`（道具 `content` 为空时属性面板显示的提示语，`LabPage._build_prop_row` 读取，缺省沿用滴管文案）；新增 `tool_kind`、`filter`、`heatable / can_pour / can_receive` 三行，写明 `module.use_tool()` 返回 `{ok, message, changes}` 协议、通用层合成单条撤销并自动回位、`used` 布尔文本；文末追加 v0.32.0 条目说明 `_solid_tool_use()`（取药写 `tool.state` → 容器加入走 `ReactionEngine.mix()` → 清空并置 `used`，分工只由试剂对象 `kind / role` 推导）与新增同类道具的步骤。
  - `docs/ARCHITECTURE.md` 附录：按「主页 / 实验库、通用实验台、电路、化学（原有 / 沙盘 / C1 / C3 + 药匙）、光学、热学、声学」分组重写为 64 个场景全量清单，每条 `--zp-shot=<name>` 附一行说明；用脚本与 `qa_shot.gd` 的 `match shot` 分支列表做集合比对确认 64 = 64、无遗漏无重复。
  - 审计用的临时脚本 `tools/_tmp_patch.py` 用后即删，不入库；未新增截图、未改素材。
- **影响与验证**：无代码改动；`python tools/check_text.py OK`；`git status` 仅包含上述两份 wiki/架构文档、本日 devlog 与 DECISIONS 追加；`tools/qa_shot.gd` 与 `docs/ARCHITECTURE.md` 附录场景集合一致（64/64）。

## D-086 阶段 D 小修：热学 / 化学统一酒精灯外焰空间关系（v0.33.0）

- **背景**：阶段 A3 要求「同一套热源-受热容器空间关系同时服务化学与热学，避免两套互相矛盾」。A 阶段落地时 `SandboxRules.heat_alignment` 的 `is_heatable()` 以 `props.has("content")` 为前提（化学容器都有 `content`），而热学 `ThermalSolver` 的烧杯 / 试管没有 `content`（只有 `vessel` 几何与 `mass` 质量参数），因此热学容器既不能拖到酒精灯上吸附，酒精灯也永远只按距离判定（1800 W、读数「加热中」），与化学的「外焰对准 / 外焰加热中」不一致；这是 15:00 轮（余力小项窗口）适合修的低风险兼容性问题。
- **决定**：
  - **`SandboxRules.is_heatable()` 放宽**：可加热容器 = 器材定义 `heatable` 不为 false，且 `props.has("content")` 或 `def.has("vessel")`。热学烧杯 / 试管 def 已声明 `vessel: "beaker" / "test_tube"`，因此自动成为可加热容器；化学 `heatable: false` 的量筒 / 集气瓶 / 点滴板 / 漏斗、无 `vessel` 的酒精灯、以及其它板块的非容器器材不受影响。`LabPage._on_drag_finished` 已有的吸附逻辑（`nearest_lit_lamp → snap_heat_pos`）无需改动即对热学生效。
  - **热学接入 `SandboxRules.heat_alignment`**：`ThermalSolver` 新增 `LAMP_ALIGN_BONUS = 1.2` 与 `_lamp_aligned(lamp, container)`。**不改变**旁置 / 未对准的基线功率（仍 `LAMP_POWER = 1800 W`，既有热学实验 `layout` 里酒精灯摆在烧杯旁 `dx ≈ 140 px`、`aligned == false`，全部温度曲线、步骤判定与演示时序保持不变）；仅当容器底部竖直对准外焰（`aligned`：水平偏移 ≤ 64 px 且底部到外焰中点 ≤ 36 px，例如拖到点燃酒精灯上松手吸附后）时功率 ×1.2 → 2160 W。酒精灯叠加层在加热中且最近容器 aligned 时读数「外焰加热中」，否则沿用「加热中 / 已点燃」。
  - **不加反向惩罚**：远离或偏斜仍按原距离模型（240 px 内最近容器 1800 W）保持兼容；未对准不降功率，避免既有实验预期与截图大面积变化。
- **影响与验证**：不改器材数 / 实验数 / 药品数 / 存档格式；`alcohol_lamp.desc` 文案补充吸附与外焰说明。`smoke_thermal` 新增 `_test_alignment()` 8 项（热学烧杯 `is_heatable`、旁置 1800 W +「加热中」、`nearest_lit_lamp` 吸附识别、吸附后 `aligned` 强度 1.0、2160 W、「外焰加热中」、同样 2 s 对准 45.6 ℃ 高于旁置 42.1 ℃、拖远功率 0 +「已点燃」），总计 96 项 `THERM ok` 全部通过（原 88 项 + 8）；`smoke_chem` 551 项、`smoke_core`、`smoke_ui` 回归全部 OK；`python tools/check_text.py OK`；`python tools/sync_pack_presets.py` 无 diff；新增截图 `lab_thermal_flame`（共 65 场景）目检通过；`AppState.APP_VERSION = "0.33.0"`。


## D-087 阶段 D 文案修正：氧化性酸提示语去除重复「稀 / 浓」（v0.33.1）

- **背景**：收尾前对 35 种药品做全量两两混合巡检（35×35 = 1225 组 `mix_states` 均无空状态 / 空 info / 脚本错误）时发现：氧化性酸与金属反应的说明写成 `%s与浓%s…` / `%s与稀%s…`，而 `ChemLibrary` 中酸性药品名本身已是「稀硝酸」「浓硝酸」，导致界面提示出现「铜片与稀稀硝酸反应」「铜片与浓浓硝酸反应」，属于用户可见的文案错误。
- **决定**：仅改 `ChemRules.oxidizing_acid_and_metal()` 的 `note` 模板为 `%s与%s反应…`，把浓度表述完全交给酸对象自身的 `name`；不按药品 id 判断浓度，不修改 `oxidizing` 属性语义、反应产物、气体种类与方程式。反应名 `%s与%s（冒气泡 · %s）` 原已正确，不改。
- **影响与验证**：不改器材 / 实验 / 药品数量与存档格式。`smoke_chem` 在既有铜 + 稀硝酸断言上补「说明含『铜片与稀硝酸反应』且不含『稀稀』」，并新增铜 + 浓硝酸「含『铜片与浓硝酸反应』且不含『浓浓』」1 项，共 552 项 `CHEM ok`；`python tools/check_text.py OK`；`AppState.APP_VERSION = "0.33.1"`。

## D-088 Web 深度瘦身与自定义导出模板：主页独立 PCK、页面/学科 9 分包、目录桩零下载渲染与裁剪引擎（v0.34.0）

- **背景**：用户明确提出两点：①「主页作为一个独立的 pck，精简资源以达到最快加载的目的」；②「自定义 Web 导出模板，精简用不到的功能，尽量拆分」。实测基线（v0.33.1）：`index.pck` **4,763,260 B（4.54 MiB）**，其中 `addons/godot_ai` 编辑器 MCP 插件 1.59 MB（342 文件）误入主包、TTF 字体 fontdata 1.98 MB、页面与实验台脚本约 160 KB；`index.wasm` 官方模板原始 **32,012,415 B（30.53 MiB）**；且 `AppState` 启动后会在后台并发预下载全部学科模块包，占用首屏带宽。
- **决定**：
  - **10 组导出预设（1 主包 + 9 按需 PCK）**：主 `Web`（`index.pck`）只含轻量启动壳（`app/main.gd` 启动画面、主题、`UiKit`）、通用框架、目录桩元数据 `ModuleCatalogData`、WOFF1 双字体、共享器材/图标 ctex（学科包实测不含贴图，贴图必须留主包）；3 个页面包 `PagePackHome / PagePackLibrary / PagePackLab` → `home.pck`（含 `hero_banner` 与 `hero.svg`）/ `library.pck` / `lab.pck`（含 `lab/*.gd`、`lab_page.gd`、实验台卡片与图表组件、`ZPReport`）；6 个学科包 `ModulePack*` → 各模块 `.gd`。统一由 `tools/sync_pack_presets.py` 同步 `export_files` / `exclude_filter`。**分包 `exclude_filter` 不能写 `modules/*`**（实测会连同显式 `export_files` 一起过滤导致学科包只剩壳），改为只排除 `addons/*,tools/*,build/*`。
  - **排除编辑器插件与字体 WOFF1 压缩**：主包排除 `addons/*`、`tools/*`、`web/*`、`custom_template/*`、`hero.svg`、页面包与实验台组件脚本。`_mcp_game_helper` autoload 改指 `app/core/dev_helper.gd`：仅在本地 `res://addons/godot_ai/runtime/game_helper.gd` 存在时动态加载挂载（编辑器 MCP 调试不受影响），Web 主包直接跳过零报错。字体由 TTF 改为 **WOFF1**（Godot 4.8 支持 WOFF1，不支持 WOFF2）：`NotoSansSC-VF.woff`（1,346,704 B，4823 字含 GB2312 一级 3755 字 + 全源码用字 + 符号区间，仅保留 `ccmp/kern/locl/liga/clig/mark/mkmk` 特性）与 `DejaVuSans.woff`（71,932 B），导入 fontdata 合计 1.42 MB（原 1.98 MB）。
  - **目录桩（Catalog Stub）零下载渲染首页/实验库**：删除启动时后台全量预下载 6 个学科包的逻辑。`tools/gen_module_catalog.gd`（CI 在 `--import` 后自动重跑）生成 `app/core/module_catalog_data.gd`（`ModuleCatalogData.MODULES`，注意内部数组必须递归转无类型纯数组，否则 `var_to_str` 输出的 `Array[String](...)` 构造调用在 `const` 中解析报错）。`AppState` 在本地找不到模块脚本时注册 `LabModule` 展示桩（`is_catalog_stub = true`，带实验/器材精简字段、`chapters`、`steps`），主页与实验库无需下载任何学科包即可渲染 6 板块 42 实验、搜索筛选、教材目录与进度统计；`ensure_module_ready()` 把桩视为未就绪，拉包后原地替换真实模块并发 `module_registered`。
  - **跨包依赖 DAG 与全局类缓存回填（E2E 实测抓出的两个必现坑）**：
    - 依赖图：`main` 无外部依赖；`home.pck` / `library.pck` 仅依赖 `main`；`lab.pck` 仅依赖 `main`；而学科模块脚本类型引用了 `lab.pck` 的 `ApparatusNode / LabCanvas / SandboxRules`（各模块之间零交叉引用）。因此 `AppState.ensure_module_ready()` 内先确保 `lab.pck`（`lab_page.gd`）已挂载再拉取/加载学科包，主页「继续上次实验」直接调用也受保护。
    - `ScriptServer` 只在启动时从主包读取一次 `global_script_class_cache.cfg`，Godot 导出器按该包路径集合过滤该文件，而 `load_resource_pack()` 挂载分包时不会合并缓存——导致跨包 `class_name`（如 `HeroBanner`）报 `Identifier not declared`。新增 `tools/patch_pck_global_cache.py` 在导出主包后按 PCK v4 布局（`offset` 相对 `file_base`、16 字节物理对齐、目录记录 MD5/偏移重算）把完整非 `addons/` 全局类缓存注入主包。分包内继承继续沿用 `extends "res://..."` 路径写法。
  - **按需路由并行下载与自定义 HTML 外壳**：`app/main.gd` 增加纯通用层启动画面 `_splash`（含失败重试按钮与路由序号竞态守卫 `_route_seq`），进入实验页时页面 PCK 与学科 PCK 并行下载（学科内部先等 `lab`），就绪后实例化页面；桌面本地文件齐全时同步通过，行为与原来完全一致。新增自定义 HTML 外壳 `web/custom_shell.html`（`html/custom_html_shell`），内嵌品牌 SVG Logo、百分比/MB 进度条、`getMissingFeatures` 检查、错误详情与刷新重试按钮，`$GODOT_*` 占位符实测全部被替换。
  - **自定义 Web 引擎导出模板（CI 编译 + 缓存）**：新增 `tools/build_web_template.sh`（Godot `4.8-stable` 源码，Emscripten `6.0.12`，`platform=web target=template_release threads=no optimize=size lto=thin use_closure_compiler=yes javascript_eval=yes`；`disable_3d=yes`、`disable_physics_2d=yes`，并关闭 55 个已核对存在的模块：3D/VR/物理/导航/瓦片、音频解码 `ogg/vorbis/mp3/interactive_music`、多人网络 `enet/webrtc/websocket/upnp/multiplayer/jsonrpc`、视频 `theora`、未用图像/纹理解码压缩 `jpg/bmp/tga/hdr/ktx/dds/astcenc/etc`、网格/CSG/光映射、ZIP 等（**必须保留 `webp`**：Godot 4.8 无损 `.ctex` 内嵌 WebP/RIFF，首次 CI 构建裁掉后线上全部纹理加载失败）；保留 `gdscript/svg/freetype/text_server_adv/text_server_fb/mbedtls` 与内建 PNG、`javascript_eval` 供 `PackLoader._abs_url` 使用）。工作流拆成 `build-custom-template`（按脚本哈希 `actions/cache` 缓存产物，首次实测 11m9s，命中秒级）与 `build-and-deploy`（用自定义 `web_nothreads_release.zip` 覆盖同名官方模板后导出主包、跑 `patch_pck_global_cache.py`、导出 9 包生成带 sha256 的 `packs_manifest.json` 发布 `gh-pages`）。
- **影响与验证**：
  - 实测本地导出：**`index.pck` 从 4,763,260 B 降到 2,135,280 B（约 2.04 MiB，-55%）**，266 文件，无 `addons/modules/lab/ui/pages/hero.svg` 泄漏；9 分包实测：`home` 199 KB、`library` 102 KB、`lab` 548 KB、学科包 `physics` 77 KB / `circuits` 253 KB / `chemistry` 557 KB / `optics` 171 KB / `thermal` 142 KB / `acoustics` 146 KB。
  - 隔离环境端到端测试（空目录只挂主包 + localhost HTTP 服务，真实 `PackLoader` HTTP 下载、SHA-256 校验、缓存与挂载）：6 目录桩零下载渲染 42 实验；`home` / `library` 独立加载渲染且不拉学科包；进入化学实验依次挂 `lab.pck` + `chemistry.pck`，真实 `ChemistryModule`（14 实验 / 35 药品）替换桩，实验台实例化成功（`lab_page` children=2），6 学科包全部 `script_ok=true`，`E2E RESULT OK`。
  - 自定义 HTML 导出无未替换 `$GODOT_*` 占位符；桌面 9 个冒烟全部 OK；`python tools/check_text.py OK`；workflow YAML 经 node `yaml` 解析通过；重拍 `home / library / lab_circuit / lab_chem` 截图确认 WOFF1 中文、`CaCO₃ / CO₂` 下标、`→` / `↑` 符号全部正常。`AppState.APP_VERSION = "0.34.0"`。
  - **CI 首次编译与线上实测（12-25 22:12 → 12-26 10:05）**：`build-custom-template` 11m9s 成功并写入 Actions 缓存，`build-and-deploy` 56s 发布成功。线上产物 `index.wasm` **20,691,168 B（19.7 MiB，原 32,012,415 B，-35.4%）**、`index.js` 100,947 B、`index.pck` 2,141,328 B、9 分包（home 200,860 / library 103,496 / lab 549,252 / physics 78,916 / circuits 254,100 / chemistry 558,860 / optics 172,664 / thermal 143,136 / acoustics 147,632 B）与 `packs_manifest.json` 全部上线，首页 HTTP 200 且自定义外壳进度条正常显示到 92% 后进入引擎。
  - **线上实测抓到的裁剪 bug（D-088 修正）**：Godot 4.8 无损 `.ctex` 纹理内部为 **WebP**（提取 `close.svg-*.ctex` 见 `RIFF....WEBP`）；`webp` 模块被裁后引擎虽能启动，但所有纹理报 `load_image_from_file ... Returning: Ref<Image>()` 与 `Failed loading resource: res://assets/...` 错误风暴，主循环被拖慢，`PackLoader` 请求主页包前耗时约 36s、最终超过 60s 超时进入重试页（本地 localhost 复现一致）。修复：`tools/build_web_template.sh` 的 `DISABLE_MODULES` 移除 `webp`（保留其余 55 个裁剪，缓存 key 随脚本哈希自动失效重建），其余逻辑无需改动。
  - **调试方法备忘**：自定义引擎 Web 线上问题可在本地用导出的 `gh-pages` 产物起 `python -m http.server`，向 `index.html` 注入 `console.log/warn/error` 捕获层（写入页面固定 `<pre>` 浮层与 `document.title`）后配合内置浏览器截图/读标题定位；同时看本地 HTTP 服务访问日志判断 `packs_manifest.json` / 分包是否真正发出请求。
