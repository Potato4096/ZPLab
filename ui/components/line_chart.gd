extends Control
## 简易折线图控件：自绘圆角底板、横向网格、折线与数据点（用于 v-t 图像、温度–时间、u–v 等）。
## 轴标题与范围由 series() 字典给出：x_label / x_unit / y_label（缺省为时间 t / s 与 v），支持负值（如虚像像距）。

var points: Array = []
var title := ""
var unit := ""
var line_color: Color = ZPPalette.PHYSICS
var x_label := "t"
var x_unit := "s"
var y_label := "v"


func setup(p_title: String, p_unit: String, p_points: Array, p_color: Color = ZPPalette.PHYSICS,
		p_x_label: String = "t", p_x_unit: String = "s", p_y_label: String = "v") -> void:
	title = p_title
	unit = p_unit
	points = p_points
	line_color = p_color
	x_label = p_x_label
	x_unit = p_x_unit
	y_label = p_y_label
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
	var bottom := size.y - 26.0
	if right <= left + 10.0 or bottom <= top + 10.0:
		return

	var x_min := INF
	var x_max := -INF
	var y_min := 0.0
	var y_max := 0.0001
	for p in points:
		var pt: Vector2 = p
		x_min = minf(x_min, pt.x)
		x_max = maxf(x_max, pt.x)
		y_min = minf(y_min, pt.y)
		y_max = maxf(y_max, pt.y)
	if not is_finite(x_min) or not is_finite(x_max):
		return
	var x_span := x_max - x_min
	if x_span < 0.0001:
		x_span = 1.0
		x_max = x_min + 1.0
	var x_pad := x_span * 0.06
	x_min = maxf(0.0, x_min - x_pad)
	x_max += x_pad
	var y_span := y_max - y_min
	if y_span < 0.0001:
		y_span = 1.0
	y_max += y_span * 0.14
	if y_min < -0.0001:
		y_min -= y_span * 0.10

	for i in range(5):
		var gy := lerpf(bottom, top, float(i) / 4.0)
		draw_line(Vector2(left, gy), Vector2(right, gy), ZPPalette.GRID_MINOR, 1.0)
		draw_string(font_r, Vector2(6, gy + 4.0), "%.1f" % lerpf(y_min, y_max, float(i) / 4.0), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ZPPalette.TEXT_3)
	if y_min < -0.0001 and y_max > 0.0001:
		var zy := lerpf(bottom, top, (0.0 - y_min) / (y_max - y_min))
		draw_line(Vector2(left, zy), Vector2(right, zy), ZPPalette.BORDER_STRONG, 1.2)

	draw_line(Vector2(left, top), Vector2(left, bottom), ZPPalette.BORDER_STRONG, 1.5)
	draw_line(Vector2(left, bottom), Vector2(right, bottom), ZPPalette.BORDER_STRONG, 1.5)

	var prev := Vector2.ZERO
	for i in points.size():
		var pt2: Vector2 = points[i]
		var sx := lerpf(left, right, clampf((pt2.x - x_min) / (x_max - x_min), 0.0, 1.0))
		var sy := lerpf(bottom, top, clampf((pt2.y - y_min) / (y_max - y_min), 0.0, 1.0))
		var cur := Vector2(sx, sy)
		if i > 0:
			draw_line(prev, cur, line_color, 2.2, true)
		draw_circle(cur, 2.4, line_color)
		prev = cur

	draw_string(font_r, Vector2(12, size.y - 8.0), "%s / (%s)" % [y_label, unit if unit != "" else "?"], HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ZPPalette.TEXT_3)
	draw_string(font_r, Vector2(left, size.y - 8.0), "%s / %s   %.1f ~ %.1f %s" % [x_label, x_unit, x_min, x_max, x_unit], HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ZPPalette.TEXT_3)
