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
	_running = false
	solver = null
	_selected = null
	_right_tab = "props"
	_category = "全部"
	_apparatus_query = ""
	_left_mode = "apparatus"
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

	_btn_step = UiKit.icon_btn("chevron_right", "单步执行 +0.05 s", "DarkIcon")
	_btn_step.pressed.connect(_step_once)
	row.add_child(_btn_step)

	_btn_run = UiKit.btn("运行", "play", "Primary")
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
		_status_label.text = "运行中"
		_status_dot.color = Color("#10B981")
		_btn_run.text = "暂停"
		_btn_run.icon = UiKit.icon_tex("pause")
	else:
		_status_label.text = "就绪"
		_status_dot.color = ZPPalette.AMBER
		_btn_run.text = "运行"
		_btn_run.icon = UiKit.icon_tex("play")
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
	if _selected != null and is_instance_valid(_selected) and _selected.props.has("content"):
		target = _selected
	if target == null:
		EventBus.toast("请先选中烧杯或试管，再点击药品加入")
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
	_stop_sim(false)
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
	_stop_sim(false)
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
	history.record("移动 %s" % n.title,
		func() -> void: canvas.move_node_to(n, to_pos),
		func() -> void: canvas.move_node_to(n, from_pos))
	if not _running and _supports_content_preview():
		_preview_overlay()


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
		var chead := UiKit.hbox(8)
		row.add_child(chead)
		chead.add_child(UiKit.label(label_text, "Strong"))
		chead.add_child(UiKit.spacer())
		var name_l := UiKit.label(str(info.get("name", "空容器")), "Strong")
		name_l.add_theme_color_override("font_color", ZPPalette.AMBER_DARK)
		name_l.add_theme_font_size_override("font_size", 12)
		chead.add_child(name_l)
		var cnote_text := str(info.get("note", ""))
		if state == "":
			cnote_text = "切换到左侧「药品」页签，点击药品即可加入该容器。"
		var cnote := UiKit.label(cnote_text, "Caption")
		UiKit.text_wrap(cnote)
		row.add_child(cnote)
		if state != "":
			var holder_state := state
			var clear_btn := UiKit.btn("清空容器", "trash", "Soft")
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


func _bool_text(key: String, on: bool) -> String:
	if key == "closed":
		return "已闭合" if on else "未闭合"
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
	if solver != null and solver.live_props():
		# 实时读取属性的求解器（如化学）：不中断运行，直接刷新现象叠加
		_apply_overlay()
		_refresh_records_soon()
	elif _running or solver != null:
		_stop_sim(true)
		if _supports_content_preview():
			_preview_overlay()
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
		"运行中也可拖动器材或调节参数，光路 / 现象叠加会实时跟随",
		"Ctrl+Z 撤销，Ctrl+Y 重做，Delete 删除",
	]:
		var l := UiKit.label("· " + tip, "Caption")
		UiKit.text_wrap(l)
		icol.add_child(l)


