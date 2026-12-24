class_name LibraryPage
extends Control
## 实验库：搜索、学科与难度筛选、实验卡片网格（数据全部来自 AppState 模块注册表）。

const DIFFICULTIES := ["全部", "入门", "进阶", "挑战"]
# v0.12.0：按学习进度筛选实验
const PROGRESS_FILTERS := ["全部", "未开始", "进行中", "已完成"]

var _query := ""
var _module_filter := "all"
var _difficulty_filter := "全部"
var _progress_filter := "全部"
var _grid: GridContainer
var _textbook: VBoxContainer
var _empty: Control
var _count_label: Label
var _module_chips: Dictionary = {}
var _difficulty_chips: Dictionary = {}
var _progress_chips: Dictionary = {}
var _view_chips: Dictionary = {}
var _view := "grid"
var _search: LineEdit
# 继续上次实验（v0.19.0）：顶栏一键回到最近进入的实验
var _continue_btn: Button


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_build()
	_refresh()
	# 学习进度记忆（v0.11.0）：进度变化时刷新徽标与计数
	EventBus.progress_changed.connect(_on_progress_changed)
	EventBus.module_registered.connect(_on_module_registered_for_pack)


func _on_progress_changed(_module_id: String, _experiment_id: String) -> void:
	if is_inside_tree() and _grid != null:
		_refresh()


var _pack_rebuild_queued := false


## Web 分包模块注册后重建学科筛选条与网格，保留用户当前筛选条件
func _on_module_registered_for_pack(_m: LabModule) -> void:
	if _pack_rebuild_queued or not is_inside_tree():
		return
	_pack_rebuild_queued = true
	call_deferred("_flush_pack_rebuild")


func _flush_pack_rebuild() -> void:
	_pack_rebuild_queued = false
	if not is_inside_tree() or _grid == null or not is_visible_in_tree():
		return
	var keep_module := _module_filter
	var keep_diff := _difficulty_filter
	var keep_prog := _progress_filter
	for c in get_children():
		remove_child(c)
		c.queue_free()
	_build()
	if keep_module == "all" or _module_chips.has(keep_module):
		_on_chip_pressed(_module_chips, keep_module)
	else:
		_module_filter = "all"
	if _difficulty_chips.has(keep_diff):
		_on_chip_pressed(_difficulty_chips, keep_diff)
	if _progress_chips.has(keep_prog):
		_on_chip_pressed(_progress_chips, keep_prog)
	if _search != null and _query != "":
		_search.text = _query
	_refresh()


## 页面缓存复用（v0.11.0）：再次进入实验库时按最新学习进度刷新徽标与计数。
func on_shown() -> void:
	if _grid != null:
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

	# 教材目录视图（v0.9.0）：按板块 → 章节 → 实验行编排
	_textbook = UiKit.vbox(18)
	column.add_child(_textbook)
	_textbook.visible = false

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

	# 继续上次实验（v0.19.0）：有上次实验记录时显示，点击直达实验台
	_continue_btn = UiKit.btn("继续上次实验", "play", "Soft")
	_continue_btn.pressed.connect(_on_continue_last)
	_continue_btn.visible = false
	row.add_child(_continue_btn)
	row.add_child(UiKit.divider(true))

	# 视图切换：卡片视图 / 教材目录
	var view_group := ButtonGroup.new()
	row.add_child(_make_chip("卡片视图", "grid", true, view_group, _view_chips))
	row.add_child(_make_chip("教材目录", "textbook", false, view_group, _view_chips))
	row.add_child(UiKit.divider(true))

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

	# 难度筛选 + 进度筛选（v0.12.0）同排展示
	var diff_row := UiKit.hbox(8)
	body.add_child(diff_row)
	diff_row.add_child(_filter_label("难度"))
	var diff_group := ButtonGroup.new()
	for i in DIFFICULTIES.size():
		var d: String = DIFFICULTIES[i]
		var chip := _make_chip(d, d, i == 0, diff_group, _difficulty_chips)
		diff_row.add_child(chip)
	diff_row.add_child(UiKit.divider(true))
	diff_row.add_child(_filter_label("进度"))
	var prog_group := ButtonGroup.new()
	for i in PROGRESS_FILTERS.size():
		var p: String = PROGRESS_FILTERS[i]
		var chip := _make_chip(p, p, i == 0, prog_group, _progress_chips)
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
	elif store == _difficulty_chips:
		_difficulty_filter = value
	elif store == _progress_chips:
		_progress_filter = value
	elif store == _view_chips:
		_view = value
	else:
		return
	_refresh()


