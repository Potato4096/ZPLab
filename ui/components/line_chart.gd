extends Control
## 简易折线图控件：自绘圆角底板、横向网格、折线与数据点（用于 v-t 图像等）。

var points: Array = []
var title := ""
var unit := ""
var line_color: Color = ZPPalette.PHYSICS


func setup(p_title: String, p_unit: String, p_points: Array, p_color: Color = ZPPalette.PHYSICS) -> void:
	title = p_title
	unit = p_unit
	points = p_points
	line_color = p_color
	custom_minimum_size = Vector2(0, 156)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	queue_redraw()


func _draw() -> void:
	var sb := StyleBoxFlat.new()
	sb.bg_color = ZPPalette.PANEL_SOFT
	sb.border_color = ZPPalette.BORDER
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(12)
	sb.anti_aliasing = true
	draw_style_box(sb, Rect2(Vector2.ZERO, size))

	var font_b := ZpTheme.cached_font(600)
	var font_r := ZpTheme.cached_font(400)
	draw_string(font_b, Vector2(12, 20), title, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, ZPPalette.TEXT)
	if points.size() < 2:
		draw_string(font_r, Vector2(12, 46), "数据点不足，继续运行模拟后显示图像", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, ZPPalette.TEXT_3)
		return

	var left := 42.0
	var right := size.x - 14.0
	var top := 36.0
	var bottom := size.y - 24.0
	if right <= left + 10.0 or bottom <= top + 10.0:
		return

	var max_t := 0.001
	var max_v := 0.0001
	for p in points:
		var pt: Vector2 = p
		max_t = maxf(max_t, pt.x)
		max_v = maxf(max_v, pt.y)
	max_v *= 1.18

	for i in range(5):
		var gy := lerpf(bottom, top, float(i) / 4.0)
		draw_line(Vector2(left, gy), Vector2(right, gy), ZPPalette.GRID_MINOR, 1.0)
		draw_string(font_r, Vector2(6, gy + 4.0), "%.1f" % (max_v * float(i) / 4.0), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ZPPalette.TEXT_3)

	draw_line(Vector2(left, top), Vector2(left, bottom), ZPPalette.BORDER_STRONG, 1.5)
	draw_line(Vector2(left, bottom), Vector2(right, bottom), ZPPalette.BORDER_STRONG, 1.5)

	var prev := Vector2.ZERO
	for i in points.size():
		var pt: Vector2 = points[i]
		var sx := lerpf(left, right, clampf(pt.x / max_t, 0.0, 1.0))
		var sy := lerpf(bottom, top, clampf(pt.y / max_v, 0.0, 1.0))
		var cur := Vector2(sx, sy)
		if i > 0:
			draw_line(prev, cur, line_color, 2.2, true)
		draw_circle(cur, 2.4, line_color)
		prev = cur

	draw_string(font_r, Vector2(12, size.y - 7.0), "v / (%s)" % unit, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ZPPalette.TEXT_3)
	draw_string(font_r, Vector2(left, size.y - 7.0), "t / s    0 ~ %.2f s" % max_t, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ZPPalette.TEXT_3)