func _build_steps_panel() -> void:
	var steps: Array = experiment.get("steps", [])
	var head := UiKit.hbox(6)
	_panel_body.add_child(head)
	head.add_child(UiKit.icon("steps", ZPPalette.AMBER_DARK, 16))
	head.add_child(UiKit.label("实验步骤", "Strong"))
	_panel_body.add_child(UiKit.label("点击步骤可勾选完成状态", "Caption"))

	if steps.is_empty():
		_panel_body.add_child(UiKit.label("该实验暂无步骤引导", "Caption"))
		return
	for i in steps.size():
		var done: bool = bool(_steps_done[i]) if i < _steps_done.size() else false
		var row := PanelContainer.new()
		var sb := ZpTheme.box(ZPPalette.AMBER_SOFT_2 if done else ZPPalette.PANEL_SOFT, 10, 10, 8)
		ZpTheme._border(sb, ZPPalette.AMBER_SOFT if done else ZPPalette.BORDER)
		row.add_theme_stylebox_override("panel", sb)
		row.mouse_filter = Control.MOUSE_FILTER_STOP
		row.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		_panel_body.add_child(row)
		var h := UiKit.hbox(8)
		row.add_child(h)
		var badge := UiKit.badge("✓" if done else str(i + 1), ZPPalette.AMBER if done else ZPPalette.PANEL, ZPPalette.TEXT if not done else Color.WHITE)
		if not done:
			badge.add_theme_stylebox_override("panel", _badge_outline())
		badge.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		h.add_child(badge)
		var text := UiKit.label(str(steps[i]), "Caption")
		text.add_theme_color_override("font_color", ZPPalette.TEXT_2 if done else ZPPalette.TEXT)
		text.add_theme_font_size_override("font_size", 13)
		UiKit.text_wrap(text)
		h.add_child(text)
		var idx := i
		row.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				if idx < _steps_done.size():
					_steps_done[idx] = not bool(_steps_done[idx])
					_refresh_panel()
		)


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

	var note := UiKit.label(
		"点击顶栏「运行」开始模拟，每 %.2f s 自动记录一组数据。" % (solver.sample_interval if solver != null else 0.25) if all_readings.is_empty()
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
						str(series.get("x_label", "t")), str(series.get("x_unit", "s")), str(series.get("y_label", "v")))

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
		var e2 := UiKit.label("放置器材并点击「运行」后即可采集数据", "Caption")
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

	var export_btn := UiKit.btn("导出 CSV", "download", "Soft")
	export_btn.disabled = all_readings.is_empty()
	export_btn.tooltip_text = "运行模拟并采集数据后可导出" if all_readings.is_empty() else "将全部记录导出为 CSV 文件"
	export_btn.pressed.connect(_export_csv)
	_panel_body.add_child(export_btn)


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
	var label := history.undo()
	if label != "":
		EventBus.toast("撤销：%s" % label)
		_after_history()


func _do_redo() -> void:
	if Modal.is_open():
		return
	var label := history.redo()
	if label != "":
		EventBus.toast("重做：%s" % label)
		_after_history()


func _after_history() -> void:
	if _running or solver != null:
		_stop_sim(true)
	if _supports_content_preview():
		_preview_overlay()
	_selected = canvas.get_selected()
	_refresh_panel()
	_refresh_status()
	_update_history_buttons()


# --------------------------------------------------------------------------
# 模拟内核驱动：运行 / 暂停 / 单步 / 叠加显示
# --------------------------------------------------------------------------
func _create_solver() -> LabSolver:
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
	solver.readings_changed.connect(_on_readings_changed)
	return solver


func _toggle_run() -> void:
	if _running:
		_running = false
		if solver != null:
			solver.pause()
		_refresh_status()
		EventBus.toast("模拟已暂停")
		return
	if solver == null or solver.nodes.size() != canvas.get_nodes().size():
		_create_solver()
	if solver == null:
		EventBus.toast("该实验暂未接入模拟内核")
		return
	solver.start()
	if not solver.running:
		EventBus.toast("请先放置可模拟的器材")
		return
	_running = true
	_apply_overlay()
	_refresh_status()
	_refresh_records_soon()
	EventBus.toast(solver.start_message())


func _step_once() -> void:
	if solver == null or solver.nodes.size() != canvas.get_nodes().size():
		_create_solver()
	if solver == null:
		EventBus.toast("该实验暂未接入模拟内核")
		return
	if _running:
		_running = false
		solver.pause()
	solver.step_once(0.05)
	_apply_overlay()
	_refresh_status()
	_refresh_records_soon()


func _process(delta: float) -> void:
	if not _running or solver == null:
		return
	if solver.nodes.size() != canvas.get_nodes().size():
		_running = false
		solver.pause()
		solver = null
		_clear_overlay()
		_refresh_status()
		_refresh_records_soon()
		EventBus.toast("实验台器材已变化，模拟已暂停")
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


func _stop_sim(notify: bool = false) -> void:
	var was_active := _running or solver != null
	_running = false
	if solver != null:
		solver.pause()
		solver = null
	_clear_overlay()
	if was_active and notify:
		EventBus.toast("实验台已变化，模拟已暂停")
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
	_running = false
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
	var target: Array = pd.get("apparatus", [])
	var target_wires: Array = pd.get("wires", [])
	var snapshot: Array = canvas.serialize()
	var snapshot_wires: Array = canvas.serialize_wires()
	_running = false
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
