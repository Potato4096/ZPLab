class_name LibraryPage
extends Control
## 实验库：搜索、学科与难度筛选、实验卡片网格（数据全部来自 AppState 模块注册表）。

const DIFFICULTIES := ["全部", "入门", "进阶", "挑战"]

var _query := ""
var _module_filter := "all"
var _difficulty_filter := "全部"
var _grid: GridContainer
var _empty: Control
var _count_label: Label
var _module_chips: Dictionary = {}
var _difficulty_chips: Dictionary = {}
var _search: LineEdit


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_build()
	_refresh()


func _build() -> void:
	var bg := ColorRect.new()
	bg.color = ZPPalette.BG
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var root := UiKit.vbox(0)
	add_child(root)
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	root.add_child(_build_topbar())

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	root.add_child(scroll)

	var column := UiKit.vbox(18)
	var margin := UiKit.margins(column, 48, 24, 48, 36)
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(margin)

	column.add_child(_build_filters())

	_grid = GridContainer.new()
	_grid.columns = 3
	_grid.add_theme_constant_override("h_separation", 16)
	_grid.add_theme_constant_override("v_separation", 16)
	column.add_child(_grid)

	_empty = _build_empty()
	column.add_child(_empty)


func _build_topbar() -> Control:
	var bar := PanelContainer.new()
	var sb := ZpTheme.box(ZPPalette.PANEL, 0, 32, 10)
	sb.border_color = ZPPalette.BORDER
	sb.border_width_bottom = 1
	bar.add_theme_stylebox_override("panel", sb)

	var row := UiKit.hbox(10)
	bar.add_child(row)

	var back := UiKit.btn("返回", "arrow_left", "Ghost")
	back.pressed.connect(func() -> void: Router.navigate("home"))
	row.add_child(back)
	row.add_child(UiKit.divider(true))
	row.add_child(UiKit.icon("library", ZPPalette.AMBER_DARK, 20))
	row.add_child(UiKit.label("实验库", "H2"))
	row.add_child(UiKit.spacer())

	_count_label = UiKit.label("", "Caption")
	row.add_child(_count_label)
	return bar


func _build_filters() -> Control:
	var card := PanelContainer.new()
	var body := UiKit.vbox(12)
	card.add_child(body)

	# 搜索框
	var search_row := UiKit.hbox(8)
	body.add_child(search_row)
	search_row.add_child(UiKit.icon("search", ZPPalette.TEXT_3, 18))
	_search = LineEdit.new()
	_search.placeholder_text = "搜索实验名称、标签或章节…"
	_search.clear_button_enabled = true
	_search.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_search.text_changed.connect(_on_search_changed)
	search_row.add_child(_search)

	# 模块筛选
	var mod_row := UiKit.hbox(8)
	body.add_child(mod_row)
	mod_row.add_child(_filter_label("学科"))
	var mod_group := ButtonGroup.new()
	var all_chip := _make_chip("全部", "all", true, mod_group, _module_chips)
	mod_row.add_child(all_chip)
	for m in AppState.get_modules():
		var chip := _make_chip(m.short_name, m.id, false, mod_group, _module_chips)
		mod_row.add_child(chip)
	mod_row.add_child(UiKit.spacer())

	# 难度筛选
	var diff_row := UiKit.hbox(8)
	body.add_child(diff_row)
	diff_row.add_child(_filter_label("难度"))
	var diff_group := ButtonGroup.new()
	for i in DIFFICULTIES.size():
		var d: String = DIFFICULTIES[i]
		var chip := _make_chip(d, d, i == 0, diff_group, _difficulty_chips)
		diff_row.add_child(chip)
	diff_row.add_child(UiKit.spacer())
	return card


func _filter_label(text: String) -> Control:
	var l := UiKit.label(text, "Caption")
	l.custom_minimum_size.x = 44
	return l


func _make_chip(text: String, value: String, selected: bool, group: ButtonGroup, store: Dictionary) -> Button:
	var chip := UiKit.btn(text, "", "Chip")
	chip.toggle_mode = true
	chip.button_group = group
	chip.button_pressed = selected
	chip.pressed.connect(func() -> void: _on_chip_pressed(store, value))
	store[value] = chip
	return chip


func _build_empty() -> Control:
	var box := PanelContainer.new()
	box.theme_type_variation = "Plain"
	var center := CenterContainer.new()
	center.custom_minimum_size = Vector2(0, 220)
	box.add_child(center)
	var col := UiKit.vbox(8)
	col.alignment = BoxContainer.ALIGNMENT_CENTER
	center.add_child(col)
	col.add_child(UiKit.icon("search", ZPPalette.TEXT_3, 36))
	col.add_child(UiKit.label("没有找到匹配的实验", "H3"))
	col.add_child(UiKit.label("换个关键词，或切换筛选条件试试", "Caption"))
	box.visible = false
	return box


func _on_search_changed(text: String) -> void:
	_query = text.strip_edges().to_lower()
	_refresh()


func _on_chip_pressed(store: Dictionary, value: String) -> void:
	if store == _module_chips:
		_module_filter = value
	else:
		_difficulty_filter = value
	_refresh()


func _matches(module: LabModule, exp: Dictionary) -> bool:
	if _module_filter != "all" and module.id != _module_filter:
		return false
	if _difficulty_filter != "全部" and str(exp.get("difficulty", "")) != _difficulty_filter:
		return false
	if _query != "":
		var hay := "%s %s %s %s" % [
			str(exp.get("title", "")), str(exp.get("chapter", "")),
			" ".join(exp.get("tags", [])), str(exp.get("summary", "")),
		]
		if hay.to_lower().find(_query) == -1:
			return false
	return true


func _refresh() -> void:
	for c in _grid.get_children():
		_grid.remove_child(c)
		c.queue_free()
	var shown := 0
	var total := 0
	for m in AppState.get_modules():
		for exp in m.experiments:
			total += 1
			if not _matches(m, exp):
				continue
			var card := ExperimentCard.new()
			card.setup(m, exp)
			card.pressed.connect(_on_experiment_pressed)
			_grid.add_child(card)
			shown += 1
	_grid.visible = shown > 0
	_empty.visible = shown == 0
	_count_label.text = "共 %d 个实验，显示 %d 个" % [total, shown]


func _on_experiment_pressed(module_id: String, experiment_id: String) -> void:
	var m: LabModule = AppState.get_module(module_id)
	if m == null:
		return
	if not m.is_available():
		EventBus.toast("%s即将上线，正在建设中" % m.name)
		return
	Router.navigate("lab", {"module": module_id, "experiment": experiment_id})
