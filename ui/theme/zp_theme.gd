class_name ZpTheme
extends RefCounted
## 构建 ZPLab 全局 Theme：浅色教学工作台 + 墨蓝顶栏 + 琥珀品牌色。
## 页面通过类型变体（theme_type_variation）或 UiKit 工厂使用，不直接硬编码样式。

static func build() -> Theme:
	var t := Theme.new()
	var f_reg := _font(400)
	var f_sem := _font(600)
	var f_bold := _font(700)
	t.default_font = f_reg
	t.default_font_size = 14
	_labels(t, f_reg, f_sem, f_bold)
	_buttons(t, f_reg, f_sem, f_bold)
	_panels(t)
	_inputs(t)
	_misc(t, f_sem)
	return t


static var _font_cache: Dictionary = {}


static func cached_font(weight: int = 400) -> Font:
	if not _font_cache.has(weight):
		_font_cache[weight] = _font(weight)
	return _font_cache[weight]


static var _base_font: FontFile = null
static var _fallback_font: FontFile = null


## 内置开源中文字体（Noto Sans SC 可变字重，SIL OFL 1.1）+ DejaVu Sans 符号回退（v0.20.1）：
## 替代原先的 SystemFont（Windows 雅黑），使 Web 导出与无雅黑环境也能正常显示中文、化学下标与符号。
static func _font(weight: int) -> FontVariation:
	if _base_font == null:
		_base_font = load("res://assets/fonts/NotoSansSC-VF.woff") as FontFile
	if _fallback_font == null:
		_fallback_font = load("res://assets/fonts/DejaVuSans.woff") as FontFile
		_fallback_font.allow_system_fallback = true
	var fv := FontVariation.new()
	fv.base_font = _base_font
	var ts := TextServerManager.get_primary_interface()
	fv.variation_opentype = {ts.name_to_tag("wght"): float(weight)}
	fv.fallbacks = [_fallback_font]
	return fv


static func box(bg: Color, radius: int = 10, pad_x: int = 0, pad_y: int = 0) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = pad_x
	sb.content_margin_right = pad_x
	sb.content_margin_top = pad_y
	sb.content_margin_bottom = pad_y
	sb.anti_aliasing = true
	return sb


static func _border(sb: StyleBoxFlat, color: Color, width: int = 1) -> StyleBoxFlat:
	sb.border_color = color
	sb.set_border_width_all(width)
	return sb


static func _side(sb: StyleBoxFlat, color: Color, side: int, width: int = 1) -> StyleBoxFlat:
	sb.border_color = color
	sb.set_border_width(side, width)
	return sb


static func _shadow(sb: StyleBoxFlat, color: Color, size: int, offset: Vector2) -> StyleBoxFlat:
	sb.shadow_color = color
	sb.shadow_size = size
	sb.shadow_offset = offset
	return sb


static func _variation(t: Theme, name: String, base: String) -> void:
	t.set_type_variation(name, base)


static func _labels(t: Theme, f_reg: Font, f_sem: Font, f_bold: Font) -> void:
	t.set_color("font_color", "Label", ZPPalette.TEXT)

	_variation(t, "H1", "Label")
	t.set_font("font", "H1", f_bold)
	t.set_font_size("font_size", "H1", 30)

	_variation(t, "H2", "Label")
	t.set_font("font", "H2", f_sem)
	t.set_font_size("font_size", "H2", 22)

	_variation(t, "H3", "Label")
	t.set_font("font", "H3", f_sem)
	t.set_font_size("font_size", "H3", 16)

	_variation(t, "Strong", "Label")
	t.set_font("font", "Strong", f_sem)
	t.set_font_size("font_size", "Strong", 14)

	_variation(t, "Muted", "Label")
	t.set_font_size("font_size", "Muted", 13)
	t.set_color("font_color", "Muted", ZPPalette.TEXT_2)

	_variation(t, "Caption", "Label")
	t.set_font_size("font_size", "Caption", 12)
	t.set_color("font_color", "Caption", ZPPalette.TEXT_2)

	_variation(t, "Overline", "Label")
	t.set_font("font", "Overline", f_sem)
	t.set_font_size("font_size", "Overline", 11)
	t.set_color("font_color", "Overline", ZPPalette.AMBER_DARK)

	_variation(t, "OnDark", "Label")
	t.set_color("font_color", "OnDark", ZPPalette.ON_DARK)

	_variation(t, "OnDarkMuted", "Label")
	t.set_color("font_color", "OnDarkMuted", ZPPalette.ON_DARK_2)


