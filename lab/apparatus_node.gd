class_name ApparatusNode
extends Node2D
## 实验台上的器材实例：负责插画显示、名称标签、选中框与参数存取。

var def: Dictionary = {}
var def_id := ""
var title := ""
var category := ""
var size := Vector2(120, 120)
var props: Dictionary = {}
var selected := false
const TerminalLayerScript = preload("res://lab/terminal_layer.gd")

var icon_path := ""
var solver_overlay: Dictionary = {}
var terminals: Array = []

var _sprite: Sprite2D
var _term_layer: Node2D
var _glow := 0.0
var _highlight_terminal := ""
var _highlighted := false


func setup(def_data: Dictionary, initial_props: Dictionary = {}) -> void:
	def = def_data
	def_id = str(def.get("id", ""))
	title = str(def.get("name", "器材"))
	category = str(def.get("category", ""))
	size = def.get("size", Vector2(120, 120))
	icon_path = str(def.get("icon", ""))
	props = {}
	for p in def.get("props", []):
		props[str(p.get("key", ""))] = p.get("value", 0.0)
	for k in initial_props.keys():
		if props.has(k):
			props[k] = initial_props[k]
		else:
			props[k] = initial_props[k]

	terminals = []
	for t in def.get("terminals", []):
		var item: Dictionary = (t as Dictionary).duplicate()
		item["id"] = str(item.get("id", ""))
		item["pos"] = item.get("pos", Vector2.ZERO)
		terminals.append(item)

	if _sprite == null:
		_sprite = Sprite2D.new()
		add_child(_sprite)
	if _term_layer == null:
		_term_layer = TerminalLayerScript.new()
		add_child(_term_layer)
	_term_layer.call("set_dots", terminals)
	_apply_texture()
	_refresh_state_badge()
	queue_redraw()


func _refresh_state_badge() -> void:
	if _term_layer == null:
		return
	var has_closed := false
	for p in def.get("props", []):
		if str(p.get("key", "")) == "closed":
			has_closed = true
	if has_closed:
		var on := bool(props.get("closed", false))
		_term_layer.call("set_state_info", "闭合" if on else "断开", on, size)
		if _glow <= 0.001 and _sprite != null:
			_sprite.modulate = Color(0.9, 1.0, 0.92) if on else Color.WHITE
	else:
		_term_layer.call("set_state_info", "", false, size)


## 接线柱局部坐标；不存在返回 Vector2.ZERO。
func terminal_local(terminal_id: String) -> Vector2:
	for t in terminals:
		if str(t.get("id", "")) == terminal_id:
			return t.get("pos", Vector2.ZERO)
	return Vector2.ZERO


func terminal_has(terminal_id: String) -> bool:
	for t in terminals:
		if str(t.get("id", "")) == terminal_id:
			return true
	return false


## 接线柱在画布世界坐标中的位置（跟随器材移动与弹入缩放）。
func terminal_world(terminal_id: String) -> Vector2:
	return position + terminal_local(terminal_id) * scale


## 返回距世界坐标 point 最近且在半径内的接线柱 id，找不到返回空串。
func hit_terminal(world_point: Vector2, radius: float = 14.0) -> String:
	var best := ""
	var best_d := radius
	for t in terminals:
		var id := str(t.get("id", ""))
		var p := terminal_world(id)
		var d := p.distance_to(world_point)
		if d <= best_d:
			best_d = d
			best = id
	return best


func set_terminal_highlight(terminal_id: String) -> void:
	if _highlight_terminal == terminal_id:
		return
	_highlight_terminal = terminal_id
	if _term_layer != null:
		_term_layer.call("set_state", _highlight_terminal, _highlighted)


func _apply_texture() -> void:
	if _sprite == null:
		return
	var tex: Texture2D = load(icon_path) if icon_path != "" else null
	_sprite.texture = tex
	if tex != null:
		var ts := Vector2(tex.get_width(), tex.get_height())
		var k: float = min(size.x / max(ts.x, 1.0), size.y / max(ts.y, 1.0))
		_sprite.scale = Vector2(k, k)
		_sprite.position = Vector2.ZERO


func prop_defs() -> Array:
	return def.get("props", [])


func set_prop(key: String, value: Variant) -> void:
	props[key] = value
	if key == "closed":
		_refresh_state_badge()


func get_prop(key: String, fallback: Variant = null) -> Variant:
	return props.get(key, fallback)


func set_selected(v: bool) -> void:
	if selected == v:
		return
	selected = v
	_highlighted = v
	if _term_layer != null:
		_term_layer.call("set_state", _highlight_terminal, _highlighted)
	queue_redraw()


func set_solver_overlay(data: Dictionary) -> void:
	if solver_overlay == data:
		return
	solver_overlay = data
	set_glow(float(data.get("glow", 0.0)))
	queue_redraw()


## 自发光强度（0 = 不发光；1 约为额定功率时的亮度）。
func set_glow(value: float) -> void:
	var g := clampf(value, 0.0, 1.4)
	if absf(g - _glow) < 0.005:
		return
	_glow = g
	if _sprite != null:
		_sprite.modulate = Color(1.0 + 0.3 * g, 1.0 + 0.24 * g, 1.0 - 0.12 * g)
	queue_redraw()


