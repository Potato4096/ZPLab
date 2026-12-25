extends Control
## 实验工作台（壳层）：顶栏、器材库、画布、属性/步骤/记录面板、状态栏与撤销重做/存档。

class Holder:
	var node: ApparatusNode
	var created := false
	var wire: Dictionary = {}

const EXPERIMENT_DIR := "user://experiments"
const EXPORT_DIR := "user://exports"

var module: LabModule
var experiment: Dictionary = {}
var history := ZPHistory.new()
var solver: LabSolver

var canvas: LabCanvas
var _selected: ApparatusNode
var _running := false
var _records_pending := false
var _steps_done: Array = []
var _right_tab := "props"
var _category := "全部"
var _apparatus_query := ""
var _left_mode := "apparatus"
var _left_mode_row: HBoxContainer
var _reagent_mode_btns: Dictionary = {}
# 教学能力（P5）：步骤自动判定 / 报告导出 / 一键示例演示
var _auto_steps: Array = []
var _steps_sig := ""
var _step_tick := 0.0
var _demo_plan: Array = []
var _demo_index := 0
var _demo_timer := 0.0
var _demo_active := false
var _demo_order: Array = []   # v0.18.0：演示开始时按初始布局顺序拍下的节点快照，避免选中置顶后 index 漂移
var _btn_demo: Button
var last_report_path := ""
var last_report_md_path := ""

# 顶栏
var _module_chip_host: HBoxContainer
var _exp_title: Label
var _btn_undo: Button
var _btn_redo: Button
var _btn_step: Button
var _btn_run: Button
# 左侧器材库
var _apparatus_grid: GridContainer
var _apparatus_count_label: Label
var _apparatus_search: LineEdit
var _category_chips: Dictionary = {}
# 右侧面板
var _panel_body: VBoxContainer
var _tab_buttons: Dictionary = {}
# 状态栏
var _status_dot: ColorRect
var _status_label: Label
var _status_exp: Label
var _snap_label: Label
var _zoom_label: Label
var _wires_label: Label
var _count_label: Label
var _grid_toggle: Button
var _wire_tool_btn: Button
# 自由沙盘（v0.22.0）：靠近倾倒操作条、加热吸附与道具交互
var _sandbox_bar: PanelContainer
var _sandbox_btn: Button
var _sandbox_pair: Dictionary = {}
var _sandbox_tick := 0.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_build_ui()
	history.changed.connect(_update_history_buttons)
	EventBus.setting_changed.connect(_on_setting_changed)


# --------------------------------------------------------------------------
# 实验加载入口（main.gd 调用）
# --------------------------------------------------------------------------
func setup(params: Dictionary) -> void:
	var mid := str(params.get("module", "physics"))
	module = AppState.get_module(mid)
	if module == null or not module.is_available():
		module = AppState.get_module("physics")
	var eid := str(params.get("experiment", ""))
	experiment = module.find_experiment(eid) if module != null else {}
	if experiment.is_empty() and module != null and not module.experiments.is_empty():
		experiment = module.experiments[0]
	canvas.module = module
	_apply_experiment()


func _apply_experiment() -> void:
	_stop_demo()
	_running = false
	solver = null
	_selected = null
	_sandbox_pair = {}
	if _sandbox_bar != null:
		_sandbox_bar.visible = false
	if canvas != null:
		canvas.set_pour_hint({})
	_right_tab = "props"
	_category = "全部"
	_apparatus_query = ""
	_left_mode = "apparatus"
	_auto_steps = []
	_steps_sig = ""
	last_report_path = ""
	last_report_md_path = ""
	if _apparatus_search != null:
		_apparatus_search.text = ""
	var steps: Array = experiment.get("steps", [])
	_steps_done = []
	for i in steps.size():
		_steps_done.append(false)

	_refresh_topbar()
	_refresh_left_mode()
	_refresh_category_chips()
	_refresh_apparatus_grid()
	_refresh_tabs()
	_refresh_status()

	history.clear()
	var layout: Array = experiment.get("layout", [])
	var exp_wires: Array = experiment.get("wires", [])
	if canvas.tool == "wire":
		canvas.set_tool("select")
		if _wire_tool_btn != null:
			_wire_tool_btn.set_pressed_no_signal(false)
	canvas.restore(layout, exp_wires)
	_on_selection_changed(null)
	_update_history_buttons()
	# v0.20.0：进入实验台立即开始实时运算，不再等待点击「运行」
	_running = true
	_ensure_running()
	if solver == null and _supports_content_preview():
		_preview_overlay()
	# 继续上次实验（v0.12.0）：记录最近进入的实验（写入 progress.cfg 的 [meta] 段）
	if module != null and not experiment.is_empty():
		AppState.set_last_experiment(module.id, str(experiment.get("id", "")))
	# 学习进度记忆（v0.11.0）：进入实验即按当前装置判定一次步骤，满足条件则计入进度
	_eval_steps()


# --------------------------------------------------------------------------
# 界面构建
# --------------------------------------------------------------------------
func _build_ui() -> void:
	var bg := ColorRect.new()
	bg.color = ZPPalette.BG
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var root := UiKit.vbox(0)
	add_child(root)
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	root.add_child(_build_topbar())

	var mid := UiKit.hbox(0)
	mid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(mid)
	mid.add_child(_build_left_panel())
	mid.add_child(_build_canvas_host())
	mid.add_child(_build_right_panel())

	root.add_child(_build_statusbar())


func _build_topbar() -> Control:
	var bar := PanelContainer.new()
	bar.theme_type_variation = "TopBar"
	bar.custom_minimum_size.y = 58
	var row := UiKit.hbox(8)
	bar.add_child(row)

	var back := UiKit.icon_btn("arrow_left", "返回主页", "DarkIcon")
	back.pressed.connect(func() -> void: Router.navigate("home"))
	row.add_child(back)

	var logo := TextureRect.new()
	logo.texture = UiKit.tex("res://assets/brand/logo.svg")
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	logo.custom_minimum_size = Vector2(30, 30)
	logo.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(logo)

	_module_chip_host = UiKit.hbox(4)
	row.add_child(_module_chip_host)

	row.add_child(UiKit.divider(true, ZPPalette.NAVY_LINE))

	_exp_title = UiKit.label("实验台", "Strong")
	_exp_title.add_theme_color_override("font_color", ZPPalette.ON_DARK)
	_exp_title.clip_text = true
	_exp_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(_exp_title)

	_btn_undo = UiKit.icon_btn("undo", "撤销 (Ctrl+Z)", "DarkIcon")
	_btn_undo.pressed.connect(_do_undo)
	row.add_child(_btn_undo)
	_btn_redo = UiKit.icon_btn("redo", "重做 (Ctrl+Y)", "DarkIcon")
	_btn_redo.pressed.connect(_do_redo)
	row.add_child(_btn_redo)

	row.add_child(UiKit.divider(true, ZPPalette.NAVY_LINE))

	var reset_btn := UiKit.icon_btn("reset", "重置实验", "DarkIcon")
	reset_btn.pressed.connect(_confirm_reset)
	row.add_child(reset_btn)
	var save_btn := UiKit.icon_btn("save", "保存 (Ctrl+S)", "DarkIcon")
	save_btn.pressed.connect(_save_experiment)
	row.add_child(save_btn)
	var open_btn := UiKit.icon_btn("folder", "打开存档", "DarkIcon")
	open_btn.pressed.connect(_open_dialog)
	row.add_child(open_btn)

	_btn_step = UiKit.icon_btn("chevron_right", "暂停并单步 +0.05 s", "DarkIcon")
	_btn_step.pressed.connect(_step_once)
	row.add_child(_btn_step)

	_btn_demo = UiKit.icon_btn("sparkles", "一键示例演示", "DarkIcon")
	_btn_demo.pressed.connect(_toggle_demo)
	row.add_child(_btn_demo)

	_btn_run = UiKit.btn("暂停", "pause", "Primary")
	_btn_run.custom_minimum_size = Vector2(96, 36)
	_btn_run.pressed.connect(_toggle_run)
	row.add_child(_btn_run)

	var full_btn := UiKit.icon_btn("fullscreen", "全屏", "DarkIcon")
	full_btn.pressed.connect(_toggle_fullscreen)
	row.add_child(full_btn)
	var set_btn := UiKit.icon_btn("settings", "设置", "DarkIcon")
	set_btn.pressed.connect(_open_settings)
	row.add_child(set_btn)
	return bar


func _build_left_panel() -> Control:
	var panel := UiKit.panel("SideLeft")
	panel.custom_minimum_size.x = 292
	var col := UiKit.vbox(10)
	panel.add_child(col)

	var head := UiKit.hbox(8)
	col.add_child(head)
	head.add_child(UiKit.icon("layers", ZPPalette.AMBER_DARK, 18))
	head.add_child(UiKit.label("器材库", "H3"))
	head.add_child(UiKit.spacer())
	_apparatus_count_label = UiKit.label("", "Caption")
	head.add_child(_apparatus_count_label)

	_left_mode_row = UiKit.hbox(4)
	col.add_child(_left_mode_row)

	_apparatus_search = LineEdit.new()
	_apparatus_search.placeholder_text = "搜索器材…"
	_apparatus_search.clear_button_enabled = true
	_apparatus_search.text_changed.connect(func(text: String) -> void:
		_apparatus_query = text.strip_edges().to_lower()
		_refresh_apparatus_grid()
	)
	col.add_child(_apparatus_search)

	col.add_child(_build_category_row())

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	col.add_child(scroll)

	var margin := UiKit.margins(null, 0, 2, 6, 2)
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(margin)
	_apparatus_grid = GridContainer.new()
	_apparatus_grid.columns = 2
	_apparatus_grid.add_theme_constant_override("h_separation", 10)
	_apparatus_grid.add_theme_constant_override("v_separation", 10)
	_apparatus_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_child(_apparatus_grid)

	var hint := UiKit.label("点击卡片添加 · 也可直接拖拽到画布", "Caption")
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(hint)
	return panel


func _build_category_row() -> Control:
	var holder := HBoxContainer.new()
	holder.add_theme_constant_override("separation", 6)
	holder.name = "CategoryRow"
	return holder


## 左侧「器材 / 药品」模式切换：仅当模块提供药品库（reagents 非空）时显示。
func _refresh_left_mode() -> void:
	if _left_mode_row == null:
		return
	UiKit.clear_children(_left_mode_row)
	_reagent_mode_btns.clear()
	var has_reagents := module != null and not module.reagents.is_empty()
	_left_mode_row.visible = has_reagents
	if not has_reagents:
		_left_mode = "apparatus"
	elif _left_mode != "reagents":
		_left_mode = "apparatus"
	if _apparatus_search != null:
		_apparatus_search.placeholder_text = "搜索药品名称 / 化学式…" if _left_mode == "reagents" else "搜索器材…"
	var cat_row := find_child("CategoryRow", true, false) as Control
	if cat_row != null:
		cat_row.visible = _left_mode != "reagents"
	if not has_reagents:
		return
	var group := ButtonGroup.new()
	for item in [["apparatus", "器材"], ["reagents", "药品"]]:
		var key := str(item[0])
		var btn := UiKit.btn(str(item[1]), "", "Chip")
		btn.toggle_mode = true
		btn.button_group = group
		btn.button_pressed = _left_mode == key
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.custom_minimum_size.y = 28
		btn.add_theme_font_size_override("font_size", 12)
		btn.tooltip_text = "从器材库选择器材" if key == "apparatus" else "药品库：先选中烧杯或试管，再点击药品加入"
		btn.pressed.connect(func() -> void:
			_left_mode = key
			_refresh_left_mode()
			_refresh_apparatus_grid()
		)
		_reagent_mode_btns[key] = btn
		_left_mode_row.add_child(btn)


