class_name HeroBanner
extends Control
## 主页 Hero 横幅：自绘墨蓝圆角卡片与光晕，右侧叠加品牌插画。

const ART := "res://assets/brand/hero.svg"


func _ready() -> void:
	custom_minimum_size = Vector2(0, 252)
	clip_contents = true


func _notification(what: int) -> void:
	if what == NOTIFICATION_RESIZED:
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

	# 品牌插画靠右，垂直居中
	var tex := load(ART) as Texture2D
	if tex != null:
		var h := size.y - 8.0
		var w := h * float(tex.get_width()) / float(tex.get_height())
		var target := Rect2(size.x - w - 20.0, 4.0, w, h)
		draw_texture_rect(tex, target, false, Color(1, 1, 1, 0.96))
