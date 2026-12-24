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
var icon_path := ""

var _sprite: Sprite2D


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

	if _sprite == null:
		_sprite = Sprite2D.new()
		add_child(_sprite)
	_apply_texture()
	queue_redraw()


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


func get_prop(key: String, fallback: Variant = null) -> Variant:
	return props.get(key, fallback)


func set_selected(v: bool) -> void:
	if selected == v:
		return
	selected = v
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