func _refresh_category_chips() -> void:
	var row := find_child("CategoryRow", true, false) as HBoxContainer
	if row == null:
		return
	for c in row.get_children():
		row.remove_child(c)
		c.queue_free()
	_category_chips.clear()
	if module == null:
		return
	var group := ButtonGroup.new()
	var cats: Array = ["全部"]
	cats.append_array(module.categories)
	for cat in cats:
		var chip := UiKit.btn(str(cat), "", "Chip")
		chip.toggle_mode = true
		chip.button_group = group
		chip.button_pressed = str(cat) == _category
		chip.custom_minimum_size.y = 28
		chip.add_theme_font_size_override("font_size", 12)
		chip.pressed.connect(func() -> void:
			_category = str(cat)
			_refresh_apparatus_grid()
		)
		_category_chips[str(cat)] = chip
		row.add_child(chip)


func _build_canvas_host() -> Control:
	var host := Control.new()
	host.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	host.size_flags_vertical = Control.SIZE_EXPAND_FILL
	host.clip_contents = false

	canvas = LabCanvas.new()
	canvas.grid_visible = bool(AppState.get_setting("show_grid", true))
	canvas.snap_enabled = bool(AppState.get_setting("snap_to_grid", true))
	host.add_child(canvas)
	canvas.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 12)
	canvas.selection_changed.connect(_on_selection_changed)
	canvas.apparatus_count_changed.connect(_on_count_changed)
	canvas.zoom_changed.connect(_on_zoom_changed)
	canvas.drag_finished.connect(_on_drag_finished)
	canvas.node_moved.connect(_on_node_moved)
	canvas.apparatus_dropped.connect(_on_apparatus_dropped)
	canvas.reagent_dropped.connect(_on_reagent_dropped)
	canvas.wire_requested.connect(_on_wire_requested)
	canvas.wire_remove_requested.connect(_on_wire_remove_requested)
	canvas.wires_changed.connect(func(_n: int) -> void: _refresh_wire_count())

	# 画布左上浮动工具条
	var bar := PanelContainer.new()
	bar.theme_type_variation = "OverlayBar"
	bar.position = Vector2(24, 24)
	host.add_child(bar)
	var row := UiKit.hbox(2)
	bar.add_child(row)

	var tool_group := ButtonGroup.new()
	var select_btn := _tool_btn("cursor", "选择工具", true)
	select_btn.button_group = tool_group
	select_btn.toggled.connect(func(on: bool) -> void:
		if on:
			canvas.set_tool("select")
	)
	row.add_child(select_btn)
	var pan_btn := _tool_btn("move", "平移工具（拖动画面）", false)
	pan_btn.button_group = tool_group
	pan_btn.toggled.connect(func(on: bool) -> void:
		if on:
			canvas.set_tool("pan")
	)
	row.add_child(pan_btn)
	_wire_tool_btn = _tool_btn("wire", "连线工具：依次点击两个接线柱连线；右键点击导线可删除", false)
	_wire_tool_btn.button_group = tool_group
	_wire_tool_btn.toggled.connect(func(on: bool) -> void:
		if on:
			canvas.set_tool("wire")
	)
	row.add_child(_wire_tool_btn)

	row.add_child(UiKit.divider(true))

	var zin := UiKit.icon_btn("zoom_in", "放大", "Icon")
	zin.custom_minimum_size = Vector2(30, 30)
	zin.pressed.connect(func() -> void: canvas.zoom_in())
	row.add_child(zin)
	var zout := UiKit.icon_btn("zoom_out", "缩小", "Icon")
	zout.custom_minimum_size = Vector2(30, 30)
	zout.pressed.connect(func() -> void: canvas.zoom_out())
	row.add_child(zout)
	var fit := UiKit.icon_btn("fit", "适应视图", "Icon")
	fit.custom_minimum_size = Vector2(30, 30)
	fit.pressed.connect(func() -> void: canvas.fit_view())
	row.add_child(fit)

	row.add_child(UiKit.divider(true))

	_grid_toggle = _tool_btn("grid", "显示 / 隐藏网格", canvas.grid_visible)
	_grid_toggle.toggled.connect(func(on: bool) -> void: canvas.set_grid_visible(on))
	row.add_child(_grid_toggle)

	# 自由沙盘（v0.22.0）：两个盛液容器靠近时，在它们上方浮出「倾倒」操作条
	_sandbox_bar = PanelContainer.new()
	_sandbox_bar.theme_type_variation = "OverlayBar"
	_sandbox_bar.visible = false
	_sandbox_bar.mouse_filter = Control.MOUSE_FILTER_STOP
	_sandbox_bar.z_index = 20
	host.add_child(_sandbox_bar)
	_sandbox_btn = UiKit.btn("倾倒", "flask", "Primary")
	_sandbox_btn.focus_mode = Control.FOCUS_NONE
	_sandbox_btn.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_sandbox_btn.tooltip_text = "把左侧容器的物质倒入右侧容器（可撤销）"
	_sandbox_btn.pressed.connect(_on_pour_pressed)
	_sandbox_bar.add_child(_sandbox_btn)
	return host


func _tool_btn(icon_name: String, tip: String, pressed: bool) -> Button:
	var b := Button.new()
	b.theme_type_variation = "Icon"
	b.toggle_mode = true
	b.button_pressed = pressed
	b.icon = UiKit.icon_tex(icon_name)
	b.tooltip_text = tip
	b.focus_mode = Control.FOCUS_NONE
	b.custom_minimum_size = Vector2(30, 30)
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	return b


func _build_right_panel() -> Control:
	var panel := UiKit.panel("SideRight")
	panel.custom_minimum_size.x = 316
	var col := UiKit.vbox(10)
	panel.add_child(col)

	var tabs := UiKit.hbox(4)
	col.add_child(tabs)
	var group := ButtonGroup.new()
	for item in [["props", "属性", "sliders"], ["steps", "步骤", "steps"], ["records", "记录", "records"]]:
		var key: String = item[0]
		var btn := UiKit.btn(str(item[1]), str(item[2]), "Tab")
		btn.toggle_mode = true
		btn.button_group = group
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.add_theme_constant_override("icon_max_width", 16)
		btn.add_theme_constant_override("h_separation", 5)
		btn.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		btn.pressed.connect(func() -> void:
			_right_tab = key
			_refresh_panel()
		)
		_tab_buttons[key] = btn
		tabs.add_child(btn)

	col.add_child(UiKit.divider())

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	col.add_child(scroll)
	var margin := UiKit.margins(null, 0, 2, 6, 4)
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(margin)
	_panel_body = UiKit.vbox(10)
	_panel_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_child(_panel_body)
	return panel


func _build_statusbar() -> Control:
	var bar := PanelContainer.new()
	bar.theme_type_variation = "StatusBar"
	var row := UiKit.hbox(10)
	bar.add_child(row)
	_status_dot = ColorRect.new()
	_status_dot.custom_minimum_size = Vector2(8, 8)
	_status_dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_status_dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(_status_dot)
	_status_label = UiKit.label("就绪", "Caption")
	row.add_child(_status_label)
	row.add_child(UiKit.divider(true))
	_status_exp = UiKit.label("", "Caption")
	row.add_child(_status_exp)
	row.add_child(UiKit.spacer())
	_snap_label = UiKit.label("", "Caption")
	row.add_child(_snap_label)
	row.add_child(UiKit.divider(true))
	_zoom_label = UiKit.label("缩放 100%", "Caption")
	row.add_child(_zoom_label)
	row.add_child(UiKit.divider(true))
	_wires_label = UiKit.label("导线 0", "Caption")
	row.add_child(_wires_label)
	row.add_child(UiKit.divider(true))
	_count_label = UiKit.label("器材 0", "Caption")
	row.add_child(_count_label)
	return bar


# --------------------------------------------------------------------------
# 顶栏 / 状态刷新
# --------------------------------------------------------------------------
func _refresh_topbar() -> void:
	for c in _module_chip_host.get_children():
		c.queue_free()
	if module != null:
		var dot := ColorRect.new()
		dot.color = module.accent
		dot.custom_minimum_size = Vector2(8, 8)
		dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_module_chip_host.add_child(dot)
		var mlabel := UiKit.label(module.short_name, "Caption")
		mlabel.add_theme_color_override("font_color", ZPPalette.ON_DARK_2)
		_module_chip_host.add_child(mlabel)
	_exp_title.text = str(experiment.get("title", "实验台"))


func _refresh_status() -> void:
	var snap_on := bool(AppState.get_setting("snap_to_grid", true))
	if not canvas.snap_enabled:
		snap_on = false
	_snap_label.text = "吸附：%s" % ("开" if snap_on else "关")
	_zoom_label.text = "缩放 %d%%" % int(round(canvas.get_zoom() * 100.0))
	var n := canvas.get_nodes().size()
	_count_label.text = "器材 %d" % n
	if _running:
		_status_label.text = "实时运行中"
		_status_dot.color = Color("#10B981")
		_btn_run.text = "暂停"
		_btn_run.icon = UiKit.icon_tex("pause")
		_btn_run.tooltip_text = "暂停实时运算（空格）"
	else:
		_status_label.text = "已暂停"
		_status_dot.color = ZPPalette.AMBER
		_btn_run.text = "继续"
		_btn_run.icon = UiKit.icon_tex("play")
		_btn_run.tooltip_text = "继续实时运算（空格）"
	if module != null:
		_status_exp.text = "%s · %s" % [module.name, str(experiment.get("title", ""))]
	_zoom_label.text = "缩放 %d%%" % int(round(canvas.get_zoom() * 100.0))
	_refresh_wire_count()


func _update_history_buttons() -> void:
	if _btn_undo == null:
		return
	_btn_undo.disabled = not history.can_undo()
	_btn_redo.disabled = not history.can_redo()
	_btn_undo.tooltip_text = "撤销：%s (Ctrl+Z)" % history.undo_label() if history.can_undo() else "撤销 (Ctrl+Z)"
	_btn_redo.tooltip_text = "重做：%s (Ctrl+Y)" % history.redo_label() if history.can_redo() else "重做 (Ctrl+Y)"


func _on_count_changed(count: int) -> void:
	if _count_label != null and canvas != null:
		_count_label.text = "器材 %d" % count


func _on_zoom_changed(zoom: float) -> void:
	if _zoom_label != null:
		_zoom_label.text = "缩放 %d%%" % int(round(zoom * 100.0))


func _on_setting_changed(key: String, value: Variant) -> void:
	if canvas == null:
		return
	if key == "show_grid":
		canvas.set_grid_visible(bool(value))
		if _grid_toggle != null:
			_grid_toggle.set_pressed_no_signal(bool(value))
	elif key == "snap_to_grid":
		canvas.set_snap_enabled(bool(value))
		if _snap_label != null:
			_snap_label.text = "吸附：%s" % ("开" if bool(value) else "关")


