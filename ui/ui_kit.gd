class_name UiKit
extends RefCounted
## 控件 / 样式 / 图标工厂：页面只描述结构，不硬编码颜色与字体。

static var _tex_cache: Dictionary = {}


static func tex(path: String) -> Texture2D:
	if not _tex_cache.has(path):
		_tex_cache[path] = load(path)
	return _tex_cache[path]


static func icon_tex(name: String) -> Texture2D:
	return tex("res://assets/icons/%s.svg" % name)


static func icon(name: String, color: Color = ZPPalette.TEXT, size: float = 18.0) -> TextureRect:
	var tr := TextureRect.new()
	tr.texture = icon_tex(name)
	tr.modulate = color
	tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	tr.custom_minimum_size = Vector2(size, size)
	tr.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return tr


static func label(text: String, variation: String = "") -> Label:
	var l := Label.new()
	l.text = text
	if variation != "":
		l.theme_type_variation = variation
	return l


static func btn(text: String = "", icon_name: String = "", variation: String = "Soft") -> Button:
	var b := Button.new()
	b.theme_type_variation = "" if variation == "Soft" else variation
	b.text = text
	if icon_name != "":
		b.icon = icon_tex(icon_name)
	b.focus_mode = Control.FOCUS_NONE
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	return b


static func icon_btn(icon_name: String, tooltip: String = "", variation: String = "Icon") -> Button:
	var b := Button.new()
	b.theme_type_variation = variation
	b.icon = icon_tex(icon_name)
	b.tooltip_text = tooltip
	b.focus_mode = Control.FOCUS_NONE
	b.custom_minimum_size = Vector2(34, 34)
	b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	b.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	return b


static func badge(text: String, bg: Color = ZPPalette.AMBER_SOFT, fg: Color = ZPPalette.AMBER_DARK) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", ZpTheme.box(bg, 8, 8, 3))
	var l := label(text, "Caption")
	l.add_theme_color_override("font_color", fg)
	l.add_theme_font_size_override("font_size", 11)
	p.add_child(l)
	p.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	p.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p


static func panel(variation: String = "Card") -> PanelContainer:
	var p := PanelContainer.new()
	if variation != "Card":
		p.theme_type_variation = variation
	return p


static func vbox(sep: int = 8) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", sep)
	return v


static func hbox(sep: int = 8) -> HBoxContainer:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", sep)
	return h


static func spacer(expand_h: bool = true, expand_v: bool = false) -> Control:
	var c := Control.new()
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if expand_h:
		c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if expand_v:
		c.size_flags_vertical = Control.SIZE_EXPAND_FILL
	return c


static func divider(vertical: bool = false, color: Color = ZPPalette.BORDER) -> ColorRect:
	var r := ColorRect.new()
	r.color = color
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if vertical:
		r.custom_minimum_size = Vector2(1, 0)
		r.size_flags_vertical = Control.SIZE_EXPAND_FILL
	else:
		r.custom_minimum_size = Vector2(0, 1)
		r.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return r


static func margins(child: Control, left: int = 0, top: int = 0, right: int = 0, bottom: int = 0) -> MarginContainer:
	var m := MarginContainer.new()
	m.add_theme_constant_override("margin_left", left)
	m.add_theme_constant_override("margin_top", top)
	m.add_theme_constant_override("margin_right", right)
	m.add_theme_constant_override("margin_bottom", bottom)
	if child != null:
		m.add_child(child)
	return m


static func clear_children(node: Node) -> void:
	for c in node.get_children():
		node.remove_child(c)
		c.queue_free()


static func text_wrap(l: Label, min_width: float = 0.0) -> Label:
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x = min_width
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return l