func _matches(module: LabModule, exp: Dictionary) -> bool:
	if _module_filter != "all" and module.id != _module_filter:
		return false
	if _difficulty_filter != "全部" and str(exp.get("difficulty", "")) != _difficulty_filter:
		return false
	# 进度筛选（v0.12.0）：未开始 / 进行中（已记录但未完成）/ 已完成
	if _progress_filter != "全部":
		var p := AppState.get_progress(module.id, str(exp.get("id", "")))
		var started := not p.is_empty()
		var completed := bool(p.get("completed", false))
		match _progress_filter:
			"未开始":
				if started:
					return false
			"进行中":
				if not started or completed:
					return false
			"已完成":
				if not completed:
					return false
	if _query != "":
		var hay := "%s %s %s %s" % [
			str(exp.get("title", "")), str(exp.get("chapter", "")),
			" ".join(exp.get("tags", [])), str(exp.get("summary", "")),
		]
		if hay.to_lower().find(_query) == -1:
			return false
	return true


## 顶栏「继续上次实验」按钮（v0.19.0）：按最近实验记录显示或隐藏。
func _refresh_continue_button() -> void:
	if _continue_btn == null:
		return
	var last := AppState.get_last_experiment()
	_continue_btn.visible = not last.is_empty()
	if not last.is_empty():
		var title := str(last.get("title", ""))
		_continue_btn.tooltip_text = "继续上次实验：%s · %s" % [str(last.get("module_name", "")), title]


## 学生点击「继续上次实验」：一键进入最近一次进入的实验。
func _on_continue_last() -> void:
	var last := AppState.get_last_experiment()
	if last.is_empty():
		return
	Router.navigate("lab", {"module": str(last.get("module", "")), "experiment": str(last.get("experiment", ""))})


func _refresh() -> void:
	_refresh_continue_button()
	for c in _grid.get_children():
		_grid.remove_child(c)
		c.queue_free()
	for c in _textbook.get_children():
		_textbook.remove_child(c)
		c.queue_free()
	var shown := 0
	var total := 0
	var done_shown := 0
	var grouped: Array = []
	for m in AppState.get_modules():
		var hits: Array = []
		for exp in m.experiments:
			total += 1
			if _matches(m, exp):
				hits.append(exp)
		if not hits.is_empty():
			grouped.append({"module": m, "experiments": hits})
	if _view == "textbook":
		for entry in grouped:
			_textbook.add_child(_build_module_section(entry["module"], entry["experiments"]))
			for e in entry["experiments"]:
				shown += 1
				if bool(AppState.get_progress((entry["module"] as LabModule).id, str((e as Dictionary).get("id", ""))).get("completed", false)):
					done_shown += 1
		_grid.visible = false
		_textbook.visible = shown > 0
	else:
		for entry in grouped:
			var m: LabModule = entry["module"]
			for exp in entry["experiments"]:
				var card := ExperimentCard.new()
				card.setup(m, exp)
				card.pressed.connect(_on_experiment_pressed)
				_grid.add_child(card)
				shown += 1
				if bool(AppState.get_progress(m.id, str(exp.get("id", ""))).get("completed", false)):
					done_shown += 1
		_textbook.visible = false
		_grid.visible = shown > 0
	_empty.visible = shown == 0
	if done_shown > 0:
		_count_label.text = "共 %d 个实验，显示 %d 个 · 已完成 %d 个" % [total, shown, done_shown]
	else:
		_count_label.text = "共 %d 个实验，显示 %d 个" % [total, shown]