# --------------------------------------------------------------------------
# 左侧器材库
# --------------------------------------------------------------------------
func _refresh_apparatus_grid() -> void:
	if _apparatus_grid == null or module == null:
		return
	for c in _apparatus_grid.get_children():
		_apparatus_grid.remove_child(c)
		c.queue_free()
	var shown := 0
	if _left_mode == "reagents" and not module.reagents.is_empty():
		for def in module.reagents:
			if _apparatus_query != "":
				var rhay := "%s %s %s %s" % [str(def.get("name", "")), str(def.get("formula", "")), str(def.get("role", "")), str(def.get("desc", ""))]
				if rhay.to_lower().find(_apparatus_query) == -1:
					continue
			var rcard := ReagentCard.new()
			rcard.setup(def, module.accent)
			rcard.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			rcard.chosen.connect(_on_reagent_clicked)
			_apparatus_grid.add_child(rcard)
			shown += 1
		if _apparatus_count_label != null:
			_apparatus_count_label.text = "共 %d 种" % shown
		return
	for def in module.apparatus:
		if _category != "全部" and str(def.get("category", "")) != _category:
			continue
		if _apparatus_query != "":
			var hay := "%s %s %s" % [str(def.get("name", "")), str(def.get("category", "")), str(def.get("desc", ""))]
			if hay.to_lower().find(_apparatus_query) == -1:
				continue
		var card := ApparatusCard.new()
		card.setup(def, module.accent)
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.add_requested.connect(_on_apparatus_card_clicked)
		_apparatus_grid.add_child(card)
		shown += 1
	if _apparatus_count_label != null:
		_apparatus_count_label.text = "共 %d 件" % shown


func _on_reagent_clicked(reagent_id: String) -> void:
	if module == null:
		return
	var def: Dictionary = module.find_reagent(reagent_id)
	if def.is_empty():
		return
	var target: ApparatusNode = null
	if _selected != null and is_instance_valid(_selected) and _selected.props.has("content") and not _selected.def.has("bottle_of"):
		target = _selected
	if target == null:
		# 自由沙盘（A5）：没有选中容器 → 在画布上放置该药品的试剂瓶，可拖到容器上倾倒
		var center := canvas.screen_to_world(canvas.size * 0.5)
		var n := canvas.get_nodes().size()
		var off := Vector2((n % 4 - 1.5) * 96.0, (n % 3 - 1) * 70.0 + 40.0)
		_add_bottle(reagent_id, center + off, true)
		return
	var old_state := str(target.get_prop("content", ""))
	var res: Dictionary = module.mix_content(old_state, reagent_id)
	var new_state := str(res.get("state", old_state))
	var note := str(res.get("note", ""))
	if new_state == old_state:
		EventBus.toast(note if note != "" else "没有观察到变化")
		return
	var tnode := target
	var redo := func() -> void: _apply_prop(tnode, "content", new_state)
	var undo := func() -> void: _apply_prop(tnode, "content", old_state)
	history.record("加入%s" % str(def.get("name", "药品")), redo, undo)
	EventBus.toast("已加入%s：%s" % [str(def.get("name", "药品")), note])


func _on_apparatus_card_clicked(def_id: String) -> void:
	var center := canvas.screen_to_world(canvas.size * 0.5)
	var n := canvas.get_nodes().size()
	var offset := Vector2((n % 4 - 1.5) * 36.0, (n % 3 - 1) * 32.0)
	_add_apparatus(def_id, center + offset, true)


func _on_apparatus_dropped(def_id: String, world_pos: Vector2) -> void:
	_add_apparatus(def_id, world_pos, true)


## 自由沙盘（A5）：把药品卡片拖到画布 → 在落点放置该药品的试剂瓶。
func _on_reagent_dropped(reagent_id: String, world_pos: Vector2) -> void:
	_add_bottle(reagent_id, world_pos, true)


## 添加一个盛放指定药品的试剂瓶（可倾倒、瓶内药品不减少、不占左库列表），支持撤销。
func _add_bottle(reagent_id: String, world_pos: Vector2, toast: bool) -> void:
	if module == null or not module.has_method("bottle_def"):
		return
	var def: Dictionary = module.call("bottle_def", reagent_id)
	if def.is_empty():
		return
	var def_id := str(def.get("id", ""))
	var rname := str(def.get("short_name", str(def.get("name", "药品"))))
	var pos: Vector2 = canvas.snap(world_pos)
	var holder := Holder.new()
	var redo := func() -> void:
		if not holder.created:
			holder.node = canvas.make_node(def_id, pos)
			holder.created = true
		if holder.node != null:
			canvas.attach_node(holder.node)
			canvas.raise_node(holder.node)
			canvas.select_node(holder.node)
	var undo := func() -> void:
		if holder.node != null and holder.node.get_parent() == canvas.world:
			canvas.detach_node(holder.node)
	history.record("放置 %s试剂瓶" % rname, redo, undo)
	_sync_scene_edit(true)
	if toast:
		EventBus.toast("已放置%s试剂瓶：拖到容器上松手即可倾倒" % rname)


func _refresh_wire_count() -> void:
	if _wires_label != null and canvas != null:
		_wires_label.text = "导线 %d" % canvas.wire_count()


func _on_wire_requested(from_node, from_terminal: String, to_node, to_terminal: String) -> void:
	var a := from_node as ApparatusNode
	var b := to_node as ApparatusNode
	if a == null or b == null or not is_instance_valid(a) or not is_instance_valid(b):
		return
	if canvas.has_wire(a, from_terminal, b, to_terminal):
		EventBus.toast("这两个接线柱已经连接")
		return
	var holder := Holder.new()
	var redo := func() -> void:
		holder.wire = canvas.add_wire(a, from_terminal, b, to_terminal)
	var undo := func() -> void:
		if not holder.wire.is_empty():
			canvas.remove_wire(holder.wire)
	history.record("连接导线", redo, undo)
	_sync_scene_edit(false)
	_refresh_wire_count()
	EventBus.toast("已连接导线：%s — %s" % [a.title, b.title])


func _on_wire_remove_requested(wire: Dictionary) -> void:
	if wire.is_empty():
		return
	var holder := Holder.new()
	holder.wire = wire
	var redo := func() -> void:
		canvas.remove_wire(wire)
	var undo := func() -> void:
		canvas.insert_wire(wire)
	history.record("删除导线", redo, undo)
	_sync_scene_edit(false)
	_refresh_wire_count()
	EventBus.toast("已删除导线")


func _add_apparatus(def_id: String, world_pos: Vector2, toast: bool) -> void:
	if module == null:
		return
	var def: Dictionary = module.find_apparatus(def_id)
	if def.is_empty():
		return
	var pos: Vector2 = canvas.snap(world_pos)
	var holder := Holder.new()
	var redo := func() -> void:
		if not holder.created:
			holder.node = canvas.make_node(def_id, pos)
			holder.created = true
		if holder.node != null:
			canvas.attach_node(holder.node)
			canvas.raise_node(holder.node)
			canvas.select_node(holder.node)
	var undo := func() -> void:
		if holder.node != null and holder.node.get_parent() == canvas.world:
			canvas.detach_node(holder.node)
	history.record("添加 %s" % str(def.get("name", "器材")), redo, undo)
	_sync_scene_edit(true)
	if toast:
		EventBus.toast("已添加 %s" % str(def.get("name", "器材")))


# --------------------------------------------------------------------------
# 画布交互回调
# --------------------------------------------------------------------------
func _on_selection_changed(node) -> void:
	_selected = node as ApparatusNode
	if _right_tab == "props":
		_refresh_panel()


func _on_drag_finished(node, from_pos: Vector2, to_pos: Vector2) -> void:
	if node == null or from_pos == to_pos:
		return
	var n := node as ApparatusNode
	# 自由沙盘（A4）：道具（点火器 / 灯帽 / 滴管 / 玻璃棒）拖到目标上松手即直接操控，道具自动回位
	var tool_kind := str(n.def.get("tool_kind", ""))
	if tool_kind != "":
		_use_tool_at(n, tool_kind, to_pos, from_pos)
		if not _running and _supports_content_preview():
			_preview_overlay()
		return
	var final_pos := to_pos
	var snapped_lamp: ApparatusNode = null
	# 自由沙盘（A3）：可加热容器拖到点燃的酒精灯附近松手 → 吸附到外焰上方
	if SandboxRules.is_heatable(n):
		var lamp := SandboxRules.nearest_lit_lamp(canvas.get_nodes(), n, to_pos)
		if lamp != null:
			final_pos = SandboxRules.snap_heat_pos(lamp, n)
			snapped_lamp = lamp
	if final_pos != to_pos:
		canvas.move_node_to(n, final_pos)
	if final_pos != from_pos:
		history.record("移动 %s" % n.title,
			func() -> void: canvas.move_node_to(n, final_pos),
			func() -> void: canvas.move_node_to(n, from_pos))
	if snapped_lamp != null:
		EventBus.toast("%s 已放到 %s 外焰上加热" % [n.title, snapped_lamp.title])
	if not _running and _supports_content_preview():
		_preview_overlay()


# --------------------------------------------------------------------------
# 自由沙盘（v0.22.0）：靠近倾倒操作条与加热位置关联
# --------------------------------------------------------------------------
func _tick_sandbox(delta: float) -> void:
	if canvas == null or module == null:
		return
	_sandbox_tick += delta
	if _sandbox_tick < 0.08:
		return
	_sandbox_tick = 0.0
	var pair: Dictionary = {}
	if not canvas.is_dragging() and not _demo_active:
		pair = SandboxRules.nearest_pour_pair(canvas.get_nodes(), canvas.get_selected())
	var a = pair.get("source")
	var b = pair.get("target")
	if a != _sandbox_pair.get("source") or b != _sandbox_pair.get("target"):
		_sandbox_pair = pair
		canvas.set_pour_hint(pair)
	_update_sandbox_bar()


func _update_sandbox_bar() -> void:
	if _sandbox_bar == null or _sandbox_btn == null:
		return
	var src = _sandbox_pair.get("source")
	var tgt = _sandbox_pair.get("target")
	if src == null or tgt == null or not is_instance_valid(src) or not is_instance_valid(tgt) or canvas.is_dragging():
		_sandbox_bar.visible = false
		return
	var s := src as ApparatusNode
	var t := tgt as ApparatusNode
	var label := "把%s倒入%s" % [str(s.def.get("short_name", s.title)), str(t.def.get("short_name", t.title))]
	if _sandbox_btn.text != label:
		_sandbox_btn.text = label
		_sandbox_bar.reset_size()
	var mid_w: Vector2 = (SandboxRules.mouth_world(s) + SandboxRules.mouth_world(t)) * 0.5
	var p := canvas.position + canvas.world_to_screen(mid_w) + Vector2(0.0, -(_sandbox_bar.size.y + 20.0))
	var host := _sandbox_bar.get_parent() as Control
	var sz := _sandbox_bar.size
	if host != null:
		p.x = clampf(p.x - sz.x * 0.5, 8.0, maxf(8.0, host.size.x - sz.x - 8.0))
		p.y = clampf(p.y, 68.0, maxf(68.0, host.size.y - sz.y - 8.0))
	else:
		p.x -= sz.x * 0.5
	_sandbox_bar.position = p
	_sandbox_bar.visible = true


