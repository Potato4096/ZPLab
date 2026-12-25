class_name ApparatusNode
extends Node2D
## 实验台上的器材实例：负责插画显示、名称标签、选中框与参数存取。
## 动态现象层（溶液颜色 / 气泡 / 沉淀 / 析出铜 / 火焰）由求解器 overlay 的 "chem" 字段驱动，按器材轮廓自绘。

class ChemLayer extends Node2D:
	## 容器几何预设（v0.26.0 C1）：以 160 逻辑网格中心为原点的液体 / 内容物绘制区域，
	## shape 支持 rect（圆角矩形）/ conical（锥形瓶）/ bowl（圆底烧瓶 / 蒸发皿）/ funnel（漏斗）。
	## 新增容器只需在此登记几何或由器材定义直接传 vessel 字典。
	const VESSEL_PRESETS := {
		"beaker": {"shape": "rect", "l": -40.0, "r": 40.0, "t": -46.0, "b": 56.0, "rad": 16.0},
		"test_tube": {"shape": "rect", "l": -16.0, "r": 16.0, "t": -50.0, "b": 48.0, "rad": 16.0},
		"wide_mouth_bottle": {"shape": "rect", "l": -28.0, "r": 28.0, "t": -18.0, "b": 52.0, "rad": 12.0},
		"narrow_mouth_bottle": {"shape": "rect", "l": -35.0, "r": 35.0, "t": -8.0, "b": 52.0, "rad": 12.0},
		"conical_flask": {"shape": "conical", "l": -38.0, "r": 38.0, "t": -32.0, "b": 54.0, "top_w": 9.0, "rad": 10.0, "fill": 0.5},
		"round_flask": {"shape": "bowl", "l": -37.0, "r": 37.0, "t": -21.0, "b": 53.0, "cx": 0.0, "cy": 16.0, "rx": 37.0, "ry": 37.0, "rad": 28.0, "fill": 0.6},
		"measuring_cylinder": {"shape": "rect", "l": -12.0, "r": 12.0, "t": -50.0, "b": 44.0, "rad": 4.0},
		"gas_jar": {"shape": "rect", "l": -29.0, "r": 29.0, "t": -30.0, "b": 52.0, "rad": 8.0},
		"water_trough": {"shape": "rect", "l": -54.0, "r": 54.0, "t": 8.0, "b": 54.0, "rad": 8.0},
		"evaporating_dish": {"shape": "bowl", "l": -46.0, "r": 46.0, "t": 18.0, "b": 52.0, "cx": 0.0, "cy": 18.0, "rx": 46.0, "ry": 34.0, "rad": 18.0, "fill": 0.3},
		"funnel": {"shape": "funnel", "l": -36.0, "r": 36.0, "t": -40.0, "cone_b": 10.0, "stem_w": 5.0, "b": 64.0, "rad": 4.0, "fill": 0.3, "filter": true},
		"watch_glass": {"shape": "bowl", "l": -50.0, "r": 50.0, "t": -32.0, "b": 36.0, "cx": 0.0, "cy": 2.0, "rx": 48.0, "ry": 34.0, "rad": 18.0, "fill": 0.32},
		"spot_plate": {"shape": "spot_plate"},
	}
	var overlay: Dictionary = {}
	var box := Vector2(120, 120)
	var vessel := ""
	var vessel_geom: Dictionary = {}
	var phase := 0.0

	func setup_vessel(v: Variant, filter_layer: bool = false) -> void:
		vessel = ""
		vessel_geom = {}
		if v is Dictionary:
			vessel_geom = (v as Dictionary).duplicate(true)
		elif v is String:
			vessel = str(v)
			if VESSEL_PRESETS.has(vessel):
				vessel_geom = (VESSEL_PRESETS[vessel] as Dictionary).duplicate(true)
		if filter_layer:
			vessel_geom["filter"] = true

	func _draw() -> void:
		var sw: Dictionary = overlay.get("swatch", {})
		if not sw.is_empty():
			_draw_swatch(sw)
		var rays: Array = overlay.get("rays", [])
		for r in rays:
			_draw_ray(r)
		var marks: Array = overlay.get("optics_marks", [])
		for m in marks:
			_draw_optics_mark(m)
		var wave: Dictionary = overlay.get("wave", {})
		if not wave.is_empty():
			_draw_wave(wave)
		var ring: Dictionary = overlay.get("ring", {})
		if not ring.is_empty():
			_draw_ring(ring)
		var spin: Dictionary = overlay.get("spin", {})
		if not spin.is_empty():
			_draw_spin(spin)
		var led: Dictionary = overlay.get("led", {})
		if not led.is_empty():
			_draw_led(led)
		var chem: Dictionary = overlay.get("chem", {})
		if chem.is_empty():
			return
		var effect := str(chem.get("effect", ""))
		var u := minf(box.x, box.y) / 160.0
		if effect == "lamp":
			_draw_flame(u)
			return
		if not vessel_geom.is_empty():
			_draw_vessel(chem)

	func _draw_ray(r: Dictionary) -> void:
		var pts: Array = r.get("points", [])
		if pts.size() < 2:
			return
		var color: Color = r.get("color", Color("#F59E0B"))
		var width := float(r.get("width", 2.0))
		var dashed := bool(r.get("dashed", false))
		for i in pts.size() - 1:
			var a: Vector2 = pts[i]
			var b: Vector2 = pts[i + 1]
			if b.distance_to(a) < 0.01:
				continue
			if dashed:
				_draw_dashed(a, b, color, width, float(r.get("dash", 7.0)), float(r.get("gap", 5.0)))
			else:
				draw_line(a, b, color, width, true)
		if bool(r.get("arrow", false)):
			var last: Vector2 = pts[pts.size() - 1]
			var prev: Vector2 = pts[pts.size() - 2]
			var dir := (last - prev)
			if dir.length() > 0.01:
				_draw_arrow_head(last, dir.normalized(), color, 7.0)

	func _draw_dashed(a: Vector2, b: Vector2, color: Color, width: float, dash: float, gap: float) -> void:
		var total := a.distance_to(b)
		if total < 0.01:
			return
		var dir := (b - a) / total
		var d := 0.0
		while d < total:
			var e := minf(d + dash, total)
			draw_line(a + dir * d, a + dir * e, color, width, true)
			d += dash + gap

	func _draw_arrow_head(tip: Vector2, dir: Vector2, color: Color, sz: float) -> void:
		var side := Vector2(-dir.y, dir.x)
		var base := tip - dir * sz
		draw_colored_polygon(PackedVector2Array([tip, base + side * sz * 0.52, base - side * sz * 0.52]), color)

	func _draw_optics_mark(m: Dictionary) -> void:
		var kind := str(m.get("type", "arrow"))
		var color: Color = m.get("color", Color("#F97316"))
		var alpha := clampf(float(m.get("alpha", 1.0)), 0.0, 1.0)
		var col := Color(color.r, color.g, color.b, alpha)
		if kind == "dot":
			var c := Vector2(float(m.get("x", 0.0)), float(m.get("y", 0.0)))
			var r := float(m.get("r", 3.0))
			draw_circle(c, r + 1.6, Color(1, 1, 1, 0.92))
			draw_circle(c, r, Color(color.r, color.g, color.b, maxf(alpha, 0.85)))
			var label := str(m.get("label", ""))
			if label != "":
				var font := ZpTheme.cached_font(700)
				var lp := c + Vector2(float(m.get("label_dx", -5.0)), float(m.get("label_dy", 15.0)))
				draw_string_outline(font, lp, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, 3, Color(1, 1, 1, 0.92))
				draw_string(font, lp, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, col)
			return
		if kind == "arc":
			var ac := Vector2(float(m.get("x", 0.0)), float(m.get("y", 0.0)))
			var ar := float(m.get("r", 40.0))
			var a0 := float(m.get("a0", 0.0))
			var a1 := float(m.get("a1", 1.0))
			draw_arc(ac, ar, a0, a1, 28, col, float(m.get("width", 2.0)), true)
			var alabel := str(m.get("label", ""))
			if alabel != "":
				var afont := ZpTheme.cached_font(700)
				var am := (a0 + a1) * 0.5
				var asz := afont.get_string_size(alabel, HORIZONTAL_ALIGNMENT_LEFT, -1, 12)
				var ap := ac + Vector2(cos(am), sin(am)) * (ar + 15.0) + Vector2(-asz.x * 0.5, 4.0)
				draw_string_outline(afont, ap, alabel, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, 3, Color(1, 1, 1, 0.92))
				draw_string(afont, ap, alabel, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, col)
			return
		if kind == "text":
			var tpos := Vector2(float(m.get("x", 0.0)), float(m.get("y", 0.0)))
			var tstr := str(m.get("text", ""))
			var tsize := int(m.get("size", 12))
			var tfont := ZpTheme.cached_font(700)
			if str(m.get("align", "left")) == "center":
				tpos.x -= tfont.get_string_size(tstr, HORIZONTAL_ALIGNMENT_LEFT, -1, tsize).x * 0.5
			draw_string_outline(tfont, tpos, tstr, HORIZONTAL_ALIGNMENT_LEFT, -1, tsize, 3, Color(1, 1, 1, 0.92))
			draw_string(tfont, tpos, tstr, HORIZONTAL_ALIGNMENT_LEFT, -1, tsize, col)
			return
		var x := float(m.get("x", 0.0))
		var base := Vector2(x, float(m.get("y", 0.0)))
		var h := float(m.get("h", -40.0))
		if absf(h) < 1.0:
			return
		var tip := Vector2(x, base.y + h)
		var blur := float(m.get("blur", 0.0))
		if blur > 1.0:
			var mid := (base + tip) * 0.5
			for i in 3:
				draw_circle(mid, (7.0 + blur) * (0.75 + 0.4 * float(i)), Color(color.r, color.g, color.b, 0.085 * (1.0 - 0.22 * float(i))))
		if bool(m.get("glow", false)):
			draw_circle(tip, 11.0, Color(1.0, 0.88, 0.5, 0.32 * alpha))
			draw_circle(base, 6.5, Color(1.0, 0.88, 0.5, 0.2 * alpha))
		var width := float(m.get("width", 3.2))
		if bool(m.get("dashed", false)):
			_draw_dashed(base, tip, col, width, 6.0, 4.0)
		else:
			draw_line(base, tip, col, width, true)
		_draw_arrow_head(tip, (tip - base).normalized(), col, clampf(absf(h) * 0.24, 5.0, 11.0))
		var label2 := str(m.get("label", ""))
		if label2 != "":
			var font2 := ZpTheme.cached_font(700)
			var lx := tip.x + 7.0
			var ly := tip.y + (4.0 if h >= 0.0 else 11.0)
			draw_string_outline(font2, Vector2(lx, ly), label2, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, 3, Color(1, 1, 1, 0.92))
			draw_string(font2, Vector2(lx, ly), label2, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, col)

	## 声学示波器波形：在屏幕区域绘制正弦曲线（波形的疏密 = 频率，高低 = 振幅）。
	## 屏幕区域对齐 oscilloscope.svg 的 160 网格（x 28–132，中心 y 59，半高 21）。
	func _draw_wave(w: Dictionary) -> void:
		var u: float = minf(box.x, box.y) / 160.0
		if u <= 0.0:
			return
		var active := bool(w.get("active", false))
		var amp := clampf(float(w.get("amp", 0.0)), 0.0, 1.0)
		var freq := float(w.get("freq", 440.0))
		var color: Color = w.get("color", Color("#34D399"))
		var cycles := clampf(freq * 0.01, 1.0, 12.0)
		var x0 := (28.0 - 80.0) * u
		var x1 := (132.0 - 80.0) * u
		var cy := (59.0 - 80.0) * u
		var hh := 21.0 * u
		var pts := PackedVector2Array()
		var n := 72
		for i in n + 1:
			var t := float(i) / float(n)
			var x := lerpf(x0, x1, t)
			var y := cy
			if active and amp > 0.001:
				y = cy - sin(cycles * t * TAU + phase * TAU * 2.0) * hh * amp
			pts.append(Vector2(x, y))
		if active and amp > 0.001:
			draw_polyline(pts, Color(color.r, color.g, color.b, 0.22), 6.0, true)
			draw_polyline(pts, Color(color.r, color.g, color.b, 0.95), 2.4, true)
		else:
			draw_polyline(pts, Color(0.42, 0.75, 0.6, 0.62), 1.8, true)

	## 通用容器内容物绘制（v0.26.0）：rect 保持旧烧杯 / 试管的圆角矩形液面，
	## conical / bowl / funnel 用多边形液面，沉淀 / 气泡 / 金属 / 固体堆共用同一套边界。
	func _grid_half_width(g: Dictionary, y: float, u: float) -> float:
		var shape := str(g.get("shape", "rect"))
		if shape == "conical":
			var t := float(g.get("t", -32.0))
			var bg := float(g.get("b", 54.0))
			var top_w := float(g.get("top_w", 9.0))
			var bot_w := float(g.get("r", 38.0))
			var k := clampf((y - t) / maxf(bg - t, 0.001), 0.0, 1.0)
			return lerpf(top_w, bot_w, k) * u
		if shape == "funnel":
			var t2 := float(g.get("t", -40.0))
			var cb := float(g.get("cone_b", 10.0))
			var top_w2 := float(g.get("r", 36.0))
			var stem_w := float(g.get("stem_w", 5.0))
			var k2 := clampf((y - t2) / maxf(cb - t2, 0.001), 0.0, 1.0)
			return lerpf(top_w2, stem_w, k2) * u
		return float(g.get("rx", g.get("r", 40.0))) * u

	func _liquid_polygon(g: Dictionary, u: float, fill_frac: float) -> PackedVector2Array:
		var shape := str(g.get("shape", "rect"))
		var pts := PackedVector2Array()
		var f := clampf(fill_frac, 0.02, 0.98)
		if shape == "bowl":
			var cx := float(g.get("cx", 0.0))
			var cy := float(g.get("cy", 0.0))
			var rx := float(g.get("rx", 37.0))
			var ry := float(g.get("ry", 37.0))
			var t := float(g.get("t", cy - ry))
			var bg := float(g.get("b", cy + ry))
			var sy := lerpf(bg, t, f)
			var ratio := clampf((sy - cy) / maxf(ry, 0.001), -0.98, 0.98)
			var a := asin(ratio)
			var steps := 24
			for i in steps + 1:
				var th := lerpf(a, PI - a, float(i) / float(steps))
				pts.append(Vector2((cx + rx * cos(th)) * u, (cy + ry * sin(th)) * u))
			return pts
		var t3 := float(g.get("t", -32.0))
		var b3 := float(g.get("b", 54.0))
		if shape == "funnel":
			var cb := float(g.get("cone_b", 10.0))
			var stem_w := float(g.get("stem_w", 5.0))
			var cone_sy := lerpf(cb, t3, f)
			var hw := _grid_half_width(g, cone_sy, u)
			pts.append(Vector2(-hw, cone_sy * u))
			pts.append(Vector2(hw, cone_sy * u))
			pts.append(Vector2(stem_w * u, cb * u))
			pts.append(Vector2(stem_w * u, (b3 - 2.0) * u))
			pts.append(Vector2(-stem_w * u, (b3 - 2.0) * u))
			pts.append(Vector2(-stem_w * u, cb * u))
			return pts
		var sy3 := lerpf(b3, t3, f)
		var hw3 := _grid_half_width(g, sy3, u)
		var bot_w := float(g.get("r", 38.0)) * u
		pts.append(Vector2(-hw3, sy3 * u))
		pts.append(Vector2(hw3, sy3 * u))
		pts.append(Vector2(bot_w - 2.0 * u, (b3 - 2.0) * u))
		pts.append(Vector2(-bot_w + 2.0 * u, (b3 - 2.0) * u))
		return pts

	func _draw_filter_paper(u: float, g: Dictionary) -> void:
		var t := float(g.get("t", -40.0))
		var cb := float(g.get("cone_b", 10.0))
		var top_w := float(g.get("r", 36.0)) - 4.0
		var bot_w := float(g.get("stem_w", 5.0)) + 1.0
		var pts := PackedVector2Array([
			Vector2(-top_w * 0.92 * u, (t + 3.0) * u),
			Vector2(top_w * 0.92 * u, (t + 3.0) * u),
			Vector2(bot_w * u, (cb - 1.0) * u),
			Vector2(-bot_w * u, (cb - 1.0) * u),
		])
		draw_colored_polygon(pts, Color("#F8FAFC"))
		draw_line(Vector2(-top_w * 0.5 * u, (t + 7.0) * u), Vector2(-2.0 * u, (cb - 3.0) * u), Color("#CBD5E1"), 1.2, true)
		draw_line(Vector2(top_w * 0.5 * u, (t + 7.0) * u), Vector2(2.0 * u, (cb - 3.0) * u), Color("#CBD5E1"), 1.2, true)
		draw_line(Vector2(-top_w * 0.9 * u, (t + 3.2) * u), Vector2(top_w * 0.9 * u, (t + 3.2) * u), Color("#94A3B8"), 1.8, true)

	## 试纸 / 指示剂颜色色块（v0.27.0 C1 批次 2）：在器材右下角绘制一块显色色卡。
	func _draw_swatch(sw: Dictionary) -> void:
		var col: Color = sw.get("color", Color("#22C55E"))
		var w := 30.0
		var h := 14.0
		var c := Vector2(box.x * 0.5 - 14.0, box.y * 0.5 - 8.0)
		var rect := Rect2(c.x - w * 0.5, c.y - h * 0.5, w, h)
		var sb := StyleBoxFlat.new()
		sb.bg_color = col
		sb.border_color = Color("#334155")
		sb.set_border_width_all(1.5)
		sb.set_corner_radius_all(4)
		sb.anti_aliasing = true
		draw_style_box(sb, rect)
		draw_rect(Rect2(rect.position.x + 4.0, rect.position.y + 2.5, w - 8.0, 2.0), Color(1, 1, 1, 0.35))

	## 蒸发结晶析出的晶体颗粒（v0.27.0）：沿容器底部堆叠的小菱形，数量与大小随析出量变化。
	func _draw_crystals(el: float, w2: float, base_y: float, h: float, liquid_top: float, amount: float, col: Color, u: float) -> void:
		var cnt := int(round(6.0 + 14.0 * amount))
		for i in cnt:
			var fx := el + w2 * (0.12 + 0.76 * fposmod(sin(float(i) * 12.9898 + 0.7) * 43758.5, 1.0))
			var layer := float(i % 3)
			if amount < 0.34 and layer > 0.5:
				continue
			if amount < 0.67 and layer > 1.5:
				continue
			var size := maxf(w2 * (0.048 + 0.018 * float(i % 2)), 2.2 * maxf(u, 0.7))
			var cyy := base_y - layer * size * 1.45 - size * 0.35
			var pts := PackedVector2Array([
				Vector2(fx, cyy - size), Vector2(fx + size, cyy),
				Vector2(fx, cyy + size), Vector2(fx - size, cyy)])
			draw_colored_polygon(pts, Color(col.r, col.g, col.b, 0.94))
			draw_line(Vector2(fx, cyy - size), Vector2(fx + size, cyy), Color(1, 1, 1, 0.6), maxf(1.0 * u, 0.8), true)
			draw_line(Vector2(fx - size, cyy), Vector2(fx, cyy + size), Color(0.1, 0.15, 0.25, 0.25), maxf(1.0 * u, 0.8), true)

	func _draw_vessel(chem: Dictionary) -> void:
		var g := vessel_geom
		var u: float = minf(box.x, box.y) / 160.0
		var l := float(g.get("l", -40.0)) * u
		var r := float(g.get("r", 40.0)) * u
		var t := float(g.get("t", -46.0)) * u
		var b := float(g.get("b", 56.0)) * u
		var rad := float(g.get("rad", 12.0)) * u
		var shape := str(g.get("shape", "rect"))
		var w := r - l
		var h := b - t
		var effect := str(chem.get("effect", ""))
		var color: Color = chem.get("color", Color("#E2E8F0"))
		var fill_frac := float(g.get("fill", 0.60))
		# v0.31.0（C1 批次 3）：点滴板 —— 按 chem.wells 在对应孔穴绘制色滴（白瓷孔穴由 SVG 插画提供底图）
		if shape == "spot_plate":
			var wells: Array = chem.get("wells", [])
			for wl in wells:
				var wp := Vector2(float(wl.get("x", 0.0)), float(wl.get("y", 0.0))) * u
				var wr := float(wl.get("r", 11.0)) * u
				var wc: Color = wl.get("color", Color("#E2E8F0"))
				draw_circle(wp, wr, Color(wc.r, wc.g, wc.b, 0.92))
				draw_arc(wp, wr, 0.0, TAU, 20, Color(0.2, 0.28, 0.4, 0.35), 1.2, true)
				draw_circle(wp + Vector2(-wr * 0.3, -wr * 0.34), wr * 0.26, Color(1, 1, 1, 0.5))
			return
		# v0.27.0（C1 批次 2）：蒸发皿等可按 chem.fill 动态覆盖液面高度，chem.crystals 绘制析出的晶体
		var fill_override := float(chem.get("fill", -1.0))
		var crystals := clampf(float(chem.get("crystals", 0.0)), 0.0, 1.0)
		var crystal_color: Color = chem.get("crystal_color", color)
		if shape == "rect":
			var glass := StyleBoxFlat.new()
			glass.bg_color = Color("#F1F7FE")
			glass.corner_radius_bottom_left = int(rad)
			glass.corner_radius_bottom_right = int(rad)
			glass.anti_aliasing = true
			draw_style_box(glass, Rect2(l, t, w, h))
		elif shape == "funnel" and bool(g.get("filter", false)):
			_draw_filter_paper(u, g)
		if effect == "solid":
			var melt := clampf(float(chem.get("melt", 0.0)), 0.0, 1.0)
			var pile_r := w * 0.34
			var pile_c := Vector2(0.0, b - h * 0.14)
			if melt > 0.0:
				if shape == "rect":
					# 熔化中：底部先出现液体，剩余固体堆随熔化比例缩小并浮在液面上
					var lh := (b - 1.5 * u - t) * (0.10 + 0.50 * melt)
					var lt := b - 1.5 * u - lh
					var sb0 := StyleBoxFlat.new()
					sb0.bg_color = Color(color.r, color.g, color.b, 0.82)
					var br0 := int(maxf(rad - 2.0, 2.0))
					sb0.corner_radius_bottom_left = br0
					sb0.corner_radius_bottom_right = br0
					sb0.anti_aliasing = true
					draw_style_box(sb0, Rect2(l + 1.5 * u, lt, w - 3.0 * u, b - lt - 1.5 * u))
					draw_line(Vector2(l + 3.0 * u, lt), Vector2(r - 3.0 * u, lt), Color(1, 1, 1, 0.6), 1.6, true)
					pile_r = w * 0.34 * (1.0 - 0.66 * melt)
					pile_c = Vector2(0.0, lt - pile_r * 0.5)
				else:
					var mpoly := _liquid_polygon(g, u, lerpf(0.14, 0.56, melt))
					if mpoly.size() >= 3:
						draw_colored_polygon(mpoly, Color(color.r, color.g, color.b, 0.82))
					var lt2 := b - h * (0.14 + 0.50 * melt)
					pile_r = w * 0.30 * (1.0 - 0.66 * melt)
					pile_c = Vector2(0.0, lt2 - pile_r * 0.5)
			draw_circle(pile_c, pile_r, Color("#FFFFFF"))
			draw_circle(pile_c + Vector2(-pile_r * 0.47, pile_r * 0.14), pile_r * 0.62, Color("#F8FAFC"))
			draw_arc(pile_c, pile_r, PI, TAU, 20, Color("#CBD5E1"), 1.4, true)
			return
		if effect == "metal":
			var bar := Rect2(-w * 0.11, b - h * 0.62, w * 0.22, h * 0.58)
			draw_rect(bar, Color("#94A3B8"))
			draw_rect(Rect2(bar.position.x + 1.5 * u, bar.position.y, bar.size.x * 0.28, bar.size.y), Color("#CBD5E1"))
			draw_rect(bar, Color("#64748B"), false, 1.6)
			return
		var liquid_top := b - h * fill_frac
		if shape == "rect":
			var lf := 0.60 if fill_override < 0.0 else clampf(fill_override, 0.0, 0.98)
			liquid_top = b - h * lf
			if lf > 0.01:
				var sb := StyleBoxFlat.new()
				sb.bg_color = Color(color.r, color.g, color.b, 0.9)
				var br := int(maxf(rad - 2.0, 2.0))
				sb.corner_radius_bottom_left = br
				sb.corner_radius_bottom_right = br
				sb.anti_aliasing = true
				draw_style_box(sb, Rect2(l + 1.5 * u, liquid_top, w - 3.0 * u, b - liquid_top - 1.5 * u))
				draw_line(Vector2(l + 3.0 * u, liquid_top), Vector2(r - 3.0 * u, liquid_top), Color(1, 1, 1, 0.6), 1.6, true)
				draw_line(Vector2(l + 5.0 * u, liquid_top + 8.0 * u), Vector2(l + 5.0 * u, b - 12.0 * u), Color(1, 1, 1, 0.32), maxf(2.0 * u, 1.0), true)
		else:
			var ff := fill_frac if fill_override < 0.0 else clampf(fill_override, 0.0, 0.98)
			liquid_top = b - h * ff
			if ff > 0.015:
				var poly := _liquid_polygon(g, u, ff)
				if poly.size() < 3:
					return
				draw_colored_polygon(poly, Color(color.r, color.g, color.b, 0.9))
				if shape == "bowl":
					draw_line(poly[0], poly[poly.size() - 1], Color(1, 1, 1, 0.6), 1.6, true)
				else:
					draw_line(poly[0], poly[1], Color(1, 1, 1, 0.6), 1.6, true)
				if shape != "funnel":
					draw_line(Vector2(l + w * 0.16, liquid_top + 8.0 * u), Vector2(l + w * 0.12, b - 12.0 * u), Color(1, 1, 1, 0.32), maxf(2.0 * u, 1.0), true)
				else:
					liquid_top = float(g.get("cone_b", 10.0)) * u
		var ew := w
		var el := l
		if shape == "funnel":
			ew = maxf(float(g.get("stem_w", 5.0)) * 4.0 * u, 10.0)
			el = -ew * 0.5
		var w2 := ew
		if effect == "crystals":
			# 已蒸干：容器底部是晶体堆，无液体
			_draw_crystals(el, w2, b - 3.0 * u, h, b, 1.0, color, u)
			return
		if crystals > 0.001:
			_draw_crystals(el, w2, b - 3.0 * u, h, liquid_top, crystals, crystal_color, u)
		if effect == "copper":
			var bar2 := Rect2(-w2 * 0.10, b - h * 0.64, w2 * 0.20, h * 0.60)
			draw_rect(bar2, Color("#94A3B8"))
			draw_rect(bar2, Color("#64748B"), false, 1.4)
			var pc: Color = chem.get("precip_color", Color("#B45309"))
			for i in 9:
				var yy := bar2.position.y + bar2.size.y * (0.12 + 0.1 * i)
				var xx := bar2.position.x + (0.04 + 0.12 * float(i % 2)) * bar2.size.x
				draw_circle(Vector2(xx, yy), maxf(w2 * 0.075, 1.3), Color(pc.r, pc.g, pc.b, 0.92))
		elif effect == "precipitate":
			var pc2: Color = chem.get("precip_color", Color("#2563EB"))
			for i in 16:
				var fx := el + w2 * (0.16 + 0.68 * fposmod(sin(float(i) * 12.9898) * 43758.5, 1.0))
				var fy := b - 3.5 * u - (b - liquid_top) * 0.36 * fposmod(float(i) * 0.618, 1.0)
				var rr := maxf(w2 * (0.05 + 0.035 * float(i % 3)), 1.2)
				draw_circle(Vector2(fx, fy + sin(phase * 1.6 + float(i)) * 0.8 * u), rr, Color(pc2.r, pc2.g, pc2.b, 0.78))
			draw_rect(Rect2(el + 3.0 * u, b - 7.5 * u, w2 - 6.0 * u, 5.5 * u), Color(pc2.r, pc2.g, pc2.b, 0.55))
		elif effect == "bubbles":
			for i in 12:
				var p := fposmod(phase * 0.75 + float(i) * 0.371, 1.0)
				var fx2 := el + w2 * (0.2 + 0.6 * fposmod(sin(float(i) * 7.233 + 1.3) * 9137.0, 1.0))
				var fy2 := b - 2.5 * u - p * (b - liquid_top - 2.0 * u)
				var rr2 := maxf(w2 * 0.14, 1.6) * (1.0 + 0.25 * float(i % 3))
				draw_arc(Vector2(fx2, fy2), rr2, 0.0, TAU, 10, Color(0.22, 0.42, 0.72, 0.75), 1.1, true)
				draw_circle(Vector2(fx2, fy2), rr2, Color(1, 1, 1, 0.88 * (1.0 - p * 0.45)))

	## 电铃响铃声波（v0.24.0）：以器材中心为圆心向两侧扩散的弧线。
	func _draw_ring(r: Dictionary) -> void:
		if not bool(r.get("active", false)):
			return
		var u: float = minf(box.x, box.y) / 160.0
		if u <= 0.0:
			return
		var col: Color = r.get("color", Color("#F59E0B"))
		var c := Vector2(0.0, -8.0 * u)
		for i in 3:
			var k := fposmod(phase * 1.6 + float(i) / 3.0, 1.0)
			var rad := (26.0 + 34.0 * k) * u
			var a := (1.0 - k) * 0.85
			draw_arc(c, rad, -0.72, 0.72, 14, Color(col.r, col.g, col.b, a), 2.6 * maxf(u, 0.6), true)
			draw_arc(c, rad, PI - 0.72, PI + 0.72, 14, Color(col.r, col.g, col.b, a), 2.6 * maxf(u, 0.6), true)

	## 电动机转子转动指示（v0.24.0）：围绕中心旋转的扇叶。
	func _draw_spin(s: Dictionary) -> void:
		if not bool(s.get("active", false)):
			return
		var u: float = minf(box.x, box.y) / 160.0
		if u <= 0.0:
			return
		var col: Color = s.get("color", Color("#0EA5E9"))
		var ang := phase * float(s.get("speed", 2.0)) * TAU
		var rad := 34.0 * u
		for i in 3:
			var a := ang + float(i) * TAU / 3.0
			var dir := Vector2(cos(a), sin(a))
			draw_line(dir * (10.0 * u), dir * rad, Color(col.r, col.g, col.b, 0.9), 3.0, true)
			draw_circle(dir * rad, 4.0 * u, Color(col.r, col.g, col.b, 0.9))

	## 发光二极管发光光晕（v0.24.0）：导通时在灯珠处叠加红色光晕。
	func _draw_led(l: Dictionary) -> void:
		if not bool(l.get("on", false)):
			return
		var u: float = minf(box.x, box.y) / 160.0
		if u <= 0.0:
			return
		var col: Color = l.get("color", Color("#EF4444"))
		var inten := clampf(float(l.get("i", 0.02)) / 0.02, 0.35, 1.0)
		var c := Vector2(-4.0 * u, 0.0)
		for i in 4:
			var rr := (24.0 + 10.0 * float(i)) * u
			draw_circle(c, rr, Color(col.r, col.g, col.b, 0.10 * inten / (1.0 + 0.5 * float(i))))
		draw_circle(c, 9.0 * u, Color(1.0, 0.86, 0.86, 0.75 * inten))

	func _draw_flame(u: float) -> void:
		var base := Vector2(0.0, -52.0 * u)
		var flick := 1.0 + 0.08 * sin(phase * 11.0)
		var fh := 46.0 * u * flick
		var fw := 11.0 * u
		var sway := sin(phase * 7.0) * 2.2 * u
		draw_circle(Vector2(0.0, base.y - fh * 0.42), 34.0 * u, Color(1.0, 0.84, 0.4, 0.14))
		draw_circle(Vector2(0.0, base.y - fh * 0.42), 22.0 * u, Color(1.0, 0.78, 0.3, 0.18))
		var outer := PackedVector2Array([
			Vector2(sway, base.y - fh),
			Vector2(fw * 0.72, base.y - fh * 0.55),
			Vector2(fw * 0.62, base.y - fh * 0.12),
			Vector2(0.0, base.y + 1.5 * u),
			Vector2(-fw * 0.62, base.y - fh * 0.12),
			Vector2(-fw * 0.72, base.y - fh * 0.55),
		])
		draw_colored_polygon(outer, Color(1.0, 0.58, 0.12, 0.92))
		var inner := PackedVector2Array([
			Vector2(sway * 0.5, base.y - fh * 0.66),
			Vector2(fw * 0.36, base.y - fh * 0.34),
			Vector2(0.0, base.y - 1.0 * u),
			Vector2(-fw * 0.36, base.y - fh * 0.34),
		])
		draw_colored_polygon(inner, Color(1.0, 0.9, 0.45, 0.95))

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
var _fx_layer: ChemLayer
var _term_layer: Node2D
var _glow := 0.0
var _fx_phase := 0.0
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
	if _fx_layer == null:
		_fx_layer = ChemLayer.new()
		add_child(_fx_layer)
		if def_id == "test_tube":
			_fx_layer.rotation = deg_to_rad(-16.0)
	_fx_layer.setup_vessel(def.get("vessel", def_id if def_id in ["beaker", "test_tube"] else ""), bool(def.get("filter", false)))
	_fx_layer.box = size
	_sync_fx()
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
	# 开关 / 单刀双掷开关 / 保险丝的状态徽标（v0.24.0 起统一按属性键识别）
	var state_key := ""
	for p in def.get("props", []):
		var k := str(p.get("key", ""))
		if k == "closed" or k == "throw2" or k == "blown":
			state_key = k
	if state_key == "closed":
		var on := bool(props.get("closed", false))
		_term_layer.call("set_state_info", "闭合" if on else "断开", on, size)
		if _glow <= 0.001 and _sprite != null:
			_sprite.modulate = Color(0.9, 1.0, 0.92) if on else Color.WHITE
	elif state_key == "throw2":
		var t2 := bool(props.get("throw2", false))
		_term_layer.call("set_state_info", "掷向 2" if t2 else "掷向 1", true, size)
	elif state_key == "blown":
		var blown := bool(props.get("blown", false))
		_term_layer.call("set_state_info", "已熔断" if blown else "正常", not blown, size)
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
	if key == "closed" or key == "throw2" or key == "blown":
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
	_sync_fx()
	queue_redraw()


func _sync_fx() -> void:
	if _fx_layer == null:
		return
	_fx_layer.overlay = solver_overlay
	_fx_layer.box = size
	_fx_layer.queue_redraw()


func _process(delta: float) -> void:
	if solver_overlay.is_empty():
		return
	if solver_overlay.has("chem") or solver_overlay.has("wave") or solver_overlay.has("ring") or solver_overlay.has("spin"):
		_fx_phase += delta
		_apply_fx_phase()


func _apply_fx_phase() -> void:
	if _fx_layer != null:
		_fx_layer.phase = _fx_phase
		_fx_layer.queue_redraw()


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
	var pill_dy := float(solver_overlay.get("pill_dy", 0.0))
	var top_y := -half.y - 20.0
	if readout != "":
		_draw_pill(readout, Vector2(0, -half.y - 40.0 + pill_dy), ZPPalette.AMBER_SOFT_2, ZPPalette.AMBER, ZPPalette.AMBER_DARK)
		top_y = -half.y - 42.0
	if warning != "":
		_draw_pill(warning, Vector2(0, -half.y - 66.0 + pill_dy), ZPPalette.DANGER_SOFT, ZPPalette.DANGER, ZPPalette.DANGER)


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
