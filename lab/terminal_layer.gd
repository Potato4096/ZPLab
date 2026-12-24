extends Node2D
## 器材顶层绘制层：把接线柱画在插画之上（ApparatusNode 的子节点，与器材同坐标系）。

var dots: Array = []
var highlight := ""
var _selected := false
var _state_text := ""
var _state_on := false
var _node_size := Vector2(120, 120)


func set_dots(p_dots: Array) -> void:
	dots = p_dots
	queue_redraw()


func set_state_info(text: String, on: bool, node_size: Vector2) -> void:
	if _state_text == text and _state_on == on and _node_size == node_size:
		return
	_state_text = text
	_state_on = on
	_node_size = node_size
	queue_redraw()


func set_state(p_highlight: String, p_selected: bool) -> void:
	if highlight == p_highlight and _selected == p_selected:
		return
	highlight = p_highlight
	_selected = p_selected
	queue_redraw()


func _draw() -> void:
	var font := ZpTheme.cached_font(700)
	for d in dots:
		var id := str(d.get("id", ""))
		var pos: Vector2 = d.get("pos", Vector2.ZERO)
		var col: Color = d.get("color", ZPPalette.TEXT)
		var hot := highlight == id
		if hot:
			draw_circle(pos, 13.0, ZPPalette.alpha(ZPPalette.AMBER, 0.25))
			draw_arc(pos, 12.0, 0.0, TAU, 28, ZPPalette.AMBER, 2.6, true)
		draw_circle(pos, 7.2, ZPPalette.alpha(Color.WHITE, 0.95))
		draw_circle(pos, 5.2, col)
		draw_circle(pos + Vector2(-1.4, -1.6), 1.5, ZPPalette.alpha(Color.WHITE, 0.45))
		var label := str(d.get("label", ""))
		if label != "":
			var ts := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11)
			var lp := pos + Vector2(-ts.x * 0.5, 19.0)
			draw_string_outline(font, lp, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, 3, Color(1, 1, 1, 0.9))
			draw_string(font, lp, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, col)

	# 开关状态徽标（闭合 / 断开）
	if _state_text != "":
		var f2 := ZpTheme.cached_font(700)
		var ts2 := f2.get_string_size(_state_text, HORIZONTAL_ALIGNMENT_LEFT, -1, 11)
		var w := ts2.x + 18.0
		var center := Vector2(0, -_node_size.y * 0.5 - 16.0)
		var rect := Rect2(center.x - w * 0.5, center.y - 10.0, w, 20.0)
		var sb := StyleBoxFlat.new()
		sb.bg_color = ZPPalette.CHEMISTRY_SOFT if _state_on else ZPPalette.PANEL_SOFT
		sb.border_color = ZPPalette.CHEMISTRY if _state_on else ZPPalette.BORDER_STRONG
		sb.set_border_width_all(1)
		sb.set_corner_radius_all(10)
		sb.anti_aliasing = true
		draw_style_box(sb, rect)
		var fg := Color("#047857") if _state_on else ZPPalette.TEXT_2
		draw_string(f2, Vector2(rect.position.x + 9.0, rect.position.y + 14.0), _state_text, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, fg)