func _apply_pour_state(t: ApparatusNode, s: ApparatusNode, t_state: String, s_state: String,
		recv: Variant = null, r_state: String = "") -> void:
	if t != null and is_instance_valid(t):
		t.set_prop("content", t_state)
	if s != null and is_instance_valid(s):
		s.set_prop("content", s_state)
	if recv != null and recv is ApparatusNode and is_instance_valid(recv):
		(recv as ApparatusNode).set_prop("content", r_state)
	_sync_scene_edit(false)


func _on_pour_pressed() -> void:
	if module == null or canvas == null:
		return
	var src = _sandbox_pair.get("source")
	var tgt = _sandbox_pair.get("target")
	if src == null or tgt == null or not is_instance_valid(src) or not is_instance_valid(tgt):
		return
	var s := src as ApparatusNode
	var t := tgt as ApparatusNode
	var s_old := str(s.get_prop("content", ""))
	var t_old := str(t.get_prop("content", ""))
	if s_old.strip_edges() == "":
		return
	var res: Dictionary = module.mix_states_content(t_old, s_old)
	if not bool(res.get("changed", false)):
		EventBus.toast(str(res.get("note", "没有观察到变化")))
		return
	var new_state := str(res.get("state", t_old))
	# 自由沙盘（A5）：试剂瓶（reusable_source）倾倒后瓶内药品不减少，只改变目标容器
	var s_after := s_old if bool(s.def.get("reusable_source", false)) else ""
	# v0.27.0（C1 批次 2）：倒入漏斗且下方有承接容器 → 立即过滤，滤液进入承接容器（同一条撤销记录恢复三者）
	var filter_note := ""
	var recv_node: ApparatusNode = null
	var recv_old := ""
	var recv_new := ""
	if bool(t.def.get("filter", false)) and module.has_method("filter_after_pour"):
		var drain: Dictionary = module.call("filter_after_pour", canvas.get_nodes(), t, new_state, s)
		var rc = drain.get("receiver")
		if rc != null and rc is ApparatusNode and is_instance_valid(rc):
			recv_node = rc as ApparatusNode
			recv_old = str(drain.get("receiver_old", ""))
			recv_new = str(drain.get("receiver_state", recv_old))
			new_state = str(drain.get("funnel_state", new_state))
			filter_note = str(drain.get("note", ""))
	var redo := func() -> void:
		_apply_pour_state(t, s, new_state, s_after, recv_node, recv_new)
		canvas.play_pour(s, t)
	var undo := func() -> void:
		_apply_pour_state(t, s, t_old, s_old, recv_node, recv_old)
	var s_title := str(s.def.get("short_name", s.title))
	var t_title := str(t.def.get("short_name", t.title))
	var hist_name := "倾倒 %s → %s" % [s_title, t_title]
	if recv_node != null:
		hist_name = "过滤 %s → %s" % [s_title, t_title]
	history.record(hist_name, redo, undo)
	redo.call()
	var note := filter_note if filter_note != "" else str(res.get("note", ""))
	EventBus.toast("把%s倒入%s：%s" % [s_title, t_title, note if note != "" else "已转移"])
	_sandbox_pair = {}
	canvas.set_pour_hint({})
	_update_sandbox_bar()


## 自由沙盘（A4）：在释放位置寻找目标物品并调用模块 use_tool；变更以一条撤销记录应用。
func _use_tool_at(tool: ApparatusNode, tool_kind: String, drop_pos: Vector2, home_pos: Vector2) -> void:
	canvas.move_node_to(tool, home_pos)
	if module == null or tool == null or not is_instance_valid(tool):
		return
	var target := SandboxRules.tool_target_at(canvas.get_nodes(), tool, drop_pos)
	if target == null:
		EventBus.toast("%s 要对准实验台上的物品使用" % tool.title)
		return
	var res: Dictionary = module.use_tool(tool_kind, target, tool, {"canvas": canvas, "solver": solver})
	if not bool(res.get("ok", false)):
		var fail_msg := str(res.get("message", ""))
		if fail_msg != "":
			EventBus.toast(fail_msg)
		return
	var changes: Array = res.get("changes", [])
	if changes.is_empty():
		var plain_msg := str(res.get("message", ""))
		if plain_msg != "":
			EventBus.toast(plain_msg)
		if _selected == tool and _right_tab == "props":
			_refresh_panel.call_deferred()
		return
	var entries: Array = []
	for ch in changes:
		var which := str(ch.get("node", "target"))
		var cn: ApparatusNode = target if which == "target" else tool
		if cn == null or not is_instance_valid(cn):
			continue
		var key := str(ch.get("key", ""))
		entries.append({"node": cn, "key": key, "old": cn.get_prop(key), "new": ch.get("value")})
	if entries.is_empty():
		return
	var apply_vals := func(pick_new: bool) -> void:
		for e in entries:
			var en: ApparatusNode = e.get("node")
			if en != null and is_instance_valid(en):
				en.set_prop(str(e.get("key", "")), e.get("new") if pick_new else e.get("old"))
		_sync_scene_edit(false)
	var redo := func() -> void: apply_vals.call(true)
	var undo := func() -> void: apply_vals.call(false)
	history.record("%s · %s" % [tool.title, target.title], redo, undo)
	redo.call()
	var ok_msg := str(res.get("message", ""))
	if ok_msg != "":
		EventBus.toast(ok_msg)
	if _selected == tool and _right_tab == "props":
		_refresh_panel.call_deferred()


## 拖动过程中实时刷新叠加显示（光学光路 / 化学加热范围等）；运行中由 _process 每帧刷新。
func _on_node_moved(_node) -> void:
	if _running:
		return
	if solver != null and solver.live_props():
		_apply_overlay()
	elif _supports_content_preview():
		_preview_overlay()


func _delete_selected() -> void:
	if _selected == null or not is_instance_valid(_selected):
		return
	var node := _selected
	var redo := func() -> void:
		if node.get_parent() == canvas.world:
			canvas.detach_node(node)
	var undo := func() -> void:
		canvas.attach_node(node)
		canvas.raise_node(node)
		canvas.select_node(node)
	history.record("删除 %s" % node.title, redo, undo)
	_sync_scene_edit(true)
	EventBus.toast("已删除 %s" % node.title)


func _duplicate_selected() -> void:
	if _selected == null or not is_instance_valid(_selected):
		return
	var src := _selected
	var def_id := src.def_id
	var props_copy: Dictionary = src.props.duplicate()
	var pos: Vector2 = canvas.snap(src.position + Vector2(32, 32))
	var holder := Holder.new()
	var redo := func() -> void:
		if not holder.created:
			holder.node = canvas.make_node(def_id, pos, props_copy)
			holder.created = true
		if holder.node != null:
			canvas.attach_node(holder.node)
			canvas.raise_node(holder.node)
			canvas.select_node(holder.node)
	var undo := func() -> void:
		if holder.node != null and holder.node.get_parent() == canvas.world:
			canvas.detach_node(holder.node)
	history.record("复制 %s" % src.title, redo, undo)
	_sync_scene_edit(true)
	EventBus.toast("已复制 %s" % src.title)


# --------------------------------------------------------------------------
# 右侧面板
# --------------------------------------------------------------------------
func _refresh_tabs() -> void:
	for key in _tab_buttons.keys():
		var btn: Button = _tab_buttons[key]
		btn.set_pressed_no_signal(str(key) == _right_tab)
	_refresh_panel()


func _refresh_panel() -> void:
	if _panel_body == null:
		return
	UiKit.clear_children(_panel_body)
	match _right_tab:
		"props":
			_build_props_panel()
		"steps":
			_build_steps_panel()
		"records":
			_build_records_panel()


func _build_props_panel() -> void:
	if _selected == null or not is_instance_valid(_selected):
		_build_overview_panel()
		return
	var node := _selected

	var header := UiKit.hbox(12)
	_panel_body.add_child(header)
	var art := TextureRect.new()
	art.texture = UiKit.tex(node.icon_path)
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	art.custom_minimum_size = Vector2(52, 52)
	header.add_child(art)
	var names := UiKit.vbox(2)
	names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(names)
	names.add_child(UiKit.label(node.title, "H3"))
	names.add_child(UiKit.label(node.category, "Caption"))

	var desc := UiKit.label(str(node.def.get("desc", "")), "Muted")
	UiKit.text_wrap(desc)
	_panel_body.add_child(desc)

	_panel_body.add_child(UiKit.divider())

	var defs: Array = node.prop_defs()
	var sec := UiKit.hbox(6)
	_panel_body.add_child(sec)
	sec.add_child(UiKit.icon("sliders", ZPPalette.AMBER_DARK, 16))
	sec.add_child(UiKit.label("参数", "Strong"))

	if defs.is_empty():
		_panel_body.add_child(UiKit.label("该器材没有可调节参数", "Caption"))
	else:
		for p in defs:
			_panel_body.add_child(_build_prop_row(node, p))

	_panel_body.add_child(UiKit.divider())

	if _node_wire_count(node) > 0:
		var cut := UiKit.btn("断开该器材全部导线 (%d)" % _node_wire_count(node), "trash", "Soft")
		cut.tooltip_text = "一次性拆掉与选中器材相连的所有导线（可撤销）"
		cut.pressed.connect(func() -> void: _disconnect_node_wires(node))
		_panel_body.add_child(cut)

	var actions := UiKit.hbox(8)
	_panel_body.add_child(actions)
	var dup := UiKit.btn("复制", "copy", "Soft")
	dup.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dup.tooltip_text = "复制选中的器材"
	dup.pressed.connect(_duplicate_selected)
	actions.add_child(dup)
	var del := UiKit.btn("删除", "trash", "Danger")
	del.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	del.tooltip_text = "删除选中的器材 (Delete)"
	del.pressed.connect(_delete_selected)
	actions.add_child(del)


