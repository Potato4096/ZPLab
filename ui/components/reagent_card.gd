class_name ReagentCard
extends PanelContainer
## 左侧药品库卡片：色样 + 名称 + 化学式 / 类别；点击后把药品加入当前选中的容器。

signal chosen(reagent_id: String)

var reagent: Dictionary = {}
var reagent_id := ""

var _base_style: StyleBoxFlat
var _hover_style: StyleBoxFlat
var _pressed := false   # v0.22.0：区分单击（加入药品）与拖动（放置试剂瓶）


func setup(def_data: Dictionary, accent: Color) -> void:
	reagent = def_data
	reagent_id = str(reagent.get("id", ""))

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

	var top := UiKit.hbox(7)
	col.add_child(top)
	var swatch := PanelContainer.new()
	var sb := ZpTheme.box(reagent.get("color", Color("#E2E8F0")), 13, 0, 0)
	ZpTheme._border(sb, ZPPalette.BORDER_STRONG)
	swatch.add_theme_stylebox_override("panel", sb)
	swatch.custom_minimum_size = Vector2(26, 26)
	swatch.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(swatch)
	var head := UiKit.vbox(0)
	head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(head)
	var name_label := UiKit.label(str(reagent.get("name", "药品")), "Strong")
	name_label.clip_text = true
	name_label.add_theme_font_size_override("font_size", 13)
	head.add_child(name_label)
	var sub := UiKit.label("%s · %s" % [str(reagent.get("formula", "")), str(reagent.get("role", ""))], "Caption")
	sub.clip_text = true
	head.add_child(sub)

	var desc := UiKit.label(str(reagent.get("desc", "")), "Caption")
	desc.add_theme_font_size_override("font_size", 11)
	UiKit.text_wrap(desc)
	col.add_child(desc)

	tooltip_text = "%s（%s）\n%s\n%s" % [str(reagent.get("name", "")), str(reagent.get("formula", "")),
		str(reagent.get("desc", "")), str(reagent.get("note", ""))]


func _gui_input(event: InputEvent) -> void:
	# v0.22.0：改为松开鼠标时触发（按住拖动可把药品瓶放到画布上，不影响单击加入）
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_pressed = true
		elif _pressed:
			_pressed = false
			accept_event()
			chosen.emit(reagent_id)


## v0.22.0 自由沙盘：拖动药品卡片到画布，放置该药品的试剂瓶。
func _get_drag_data(_at_position: Vector2) -> Variant:
	_pressed = false
	var preview := PanelContainer.new()
	var sb := ZpTheme.box(ZPPalette.alpha(ZPPalette.PANEL, 0.94), 12, 8, 8)
	ZpTheme._border(sb, ZPPalette.AMBER, 2)
	preview.add_theme_stylebox_override("panel", sb)
	var row := UiKit.hbox(8)
	preview.add_child(row)
	var swatch := PanelContainer.new()
	var ssb := ZpTheme.box(reagent.get("color", Color("#E2E8F0")), 13, 0, 0)
	ZpTheme._border(ssb, ZPPalette.BORDER_STRONG)
	swatch.add_theme_stylebox_override("panel", ssb)
	swatch.custom_minimum_size = Vector2(28, 28)
	swatch.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(swatch)
	row.add_child(UiKit.label(str(reagent.get("name", "药品")), "Strong"))
	set_drag_preview(preview)
	return {"kind": "reagent", "id": reagent_id}
