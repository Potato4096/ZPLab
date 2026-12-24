class_name ApparatusCard
extends PanelContainer
## 左侧器材库卡片：插画 + 名称 + 分类；点击添加，支持拖拽到画布。

signal add_requested(def_id: String)

var def: Dictionary = {}
var def_id := ""

var _base_style: StyleBoxFlat
var _hover_style: StyleBoxFlat


func setup(def_data: Dictionary, accent: Color) -> void:
	def = def_data
	def_id = str(def.get("id", ""))

	_base_style = ZpTheme.box(ZPPalette.PANEL, 12, 8, 8)
	ZpTheme._border(_base_style, ZPPalette.BORDER)
	_hover_style = ZpTheme.box(ZPPalette.PANEL, 12, 8, 8)
	ZpTheme._border(_hover_style, accent, 2)
	add_theme_stylebox_override("panel", _base_style)

	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	mouse_entered.connect(func() -> void: add_theme_stylebox_override("panel", _hover_style))
	mouse_exited.connect(func() -> void: add_theme_stylebox_override("panel", _base_style))

	var col := UiKit.vbox(4)
	add_child(col)

	var art := TextureRect.new()
	art.texture = UiKit.tex(str(def.get("icon", "")))
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	art.custom_minimum_size = Vector2(0, 62)
	art.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	col.add_child(art)

	var name_label := UiKit.label(str(def.get("name", "器材")), "Strong")
	name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name_label.clip_text = true
	col.add_child(name_label)

	var cat := UiKit.label(str(def.get("category", "")), "Caption")
	cat.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(cat)

	tooltip_text = "%s\n%s" % [str(def.get("name", "")), str(def.get("desc", ""))]


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		accept_event()
		add_requested.emit(def_id)


func _get_drag_data(_at_position: Vector2) -> Variant:
	var preview := PanelContainer.new()
	var sb := ZpTheme.box(ZPPalette.alpha(ZPPalette.PANEL, 0.94), 12, 8, 8)
	ZpTheme._border(sb, ZPPalette.AMBER, 2)
	preview.add_theme_stylebox_override("panel", sb)
	var art := TextureRect.new()
	art.texture = UiKit.tex(str(def.get("icon", "")))
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	art.custom_minimum_size = Vector2(72, 72)
	preview.add_child(art)
	set_drag_preview(preview)
	return {"kind": "apparatus_def", "id": def_id}