func hit_test(world_point: Vector2) -> bool:
	var half := size * 0.5 + Vector2(6, 6)
	var local := world_point - position
	return absf(local.x) <= half.x and absf(local.y) <= half.y


func serialize() -> Dictionary:
	return {
		"def": def_id,
		"pos": [position.x, position.y],
		"props": props.duplicate(),
	}


func play_pop_in() -> void:
	if not AppState.get_setting("animations", true):
		return
	scale = Vector2(0.82, 0.82)
	var tw := create_tween()
	tw.set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(self, "scale", Vector2.ONE, 0.16)


func _draw() -> void:
	var half := size * 0.5
	if _glow > 0.02:
		_draw_glow()
	if selected:
		var rect := Rect2(-half - Vector2(8, 8), size + Vector2(16, 16))
		var sb := StyleBoxFlat.new()
		sb.bg_color = ZPPalette.alpha(ZPPalette.AMBER, 0.07)
		sb.border_color = ZPPalette.AMBER
		sb.set_border_width_all(2)
		sb.set_corner_radius_all(12)
		sb.anti_aliasing = true
		draw_style_box(sb, rect)
		# 四角手柄
		var hs := 8.0
		for corner in [rect.position, Vector2(rect.end.x, rect.position.y), rect.end, Vector2(rect.position.x, rect.end.y)]:
			var h := Rect2(corner - Vector2(hs, hs) * 0.5, Vector2(hs, hs))
			draw_rect(h, Color.WHITE, true)
			draw_rect(h, ZPPalette.AMBER, false, 1.5)

	# 名称标签
	var font := ZpTheme.cached_font(700 if selected else 600)
	var fs := 12
	var text_size := font.get_string_size(title, HORIZONTAL_ALIGNMENT_LEFT, -1, fs)
	var label_pos := Vector2(-text_size.x * 0.5, half.y + 19.0)
	if selected:
		var bg := Rect2(label_pos.x - 6, label_pos.y - 12, text_size.x + 12, text_size.y + 4)
		var sb2 := StyleBoxFlat.new()
		sb2.bg_color = ZPPalette.AMBER_SOFT
		sb2.set_corner_radius_all(6)
		sb2.anti_aliasing = true
		draw_style_box(sb2, bg)
		draw_string(font, label_pos, title, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, ZPPalette.AMBER_DARK)
	else:
		draw_string_outline(font, label_pos, title, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, 3, Color(1, 1, 1, 0.85))
		draw_string(font, label_pos, title, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, ZPPalette.TEXT_2)

	if not solver_overlay.is_empty():
		_draw_solver_overlay()


func _draw_glow() -> void:
	var g := clampf(_glow, 0.0, 1.3)
	var c := Vector2(0, -size.y * 0.1)
	var base := maxf(size.x, size.y)
	for i in 5:
		var r := base * (0.44 + 0.13 * i + 0.1 * g)
		var a := g * (0.15 - 0.026 * i)
		draw_circle(c, r, Color(1.0, 0.82, 0.32, a))


func _draw_solver_overlay() -> void:
	var half := size * 0.5
	for v in solver_overlay.get("vectors", []):
		var origin: Vector2 = v.get("origin", Vector2.ZERO)
		var dir: Vector2 = v.get("dir", Vector2.DOWN)
		if dir.length() < 0.001:
			continue
		dir = dir.normalized()
		var frac := clampf(float(v.get("frac", 0.5)), 0.0, 1.25)
		var length := 16.0 + 32.0 * frac
		var col: Color = v.get("color", ZPPalette.DANGER)
		var end := origin + dir * length
		draw_line(origin, end, col, 2.6, true)
		var side := Vector2(-dir.y, dir.x)
		var base := end - dir * 9.0
		draw_colored_polygon(PackedVector2Array([end, base + side * 4.6, base - side * 4.6]), col)
		var label := str(v.get("label", ""))
		if label != "":
			var font := ZpTheme.cached_font(700)
			var ts := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11)
			var lpos := end + dir * 10.0 + Vector2(-ts.x * 0.5, 4.0)
			draw_string_outline(font, lpos, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, 3, Color(1, 1, 1, 0.92))
			draw_string(font, lpos, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, col)

	var readout := str(solver_overlay.get("readout", ""))
	var warning := str(solver_overlay.get("warning", ""))
	var top_y := -half.y - 20.0
	if readout != "":
		_draw_pill(readout, Vector2(0, -half.y - 40.0), ZPPalette.AMBER_SOFT_2, ZPPalette.AMBER, ZPPalette.AMBER_DARK)
		top_y = -half.y - 42.0
	if warning != "":
		_draw_pill(warning, Vector2(0, -half.y - 66.0), ZPPalette.DANGER_SOFT, ZPPalette.DANGER, ZPPalette.DANGER)


func _draw_pill(text: String, center: Vector2, bg: Color, border: Color, fg: Color) -> void:
	var font := ZpTheme.cached_font(600)
	var ts := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12)
	var w := ts.x + 16.0
	var h := 20.0
	var rect := Rect2(center.x - w * 0.5, center.y - h * 0.5, w, h)
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(10)
	sb.anti_aliasing = true
	draw_style_box(sb, rect)
	draw_string(font, Vector2(rect.position.x + 8.0, rect.position.y + 14.5), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, fg)