static func _btn_colors(t: Theme, type: String, fg: Color, icon_fg: Color) -> void:
	t.set_color("font_color", type, fg)
	t.set_color("font_hover_color", type, fg)
	t.set_color("font_pressed_color", type, fg)
	t.set_color("font_hover_pressed_color", type, fg)
	t.set_color("font_focus_color", type, fg)
	t.set_color("icon_normal_color", type, icon_fg)
	t.set_color("icon_hover_color", type, icon_fg)
	t.set_color("icon_pressed_color", type, icon_fg)
	t.set_color("icon_hover_pressed_color", type, icon_fg)
	t.set_color("icon_focus_color", type, icon_fg)


static func _btn_styles(
	t: Theme, type: String, bg: Color, bg_hover: Color, bg_pressed: Color,
	radius: int, pad_x: int, pad_y: int, border: Color = Color(0, 0, 0, 0), border_w: int = 0
) -> void:
	for pair in [["normal", bg], ["hover", bg_hover], ["pressed", bg_pressed], ["hover_pressed", bg_pressed], ["disabled", bg]]:
		var sb := box(pair[1], radius, pad_x, pad_y)
		if border_w > 0:
			_border(sb, border, border_w)
		t.set_stylebox(pair[0], type, sb)
	t.set_stylebox("focus", type, StyleBoxEmpty.new())


