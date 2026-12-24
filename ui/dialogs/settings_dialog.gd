extends VBoxContainer
## 设置对话框内容（由 Modal 承载）：界面开关与关于信息，修改即写入 user://settings.cfg。


func _ready() -> void:
	add_theme_constant_override("separation", 12)
	_build()


func _build() -> void:
	add_child(_toggle_row("显示网格", "在实验台画布上显示参考网格线", "show_grid"))
	add_child(_toggle_row("吸附到网格", "拖动器材时自动对齐到网格", "snap_to_grid"))
	add_child(_toggle_row("界面动画", "启用页面淡入、按钮弹入等过渡动效", "animations"))

	add_child(UiKit.divider())

	# 学生信息（v0.8.0）：作为实验报告抬头，仅保存在本机 user://settings.cfg
	var stu := UiKit.vbox(8)
	add_child(stu)
	stu.add_child(UiKit.label("实验报告信息", "Strong"))
	var stu_hint := UiKit.label("填写后将显示在导出的实验报告抬头（学校 / 班级 / 姓名 / 实验日期），未填写显示「—」（实验日期留空取导出当天）。", "Caption")
	UiKit.text_wrap(stu_hint)
	stu.add_child(stu_hint)
	for item in [["school", "学校", "例如：市第一中学"], ["student_class", "班级", "例如：九年级(2)班"], ["student_name", "姓名", "例如：张同学"], ["experiment_date", "实验日期", "留空则取导出当天，如 2026-12-24"]]:
		stu.add_child(_text_row(str(item[1]), str(item[0]), str(item[2])))

	add_child(UiKit.divider())

	# 学习进度（v0.11.0）：显示汇总并可清除本机进度记录
	add_child(_build_progress_section())

	add_child(UiKit.divider())

	var about := UiKit.vbox(6)
	add_child(about)
	about.add_child(UiKit.label("关于", "Strong"))
	var lines: Array[String] = [
		"版本：v%s" % AppState.APP_VERSION,
		"引擎：Godot 4.8 · GL Compatibility",
	]
	for m in AppState.get_modules():
		if m.is_available():
			lines.append("%s：已开放（%d 件器材 / %d 个实验）" % [m.name, m.apparatus.size(), m.experiments.size()])
		else:
			lines.append("%s：建设中（即将上线）" % m.name)
	for line in lines:
		about.add_child(UiKit.label(line, "Muted"))

	var foot := UiKit.hbox(8)
	add_child(foot)
	foot.add_child(UiKit.spacer())
	var close_btn := UiKit.btn("完成", "", "Primary")
	close_btn.pressed.connect(Modal.close)
	foot.add_child(close_btn)


## 学习进度（v0.11.0）：汇总本机进度并提供清除按钮。
func _build_progress_section() -> Control:
	var box := UiKit.vbox(8)
	box.add_child(UiKit.label("学习进度", "Strong"))
	var info := UiKit.label(_progress_summary(), "Caption")
	UiKit.text_wrap(info)
	box.add_child(info)
	var row := UiKit.hbox(8)
	box.add_child(row)
	var clear_btn := UiKit.btn("清除学习进度", "trash", "Ghost")
	clear_btn.tooltip_text = "清除实验库、主页与实验报告中的全部完成记录及上次实验记录（仅本机）"
	clear_btn.pressed.connect(func() -> void:
		AppState.clear_progress()
		info.text = _progress_summary()
		EventBus.toast("已清除学习进度")
	)
	row.add_child(clear_btn)
	row.add_child(UiKit.spacer())
	return box


func _progress_summary() -> String:
	var ov := AppState.overall_progress()
	# v0.12.0：上次实验记录（主页「继续上次实验」入口）
	var last := AppState.get_last_experiment()
	var tail := ""
	if not last.is_empty():
		tail = "上次实验：%s · %s。" % [str(last.get("module_name", "")), str(last.get("title", ""))]
	if int(ov.started) == 0:
		return "尚未开始实验（共 %d 个实验）。%s完成实验步骤后，实验库卡片与教材目录会显示「进行中 / 已完成」。" % [int(ov.total), tail]
	return "已开始 %d 个实验，已完成 %d 个（共 %d 个）；步骤完成 %d / %d。%s进度与上次实验仅保存在本机 user://progress.cfg。\n各板块：%s" % [
		int(ov.started), int(ov.completed), int(ov.total), int(ov.steps), int(ov.total_steps), tail, _module_breakdown(),
	]


## 各板块进度明细（v0.19.0）：「物理 1 / 5 · 化学 0 / 6 …」。
func _module_breakdown() -> String:
	var parts: Array = []
	for m in AppState.available_modules():
		var mp := AppState.module_progress(m.id)
		parts.append("%s %d / %d" % [m.short_name, int(mp.completed), int(mp.total)])
	return " · ".join(parts)


func _toggle_row(title: String, desc: String, key: String) -> Control:
	var row := UiKit.hbox(12)
	var texts := UiKit.vbox(2)
	texts.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(texts)
	texts.add_child(UiKit.label(title, "Strong"))
	texts.add_child(UiKit.label(desc, "Caption"))

	var toggle := UiKit.btn("", "", "Chip")
	toggle.toggle_mode = true
	toggle.custom_minimum_size.x = 64
	toggle.button_pressed = bool(AppState.get_setting(key, true))
	toggle.text = "开启" if toggle.button_pressed else "关闭"
	toggle.toggled.connect(func(on: bool) -> void:
		toggle.text = "开启" if on else "关闭"
		AppState.set_setting(key, on)
	)
	row.add_child(toggle)
	return row


## 文本行（v0.8.0）：标签 + 输入框，失焦或回车时写入 AppState 设置。
func _text_row(title: String, key: String, placeholder: String) -> Control:
	var row := UiKit.hbox(12)
	var lbl := UiKit.label(title, "Caption")
	lbl.custom_minimum_size.x = 44
	lbl.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(lbl)
	var edit := LineEdit.new()
	edit.placeholder_text = placeholder
	edit.text = str(AppState.get_setting(key, ""))
	edit.max_length = 40
	edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	edit.text_submitted.connect(func(t: String) -> void:
		AppState.set_setting(key, t.strip_edges())
	)
	edit.focus_exited.connect(func() -> void:
		var t := edit.text.strip_edges()
		if t != str(AppState.get_setting(key, "")):
			AppState.set_setting(key, t)
	)
	row.add_child(edit)
	return row
