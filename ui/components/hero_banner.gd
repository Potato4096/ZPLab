class_name HeroBanner
extends Control
## 主页 Hero 横幅：自绘墨蓝圆角卡片与光晕，右侧叠加品牌插画。

const ART := "res://assets/brand/hero.svg"

var _art: TextureRect


func _ready() -> void:
	custom_minimum_size = Vector2(0, 252)
	clip_contents = true
	_art = TextureRect.new()
	_art.texture = load(ART)
	_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_art.modulate = Color(1, 1, 1, 0.96)
	add_child(_art)
	move_child(_art, 0)
	resized.connect(_layout_art)
	_layout_art()


func _layout_art() -> void:
	if _art == null:
		return
	var h := size.y - 20.0
	var w := h * (1040.0 / 600.0)
	_art.position = Vector2(size.x - w - 24.0, 10.0)
	_art.size = Vector2(w, h)


func _notification(what: int) -> void:
	if what == NOTIFICATION_RESIZED:
		_layout_art()
		queue_redraw()


func _draw() -> void:
	var sb := StyleBoxFlat.new()
	sb.bg_color = ZPPalette.NAVY
	sb.set_corner_radius_all(20)
	sb.shadow_color = ZPPalette.SHADOW_STRONG
	sb.shadow_size = 16
	sb.shadow_offset = Vector2(0, 8)
	sb.anti_aliasing = true
	draw_style_box(sb, Rect2(Vector2.ZERO, size))

	# 柔和光晕（控制在卡片内部）
	draw_circle(Vector2(size.x - 330, 24), 96, ZPPalette.alpha(ZPPalette.AMBER, 0.13), true, -1.0, true)
	draw_circle(Vector2(size.x - 90, size.y - 16), 76, ZPPalette.alpha(ZPPalette.PHYSICS, 0.22), true, -1.0, true)