## 教材目录（v0.9.0）：板块标题 + 按 chapter_order() 编排的章节卡片与实验行。
func _build_module_section(m: LabModule, exps: Array) -> Control:
	var section := UiKit.vbox(12)
	var head := UiKit.hbox(10)
	section.add_child(head)
	var bar := ColorRect.new()
	bar.color = m.accent
	bar.custom_minimum_size = Vector2(4, 24)
	bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	head.add_child(bar)
	var icon_tex: TextureRect = TextureRect.new()
	icon_tex.texture = UiKit.tex(m.icon)
	icon_tex.modulate = m.accent
	icon_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	icon_tex.custom_minimum_size = Vector2(22, 22)
	icon_tex.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	head.add_child(icon_tex)
	head.add_child(UiKit.label(m.name, "H2"))
	head.add_child(UiKit.badge("%d 个实验" % exps.size(), Color(m.accent, 0.12), m.accent.darkened(0.12)))
	# 学习进度记忆（v0.11.0）：板块已完成数徽标
	var module_done := 0
	for e in exps:
		if bool(AppState.get_progress(m.id, str((e as Dictionary).get("id", ""))).get("completed", false)):
			module_done += 1
	if module_done > 0:
		head.add_child(UiKit.badge("已完成 %d / %d" % [module_done, exps.size()], ZPPalette.SUCCESS_SOFT, ZPPalette.SUCCESS))
	head.add_child(UiKit.spacer())

	var chapters: Array = _ordered_chapters(m, exps)
	var order_no := 0
	var index := 0
	for ch in chapters:
		order_no += 1
		var in_ch: Array = []
		for e in exps:
			if str((e as Dictionary).get("chapter", "")) == str(ch):
				in_ch.append(e)
		if in_ch.is_empty():
			continue
		var card := PanelContainer.new()
		var sb := ZpTheme.box(ZPPalette.PANEL, ZPPalette.RADIUS_CARD, 18, 14)
		ZpTheme._border(sb, Color("#E9EEF5"))
		ZpTheme._shadow(sb, ZPPalette.SHADOW, 8, Vector2(0, 3))
		card.add_theme_stylebox_override("panel", sb)
		section.add_child(card)
		var body := UiKit.vbox(8)
		card.add_child(body)

		var chead := UiKit.hbox(8)
		body.add_child(chead)
		chead.add_child(UiKit.badge("第 %02d 章" % order_no, ZPPalette.PANEL_SOFT, ZPPalette.TEXT_2))
		var ch_title := UiKit.label(str(ch), "H3")
		ch_title.add_theme_font_size_override("font_size", 15)
		chead.add_child(ch_title)
		chead.add_child(UiKit.spacer())
		chead.add_child(UiKit.label("%d 个实验" % in_ch.size(), "Caption"))

		for e in in_ch:
			index += 1
			var row := TextbookRow.new()
			row.setup(m, e, index)
			row.pressed.connect(_on_experiment_pressed)
			body.add_child(row)
	return section


## 章序：模块 chapter_order() 声明的顺序优先，未列出的章节按实验声明顺序追加。
func _ordered_chapters(m: LabModule, exps: Array) -> Array:
	var declared: Array = []
	for e in exps:
		var ch := str((e as Dictionary).get("chapter", ""))
		if ch != "" and not declared.has(ch):
			declared.append(ch)
	var out: Array = []
	for ch in m.chapter_order():
		var name := str(ch)
		if declared.has(name) and not out.has(name):
			out.append(name)
	for ch in declared:
		if not out.has(ch):
			out.append(ch)
	return out


func _on_experiment_pressed(module_id: String, experiment_id: String) -> void:
	var m: LabModule = AppState.get_module(module_id)
	if m == null:
		return
	if not m.is_available():
		EventBus.toast("%s即将上线，正在建设中" % m.name)
		return
	Router.navigate("lab", {"module": module_id, "experiment": experiment_id})