func _build_prop_row(node: ApparatusNode, p: Dictionary) -> Control:
	var key := str(p.get("key", ""))
	var label_text := str(p.get("label", key))
	var unit := str(p.get("unit", ""))
	var ptype := str(p.get("type", "float"))
	var row := UiKit.vbox(4)

	if ptype == "content":
		var state := str(node.get_prop(key, ""))
		var info: Dictionary = module.describe_content(state) if module != null else {"name": state, "note": ""}
		var is_tool_prop := str(node.def.get("tool_kind", "")) != ""
		var is_bottle := node.def.has("bottle_of")
		var chead := UiKit.hbox(8)
		row.add_child(chead)
		chead.add_child(UiKit.label(label_text, "Strong"))
		chead.add_child(UiKit.spacer())
		var name_l := UiKit.label(str(info.get("name", "空容器")), "Strong")
		name_l.add_theme_color_override("font_color", ZPPalette.AMBER_DARK)
		name_l.add_theme_font_size_override("font_size", 12)
		chead.add_child(name_l)
		var cnote_text := str(info.get("note", ""))
		if is_bottle:
			cnote_text = "拖到烧杯或试管上松手即可倾倒（瓶内药品不减少）；也可选中容器后点击该药品加入。"
		elif state == "":
			if is_tool_prop:
				# v0.32.0：道具提示语由器材定义中该属性的 hint 给出（缺省沿用滴管提示）
				cnote_text = str(p.get("hint", "拖到盛有液体的容器上松手即可吸取。"))
			else:
				cnote_text = "切换到左侧「药品」页签，点击药品即可加入该容器。"
		var cnote := UiKit.label(cnote_text, "Caption")
		UiKit.text_wrap(cnote)
		row.add_child(cnote)
		if state != "" and not is_bottle:
			var holder_state := state
			var clear_btn := UiKit.btn("清空" if is_tool_prop else "清空容器", "trash", "Soft")
			clear_btn.add_theme_font_size_override("font_size", 12)
			clear_btn.pressed.connect(func() -> void:
				history.record("清空容器",
					func() -> void: _apply_prop(node, key, ""),
					func() -> void: _apply_prop(node, key, holder_state))
			)
			row.add_child(clear_btn)
		return row

	if ptype == "bool":
		var head := UiKit.hbox(8)
		row.add_child(head)
		head.add_child(UiKit.label(label_text, "Strong"))
		head.add_child(UiKit.spacer())
		var current := bool(node.get_prop(key, false))
		var toggle := UiKit.btn(_bool_text(key, current), "", "Chip")
		toggle.toggle_mode = true
		toggle.button_pressed = current
		toggle.custom_minimum_size.x = 84
		toggle.toggled.connect(func(on: bool) -> void:
			toggle.text = _bool_text(key, on)
			var nv := on
			var ov := not on
			history.record("调节%s" % label_text,
				func() -> void: _apply_prop(node, key, nv),
				func() -> void: _apply_prop(node, key, ov))
		)
		head.add_child(toggle)
		return row

	var value := float(node.get_prop(key, 0.0))
	var step := float(p.get("step", 0.1))
	var head := UiKit.hbox(8)
	row.add_child(head)
	head.add_child(UiKit.label(label_text, "Strong"))
	head.add_child(UiKit.spacer())
	var val_label := UiKit.label(_format_value(value, step, unit), "Strong")
	val_label.add_theme_color_override("font_color", ZPPalette.AMBER_DARK)
	head.add_child(val_label)

	var slider := HSlider.new()
	slider.min_value = float(p.get("min", 0.0))
	slider.max_value = float(p.get("max", 100.0))
	slider.step = step
	slider.value = value
	slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	slider.custom_minimum_size.y = 22
	slider.value_changed.connect(func(v: float) -> void:
		node.set_prop(key, v)
		val_label.text = _format_value(v, step, unit)
	)
	slider.drag_ended.connect(func(_changed: bool) -> void:
		var nv: float = slider.value
		if is_equal_approx(nv, value):
			return
		var ov := value
		history.record("调节%s" % label_text,
			func() -> void: _apply_prop(node, key, nv),
			func() -> void: _apply_prop(node, key, ov))
	)
	row.add_child(slider)
	return row


func _node_wire_count(node: ApparatusNode) -> int:
	if canvas == null or node == null:
		return 0
	var c := 0
	for w in canvas.get_live_wires():
		if w.get("from_node") == node or w.get("to_node") == node:
			c += 1
	return c


## v0.24.0：一次性断开选中器材的全部导线（一条撤销记录）。
func _disconnect_node_wires(node: ApparatusNode) -> void:
	if canvas == null or node == null:
		return
	var removed: Array = []
	for w in canvas.get_live_wires():
		if w.get("from_node") == node or w.get("to_node") == node:
			removed.append(w)
	if removed.is_empty():
		EventBus.toast("该器材没有连接导线")
		return
	var redo := func() -> void:
		for w in removed:
			canvas.remove_wire(w)
	var undo := func() -> void:
		for w in removed:
			canvas.insert_wire(w)
	history.record("断开 %s 的导线" % node.title, redo, undo)
	_sync_scene_edit(false)
	_refresh_wire_count()
	EventBus.toast("已断开 %s 的 %d 根导线" % [node.title, removed.size()])


func _bool_text(key: String, on: bool) -> String:
	if key == "closed":
		return "已闭合" if on else "未闭合"
	if key == "throw2":
		return "掷向 2" if on else "掷向 1"
	if key == "blown":
		return "已熔断" if on else "正常"
	if key == "inverted":
		return "倒放" if on else "正放"
	if key == "dipped":
		return "已蘸取" if on else "未蘸取"
	if key == "used":
		return "已取用" if on else "未取用"
	return "开启" if on else "关闭"


func _format_value(v: float, step: float, unit: String) -> String:
	var text := ""
	if step >= 1.0:
		text = "%.0f" % v
	elif step >= 0.1:
		text = "%.1f" % v
	else:
		text = "%.2f" % v
	if unit != "":
		text += " " + unit
	return text


func _apply_prop(node: ApparatusNode, key: String, value: Variant) -> void:
	if node != null and is_instance_valid(node):
		node.set_prop(key, value)
	if _running:
		_sync_scene_edit(false)
	elif solver != null and solver.live_props():
		_apply_overlay()
	elif solver != null:
		# 暂停时改参数：电路原地重算并保持读数；其它非 live_props 求解器重置缓存参数但不自动启动
		if solver.has_method("set_wires"):
			solver.call("set_wires", canvas.get_live_wires())
		solver.refresh_live()
		_apply_overlay()
	elif _supports_content_preview():
		_preview_overlay()
	if _selected == node and _right_tab == "props":
		_refresh_panel.call_deferred()


func _supports_content_preview() -> bool:
	return module != null and module.supports_preview()


## 不为运行、只创建求解器并渲染一次现象叠加（化学容器内容 / 火焰等在未运行时就可见）。
func _preview_overlay() -> void:
	if canvas == null or canvas.get_nodes().is_empty():
		return
	if solver == null or solver.nodes.size() != canvas.get_nodes().size():
		_create_solver()
	if solver != null:
		if solver.has_method("set_wires"):
			solver.call("set_wires", canvas.get_live_wires())
		_apply_overlay()


func _build_overview_panel() -> void:
	var title := UiKit.label(str(experiment.get("title", "实验概述")), "H3")
	title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_panel_body.add_child(title)
	_panel_body.add_child(UiKit.label(str(experiment.get("chapter", "")), "Caption"))

	var summary := UiKit.label(str(experiment.get("summary", "")), "Muted")
	UiKit.text_wrap(summary)
	_panel_body.add_child(summary)

	_panel_body.add_child(UiKit.spacer(false, true))

	if module != null:
		var mrow := UiKit.hbox(6)
		_panel_body.add_child(mrow)
		var dot := ColorRect.new()
		dot.color = module.accent
		dot.custom_minimum_size = Vector2(8, 8)
		dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mrow.add_child(dot)
		mrow.add_child(UiKit.label("所属板块：%s" % module.name, "Caption"))

	var info := PanelContainer.new()
	info.theme_type_variation = "InfoBox"
	_panel_body.add_child(info)
	var icol := UiKit.vbox(6)
	info.add_child(icol)
	var ihead := UiKit.hbox(6)
	icol.add_child(ihead)
	ihead.add_child(UiKit.icon("lightbulb", ZPPalette.AMBER_DARK, 16))
	ihead.add_child(UiKit.label("操作提示", "Strong"))
	for tip in [
		"点击或拖拽左侧器材到画布中",
		"单击画布中的器材，可在此调节参数",
		"电学实验：切换到「连线」工具，依次点击两个接线柱即可连线，右键点击导线可删除",
		"化学实验：选中烧杯或试管后，切到左侧「药品」页签点击药品加入容器",
		"热学实验：点燃酒精灯，或把电加热器放在容器附近即可加热；调节功率 / 质量可改变升温快慢",
		"实时运算中可拖动器材或调节参数，光路 / 现象与数据同步跟随",
		"Ctrl+Z 撤销，Ctrl+Y 重做，Delete 删除",
	]:
		var l := UiKit.label("· " + tip, "Caption")
		UiKit.text_wrap(l)
		icol.add_child(l)


func _build_steps_panel() -> void:
	_eval_steps()
	var steps: Array = experiment.get("steps", [])
	var head := UiKit.hbox(6)
	_panel_body.add_child(head)
	head.add_child(UiKit.icon("steps", ZPPalette.AMBER_DARK, 16))
	head.add_child(UiKit.label("实验步骤", "Strong"))

	if steps.is_empty():
		_panel_body.add_child(UiKit.label("该实验暂无步骤引导", "Caption"))
		return

	var total_done := 0
	var auto_done := 0
	for i in steps.size():
		var a: Dictionary = _auto_steps[i] if i < _auto_steps.size() else {}
		var is_auto := bool(a.get("done", false))
		var is_manual: bool = bool(_steps_done[i]) if i < _steps_done.size() else false
		if is_auto:
			auto_done += 1
		if is_auto or is_manual:
			total_done += 1
	head.add_child(UiKit.spacer())
	head.add_child(UiKit.badge("%d / %d" % [total_done, steps.size()], ZPPalette.AMBER_SOFT, ZPPalette.AMBER_DARK))

	var pb := ProgressBar.new()
	pb.show_percentage = false
	pb.min_value = 0.0
	pb.max_value = float(steps.size())
	pb.value = float(total_done)
	pb.custom_minimum_size.y = 8
	pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_panel_body.add_child(pb)

	# 评分行（v0.8.0）：完成度即百分制得分，与导出报告同一套等级文案
	var pct := int(round(100.0 * float(total_done) / float(steps.size())))
	var grade := ZPReport.grade_for(pct)
	var score_row := UiKit.hbox(6)
	_panel_body.add_child(score_row)
	score_row.add_child(UiKit.icon("star", ZPPalette.AMBER_DARK, 14))
	var score_lbl := UiKit.label("完成度 %d%%" % pct, "Caption")
	score_row.add_child(score_lbl)
	score_row.add_child(UiKit.spacer())
	score_row.add_child(UiKit.badge("%d 分 · %s" % [pct, grade], ZPPalette.AMBER_SOFT, ZPPalette.AMBER_DARK))

	var note := UiKit.label(
		"系统按当前装置、参数与数据自动判定达成情况（已自动判定 %d 项），其余可点击手动勾选。" % auto_done,
		"Caption")
	UiKit.text_wrap(note)
	_panel_body.add_child(note)

	for i in steps.size():
		var a: Dictionary = _auto_steps[i] if i < _auto_steps.size() else {}
		var is_auto := bool(a.get("done", false))
		var manual: bool = bool(_steps_done[i]) if i < _steps_done.size() else false
		var done := is_auto or manual
		var hint := "" if is_auto else str(a.get("hint", ""))
		var row := PanelContainer.new()
		var sb := ZpTheme.box(ZPPalette.AMBER_SOFT_2 if done else ZPPalette.PANEL_SOFT, 10, 10, 8)
		ZpTheme._border(sb, ZPPalette.AMBER_SOFT if done else ZPPalette.BORDER)
		row.add_theme_stylebox_override("panel", sb)
		row.mouse_filter = Control.MOUSE_FILTER_STOP
		if not is_auto:
			row.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		_panel_body.add_child(row)
		var h := UiKit.hbox(8)
		row.add_child(h)
		var badge := UiKit.badge("✓" if done else str(i + 1), ZPPalette.AMBER if done else ZPPalette.PANEL, ZPPalette.TEXT if not done else Color.WHITE)
		if not done:
			badge.add_theme_stylebox_override("panel", _badge_outline())
		badge.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		h.add_child(badge)
		var col := UiKit.vbox(3)
		col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(col)
		var text := UiKit.label(str(steps[i]), "Caption")
		text.add_theme_color_override("font_color", ZPPalette.TEXT_2 if done else ZPPalette.TEXT)
		text.add_theme_font_size_override("font_size", 13)
		UiKit.text_wrap(text)
		col.add_child(text)
		if is_auto:
			var atag := UiKit.label("自动判定 · 已达成", "Caption")
			atag.add_theme_color_override("font_color", ZPPalette.AMBER_DARK)
			atag.add_theme_font_size_override("font_size", 11)
			col.add_child(atag)
		elif hint != "":
			var hl := UiKit.label("提示：" + hint, "Caption")
			hl.add_theme_color_override("font_color", ZPPalette.TEXT_2)
			hl.add_theme_font_size_override("font_size", 11)
			UiKit.text_wrap(hl)
			col.add_child(hl)
		elif manual:
			var mtag := UiKit.label("已手动勾选", "Caption")
			mtag.add_theme_color_override("font_color", ZPPalette.TEXT_3)
			mtag.add_theme_font_size_override("font_size", 11)
			col.add_child(mtag)
		var idx := i
		var auto_locked := is_auto
		row.gui_input.connect(func(event: InputEvent) -> void:
			if auto_locked:
				return
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				if idx < _steps_done.size():
					_steps_done[idx] = not bool(_steps_done[idx])
					_eval_steps()
					_refresh_panel()
		)

	_panel_body.add_child(UiKit.divider())
	var has_demo: bool = module != null and not module.demo_plan(experiment).is_empty()
	var demo_btn := UiKit.btn("停止演示" if _demo_active else "一键演示本实验", "sparkles", "Soft")
	demo_btn.disabled = not has_demo
	demo_btn.tooltip_text = "按预设脚本自动操作本实验并同步演示现象" if has_demo else "该实验暂无演示脚本"
	demo_btn.pressed.connect(_toggle_demo)
	_panel_body.add_child(demo_btn)
	var report_btn := UiKit.btn("导出实验报告", "book", "Soft")
	report_btn.tooltip_text = "把步骤完成情况、装置参数、数据记录与图像导出为 HTML + Markdown 报告"
	report_btn.pressed.connect(_export_report)
	_panel_body.add_child(report_btn)


