extends Node
## 全局模态对话框服务（Autoload Modal）：半透明遮罩 + 居中 Dialog 卡片。

signal opened
signal closed

var _layer: CanvasLayer
var _root: Control
var _box: PanelContainer
var _title: Label
var _content_host: VBoxContainer
var _is_open := false


func attach(layer: CanvasLayer) -> void:
	_layer = layer
	if _root != null:
		return
	_root = Control.new()
	_root.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.theme = ZpTheme.build()
	_root.visible = false
	_layer.add_child(_root)
	_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var dim := ColorRect.new()
	dim.color = Color(0.059, 0.106, 0.176, 0.55)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(dim)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.gui_input.connect(_on_dim_input)

	var center := CenterContainer.new()
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(center)
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	_box = UiKit.panel("Dialog")
	center.add_child(_box)

	var body := UiKit.vbox(14)
	_box.add_child(body)

	var head := UiKit.hbox(10)
	body.add_child(head)
	_title = UiKit.label("", "H3")
	_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(_title)
	var close_btn := UiKit.icon_btn("close", "关闭")
	close_btn.pressed.connect(close)
	head.add_child(close_btn)

	body.add_child(UiKit.divider())

	_content_host = UiKit.vbox(12)
	body.add_child(_content_host)


func open(title: String, content: Control, width: int = 460) -> void:
	if _root == null:
		return
	_title.text = title
	UiKit.clear_children(_content_host)
	if content != null:
		_content_host.add_child(content)
	_box.custom_minimum_size.x = width
	_root.visible = true
	_is_open = true
	if AppState.get_setting("animations", true):
		_root.modulate = Color(1, 1, 1, 0)
		create_tween().tween_property(_root, "modulate:a", 1.0, 0.14)
	else:
		_root.modulate = Color.WHITE
	opened.emit()


func close() -> void:
	if not _is_open:
		return
	_is_open = false
	_root.visible = false
	closed.emit()


func is_open() -> bool:
	return _is_open


func _on_dim_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		close()


func _unhandled_key_input(event: InputEvent) -> void:
	if _is_open and event.is_action_pressed("ui_cancel"):
		close()
		get_viewport().set_input_as_handled()