static func _buttons(t: Theme, f_reg: Font, f_sem: Font, f_bold: Font) -> void:
	# 基础按钮：白底描边
	_btn_styles(t, "Button", ZPPalette.PANEL, Color("#F4F7FB"), Color("#E7EDF5"), 10, 16, 8, ZPPalette.BORDER)
	_btn_colors(t, "Button", ZPPalette.TEXT, ZPPalette.TEXT_2)
	t.set_color("font_disabled_color", "Button", ZPPalette.TEXT_3)
	t.set_color("icon_disabled_color", "Button", ZPPalette.TEXT_3)
	t.set_constant("h_separation", "Button", 8)
	t.set_constant("icon_max_width", "Button", 18)

	# Primary：琥珀主按钮
	_variation(t, "Primary", "Button")
	_btn_styles(t, "Primary", ZPPalette.AMBER, ZPPalette.AMBER_LIGHT, ZPPalette.AMBER_DARK, 10, 18, 9)
	_btn_colors(t, "Primary", Color("#FFFFFF"), Color("#FFFFFF"))
	t.set_font("font", "Primary", f_sem)
	t.set_color("font_disabled_color", "Primary", ZPPalette.TEXT_3)
	t.set_color("icon_disabled_color", "Primary", ZPPalette.TEXT_3)

	# Ghost：透明按钮（浅色背景）
	_variation(t, "Ghost", "Button")
	_btn_styles(t, "Ghost", Color(0, 0, 0, 0), Color("#E8EEF6"), Color("#DDE5EF"), 10, 14, 8)
	_btn_colors(t, "Ghost", ZPPalette.TEXT_2, ZPPalette.TEXT_2)

	# Dark：墨蓝顶栏上的透明按钮
	_variation(t, "Dark", "Button")
	_btn_styles(t, "Dark", Color(0, 0, 0, 0), Color(1, 1, 1, 0.10), Color(1, 1, 1, 0.18), 10, 14, 8)
	_btn_colors(t, "Dark", ZPPalette.ON_DARK, ZPPalette.ON_DARK)
	t.set_color("font_disabled_color", "Dark", ZPPalette.ON_DARK_2)
	t.set_color("icon_disabled_color", "Dark", ZPPalette.ON_DARK_2)

	# Danger：危险操作
	_variation(t, "Danger", "Button")
	_btn_styles(t, "Danger", ZPPalette.DANGER_SOFT, Color("#FECACA"), Color("#FCA5A5"), 10, 16, 8)
	_btn_colors(t, "Danger", ZPPalette.DANGER, ZPPalette.DANGER)

	# Chip：筛选胶囊（可切换）
	_variation(t, "Chip", "Button")
	_btn_styles(t, "Chip", ZPPalette.PANEL, Color("#F1F5F9"), ZPPalette.NAVY, 18, 14, 6, ZPPalette.BORDER)
	_btn_colors(t, "Chip", ZPPalette.TEXT_2, ZPPalette.TEXT_2)
	t.set_color("font_pressed_color", "Chip", Color("#FFFFFF"))
	t.set_color("font_hover_pressed_color", "Chip", Color("#FFFFFF"))
	t.set_font("font", "Chip", f_reg)
	t.set_font_size("font_size", "Chip", 13)

	# Tab：面板页签（可切换）
	_variation(t, "Tab", "Button")
	_btn_styles(t, "Tab", Color(0, 0, 0, 0), Color("#F1F5F9"), ZPPalette.AMBER_SOFT, 9, 12, 7)
	_btn_colors(t, "Tab", ZPPalette.TEXT_2, ZPPalette.TEXT_2)
	t.set_color("font_pressed_color", "Tab", ZPPalette.AMBER_DARK)
	t.set_color("font_hover_pressed_color", "Tab", ZPPalette.AMBER_DARK)
	t.set_color("icon_pressed_color", "Tab", ZPPalette.AMBER_DARK)
	t.set_color("icon_hover_pressed_color", "Tab", ZPPalette.AMBER_DARK)
	t.set_font("font", "Tab", f_sem)
	t.set_font_size("font_size", "Tab", 13)

	# Icon：浅色方形图标按钮
	_variation(t, "Icon", "Button")
	_btn_styles(t, "Icon", Color(0, 0, 0, 0), Color("#E2E8F0"), Color("#CBD5E1"), 10, 8, 8)
	_btn_colors(t, "Icon", ZPPalette.TEXT_2, ZPPalette.TEXT_2)
	t.set_color("icon_hover_color", "Icon", ZPPalette.TEXT)
	t.set_color("icon_pressed_color", "Icon", ZPPalette.AMBER_DARK)

	# DarkIcon：墨蓝顶栏方形图标按钮
	_variation(t, "DarkIcon", "Button")
	_btn_styles(t, "DarkIcon", Color(0, 0, 0, 0), Color(1, 1, 1, 0.12), Color(1, 1, 1, 0.20), 10, 8, 8)
	_btn_colors(t, "DarkIcon", ZPPalette.ON_DARK, ZPPalette.ON_DARK)
	t.set_color("icon_hover_color", "DarkIcon", ZPPalette.AMBER_LIGHT)

	# Link：文字链接
	_variation(t, "Link", "Button")
	_btn_styles(t, "Link", Color(0, 0, 0, 0), Color(0, 0, 0, 0), Color(0, 0, 0, 0), 6, 4, 2)
	_btn_colors(t, "Link", ZPPalette.AMBER_DARK, ZPPalette.AMBER_DARK)


# --------------------------------------------------------------------------
# 面板
# --------------------------------------------------------------------------
static func _panels(t: Theme) -> void:
	# 基础 PanelContainer = Card
	var card := _border(box(ZPPalette.PANEL, ZPPalette.RADIUS_CARD, 18, 18), Color("#E9EEF5"))
	t.set_stylebox("panel", "PanelContainer", _shadow(card, ZPPalette.SHADOW, 10, Vector2(0, 3)))

	_variation(t, "Plain", "PanelContainer")
	t.set_stylebox("panel", "Plain", box(Color(0, 0, 0, 0), 0, 0, 0))

	_variation(t, "SideLeft", "PanelContainer")
	t.set_stylebox("panel", "SideLeft", _side(box(ZPPalette.PANEL, 0, 16, 16), ZPPalette.BORDER, SIDE_RIGHT))

	_variation(t, "SideRight", "PanelContainer")
	t.set_stylebox("panel", "SideRight", _side(box(ZPPalette.PANEL, 0, 16, 16), ZPPalette.BORDER, SIDE_LEFT))

	_variation(t, "TopBar", "PanelContainer")
	t.set_stylebox("panel", "TopBar", box(ZPPalette.NAVY, 0, 18, 10))

	_variation(t, "StatusBar", "PanelContainer")
	t.set_stylebox("panel", "StatusBar", _side(box(ZPPalette.PANEL, 0, 14, 6), ZPPalette.BORDER, SIDE_TOP))

	_variation(t, "OverlayBar", "PanelContainer")
	t.set_stylebox("panel", "OverlayBar", _shadow(_border(box(ZPPalette.PANEL, 12, 6, 6), ZPPalette.BORDER), ZPPalette.SHADOW_STRONG, 12, Vector2(0, 4)))

	_variation(t, "Toast", "PanelContainer")
	t.set_stylebox("panel", "Toast", _shadow(box(ZPPalette.NAVY, 14, 16, 10), ZPPalette.SHADOW_STRONG, 14, Vector2(0, 4)))

	_variation(t, "Dialog", "PanelContainer")
	t.set_stylebox("panel", "Dialog", _shadow(box(ZPPalette.PANEL, 18, 22, 20), ZPPalette.SHADOW_STRONG, 24, Vector2(0, 8)))

	_variation(t, "Pill", "PanelContainer")
	t.set_stylebox("panel", "Pill", box(ZPPalette.AMBER_SOFT, 10, 8, 3))

	_variation(t, "InfoBox", "PanelContainer")
	t.set_stylebox("panel", "InfoBox", _border(box(ZPPalette.AMBER_SOFT_2, 12, 12, 10), ZPPalette.AMBER_SOFT))


