class_name HomePage
extends Control
## 主页：品牌顶栏、Hero 横幅、学科板块卡片、推荐实验、通用能力标签与页脚。全部数据来自 AppState 模块注册表。


var _modules_rebuild_queued := false


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_build()
	EventBus.module_registered.connect(_on_module_registered)


## Web 按需分包挂载完成后合并刷新首页板块卡片（同一帧多个模块只重建一次）
func _on_module_registered(_m: LabModule) -> void:
	if _modules_rebuild_queued or not is_inside_tree():
		return
	_modules_rebuild_queued = true
	call_deferred("_flush_modules_rebuild")


func _flush_modules_rebuild() -> void:
	_modules_rebuild_queued = false
	if is_inside_tree() and is_visible_in_tree():
		on_shown()


## 页面缓存复用（v0.11.0）：再次进入主页时重建内容，刷新学习进度条与板块完成数。
func on_shown() -> void:
	for c in get_children():
		remove_child(c)
		c.queue_free()
	_build()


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

	var column := UiKit.vbox(22)
	var margin := UiKit.margins(column, 48, 26, 48, 32)
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(margin)

	column.add_child(_build_hero())
	column.add_child(_build_modules())
	column.add_child(_build_progress())
	column.add_child(_build_recommended())
	column.add_child(_build_capabilities())
	column.add_child(_build_footer())


func _build_topbar() -> Control:
	var bar := PanelContainer.new()
	var sb := ZpTheme.box(ZPPalette.PANEL, 0, 32, 10)
	sb.border_color = ZPPalette.BORDER
	sb.border_width_bottom = 1
	bar.add_theme_stylebox_override("panel", sb)

	var row := UiKit.hbox(12)
	bar.add_child(row)

	var logo := TextureRect.new()
	logo.texture = UiKit.tex("res://assets/brand/logo.svg")
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	logo.custom_minimum_size = Vector2(40, 40)
	logo.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(logo)

	var brand := UiKit.vbox(0)
	brand.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_child(brand)
	brand.add_child(UiKit.label("扎啤实验室", "H3"))
	brand.add_child(UiKit.label("ZPLab · 中学物理化学虚拟实验室", "Caption"))

	row.add_child(UiKit.spacer())

	var lib_btn := UiKit.btn("实验库", "library", "Ghost")
	lib_btn.pressed.connect(func() -> void: Router.navigate("library"))
	row.add_child(lib_btn)

	var set_btn := UiKit.icon_btn("settings", "设置")
	set_btn.pressed.connect(_open_settings)
	row.add_child(set_btn)
	return bar


func _build_hero() -> Control:
	var hero := HeroBanner.new()
	var margin := UiKit.margins(UiKit.hbox(0), 40, 34, 380, 34)
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hero.add_child(margin)
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var left := UiKit.vbox(12)
	left.alignment = BoxContainer.ALIGNMENT_CENTER
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	(margin.get_child(0) as HBoxContainer).add_child(left)

	var over := UiKit.label("ZPLAB · 虚拟仿真教学实验室", "Overline")
	over.add_theme_color_override("font_color", ZPPalette.AMBER_LIGHT)
	left.add_child(over)

	var title := UiKit.label("把整个实验室搬进屏幕", "H1")
	title.add_theme_color_override("font_color", ZPPalette.ON_DARK)
	title.add_theme_font_size_override("font_size", 34)
	left.add_child(title)

	var sub := UiKit.label("拖拽真实器材、调节参数、运行模拟、自动记录数据——从力学、电路、光学、热学、声学到化学。", "Muted")
	sub.add_theme_color_override("font_color", ZPPalette.ON_DARK_2)
	sub.add_theme_font_size_override("font_size", 14)
	UiKit.text_wrap(sub, 480)
	left.add_child(sub)

	var actions := UiKit.hbox(10)
	left.add_child(actions)
	actions.add_child(UiKit.spacer())
	var physics := AppState.get_module("physics")
	var circuits := AppState.get_module("circuits")
	var browse_btn := UiKit.btn("浏览实验库", "library", "Dark")
	browse_btn.pressed.connect(func() -> void: Router.navigate("library"))
	# 继续上次实验（v0.12.0）：有最近进入的实验时，Hero 主按钮直达该实验
	var last := AppState.get_last_experiment()
	if not last.is_empty():
		var cont_btn := UiKit.btn("继续上次实验：%s" % str(last.get("title", "")), "play", "Primary")
		cont_btn.tooltip_text = "%s · 继续上次实验" % str(last.get("module_name", ""))
		cont_btn.pressed.connect(func() -> void: _continue_last(last))
		actions.add_child(cont_btn)
		if circuits != null and circuits.is_available():
			var cir_btn_dark := UiKit.btn("进入电路实验室", "circuit", "Dark")
			cir_btn_dark.pressed.connect(func() -> void: _on_module_hero_pressed("circuits"))
			actions.add_child(cir_btn_dark)
		else:
			var start_btn_dark := UiKit.btn("进入物理实验室", "atom", "Dark")
			start_btn_dark.pressed.connect(func() -> void: _enter_module(physics))
			actions.add_child(start_btn_dark)
		actions.add_child(browse_btn)
		actions.add_child(UiKit.spacer())
		return hero
	var start_btn := UiKit.btn("进入物理实验室", "play", "Primary")
	start_btn.pressed.connect(func() -> void: _on_module_hero_pressed("physics"))
	actions.add_child(start_btn)
	if circuits != null and circuits.is_available():
		var cir_btn := UiKit.btn("进入电路实验室", "circuit", "Dark")
		cir_btn.pressed.connect(func() -> void: _on_module_hero_pressed("circuits"))
		actions.add_child(cir_btn)
	actions.add_child(browse_btn)
	actions.add_child(UiKit.spacer())
	return hero