# --------------------------------------------------------------------------
# 教学能力（P5）：步骤自动判定 / 实验报告 / 一键演示
# --------------------------------------------------------------------------
func _step_context() -> Dictionary:
	var s := solver
	var started := s != null and s.has_started()
	var readings: Array = s.readings() if s != null else []
	var series: Dictionary = s.series() if s != null else {}
	return {
		"nodes": canvas.get_nodes(),
		"running": _running,
		"started": started,
		"readings": readings,
		"series": series,
		"wires": canvas.wire_count(),
		"left_mode": _left_mode,
		"solver": s,
	}


## 重新计算步骤自动判定结果；返回判定签名是否变化（供步骤页按需刷新）。
func _eval_steps() -> bool:
	_auto_steps.clear()
	if module == null or canvas == null:
		return false
	var steps: Array = experiment.get("steps", [])
	var raw: Array = module.step_checks(experiment, _step_context())
	var sig := PackedStringArray()
	var done_count := 0
	for i in steps.size():
		var item: Dictionary = {}
		if i < raw.size() and raw[i] is Dictionary:
			item = raw[i]
		var done := bool(item.get("done", false))
		var hint := "" if done else str(item.get("hint", ""))
		_auto_steps.append({"done": done, "hint": hint})
		sig.append("%s|%s" % ["1" if done else "0", hint])
		var manual: bool = bool(_steps_done[i]) if i < _steps_done.size() else false
		if done or manual:
			done_count += 1
	# 学习进度记忆（v0.11.0）：步骤完成情况写入 AppState 进度存档（无变化时不落盘）
	if module != null and not steps.is_empty():
		AppState.record_progress(module.id, str(experiment.get("id", "")), done_count, steps.size())
	var new_sig := "\n".join(sig)
	if new_sig == _steps_sig:
		return false
	_steps_sig = new_sig
	return true


func _collect_report_data() -> Dictionary:
	_eval_steps()
	var steps: Array = experiment.get("steps", [])
	var step_rows: Array = []
	for i in steps.size():
		var a: Dictionary = _auto_steps[i] if i < _auto_steps.size() else {}
		var is_auto := bool(a.get("done", false))
		var manual: bool = bool(_steps_done[i]) if i < _steps_done.size() else false
		step_rows.append({
			"index": i + 1,
			"text": str(steps[i]),
			"done": is_auto or manual,
			"auto": is_auto,
			"hint": "" if is_auto else str(a.get("hint", "")),
		})
	var apparatus: Array = []
	for n in canvas.get_nodes():
		var props: Array = []
		for p in n.prop_defs():
			var key := str(p.get("key", ""))
			var ptype := str(p.get("type", "float"))
			var label_text := str(p.get("label", key))
			var unit := str(p.get("unit", ""))
			var val_text := ""
			if ptype == "content":
				var state := str(n.get_prop(key, ""))
				if state == "":
					val_text = "空"
				elif module != null:
					val_text = str(module.describe_content(state).get("name", state))
				else:
					val_text = state
				unit = ""
			elif ptype == "bool":
				val_text = _bool_text(key, bool(n.get_prop(key, false)))
				unit = ""
			else:
				val_text = _format_value(float(n.get_prop(key, 0.0)), float(p.get("step", 0.1)), "")
			props.append({"label": label_text, "value": val_text, "unit": unit})
		apparatus.append({
			"name": n.title,
			"category": n.category,
			"pos": "(%d, %d)" % [int(round(n.position.x)), int(round(n.position.y))],
			"props": props,
		})
	var readings: Array = solver.readings() if solver != null else []
	var series: Dictionary = solver.series() if solver != null else {}
	return {
		"title": str(experiment.get("title", "实验")),
		"module": module.name if module != null else "",
		"chapter": str(experiment.get("chapter", "")),
		"summary": str(experiment.get("summary", "")),
		"generated_at": Time.get_datetime_string_from_system(false, true),
		"experiment_date": str(AppState.get_setting("experiment_date", "")),
		"student": {
			"school": str(AppState.get_setting("school", "")),
			"class": str(AppState.get_setting("student_class", "")),
			"name": str(AppState.get_setting("student_name", "")),
		},
		"steps": step_rows,
		"apparatus": apparatus,
		"readings": readings,
		"series": series,
		"notes": [
			"步骤标注「自动判定」表示由当前装置、参数或数据判定达成；其余为手动勾选。",
			"评分按步骤完成度折算（满分 100 分）：100 优秀 / ≥80 良好 / ≥60 合格 / 其余待完成。",
			"数据记录与图像来自 ZPLab 模拟内核，以导出时实验台状态为准。",
		],
	}


func _export_report() -> void:
	if module == null:
		return
	var data := _collect_report_data()
	var title := str(experiment.get("title", "实验"))
	var stamp := Time.get_datetime_string_from_system(false, true).replace(":", "-").replace(" ", "_")
	var base := "%s_报告_%s" % [_safe_file_name(title), stamp]
	var res: Dictionary = ZPReport.export_report(data, EXPORT_DIR, base)
	if not bool(res.get("ok", false)):
		EventBus.toast("导出失败：%s" % str(res.get("error", "未知错误")))
		return
	last_report_path = str(res.get("html", ""))
	last_report_md_path = str(res.get("md", ""))
	EventBus.toast("已导出实验报告（HTML + Markdown）：%s" % ProjectSettings.globalize_path(last_report_path))


func _toggle_demo() -> void:
	if _demo_active:
		_stop_demo()
		EventBus.toast("已停止演示")
		_refresh_demo_button()
		_eval_steps()
		_refresh_panel()
		return
	var plan: Array = module.demo_plan(experiment) if module != null else []
	if plan.is_empty():
		EventBus.toast("该实验暂无演示脚本")
		return
	if Modal.is_open():
		Modal.close()
	_reset_to_initial()
	# 演示模式由脚本里的 run / pause 动作接管求解器，初始先停在初始画面
	_pause_realtime()
	solver = null
	_clear_overlay()
	_records_pending = false
	_steps_sig = ""
	_demo_order = []
	_demo_plan = plan.duplicate()
	_demo_index = 0
	_demo_active = true
	_demo_timer = 0.3
	_step_tick = 0.0
	_refresh_demo_button()
	EventBus.toast("开始演示：%s" % str(experiment.get("title", "实验")))
	_eval_steps()
	_refresh_panel()


func _stop_demo() -> void:
	_demo_active = false
	_demo_plan = []
	_demo_index = 0
	_demo_timer = 0.0
	_demo_order = []
	_refresh_demo_button()


func _refresh_demo_button() -> void:
	if _btn_demo == null:
		return
	_btn_demo.tooltip_text = "停止演示" if _demo_active else "一键示例演示"
	_btn_demo.modulate = Color(1.35, 1.2, 0.7) if _demo_active else Color.WHITE


func _demo_node(def_id: String, index: int) -> ApparatusNode:
	var k := 0
	var src: Array = _demo_order
	if src.is_empty() and canvas != null:
		src = canvas.get_nodes()
	for n in src:
		if n is ApparatusNode and is_instance_valid(n) and (n as ApparatusNode).def_id == def_id:
			if k == index:
				return n as ApparatusNode
			k += 1
	return null


func _run_next_demo_action() -> void:
	if not _demo_active:
		return
	if _demo_index >= _demo_plan.size():
		_demo_active = false
		_demo_plan = []
		_demo_index = 0
		_demo_order = []
		_refresh_demo_button()
		EventBus.toast("演示完成")
		_eval_steps()
		_refresh_panel()
		return
	if _demo_order.is_empty() and canvas != null:
		_demo_order = canvas.get_nodes().duplicate()
	var action: Dictionary = _demo_plan[_demo_index]
	_demo_index += 1
	var kind := str(action.get("action", ""))
	_demo_timer = 0.35
	match kind:
		"wait":
			_demo_timer = float(action.get("seconds", 0.6))
			return
		"toast":
			EventBus.toast(str(action.get("text", "")))
		"tab":
			_right_tab = str(action.get("tab", "props"))
			_refresh_tabs()
		"left_mode":
			_left_mode = str(action.get("mode", "apparatus"))
			_apparatus_query = ""
			if _apparatus_search != null:
				_apparatus_search.text = ""
			_refresh_left_mode()
			_refresh_apparatus_grid()
		"select":
			var sn := _demo_node(str(action.get("def", "")), int(action.get("index", 0)))
			if sn != null:
				canvas.select_node(sn)
				canvas.raise_node(sn)
				_selected = sn
				if _right_tab == "props":
					_refresh_panel()
		"set_prop":
			var pn := _demo_node(str(action.get("def", "")), int(action.get("index", 0)))
			if pn != null:
				_apply_prop(pn, str(action.get("key", "")), action.get("value"))
		"move":
			var mn := _demo_node(str(action.get("def", "")), int(action.get("index", 0)))
			if mn != null:
				canvas.move_node_to(mn, canvas.snap(action.get("pos", mn.position)))
				if solver != null and solver.live_props():
					_apply_overlay()
				elif solver == null and _supports_content_preview():
					_preview_overlay()
		"mix":
			var cn := _demo_node(str(action.get("def", "")), int(action.get("index", 0)))
			if cn != null and module != null and cn.props.has("content"):
				var cur := str(cn.get_prop("content", ""))
				var res: Dictionary = module.mix_content(cur, str(action.get("reagent", "")))
				var ns := str(res.get("state", cur))
				if ns != cur:
					_apply_prop(cn, "content", ns)
		"run":
			_ensure_running()
		"pause":
			_pause_realtime()
		"pour":
			# v0.27.0：一键演示通用倾倒动作（源 / 目标按 def + index 查找，自动判定倾倒关系）
			var ps := _demo_node(str(action.get("from", "")), int(action.get("from_index", 0)))
			var pt := _demo_node(str(action.get("to", "")), int(action.get("to_index", 0)))
			if ps != null and pt != null and SandboxRules.pour_score(ps, pt) >= 0.0:
				_sandbox_pair = {"source": ps, "target": pt}
				_on_pour_pressed()
		"use_tool":
			# v0.27.0：一键演示通用道具操作（把道具拖到目标物品上松手的效果，自动回位）
			# v0.29.0：演示脚本若台面尚无该道具，可 auto_add 从「道具」栏自动放到 add_pos 再使用
			var ut := _demo_node(str(action.get("tool", "")), int(action.get("tool_index", 0)))
			var utt := _demo_node(str(action.get("target", "")), int(action.get("target_index", 0)))
			if ut == null and bool(action.get("auto_add", false)):
				_add_apparatus(str(action.get("tool", "")), action.get("add_pos", Vector2(0, 180)), false)
				var sel = canvas.get_selected()
				if sel is ApparatusNode:
					ut = sel
			if ut != null and utt != null:
				_use_tool_at(ut, str(ut.def.get("tool_kind", "")), utt.position, ut.position)
		_:
			pass
	if _right_tab == "steps":
		_eval_steps()
		_refresh_panel()
	_refresh_status()