# --------------------------------------------------------------------------
# 输入控件
# --------------------------------------------------------------------------
static func _inputs(t: Theme) -> void:
	# LineEdit
	t.set_stylebox("normal", "LineEdit", _border(box(ZPPalette.PANEL, 10, 12, 9), ZPPalette.BORDER))
	t.set_stylebox("focus", "LineEdit", _border(box(ZPPalette.PANEL, 10, 12, 9), ZPPalette.AMBER, 2))
	t.set_stylebox("read_only", "LineEdit", box(ZPPalette.PANEL_SOFT, 10, 12, 9))
	t.set_color("font_color", "LineEdit", ZPPalette.TEXT)
	t.set_color("font_placeholder_color", "LineEdit", ZPPalette.TEXT_3)
	t.set_color("font_selected_color", "LineEdit", ZPPalette.TEXT)
	t.set_color("caret_color", "LineEdit", ZPPalette.AMBER_DARK)
	t.set_color("selection_color", "LineEdit", ZPPalette.alpha(ZPPalette.AMBER, 0.25))
	t.set_color("clear_button_color", "LineEdit", ZPPalette.TEXT_3)
	t.set_font_size("font_size", "LineEdit", 14)

	# HSlider
	t.set_stylebox("slider", "HSlider", box(Color("#E2E8F0"), 3, 0, 3))
	t.set_stylebox("grabber_area", "HSlider", box(ZPPalette.AMBER, 3, 0, 3))
	t.set_stylebox("grabber_area_highlight", "HSlider", box(ZPPalette.AMBER_LIGHT, 3, 0, 3))
	t.set_icon("grabber", "HSlider", load("res://assets/icons/slider_grabber.svg"))
	t.set_icon("grabber_highlight", "HSlider", load("res://assets/icons/slider_grabber_hl.svg"))
	t.set_icon("grabber_disabled", "HSlider", load("res://assets/icons/slider_grabber.svg"))

	# 滚动条
	for bar in ["VScrollBar", "HScrollBar"]:
		t.set_stylebox("scroll", bar, box(Color(0, 0, 0, 0), 4, 3, 3))
		t.set_stylebox("grabber", bar, box(Color("#CBD5E1"), 4, 3, 3))
		t.set_stylebox("grabber_highlight", bar, box(Color("#94A3B8"), 4, 3, 3))
		t.set_stylebox("grabber_pressed", bar, box(Color("#64748B"), 4, 3, 3))


static func _misc(t: Theme, f_sem: Font) -> void:
	t.set_stylebox("panel", "TooltipPanel", box(ZPPalette.NAVY, 8, 10, 6))
	t.set_color("font_color", "TooltipLabel", ZPPalette.ON_DARK)
	t.set_font_size("font_size", "TooltipLabel", 12)
	t.set_stylebox("background", "ProgressBar", box(Color("#E2E8F0"), 4, 0, 4))
	t.set_stylebox("fill", "ProgressBar", box(ZPPalette.AMBER, 4, 0, 4))
	t.set_color("font_color", "ProgressBar", Color("#FFFFFF"))