func _build_modules() -> Control:
	var wrap := UiKit.vbox(12)
	var head := UiKit.hbox(8)
	head.add_child(UiKit.label("学科板块", "H2"))
	head.add_child(UiKit.spacer())
	var open_count := 0
	for m in AppState.get_modules():
		if m.is_available():
			open_count += 1
	head.add_child(UiKit.label("已开放 %d 个板块 · 更多将陆续上线" % open_count, "Caption"))
	wrap.add_child(head)

	# 第 4 个板块起两列排布；超过 4 个板块时三列，保持所有板块卡片在首屏完整可见
	var mod_count := AppState.get_modules().size()
	var row := GridContainer.new()
	if mod_count > 4:
		row.columns = 3
	elif mod_count > 3:
		row.columns = 2
	else:
		row.columns = maxi(mod_count, 1)
	row.add_theme_constant_override("h_separation", 16)
	row.add_theme_constant_override("v_separation", 16)
	wrap.add_child(row)
	for m in AppState.get_modules():
		row.add_child(_module_card(m))
	return wrap


func _module_card(m: LabModule) -> Control:
	var card := PanelContainer.new()
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var body := UiKit.vbox(10)
	card.add_child(body)

	var head := UiKit.hbox(12)
	body.add_child(head)

	var icon_bg := PanelContainer.new()
	icon_bg.add_theme_stylebox_override("panel", ZpTheme.box(ZPPalette.alpha(m.accent, 0.12), 12, 10, 10))
	head.add_child(icon_bg)
	icon_bg.add_child(UiKit.icon(m.icon.get_file().get_basename(), m.accent, 26))

	var names := UiKit.vbox(2)
	names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(names)
	names.add_child(UiKit.label(m.name, "H3"))
	names.add_child(UiKit.label(m.tagline, "Caption"))

	if m.is_available():
		head.add_child(UiKit.badge("已开放", ZPPalette.AMBER_SOFT, ZPPalette.AMBER_DARK))
	else:
		head.add_child(UiKit.badge("即将上线", Color("#EEF2F7"), ZPPalette.TEXT_2))

	var desc := UiKit.label(m.description, "Muted")
	UiKit.text_wrap(desc)
	body.add_child(desc)

	var foot := UiKit.hbox(10)
	body.add_child(foot)
	foot.add_child(UiKit.label("器材 %d 件" % m.apparatus.size(), "Caption"))
	foot.add_child(UiKit.label("·", "Caption"))
	foot.add_child(UiKit.label("实验 %d 个" % m.experiments.size(), "Caption"))
	var mp := AppState.module_progress(m.id)
	if int(mp.completed) > 0:
		foot.add_child(UiKit.label("·", "Caption"))
		foot.add_child(UiKit.label("已完成 %d" % int(mp.completed), "Caption"))
	foot.add_child(UiKit.spacer())

	var btn_text := "进入实验室" if m.is_available() else "敬请期待"
	var btn := UiKit.btn(btn_text, "chevron_right" if m.is_available() else "clock", "Primary" if m.is_available() else "Ghost")
	btn.disabled = not m.is_available()
	btn.pressed.connect(func() -> void: _enter_module(m))
	foot.add_child(btn)
	return card