func _badge_outline() -> StyleBoxFlat:
	var sb := ZpTheme.box(Color.WHITE, 8, 8, 3)
	ZpTheme._border(sb, ZPPalette.BORDER_STRONG)
	return sb


const RECORDS_SHOWN := 30

func _build_records_panel() -> void:
	var head := UiKit.hbox(6)
	_panel_body.add_child(head)
	head.add_child(UiKit.icon("records", ZPPalette.AMBER_DARK, 16))
	head.add_child(UiKit.label("数据记录", "Strong"))
	var all_readings: Array = solver.readings() if solver != null else []
	if not all_readings.is_empty():
		head.add_child(UiKit.spacer())
		head.add_child(UiKit.badge("%d 条" % all_readings.size(), ZPPalette.AMBER_SOFT, ZPPalette.AMBER_DARK))

	var interval := solver.sample_interval if solver != null else 0.25
	var live_tip := ("实时运算自动记录中，每 %.2f s 一组数据；顶栏「暂停」可冻结。" % interval) if _running \
		else ("已暂停实时运算；点顶栏「继续」或单步按钮采集数据（间隔 %.2f s）。" % interval)
	var note := UiKit.label(
		live_tip if all_readings.is_empty()
		else "共 %d 条记录，表格显示最近 %d 条；可导出 CSV 完整数据。" % [all_readings.size(), mini(all_readings.size(), RECORDS_SHOWN)],
		"Caption")
	UiKit.text_wrap(note)
	_panel_body.add_child(note)

	if not all_readings.is_empty():
		if solver != null:
			var series: Dictionary = solver.series()
			var pts: Array = series.get("points", [])
			if pts.size() >= 2:
				var chart_script = load("res://ui/components/line_chart.gd")
				if chart_script != null:
					var chart: Control = chart_script.new()
					_panel_body.add_child(chart)
					chart.call("setup", str(series.get("title", "图像")), str(series.get("unit", "")), pts, series.get("color", ZPPalette.PHYSICS),
						str(series.get("x_label", "t")), str(series.get("x_unit", "s")), str(series.get("y_label", "v")),
						series.get("more", []), series.get("legend", []))

	var header := PanelContainer.new()
	header.add_theme_stylebox_override("panel", ZpTheme.box(ZPPalette.PANEL_SOFT, 8, 10, 6))
	_panel_body.add_child(header)
	var hrow := UiKit.hbox(4)
	header.add_child(hrow)
	hrow.add_child(_col_label("序号", 34))
	var item_l := _col_label("项目", 0)
	item_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hrow.add_child(item_l)
	var val_l := _col_label("数值", 58)
	val_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hrow.add_child(val_l)
	hrow.add_child(_col_label("单位", 38))

	if all_readings.is_empty():
		var empty := UiKit.vbox(6)
		_panel_body.add_child(empty)
		var icon_wrap := CenterContainer.new()
		icon_wrap.custom_minimum_size.y = 70
		empty.add_child(icon_wrap)
		icon_wrap.add_child(UiKit.icon("records", ZPPalette.TEXT_3, 34))
		var e1 := UiKit.label("暂无记录", "Strong")
		e1.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		e1.add_theme_color_override("font_color", ZPPalette.TEXT_2)
		empty.add_child(e1)
		var e2 := UiKit.label("实时运算会自动采集数据；也可点单步按钮推进", "Caption")
		e2.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		empty.add_child(e2)
	else:
		var start_idx := maxi(all_readings.size() - RECORDS_SHOWN, 0)
		for i in range(start_idx, all_readings.size()):
			var r: Dictionary = all_readings[i]
			var row := PanelContainer.new()
			var sb := ZpTheme.box(ZPPalette.PANEL, 6, 8, 3)
			ZpTheme._border(sb, ZPPalette.BORDER)
			row.add_theme_stylebox_override("panel", sb)
			_panel_body.add_child(row)
			var rr := UiKit.hbox(4)
			row.add_child(rr)
			var idx_l := _col_label(str(i + 1), 34)
			idx_l.add_theme_color_override("font_color", ZPPalette.TEXT_3)
			rr.add_child(idx_l)
			var it_l := _col_label(str(r.get("item", "")), 0)
			it_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			it_l.add_theme_color_override("font_color", ZPPalette.TEXT)
			it_l.add_theme_color_override("font_size", 12)
			rr.add_child(it_l)
			var v_l := _col_label("%.2f" % float(r.get("value", 0.0)), 58)
			v_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			v_l.add_theme_color_override("font_color", ZPPalette.AMBER_DARK)
			v_l.add_theme_font_override("font", ZpTheme.cached_font(600))
			rr.add_child(v_l)
			rr.add_child(_col_label(str(r.get("unit", "")), 38))

	var export_row := UiKit.hbox(8)
	_panel_body.add_child(export_row)
	var export_btn := UiKit.btn("导出 CSV", "download", "Soft")
	export_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	export_btn.disabled = all_readings.is_empty()
	export_btn.tooltip_text = "实时运算采集到数据后可导出" if all_readings.is_empty() else "将全部记录导出为 CSV 文件"
	export_btn.pressed.connect(_export_csv)
	export_row.add_child(export_btn)
	var report_btn := UiKit.btn("导出报告", "book", "Soft")
	report_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	report_btn.tooltip_text = "导出 HTML + Markdown 实验报告（步骤、装置、数据与图像）"
	report_btn.pressed.connect(_export_report)
	export_row.add_child(report_btn)


func _export_csv() -> void:
	if solver == null:
		return
	var rows: Array = solver.readings()
	if rows.is_empty():
		EventBus.toast("暂无可导出的记录")
		return
	DirAccess.make_dir_recursive_absolute(EXPORT_DIR)
	var title := str(experiment.get("title", "实验"))
	var stamp := Time.get_datetime_string_from_system(false, true).replace(":", "-").replace(" ", "_")
	var path := "%s/%s_%s.csv" % [EXPORT_DIR, _safe_file_name(title), stamp]
	var lines := PackedStringArray(["序号,时间(s),项目,数值,单位"])
	for i in rows.size():
		var r: Dictionary = rows[i]
		lines.append("%d,%.2f,%s,%.3f,%s" % [i + 1, float(r.get("t", 0.0)), str(r.get("item", "")), float(r.get("value", 0.0)), str(r.get("unit", ""))])
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		EventBus.toast("导出失败：无法写入文件")
		return
	f.store_string("\ufeff" + "\n".join(lines) + "\n")
	f.close()
	var abs_path := ProjectSettings.globalize_path(path)
	EventBus.toast("已导出 CSV：%s" % abs_path)


func _col_label(text: String, width: int) -> Label:
	var l := UiKit.label(text, "Caption")
	if width > 0:
		l.custom_minimum_size.x = width
	return l


# --------------------------------------------------------------------------
# 撤销 / 重做 / 运行 / 全屏 / 设置
# --------------------------------------------------------------------------
func _do_undo() -> void:
	if Modal.is_open():
		return
	_stop_demo()
	var label := history.undo()
	if label != "":
		EventBus.toast("撤销：%s" % label)
		_after_history()


func _do_redo() -> void:
	if Modal.is_open():
		return
	_stop_demo()
	var label := history.redo()
	if label != "":
		EventBus.toast("重做：%s" % label)
		_after_history()


func _after_history() -> void:
	_sync_scene_edit(true)
	_selected = canvas.get_selected()
	_refresh_panel()
	_refresh_status()
	_update_history_buttons()


# --------------------------------------------------------------------------
# 模拟内核驱动：运行 / 暂停 / 单步 / 叠加显示
# --------------------------------------------------------------------------
func _create_solver() -> LabSolver:
	# v0.30.0：重建时保留上一求解器的会话历史（曾出现状态 / 过程标记），重置与切换实验时 solver 已置空故不继承
	var prev: LabSolver = solver
	solver = null
	if module == null:
		return null
	var s: RefCounted = module.create_solver(experiment, canvas.get_nodes())
	if s == null or not (s is LabSolver):
		return null
	solver = s as LabSolver
	if solver.has_method("set_wires"):
		solver.call("set_wires", canvas.get_live_wires())
	solver.setup(module, experiment, canvas.get_nodes())
	if prev != null and prev != solver and is_instance_valid(prev) and solver.has_method("inherit_history"):
		solver.call("inherit_history", prev)
	solver.readings_changed.connect(_on_readings_changed)
	if solver.has_signal("fault_changed"):
		solver.connect("fault_changed", func(text: String) -> void: EventBus.toast(text))
	return solver


func _toggle_run() -> void:
	if _running:
		_pause_realtime()
		EventBus.toast("已暂停实时运算")
		return
	_ensure_running()
	if _running and solver != null:
		EventBus.toast(solver.start_message())


## 幂等开启实时运算（v0.20.0）：已在运行则保持运行，绝不会误触发暂停。
## 供进入实验台、演示 run 动作、重置 / 读档与测试脚本调用。
func _ensure_running() -> void:
	if canvas == null:
		return
	if _running and solver != null and solver.running and solver.nodes.size() == canvas.get_nodes().size():
		_apply_overlay()
		_refresh_status()
		return
	_running = true
	if solver == null or solver.nodes.size() != canvas.get_nodes().size():
		_create_solver()
	if solver == null:
		_clear_overlay()
		_refresh_status()
		return
	solver.start()
	_apply_overlay()
	_refresh_status()
	_refresh_records_soon()


