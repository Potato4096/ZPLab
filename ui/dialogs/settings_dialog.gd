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

	var about := UiKit.vbox(6)
	add_child(about)
	about.add_child(UiKit.label("关于", "Strong"))
	var physics: LabModule = AppState.get_module("physics")
	var chemistry: LabModule = AppState.get_module("chemistry")
	var lines := [
		"版本：v%s" % AppState.APP_VERSION,
		"引擎：Godot 4.8 · GL Compatibility",
		"物理板块：%s" % ("已开放，%d 件器材 / %d 个实验" % [physics.apparatus.size(), physics.experiments.size()] if physics != null else "未注册"),
		"化学板块：%s" % ("已开放" if chemistry != null and chemistry.is_available() else "建设中（即将上线）"),
	]
	for line in lines:
		about.add_child(UiKit.label(line, "Muted"))

	var foot := UiKit.hbox(8)
	add_child(foot)
	foot.add_child(UiKit.spacer())
	var close_btn := UiKit.btn("完成", "", "Primary")
	close_btn.pressed.connect(Modal.close)
	foot.add_child(close_btn)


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