## 学习进度条（v0.11.0）：按全部已开放板块的步骤完成度汇总，未开始时给出引导文案。
func _build_progress() -> Control:
	var ov := AppState.overall_progress()
	var card := PanelContainer.new()
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var col := UiKit.vbox(8)
	card.add_child(col)
	var row := UiKit.hbox(12)
	col.add_child(row)
	row.add_child(UiKit.icon("star", ZPPalette.SUCCESS if int(ov.completed) > 0 else ZPPalette.AMBER_DARK, 18))
	row.add_child(UiKit.label("学习进度", "Strong"))
	var pb := ProgressBar.new()
	pb.show_percentage = false
	pb.min_value = 0.0
	pb.max_value = maxf(1.0, float(int(ov.total_steps)))
	pb.value = float(int(ov.steps))
	pb.custom_minimum_size = Vector2(260, 8)
	pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pb.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	pb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(pb)
	var text := ""
	if int(ov.started) == 0:
		text = "尚未开始实验 · 共 %d 个实验，完成步骤进度会自动记录" % int(ov.total)
	elif int(ov.completed) >= int(ov.total):
		text = "全部 %d 个实验已完成（%d / %d 步骤）" % [int(ov.total), int(ov.steps), int(ov.total_steps)]
	else:
		text = "已开始 %d 个 · 已完成 %d 个 · 共 %d 个实验（步骤 %d / %d）" % [
			int(ov.started), int(ov.completed), int(ov.total), int(ov.steps), int(ov.total_steps),
		]
	row.add_child(UiKit.label(text, "Caption"))
	# 学习进度按板块统计（v0.19.0）：每个已开放板块的已完成 / 实验总数
	var mods := UiKit.hbox(14)
	col.add_child(mods)
	mods.add_child(UiKit.label("各板块", "Caption"))
	for m in AppState.available_modules():
		var mp := AppState.module_progress(m.id)
		var item := UiKit.hbox(5)
		var dot := ColorRect.new()
		dot.color = m.accent
		dot.custom_minimum_size = Vector2(8, 8)
		dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		item.add_child(dot)
		item.add_child(UiKit.label("%s %d / %d" % [m.short_name, int(mp.completed), int(mp.total)], "Caption"))
		mods.add_child(item)
	return card


func _build_recommended() -> Control:
	var wrap := UiKit.vbox(12)
	var head := UiKit.hbox(8)
	head.add_child(UiKit.label("推荐实验", "H2"))
	head.add_child(UiKit.spacer())
	var more := UiKit.btn("查看全部", "chevron_right", "Link")
	more.pressed.connect(func() -> void: Router.navigate("library"))
	head.add_child(more)
	wrap.add_child(head)

	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 16)
	grid.add_theme_constant_override("v_separation", 16)
	wrap.add_child(grid)

	var count := 0
	for m in AppState.get_modules():
		for exp in m.experiments:
			if count >= 3:
				break
			var card := ExperimentCard.new()
			card.setup(m, exp)
			card.pressed.connect(_on_experiment_pressed)
			grid.add_child(card)
			count += 1
	return wrap


func _build_capabilities() -> Control:
	var card := PanelContainer.new()
	var row := UiKit.hbox(12)
	card.add_child(row)
	row.add_child(UiKit.icon("sparkles", ZPPalette.AMBER_DARK, 18))
	row.add_child(UiKit.label("通用能力", "Strong"))
	row.add_child(UiKit.label("所有板块共享", "Caption"))
	row.add_child(UiKit.spacer())
	for label in ["拖拽器材", "参数调节", "撤销重做", "步骤引导", "数据记录", "存档读档"]:
		row.add_child(UiKit.badge(label, ZPPalette.PANEL_SOFT, ZPPalette.TEXT_2))
	return card


func _build_footer() -> Control:
	var row := UiKit.hbox(8)
	row.add_child(UiKit.spacer())
	var open_count := AppState.available_modules().size()
	var total_count := AppState.get_modules().size()
	row.add_child(UiKit.label("扎啤实验室 ZPLab v%s · Godot 4.8 · 已开放 %d / %d 个学科板块" % [AppState.APP_VERSION, open_count, total_count], "Caption"))
	row.add_child(UiKit.spacer())
	return row


func _on_module_hero_pressed(module_id: String) -> void:
	var m := AppState.get_module(module_id)
	if m != null:
		_enter_module(m)
		return
	var ok: bool = await AppState.ensure_module_ready(module_id)
	if ok:
		_enter_module(AppState.get_module(module_id))


func _continue_last(last: Dictionary) -> void:
	var m := AppState.get_module(str(last.get("module", "")))
	if m == null or not m.is_available():
		EventBus.toast("上次的实验暂不可用")
		return
	Router.navigate("lab", {"module": m.id, "experiment": str(last.get("experiment", ""))})


func _enter_module(m: LabModule) -> void:
	if m == null:
		return
	if not m.is_available():
		EventBus.toast("%s即将上线，正在建设中" % m.name)
		return
	var exp_id := ""
	if not m.experiments.is_empty():
		exp_id = str(m.experiments[0].get("id", ""))
	Router.navigate("lab", {"module": m.id, "experiment": exp_id})


func _on_experiment_pressed(module_id: String, experiment_id: String) -> void:
	var m: LabModule = AppState.get_module(module_id)
	if m == null:
		return
	if not m.is_available():
		EventBus.toast("%s即将上线，正在建设中" % m.name)
		return
	Router.navigate("lab", {"module": module_id, "experiment": experiment_id})


func _open_settings() -> void:
	var dialog_script = load("res://ui/dialogs/settings_dialog.gd")
	if dialog_script == null:
		return
	var dlg = dialog_script.new()
	Modal.open("设置", dlg, 460)
