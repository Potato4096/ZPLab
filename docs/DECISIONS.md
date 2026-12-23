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
