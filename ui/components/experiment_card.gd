class_name ExperimentCard
extends PanelContainer
## 实验卡片：章节、标题、简介、标签、时长与可用状态；不可用模块显示「即将上线」。

signal pressed(module_id: String, experiment_id: String)

var _module: LabModule
var _experiment: Dictionary = {}
var _hovered := false
var _base_style: StyleBoxFlat
var _hover_style: StyleBoxFlat
var _disabled := false


func setup(module: LabModule, exp: Dictionary) -> void:
	_module = module
	_experiment = exp
	_disabled = module == null or not module.is_available()

	_base_style = ZpTheme.box(ZPPalette.PANEL, ZPPalette.RADIUS_CARD, 18, 16)
	ZpTheme._border(_base_style, Color("#E9EEF5"))
	ZpTheme._shadow(_base_style, ZPPalette.SHADOW, 8, Vector2(0, 3))
	_hover_style = _base_style.duplicate()
	ZpTheme._border(_hover_style, ZPPalette.AMBER, 2)

	add_theme_stylebox_override("panel", _base_style)
	if _disabled:
		modulate = Color(1, 1, 1, 0.78)
	else:
		mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		mouse_entered.connect(_on_mouse_entered)
		mouse_exited.connect(_on_mouse_exited)

	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	size_flags_vertical = Control.SIZE_EXPAND_FILL

	var body := UiKit.vbox(8)
	add_child(body)

	# 头部：章节 + 难度 / 状态
	var head := UiKit.hbox(8)
	body.add_child(head)
	var chapter := UiKit.label(str(exp.get("chapter", "")), "Caption")
	chapter.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	chapter.clip_text = true
	head.add_child(chapter)
	if _disabled:
		head.add_child(UiKit.badge("即将上线", Color("#EEF2F7"), ZPPalette.TEXT_2))
	else:
		head.add_child(UiKit.badge(str(exp.get("difficulty", "入门"))))

	# 标题
	var title := UiKit.label(str(exp.get("title", "未命名实验")), "H3")
	title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	body.add_child(title)

	# 简介
	var summary := UiKit.label(str(exp.get("summary", "")), "Muted")
	summary.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	summary.custom_minimum_size.y = 42
	summary.max_lines_visible = 2
	summary.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	summary.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(summary)

	# 标签
	var tags := UiKit.hbox(6)
	body.add_child(tags)
	var tag_list: Array = exp.get("tags", [])
	for i in mini(2, tag_list.size()):
		tags.add_child(UiKit.badge("#" + str(tag_list[i]), ZPPalette.PANEL_SOFT, ZPPalette.TEXT_2))

	# 底部：进度徽标 + 时长 + 操作提示
	var foot := UiKit.hbox(6)
	body.add_child(foot)
	var prog: Dictionary = AppState.get_progress(_module.id, str(_experiment.get("id", ""))) if _module != null else {}
	var completed := bool(prog.get("completed", false))
	var steps_done := int(prog.get("steps", 0))
	var steps_total := int(prog.get("total", 0))
	# 上次实验标记（v0.19.0）：最近进入的实验卡片显示「上次实验」并可一键继续
	var last := AppState.get_last_experiment()
	var is_last := _module != null and not last.is_empty() \
		and str(last.get("module", "")) == _module.id \
		and str(last.get("experiment", "")) == str(_experiment.get("id", ""))
	if not _disabled:
		if completed:
			foot.add_child(UiKit.badge("已完成", ZPPalette.SUCCESS_SOFT, ZPPalette.SUCCESS))
		elif steps_done > 0 and steps_total > 0:
			foot.add_child(UiKit.badge("进行中 %d/%d" % [steps_done, steps_total], ZPPalette.AMBER_SOFT, ZPPalette.AMBER_DARK))
		if is_last:
			foot.add_child(UiKit.badge("上次实验", Color("#DBEAFE"), Color("#1D4ED8")))
	foot.add_child(UiKit.icon("clock", ZPPalette.TEXT_3, 14))
	foot.add_child(UiKit.label("%d 分钟" % int(exp.get("minutes", 15)), "Caption"))
	foot.add_child(UiKit.spacer())
	var action_text := "即将上线" if _disabled else ("再次实验" if completed else ("继续实验" if (steps_done > 0 or is_last) else "开始实验"))
	var action := UiKit.label(action_text, "Strong")
	action.add_theme_color_override("font_color", ZPPalette.TEXT_3 if _disabled else (ZPPalette.SUCCESS if completed else ZPPalette.AMBER_DARK))
	foot.add_child(action)
	if not _disabled:
		foot.add_child(UiKit.icon("chevron_right", ZPPalette.AMBER_DARK, 14))


func _gui_input(event: InputEvent) -> void:
	if _disabled:
		return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		accept_event()
		if _module != null:
			pressed.emit(_module.id, str(_experiment.get("id", "")))


func _on_mouse_entered() -> void:
	_hovered = true
	add_theme_stylebox_override("panel", _hover_style)


func _on_mouse_exited() -> void:
	_hovered = false
	add_theme_stylebox_override("panel", _base_style)
