class_name TextbookRow
extends PanelContainer
## 教材目录视图（v0.9.0）的单条实验行：序号、标题、难度、时长、简介与进入操作。

signal pressed(module_id: String, experiment_id: String)

var _module: LabModule
var _experiment: Dictionary = {}
var _base_style: StyleBoxFlat
var _hover_style: StyleBoxFlat
var _disabled := false


func setup(module: LabModule, exp: Dictionary, index: int) -> void:
	_module = module
	_experiment = exp
	_disabled = module == null or not module.is_available()

	_base_style = ZpTheme.box(ZPPalette.PANEL_SOFT, 12, 12, 10)
	ZpTheme._border(_base_style, ZPPalette.BORDER)
	_hover_style = _base_style.duplicate()
	_hover_style.bg_color = ZPPalette.PANEL
	ZpTheme._border(_hover_style, ZPPalette.AMBER, 2)
	add_theme_stylebox_override("panel", _base_style)
	if _disabled:
		modulate = Color(1, 1, 1, 0.78)
	else:
		mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		mouse_entered.connect(func() -> void: add_theme_stylebox_override("panel", _hover_style))
		mouse_exited.connect(func() -> void: add_theme_stylebox_override("panel", _base_style))
		gui_input.connect(_on_gui_input)

	size_flags_horizontal = Control.SIZE_EXPAND_FILL

	var row := UiKit.hbox(12)
	add_child(row)

	# 序号圆角徽标
	var num_box := PanelContainer.new()
	num_box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var num_sb := ZpTheme.box(ZPPalette.AMBER_SOFT, 10, 8, 4)
	num_box.add_theme_stylebox_override("panel", num_sb)
	num_box.custom_minimum_size = Vector2(32, 30)
	var num := UiKit.label("%02d" % index, "Strong")
	num.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	num.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	num.add_theme_color_override("font_color", ZPPalette.AMBER_DARK)
	num.add_theme_font_size_override("font_size", 13)
	num_box.add_child(num)
	row.add_child(num_box)

	# 标题 + 简介
	var texts := UiKit.vbox(3)
	texts.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	texts.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(texts)
	var title := UiKit.label(str(exp.get("title", "未命名实验")), "Strong")
	title.add_theme_font_size_override("font_size", 15)
	title.clip_text = true
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	texts.add_child(title)
	var summary := UiKit.label(str(exp.get("summary", "")), "Caption")
	summary.clip_text = true
	summary.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	texts.add_child(summary)

	# 右侧：进度 / 难度 / 时长 / 操作
	var prog: Dictionary = AppState.get_progress(_module.id, str(_experiment.get("id", ""))) if _module != null else {}
	var completed := bool(prog.get("completed", false))
	# 上次实验标记（v0.19.0）：最近进入的实验行显示「上次实验」徽标并优先提示继续实验
	var last := AppState.get_last_experiment()
	var is_last := _module != null and not last.is_empty() \
		and str(last.get("module", "")) == _module.id \
		and str(last.get("experiment", "")) == str(_experiment.get("id", ""))
	var steps_done := int(prog.get("steps", 0))
	var steps_total := int(prog.get("total", 0))
	var meta := UiKit.hbox(10)
	meta.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(meta)
	if _disabled:
		meta.add_child(UiKit.badge("即将上线", Color("#EEF2F7"), ZPPalette.TEXT_2))
	else:
		if completed:
			meta.add_child(UiKit.badge("已完成", ZPPalette.SUCCESS_SOFT, ZPPalette.SUCCESS))
		elif steps_done > 0 and steps_total > 0:
			meta.add_child(UiKit.badge("进行中 %d/%d" % [steps_done, steps_total], ZPPalette.AMBER_SOFT, ZPPalette.AMBER_DARK))
		if is_last:
			meta.add_child(UiKit.badge("上次实验", Color("#DBEAFE"), Color("#1D4ED8")))
		meta.add_child(UiKit.badge(str(exp.get("difficulty", "入门"))))
	var mins := UiKit.hbox(4)
	mins.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	mins.add_child(UiKit.icon("clock", ZPPalette.TEXT_3, 14))
	mins.add_child(UiKit.label("%d 分钟" % int(exp.get("minutes", 15)), "Caption"))
	meta.add_child(mins)
	var action_text := "即将上线" if _disabled else ("再次实验" if completed else ("继续实验" if (steps_done > 0 or is_last) else "开始实验"))
	var action := UiKit.label(action_text, "Strong")
	action.add_theme_font_size_override("font_size", 13)
	action.add_theme_color_override("font_color", ZPPalette.TEXT_3 if _disabled else (ZPPalette.SUCCESS if completed else ZPPalette.AMBER_DARK))
	meta.add_child(action)
	if not _disabled:
		meta.add_child(UiKit.icon("chevron_right", ZPPalette.AMBER_DARK, 16))


func _on_gui_input(event: InputEvent) -> void:
	if _disabled or _module == null:
		return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		pressed.emit(_module.id, str(_experiment.get("id", "")))
	elif event is InputEventMouseMotion:
		pass