## 暂停实时运算（保留当前求解器、读数与叠加画面，便于观察或单步）。
func _pause_realtime() -> void:
	_running = false
	if solver != null:
		solver.pause()
	_refresh_status()
	_refresh_records_soon()


## 节点增删 / 撤销重做 / 重置后按当前画布重建求解器并立即继续实时运算（不清空器材）。
func _restart_realtime() -> void:
	_create_solver()
	if solver != null:
		solver.start()
		_apply_overlay()
	else:
		_clear_overlay()
	_refresh_status()
	_refresh_records_soon()


## 器材 / 参数 / 导线改动后的统一同步入口（v0.20.0）：实时模式下当场重算或续算，不中断为「待运行」状态。
func _sync_scene_edit(rebuild_nodes: bool = false) -> void:
	if _running:
		if rebuild_nodes or solver == null or solver.nodes.size() != canvas.get_nodes().size():
			_restart_realtime()
		elif solver != null:
			if solver.has_method("set_wires"):
				solver.call("set_wires", canvas.get_live_wires())
			if solver.live_props():
				_apply_overlay()
			else:
				solver.refresh_live()
				_apply_overlay()
			_refresh_records_soon()
		_refresh_status()
	elif solver != null and solver.live_props():
		_apply_overlay()
	elif solver != null and solver.has_method("set_wires"):
		solver.call("set_wires", canvas.get_live_wires())
		solver.refresh_live()
		_apply_overlay()
	elif _supports_content_preview():
		_preview_overlay()


func _step_once() -> void:
	if solver == null or solver.nodes.size() != canvas.get_nodes().size():
		_create_solver()
	if solver == null:
		EventBus.toast("该实验暂未接入模拟内核")
		return
	if _running:
		_pause_realtime()
	solver.step_once(0.05)
	_apply_overlay()
	_refresh_status()
	_refresh_records_soon()
	_eval_steps()


func _process(delta: float) -> void:
	_tick_sandbox(delta)
	if _demo_active:
		_demo_timer -= delta
		if _demo_timer <= 0.0:
			_run_next_demo_action()
	if _right_tab == "steps" and not _demo_active:
		_step_tick += delta
		if _step_tick >= 0.25:
			_step_tick = 0.0
			if _eval_steps():
				_refresh_panel()
	if not _running:
		return
	# v0.20.0：实时模式下器材增减、求解器尚未创建时都自动补齐并继续运算，不再弹「模拟已暂停」
	if solver == null or solver.nodes.size() != canvas.get_nodes().size():
		if canvas.get_nodes().is_empty():
			_clear_overlay()
			return
		_restart_realtime()
	if solver == null:
		return
	solver.step(delta)
	_apply_overlay()


func _apply_overlay() -> void:
	if solver == null or canvas == null:
		return
	for n in canvas.get_nodes():
		n.set_solver_overlay(solver.overlay_for(n))


func _clear_overlay() -> void:
	if canvas == null:
		return
	for n in canvas.get_nodes():
		n.set_solver_overlay({})


## 兼容保留：显式彻底停止并释放求解器（停止时不自动重启，只有 _running=false 时 _process 才保持停止）。
func _stop_sim(notify: bool = false) -> void:
	var was_active := _running or solver != null
	_running = false
	if solver != null:
		solver.pause()
		solver = null
	_clear_overlay()
	if was_active and notify:
		EventBus.toast("实验台已停止实时运算")
	_refresh_status()
	_refresh_records_soon()


func _on_readings_changed() -> void:
	_refresh_records_soon()


func _refresh_records_soon() -> void:
	if _right_tab != "records" or _records_pending or _panel_body == null:
		return
	_records_pending = true
	_flush_records.call_deferred()


func _flush_records() -> void:
	_records_pending = false
	if _right_tab == "records" and _panel_body != null and is_instance_valid(_panel_body):
		_refresh_panel()


func _toggle_fullscreen() -> void:
	var mode := DisplayServer.window_get_mode()
	if mode == DisplayServer.WINDOW_MODE_FULLSCREEN or mode == DisplayServer.WINDOW_MODE_EXCLUSIVE_FULLSCREEN:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	else:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)


func _open_settings() -> void:
	var script = load("res://ui/dialogs/settings_dialog.gd")
	if script == null:
		return
	Modal.open("设置", script.new(), 460)


# --------------------------------------------------------------------------
# 重置 / 保存 / 打开
# --------------------------------------------------------------------------
func _confirm_reset() -> void:
	_stop_demo()
	var box := UiKit.vbox(14)
	var msg := UiKit.label("确定要恢复到初始布局吗？当前对器材位置与参数的改动将被清除。", "Muted")
	UiKit.text_wrap(msg)
	box.add_child(msg)
	var row := UiKit.hbox(8)
	box.add_child(row)
	row.add_child(UiKit.spacer())
	var cancel := UiKit.btn("取消", "", "Soft")
	cancel.pressed.connect(Modal.close)
	row.add_child(cancel)
	var ok := UiKit.btn("重置", "reset", "Primary")
	ok.pressed.connect(func() -> void:
		Modal.close()
		_reset_to_initial()
	)
	row.add_child(ok)
	Modal.open("重置实验", box, 420)


func _reset_to_initial() -> void:
	# v0.20.0：手动重置后回到实时运算状态（演示脚本会在随后自行暂停接管）
	_running = true
	solver = null
	_records_pending = false
	var layout: Array = experiment.get("layout", [])
	var exp_wires: Array = experiment.get("wires", [])
	var snapshot: Array = canvas.serialize()
	var snapshot_wires: Array = canvas.serialize_wires()
	history.clear()
	var redo := func() -> void:
		canvas.restore(layout, exp_wires)
		_after_history()
	var undo := func() -> void:
		canvas.restore(snapshot, snapshot_wires)
		_after_history()
	history.record("重置实验", redo, undo)
	EventBus.toast("已恢复到初始布局")


func _safe_file_name(text: String) -> String:
	var out := text.strip_edges()
	for ch in ["\\", "/", ":", "*", "?", "\"", "<", ">", "|", " ", "　"]:
		out = out.replace(ch, "_")
	if out == "":
		out = "experiment"
	return out


func _save_experiment() -> void:
	if module == null:
		return
	DirAccess.make_dir_recursive_absolute(EXPERIMENT_DIR)
	var title := str(experiment.get("title", "实验"))
	var path := "%s/%s.zplab" % [EXPERIMENT_DIR, _safe_file_name(title)]
	var data := {
		"format": "zplab",
		"version": 1,
		"module": module.id,
		"experiment_id": str(experiment.get("id", "")),
		"title": title,
		"saved_at": Time.get_datetime_string_from_system(false, true),
		"apparatus": canvas.serialize(),
		"wires": canvas.serialize_wires(),
	}
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		EventBus.toast("保存失败：无法写入存档")
		return
	f.store_string(JSON.stringify(data, "  "))
	f.close()
	EventBus.toast("已保存：%s" % path.get_file())


func _open_dialog() -> void:
	var box := UiKit.vbox(10)
	var files := _list_saves()
	if files.is_empty():
		var empty := UiKit.label("还没有保存过的实验。点击顶栏的保存按钮即可创建存档。", "Caption")
		UiKit.text_wrap(empty)
		box.add_child(empty)
	else:
		for path in files:
			box.add_child(_save_entry(path))
	var foot := UiKit.hbox(8)
	box.add_child(foot)
	foot.add_child(UiKit.spacer())
	var cancel := UiKit.btn("关闭", "", "Soft")
	cancel.pressed.connect(Modal.close)
	foot.add_child(cancel)
	Modal.open("打开存档", box, 460)


func _list_saves() -> Array:
	var out: Array = []
	var dir := DirAccess.open(EXPERIMENT_DIR)
	if dir == null:
		return out
	for name in dir.get_files():
		if name.ends_with(".zplab"):
			out.append("%s/%s" % [EXPERIMENT_DIR, name])
	out.sort()
	return out


func _save_entry(path: String) -> Control:
	var title := path.get_file().get_basename()
	var saved_at := ""
	var count := 0
	var parsed: Variant = null
	var f := FileAccess.open(path, FileAccess.READ)
	if f != null:
		parsed = JSON.parse_string(f.get_as_text())
		f.close()
	if parsed is Dictionary:
		var pd := parsed as Dictionary
		title = str(pd.get("title", title))
		saved_at = str(pd.get("saved_at", ""))
		count = (pd.get("apparatus", []) as Array).size()

	var row := PanelContainer.new()
	row.add_theme_stylebox_override("panel", ZpTheme.box(ZPPalette.PANEL_SOFT, 10, 12, 8))
	var h := UiKit.hbox(10)
	row.add_child(h)
	var texts := UiKit.vbox(2)
	texts.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(texts)
	texts.add_child(UiKit.label(title, "Strong"))
	texts.add_child(UiKit.label("%s · %d 件器材" % [saved_at if saved_at != "" else "未知时间", count], "Caption"))
	var open_btn := UiKit.btn("打开", "folder", "Soft")
	open_btn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	open_btn.pressed.connect(func() -> void: _load_save(path))
	h.add_child(open_btn)
	return row


func _load_save(path: String) -> void:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		EventBus.toast("打开失败：无法读取存档")
		return
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	if not (parsed is Dictionary) or str((parsed as Dictionary).get("format", "")) != "zplab":
		EventBus.toast("存档格式不正确")
		return
	var pd := parsed as Dictionary
	_stop_demo()
	var target: Array = pd.get("apparatus", [])
	var target_wires: Array = pd.get("wires", [])
	var snapshot: Array = canvas.serialize()
	var snapshot_wires: Array = canvas.serialize_wires()
	_running = true
	solver = null
	_records_pending = false
	history.clear()
	var redo := func() -> void:
		canvas.restore(target, target_wires)
		_after_history()
	var undo := func() -> void:
		canvas.restore(snapshot, snapshot_wires)
		_after_history()
	history.record("打开存档", redo, undo)
	Modal.close()
	EventBus.toast("已打开：%s" % str(pd.get("title", path.get_file())))


# --------------------------------------------------------------------------
# 键盘快捷键
# --------------------------------------------------------------------------
func _unhandled_key_input(event: InputEvent) -> void:
	if not (event is InputEventKey):
		return
	var k := event as InputEventKey
	if not k.pressed or k.echo:
		return
	if Modal.is_open():
		return
	var ctrl := k.ctrl_pressed or k.meta_pressed
	if ctrl and k.keycode == KEY_Z:
		if k.shift_pressed:
			_do_redo()
		else:
			_do_undo()
		get_viewport().set_input_as_handled()
	elif ctrl and k.keycode == KEY_Y:
		_do_redo()
		get_viewport().set_input_as_handled()
	elif ctrl and k.keycode == KEY_S:
		_save_experiment()
		get_viewport().set_input_as_handled()
	elif k.keycode == KEY_SPACE:
		_toggle_run()
		get_viewport().set_input_as_handled()
	elif k.keycode == KEY_DELETE or k.keycode == KEY_BACKSPACE:
		if _selected != null and is_instance_valid(_selected):
			_delete_selected()
			get_viewport().set_input_as_handled()
	elif k.keycode == KEY_ESCAPE:
		if canvas.get_selected() != null:
			canvas.select_node(null)
			get_viewport().set_input_as_handled()
		elif canvas.tool == "wire":
			canvas.cancel_pending_wire()
			get_viewport().set_input_as_handled()
