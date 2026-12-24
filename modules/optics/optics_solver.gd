class_name OpticsSolver
extends LabSolver
## 物理 · 光学求解器（v0.5.0 凸透镜；v0.14.0 光学二期：凹透镜 + 平面镜；v0.16.0 光学三期：光的反射定律 + 光路可逆）。
## - 薄透镜成像公式 1/f = 1/u + 1/v（u 物距、v 像距，单位 cm；u < f 时 v < 0 为同侧虚像，u = f 不成像）；
## - 放大率 m = |v| / u，像高 = m × 物高；u > 2f 倒立缩小实像、u = 2f 倒立等大实像、
##   f < u < 2f 倒立放大实像、u < f 正立放大虚像；
## - 凹透镜（发散透镜）：无论物距多大都成正立、缩小的虚像，v = −u·f / (u + f)、m = f / (u + f) < 1，
##   像距 |v| 总小于焦距 f；
## - 平面镜成像：像与物关于镜面对称，v = u、m = 1.00，正立、等大的虚像，不能用光屏承接；
## - 画布坐标约定：1 cm = 8 px（与光具座刻度一致：640 px = 80 cm），光轴为透镜 / 镜面中心所在的水平线；
## - overlay 输出：透镜节点上的特殊光线（凸透镜三条；凹透镜：平行光线发散、过光心不偏折、指向另一侧焦点的光线平行射出）、
##   平面镜节点上的入射 / 反射光线与镜后反向延长线、虚像 / 实像箭头、焦点标记；光屏节点上的像（清晰度随光屏偏离像距而变化）；
## - 数据记录：物距 u、像距 v、放大率 m、像高 h′，以及 u–v 图像（运行中移动器材或调焦距自动追加）。

const PX_PER_CM := 8.0
const V_PX_PER_CM := 8.0
const U_MIN_CM := 2.0
const FOCUS_EPS := 0.35
const SHARP_EPS := 0.35
const BENCH_HALF_PX := 320.0
const MAX_SERIES := 120

const COL_PARALLEL := Color("#F59E0B")
const COL_CENTER := Color("#7C3AED")
const COL_FOCAL := Color("#0EA5E9")
const COL_AXIS := Color("#94A3B8")
const COL_IMAGE := Color("#F97316")
const COL_VIRTUAL := Color("#EA580C")

var _source: ApparatusNode
var _lens: ApparatusNode
var _lens_kind := "convex"   # "convex" 凸透镜 / "concave" 凹透镜
var _mirror: ApparatusNode
var _screen: ApparatusNode
var _last_sig := ""
var _points: Array = []
# 教学能力（P5）步骤自动判定用的观察标记：本次求解器生命周期内是否曾出现过对应情形
var _saw_at_focus := false
var _saw_virtual := false
var _saw_sharp := false
var _saw_equal := false
# 光学三期（v0.16.0）光的反射定律：激光笔（入射角 / 光路可逆）+ 量角器 + 平面镜
const REFL_LEN := 176.0
const REFL_NORMAL_LEN := 150.0
const COL_INCIDENT := Color("#F59E0B")
const COL_REFLECT := Color("#7C3AED")
const COL_NORMAL := Color("#64748B")
var _laser: ApparatusNode
var _protractor: ApparatusNode
var _angle_points: Array = []
var _saw_reverse := false


func _init() -> void:
	sample_interval = 0.5


func _on_reset() -> void:
	_source = null
	_lens = null
	_lens_kind = "convex"
	_mirror = null
	_screen = null
	_last_sig = ""
	_points = []
	_saw_at_focus = false
	_saw_virtual = false
	_saw_sharp = false
	_saw_equal = false
	_laser = null
	_protractor = null
	_angle_points = []
	_saw_reverse = false


func _on_start() -> void:
	_saw_at_focus = false
	_saw_virtual = false
	_saw_sharp = false
	_saw_equal = false
	_angle_points = []
	_saw_reverse = false
	_last_sig = ""
	_points = []
	_record_if_changed(true)


func live_props() -> bool:
	return true


func start_message() -> String:
	_find_nodes()
	if _laser != null:
		return "运行中：调节入射角，自动记录 i、r"
	return "运行中：移动光源 / 光屏或调节焦距，自动记录 u、v、m"


func _find_nodes() -> void:
	if _laser != null and _mirror != null and _protractor != null:
		return
	if _source != null and (_lens != null or _mirror != null) and _screen != null and _laser != null:
		return
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		match n.def_id:
			"light_source":
				if _source == null:
					_source = n
			"convex_lens":
				if _lens == null:
					_lens = n
					_lens_kind = "convex"
			"concave_lens":
				if _lens == null:
					_lens = n
					_lens_kind = "concave"
			"plane_mirror":
				if _mirror == null:
					_mirror = n
			"screen":
				if _screen == null:
					_screen = n
			"laser_pen":
				if _laser == null:
					_laser = n
			"protractor":
				if _protractor == null:
					_protractor = n


func _step(_dt: float) -> void:
	pass


func _sample() -> void:
	_record_if_changed(false)


func _record_if_changed(force: bool) -> void:
	_find_nodes()
	if _laser != null:
		_record_reflection(force)
		return
	var g := _compute()
	var sig := "%s|%.2f|%.2f|%.2f|%.2f|%s" % [
		str(g.get("state", "")), float(g.get("u", 0.0)), float(g.get("v", 0.0)),
		float(g.get("m", 0.0)), float(g.get("h", 0.0)), str(g.get("sharp", false)),
	]
	if sig == _last_sig:
		return
	_last_sig = sig
	if str(g.get("state", "")) == "at_focus":
		_saw_at_focus = true
	if str(g.get("state", "")) == "ok" and not bool(g.get("no_image", false)) and not bool(g.get("real", true)):
		_saw_virtual = true
	if bool(g.get("sharp", false)):
		_saw_sharp = true
		if absf(float(g.get("m", 0.0)) - 1.0) <= 0.03:
			_saw_equal = true
	if not bool(g.get("valid", false)) or bool(g.get("no_image", false)):
		return
	_push("物距 u", float(g.u), "cm")
	_push("像距 v", float(g.v), "cm")
	_push("放大率 m", float(g.m), "倍")
	_push("像高 h′", float(g.img_h), "cm")
	_points.append(Vector2(float(g.u), float(g.v)))
	if _points.size() > MAX_SERIES:
		_points.pop_front()
	if not force:
		readings_changed.emit()


func series() -> Dictionary:
	if _laser != null:
		if _angle_points.size() < 2:
			return {}
		return {
			"title": "入射角–反射角图像（反射角随入射角变化）",
			"unit": "°",
			"points": _angle_points.duplicate(),
			"color": Color("#F59E0B"),
			"x_label": "i",
			"x_unit": "°",
			"y_label": "r",
		}
	if _points.size() < 2:
		return {}
	return {
		"title": "u–v 图像（像距随物距变化）",
		"unit": "cm",
		"points": _points.duplicate(),
		"color": Color("#7C3AED"),
		"x_label": "u",
		"x_unit": "cm",
		"y_label": "v",
	}


## 计算当前成像状态。
func _compute() -> Dictionary:
	_find_nodes()
	if _laser != null:
		return _compute_reflection()
	if _mirror != null:
		return _compute_mirror()
	if _lens == null:
		return {"state": "no_lens", "valid": false}
	var f_cm := clampf(float(_lens.get_prop("focal", 10.0)), 5.0, 30.0)
	var h_cm := clampf(float(_source.get_prop("height", 4.0)), 1.0, 8.0) if _source != null else 4.0
	var out := {"state": "no_source", "valid": false, "f": f_cm, "h": h_cm, "u": 0.0, "v": 0.0, "m": 0.0}
	if _source == null:
		return out
	var dx := _lens.position.x - _source.position.x
	var u_cm := dx / PX_PER_CM
	out["u"] = u_cm
	if _source.position.x >= _lens.position.x - 1.0:
		out["state"] = "wrong_side"
		return out
	if u_cm < U_MIN_CM:
		out["state"] = "too_close"
		return out
	out["state"] = "ok"
	out["valid"] = true
	if _lens_kind == "concave":
		# 凹透镜：f 取负值代入成像公式 → v = −u·f/(u+f) < 0（同侧虚像），m = f/(u+f) < 1，永远正立缩小
		var v_c := -u_cm * f_cm / (u_cm + f_cm)
		var m_c := f_cm / (u_cm + f_cm)
		out["v"] = v_c
		out["m"] = m_c
		out["real"] = false
		out["no_image"] = false
		out["img_h"] = m_c * h_cm
		out["nature"] = "正立缩小虚像"
		if _screen != null:
			var dxc := _screen.position.x - _lens.position.x
			out["has_screen"] = true
			out["screen_right"] = dxc > 1.0
			out["v_screen"] = dxc / PX_PER_CM
			if out["screen_right"]:
				out["dev"] = float(out["v_screen"]) - v_c
			out["sharp"] = false
		return out
	var diff := u_cm - f_cm
	if absf(diff) <= FOCUS_EPS:
		out["state"] = "at_focus"
		out["no_image"] = true
		out["real"] = false
		return out
	var v_cm := u_cm * f_cm / diff
	var m_abs := absf(v_cm) / u_cm
	out["v"] = v_cm
	out["m"] = m_abs
	out["real"] = v_cm > 0.0
	out["no_image"] = false
	out["img_h"] = m_abs * h_cm
	out["nature"] = _nature(out)
	if _screen != null:
		var sdx := _screen.position.x - _lens.position.x
		out["has_screen"] = true
		out["screen_right"] = sdx > 1.0
		out["v_screen"] = sdx / PX_PER_CM
		if out["screen_right"]:
			var dev := float(out["v_screen"]) - v_cm
			out["dev"] = dev
			out["sharp"] = bool(out["real"]) and absf(dev) <= SHARP_EPS
	return out


## 平面镜成像：像与物关于镜面对称（v = u、m = 1.00，正立等大虚像）。
func _compute_mirror() -> Dictionary:
	var h_cm := clampf(float(_source.get_prop("height", 4.0)), 1.0, 8.0) if _source != null else 4.0
	var out := {"state": "no_source", "valid": false, "mirror": true, "f": 0.0, "h": h_cm, "u": 0.0, "v": 0.0, "m": 0.0}
	if _source == null:
		return out
	var dx := _mirror.position.x - _source.position.x
	var u_cm := dx / PX_PER_CM
	out["u"] = u_cm
	if _source.position.x >= _mirror.position.x - 1.0:
		out["state"] = "wrong_side"
		return out
	if u_cm < U_MIN_CM:
		out["state"] = "too_close"
		return out
	out["state"] = "ok"
	out["valid"] = true
	out["v"] = u_cm
	out["m"] = 1.0
	out["real"] = false
	out["no_image"] = false
	out["img_h"] = h_cm
	out["nature"] = "正立等大虚像"
	if _screen != null:
		var sdx := _screen.position.x - _mirror.position.x
		out["has_screen"] = true
		out["screen_right"] = sdx > 1.0
		out["v_screen"] = sdx / PX_PER_CM
	return out


func _nature(g: Dictionary) -> String:
	if bool(g.get("no_image", false)):
		return "不成像"
	if not bool(g.get("real", false)):
		return "正立放大虚像"
	var m := float(g.get("m", 1.0))
	if m > 1.03:
		return "倒立放大实像"
	if m < 0.97:
		return "倒立缩小实像"
	return "倒立等大实像"


func overlay_for(node: Variant) -> Dictionary:
	if not (node is ApparatusNode):
		return {}
	_find_nodes()
	var n := node as ApparatusNode
	if _laser != null:
		if n == _mirror:
			return _reflection_mirror_overlay()
		if n == _laser:
			return _reflection_laser_overlay()
		return {}
	if n == _mirror:
		return _mirror_overlay()
	if n == _lens:
		return _lens_overlay()
	if n == _source:
		return _source_overlay()
	if n == _screen:
		return _screen_overlay()
	return {}


func _lens_overlay() -> Dictionary:
	if _lens_kind == "concave":
		return _concave_overlay()
	var g := _compute()
	var f_cm := float(g.get("f", 10.0))
	var state := str(g.get("state", ""))
	var out := {"pill_dy": -36.0}
	match state:
		"no_source":
			out["readout"] = "f=%.1fcm · 等待光源" % f_cm
		"wrong_side":
			out["readout"] = "f=%.1fcm" % f_cm
			out["warning"] = "光源应放在透镜左侧"
		"too_close":
			out["readout"] = "u=%.1fcm" % float(g.u)
			out["warning"] = "光源太靠近透镜（至少 2cm）"
		"at_focus":
			out["readout"] = "u=f=%.1fcm" % f_cm
			out["warning"] = "物距等于焦距，不成像"
		"ok":
			out["readout"] = "v=%.1fcm · m=%.2f · %s" % [float(g.v), float(g.m), str(g.get("nature", ""))]
	out["rays"] = _build_rays(g)
	out["optics_marks"] = _build_lens_marks(g)
	return out


func _source_overlay() -> Dictionary:
	var g := _compute()
	var h_cm := float(g.get("h", 4.0))
	var state := str(g.get("state", ""))
	var out := {}
	match state:
		"no_lens":
			out["readout"] = "h=%.1fcm" % h_cm
			out["warning"] = "请放置凸透镜 / 凹透镜或平面镜"
		"wrong_side":
			out["readout"] = "h=%.1fcm" % h_cm
			out["warning"] = "拖到透镜 / 平面镜左侧"
		"too_close":
			out["readout"] = "u=%.1fcm" % float(g.u)
			out["warning"] = "太靠近透镜"
		"at_focus":
			out["readout"] = "u=%.1fcm · h=%.1fcm" % [float(g.u), h_cm]
			out["warning"] = "u=f，不成像"
		"ok":
			out["readout"] = "u=%.1fcm · h=%.1fcm" % [float(g.u), h_cm]
	return out


func _screen_overlay() -> Dictionary:
	var g := _compute()
	var state := str(g.get("state", ""))
	var base_y := 0.0
	if _mirror != null:
		base_y = _mirror.position.y - _screen.position.y
	elif _lens != null:
		base_y = _lens.position.y - _screen.position.y
	var out := {"optics_marks": []}
	if _mirror != null:
		match state:
			"no_source":
				out["readout"] = "光屏待成像"
				return out
			"wrong_side", "too_close":
				out["readout"] = "平面镜待成像"
				return out
		if _screen.position.x > _mirror.position.x + 1.0:
			out["readout"] = "虚像不能用光屏承接"
			out["warning"] = "平面镜成虚像，光屏上无像"
		else:
			out["readout"] = "光屏在镜前"
			out["warning"] = "把光屏移到平面镜后（右侧）试试"
		return out
	match state:
		"no_lens", "no_source":
			out["readout"] = "光屏待成像"
			return out
		"at_focus":
			out["readout"] = "不成像"
			out["warning"] = "物距等于焦距，光屏上无像"
			return out
		"ok":
			if bool(g.get("no_image", false)):
				out["readout"] = "不成像"
				out["warning"] = "物距等于焦距，光屏上无像"
				return out
			var v_cm := float(g.v)
			if not bool(g.get("screen_right", false)):
				out["readout"] = "光屏在透镜左侧"
				out["warning"] = "移到透镜右侧"
				return out
			if not bool(g.get("real", false)):
				out["readout"] = "虚像不能用光屏承接"
				if _lens_kind == "concave":
					out["warning"] = "凹透镜成虚像，光屏上无像"
				else:
					out["warning"] = "光屏上无像（u<f）"
				return out
			var sharp := bool(g.get("sharp", false))
			var dev := float(g.get("dev", 0.0))
			var m_abs := float(g.m)
			var img_h_px := m_abs * float(g.h) * V_PX_PER_CM
			var shown_h := minf(img_h_px, 46.0)
			var blur := 0.0 if sharp else clampf(absf(dev) * 5.5, 3.0, 30.0)
			out["optics_marks"] = [{
				"type": "arrow",
				"x": 0.0,
				"y": base_y,
				"h": shown_h,
				"color": COL_IMAGE,
				"alpha": 0.96 if sharp else 0.5,
				"blur": blur,
				"glow": sharp,
				"width": 3.4,
				"label": "像" if sharp else "",
			}]
			if sharp:
				out["readout"] = "清晰成像 · v=%.1fcm" % v_cm
			else:
				out["readout"] = "像模糊 · 偏离%.1fcm" % absf(dev)
				out["warning"] = "把光屏移到 %.1fcm 处" % v_cm
			return out
		_:
			out["readout"] = "光屏待成像"
			return out


func _build_rays(g: Dictionary) -> Array:
	var st := str(g.get("state", ""))
	if st != "ok" and st != "at_focus":
		return []
	var f_px := float(g.f) * PX_PER_CM
	var h_px := float(g.h) * V_PX_PER_CM
	var u_px := float(g.u) * PX_PER_CM
	var rays: Array = []
	var x_left := maxf(BENCH_HALF_PX, u_px + 40.0)
	rays.append({"points": [Vector2(-x_left, 0.0), Vector2(BENCH_HALF_PX, 0.0)], "color": COL_AXIS, "width": 1.2, "dashed": true, "dash": 8.0, "gap": 6.0})
	var x_stop := BENCH_HALF_PX
	if _screen != null:
		var sdx := _screen.position.x - _lens.position.x
		if sdx > 6.0:
			x_stop = minf(sdx, BENCH_HALF_PX)

	var a := Vector2(-u_px, -h_px)   # 物体顶端（箭头向上）
	var at_focus := bool(g.get("no_image", false))
	var real := bool(g.get("real", false)) and not at_focus
	var virtual := (not real) and not at_focus

	# 光线 1：平行于主光轴 → 经透镜后过另一侧焦点 F′
	var y1_end := -h_px + (h_px / f_px) * x_stop
	rays.append({"points": [a, Vector2(0.0, -h_px), Vector2(x_stop, y1_end)], "color": COL_PARALLEL, "width": 2.2, "arrow": true})
	# 光线 2：过光心 → 传播方向不改变
	var y2_end := (h_px / u_px) * x_stop
	rays.append({"points": [a, Vector2.ZERO, Vector2(x_stop, y2_end)], "color": COL_CENTER, "width": 2.2, "arrow": true})
	# 光线 3：过焦点 F → 经透镜后平行于主光轴（仅 u > f，物体在焦点之外）
	if real:
		var y3 := h_px * f_px / (u_px - f_px)
		rays.append({"points": [a, Vector2(-f_px, 0.0), Vector2(0.0, y3), Vector2(x_stop, y3)], "color": COL_FOCAL, "width": 2.0, "arrow": true})

	if virtual:
		var v_px := float(g.v) * PX_PER_CM      # 负值：与物同侧
		var x_ext := maxf(v_px - 36.0, -BENCH_HALF_PX)
		var k := x_ext / v_px
		# 平行光线的反向延长线（过虚像顶端）
		var y_tip := -h_px * float(g.m)
		var y_b := y_tip + (y_tip + h_px) * (k - 1.0)
		rays.append({"points": [Vector2.ZERO, Vector2(x_ext, y_b)], "color": COL_PARALLEL, "width": 1.6, "dashed": true, "dash": 6.0, "gap": 5.0})
		# 过光心光线的反向延长线
		var y_c := (h_px / u_px) * x_ext
		rays.append({"points": [Vector2.ZERO, Vector2(x_ext, y_c)], "color": COL_CENTER, "width": 1.6, "dashed": true, "dash": 6.0, "gap": 5.0})
	return rays


func _build_lens_marks(g: Dictionary) -> Array:
	var marks: Array = []
	var f_px := float(g.f) * PX_PER_CM
	marks.append({"type": "dot", "x": -f_px, "y": 0.0, "r": 3.0, "color": COL_AXIS, "label": "F", "label_dx": -4.0, "label_dy": 16.0})
	marks.append({"type": "dot", "x": f_px, "y": 0.0, "r": 3.0, "color": COL_AXIS, "label": "F′", "label_dx": -6.0, "label_dy": 16.0})
	if str(g.get("state", "")) != "ok" or bool(g.get("no_image", false)):
		return marks
	var v_px := float(g.v) * PX_PER_CM
	var m_abs := float(g.m)
	var img_h_px := m_abs * float(g.h) * V_PX_PER_CM
	if bool(g.get("real", false)):
		# 实像倒立：像箭头在光轴下方（h 为正 = 屏幕坐标向下）
		var shown := minf(img_h_px, 120.0)
		marks.append({
			"type": "arrow", "x": v_px, "y": 0.0, "h": shown,
			"color": COL_IMAGE, "alpha": 0.9, "width": 3.2, "dashed": false,
		})
	else:
		# 虚像正立：像箭头在光轴上方（h 为负）
		var shown_v := -minf(img_h_px, 120.0)
		marks.append({
			"type": "arrow", "x": v_px, "y": 0.0, "h": shown_v,
			"color": COL_VIRTUAL, "alpha": 0.9, "width": 3.0, "dashed": true,
			"label": "虚像",
		})
	return marks


## 凹透镜叠加层（v0.14.0）：发散光线 + 反向延长虚线 + 正立缩小虚像箭头。
func _concave_overlay() -> Dictionary:
	var g := _compute()
	var f_cm := float(g.get("f", 10.0))
	var state := str(g.get("state", ""))
	var out := {"pill_dy": -36.0}
	match state:
		"no_source":
			out["readout"] = "f=%.1fcm · 等待光源" % f_cm
		"wrong_side":
			out["readout"] = "f=%.1fcm" % f_cm
			out["warning"] = "光源应放在凹透镜左侧"
		"too_close":
			out["readout"] = "u=%.1fcm" % float(g.u)
			out["warning"] = "光源太靠近凹透镜（至少 2cm）"
		"ok":
			out["readout"] = "v=%.1fcm · m=%.2f · 正立缩小虚像" % [float(g.v), float(g.m)]
	out["rays"] = _build_concave_rays(g)
	out["optics_marks"] = _build_concave_marks(g)
	return out


func _build_concave_rays(g: Dictionary) -> Array:
	if str(g.get("state", "")) != "ok":
		return []
	var f_px := float(g.f) * PX_PER_CM
	var h_px := float(g.h) * V_PX_PER_CM
	var u_px := float(g.u) * PX_PER_CM
	var m := float(g.m)
	var rays: Array = []
	var x_left := maxf(BENCH_HALF_PX, u_px + 40.0)
	rays.append({"points": [Vector2(-x_left, 0.0), Vector2(BENCH_HALF_PX, 0.0)], "color": COL_AXIS, "width": 1.2, "dashed": true, "dash": 8.0, "gap": 6.0})
	var x_stop := BENCH_HALF_PX
	if _screen != null:
		var sdx := _screen.position.x - _lens.position.x
		if sdx > 6.0:
			x_stop = minf(sdx, BENCH_HALF_PX)
	var a := Vector2(-u_px, -h_px)
	var x_tip := float(g.v) * PX_PER_CM      # 负值：与物同侧（凹透镜左侧）
	var y_tip := -m * h_px                    # 正立：像顶端仍在光轴上方
	# 光线 1：平行于主光轴 → 经凹透镜后发散，反向延长线过同侧焦点 F（出射方向 y = -h - (h/f)·x）
	var y1 := -h_px + (-h_px / f_px) * x_stop
	rays.append({"points": [a, Vector2(0.0, -h_px), Vector2(x_stop, y1)], "color": COL_PARALLEL, "width": 2.2, "arrow": true})
	# 光线 2：过光心 → 传播方向不改变
	rays.append({"points": [a, Vector2.ZERO, Vector2(x_stop, (h_px / u_px) * x_stop)], "color": COL_CENTER, "width": 2.2, "arrow": true})
	# 光线 3：射向另一侧焦点 F′ → 经凹透镜后平行于主光轴射出
	rays.append({"points": [a, Vector2(0.0, y_tip), Vector2(x_stop, y_tip)], "color": COL_FOCAL, "width": 2.0, "arrow": true})
	# 反向延长线（虚线）：会聚于虚像顶端
	rays.append({"points": [Vector2(0.0, -h_px), Vector2(x_tip, y_tip)], "color": COL_PARALLEL, "width": 1.6, "dashed": true, "dash": 6.0, "gap": 5.0})
	rays.append({"points": [Vector2.ZERO, Vector2(x_tip, y_tip)], "color": COL_CENTER, "width": 1.6, "dashed": true, "dash": 6.0, "gap": 5.0})
	return rays


func _build_concave_marks(g: Dictionary) -> Array:
	var marks: Array = []
	var f_px := float(g.f) * PX_PER_CM
	marks.append({"type": "dot", "x": -f_px, "y": 0.0, "r": 3.0, "color": COL_AXIS, "label": "F", "label_dx": -4.0, "label_dy": 16.0})
	marks.append({"type": "dot", "x": f_px, "y": 0.0, "r": 3.0, "color": COL_AXIS, "label": "F′", "label_dx": -6.0, "label_dy": 16.0})
	if str(g.get("state", "")) != "ok":
		return marks
	var img_h_px := float(g.m) * float(g.h) * V_PX_PER_CM
	marks.append({
		"type": "arrow",
		"x": float(g.v) * PX_PER_CM,
		"y": 0.0,
		"h": -minf(img_h_px, 120.0),
		"color": COL_VIRTUAL,
		"alpha": 0.9,
		"width": 3.0,
		"dashed": true,
		"label": "虚像",
	})
	return marks


## 平面镜叠加层（v0.14.0）：入射 / 反射光线、镜后反向延长虚线与正立等大虚像箭头。
func _mirror_overlay() -> Dictionary:
	var g := _compute()
	var state := str(g.get("state", ""))
	var out := {"pill_dy": -36.0}
	match state:
		"no_source":
			out["readout"] = "平面镜 · 等待光源"
		"wrong_side":
			out["readout"] = "平面镜"
			out["warning"] = "光源（物）应放在平面镜左侧"
		"too_close":
			out["readout"] = "u=%.1fcm" % float(g.u)
			out["warning"] = "物太靠近平面镜（至少 2cm）"
		"ok":
			out["readout"] = "v=%.1fcm · m=1.00 · 正立等大虚像" % float(g.v)
	out["rays"] = _build_mirror_rays(g)
	out["optics_marks"] = _build_mirror_marks(g)
	return out


func _build_mirror_rays(g: Dictionary) -> Array:
	if str(g.get("state", "")) != "ok":
		return []
	var h_px := float(g.h) * V_PX_PER_CM
	var u_px := float(g.u) * PX_PER_CM
	var rays: Array = []
	var x_left := maxf(BENCH_HALF_PX, u_px + 40.0)
	rays.append({"points": [Vector2(-x_left, 0.0), Vector2(BENCH_HALF_PX, 0.0)], "color": COL_AXIS, "width": 1.2, "dashed": true, "dash": 8.0, "gap": 6.0})
	var a := Vector2(-u_px, -h_px)
	var img := Vector2(u_px, -h_px)          # 镜后对称位置（虚像顶端）
	var len1 := u_px * 0.85 + 46.0
	# 光线 1：物体顶端 → 镜面与主光轴交点 O → 按反射定律返回（x 分量反向）
	var e1 := Vector2(-u_px, h_px).normalized() * len1
	rays.append({"points": [a, Vector2.ZERO, e1], "color": COL_PARALLEL, "width": 2.2, "arrow": true})
	rays.append({"points": [Vector2.ZERO, img], "color": COL_PARALLEL, "width": 1.6, "dashed": true, "dash": 6.0, "gap": 5.0})
	# 光线 2：物体顶端 → 镜面上方 M 点 → 反射；反向延长线同样交于虚像顶端
	var ym := -h_px * 0.35
	var m_pt := Vector2(0.0, ym)
	var dy := h_px + ym
	var e2 := m_pt + Vector2(-u_px, dy).normalized() * len1
	rays.append({"points": [a, m_pt, e2], "color": COL_CENTER, "width": 2.0, "arrow": true})
	rays.append({"points": [m_pt, img], "color": COL_CENTER, "width": 1.6, "dashed": true, "dash": 6.0, "gap": 5.0})
	return rays


func _build_mirror_marks(g: Dictionary) -> Array:
	var marks: Array = []
	if str(g.get("state", "")) != "ok":
		return marks
	var shown := minf(float(g.h) * V_PX_PER_CM, 120.0)
	marks.append({
		"type": "arrow",
		"x": float(g.u) * PX_PER_CM,
		"y": 0.0,
		"h": -shown,
		"color": COL_VIRTUAL,
		"alpha": 0.9,
		"width": 3.0,
		"dashed": true,
		"label": "虚像",
	})
	return marks


# ---------------------------------------------------------------------------
# 光学三期（v0.16.0）：光的反射定律与光路可逆（激光笔 + 量角器 + 平面镜）
# 局部坐标约定：平面镜镜面沿 y 轴（x = 0），法线沿 -x 方向；入射光线、反射光线都与法线成角 i = r。
# ---------------------------------------------------------------------------
func _compute_reflection() -> Dictionary:
	var out := {"state": "no_mirror", "valid": false, "i": 40.0, "r": 40.0, "reverse": false, "dev": 0.0}
	if _mirror == null:
		return out
	var i_deg := clampf(float(_laser.get_prop("angle", 40.0)), 10.0, 80.0)
	out["state"] = "ok"
	out["valid"] = true
	out["i"] = i_deg
	out["r"] = i_deg
	out["reverse"] = bool(_laser.get_prop("reverse", false))
	out["dev"] = 0.0
	return out


func _record_reflection(force: bool) -> void:
	var g := _compute_reflection()
	var i_deg := float(g.get("i", 40.0))
	var rev := bool(g.get("reverse", false))
	var sig := "refl|%.2f|%s" % [i_deg, str(rev)]
	if sig == _last_sig:
		return
	_last_sig = sig
	if str(g.get("state", "")) != "ok":
		return
	var r_deg := float(g.get("r", i_deg))
	_push("入射角 i", i_deg, "°")
	_push("反射角 r", r_deg, "°")
	_push("r − i", r_deg - i_deg, "°")
	_angle_points.append(Vector2(i_deg, r_deg))
	if _angle_points.size() > MAX_SERIES:
		_angle_points.pop_front()
	if rev:
		_saw_reverse = true
	if not force:
		readings_changed.emit()


func _reflection_mirror_overlay() -> Dictionary:
	var i_deg := clampf(float(_laser.get_prop("angle", 40.0)), 10.0, 80.0)
	var rev := bool(_laser.get_prop("reverse", false))
	if _mirror == null:
		return {"readout": "光的反射", "warning": "请放置平面镜"}
	var out := {"pill_dy": -52.0}
	out["readout"] = "光路可逆 · i = %.0f° · r = %.0f°" % [i_deg, i_deg] if rev else "i = %.0f° · r = %.0f°" % [i_deg, i_deg]
	out["rays"] = _build_reflection_rays(i_deg, rev)
	out["optics_marks"] = _build_reflection_marks(i_deg, rev)
	return out


func _reflection_laser_overlay() -> Dictionary:
	var i_deg := clampf(float(_laser.get_prop("angle", 40.0)), 10.0, 80.0)
	var rev := bool(_laser.get_prop("reverse", false))
	var out := {"pill_dy": -4.0}
	out["readout"] = "光路可逆：沿反射光反向射入" if rev else "激光笔 · 入射角 i = %.0f°" % i_deg
	if _mirror == null:
		out["warning"] = "请放置平面镜"
	elif _protractor == null:
		out["warning"] = "请放置量角器"
	return out


func _build_reflection_rays(i_deg: float, rev: bool) -> Array:
	var a := deg_to_rad(i_deg)
	var d_in := Vector2(-cos(a), -sin(a))   # O → 入射光起点（左上）
	var d_out := Vector2(-cos(a), sin(a))   # O → 反射光终点（左下）
	var s_in := d_in * REFL_LEN
	var s_out := d_out * REFL_LEN
	var rays: Array = []
	rays.append({"points": [Vector2.ZERO, Vector2(-REFL_NORMAL_LEN, 0.0)], "color": COL_NORMAL, "width": 1.4, "dashed": true, "dash": 6.0, "gap": 5.0})
	if not rev:
		rays.append({"points": [s_in, Vector2.ZERO], "color": COL_INCIDENT, "width": 2.4, "arrow": true})
		rays.append({"points": [Vector2.ZERO, s_out], "color": COL_REFLECT, "width": 2.4, "arrow": true})
	else:
		rays.append({"points": [s_out, Vector2.ZERO], "color": COL_INCIDENT, "width": 2.4, "arrow": true})
		rays.append({"points": [Vector2.ZERO, s_in], "color": COL_REFLECT, "width": 2.4, "arrow": true})
	return rays


func _build_reflection_marks(i_deg: float, rev: bool) -> Array:
	var a := deg_to_rad(i_deg)
	var arc_r := 46.0
	var marks: Array = []
	# 光路可逆时入射 / 反射方向互换：角弧颜色跟着光线颜色走
	var inc_a0 := PI + a if not rev else PI - a
	var inc_a1 := PI + a if rev else PI
	marks.append({"type": "arc", "x": 0.0, "y": 0.0, "r": arc_r, "a0": minf(inc_a0, inc_a1), "a1": maxf(inc_a0, inc_a1), "color": COL_INCIDENT, "width": 2.0, "label": "i=%.0f°" % i_deg})
	var ref_a0 := PI if rev else PI - a
	var ref_a1 := PI if not rev else PI + a
	marks.append({"type": "arc", "x": 0.0, "y": 0.0, "r": arc_r, "a0": minf(ref_a0, ref_a1), "a1": maxf(ref_a0, ref_a1), "color": COL_REFLECT, "width": 2.0, "label": "r=%.0f°" % i_deg})
	marks.append({"type": "dot", "x": 0.0, "y": 0.0, "r": 3.0, "color": Color("#0F1B2D"), "label": "O"})
	marks.append({"type": "text", "x": -REFL_NORMAL_LEN + 10.0, "y": -7.0, "text": "法线", "color": COL_NORMAL, "size": 12})
	return marks


## 供教学能力（P5）使用：返回当前成像分析结果（不依赖是否已运行）。
func analyse() -> Dictionary:
	_find_nodes()
	return _compute()


## 已记录的数据点（物距 u, 像距 v），供步骤判定使用。
func data_points() -> Array:
	return _points


## 步骤自动判定：返回与实验 steps 对齐的 {"done","hint"} 数组（光学部分）。
func step_checks(experiment_id: String, ctx: Dictionary) -> Array:
	_find_nodes()
	var g := analyse()
	var started := bool(ctx.get("started", false))
	var readings: Array = ctx.get("readings", [])
	var pts := _points
	var out: Array = []
	var st := str(g.get("state", ""))
	var f := float(g.get("f", 10.0))
	var u := float(g.get("u", 0.0))
	var v := float(g.get("v", 0.0))
	var m := float(g.get("m", 0.0))
	var ok := st == "ok"
	var real := ok and bool(g.get("real", false))
	var sharp := real and bool(g.get("sharp", false))
	var has_rig := _source != null and _lens != null and _screen != null
	match experiment_id:
		"intro_optics":
			out.append(_chk(has_rig, "保持光源、凸透镜与光屏都在光具座上"))
			out.append(_chk(started, "点击顶部「运行」"))
			var equal_now := real and sharp and absf(m - 1.0) <= 0.03 and absf(u - 2.0 * f) <= 0.5
			var equal_2f: bool = _saw_equal or equal_now
			out.append(_chk(equal_2f, "拖动光源 / 光屏使 u = v = 2f，光屏上清晰成倒立等大实像"))
			out.append(_chk(pts.size() >= 2, "运行中拖动光源、光屏或调节焦距，累积多组记录（当前 %d 组）" % pts.size()))
		"convex_lens_imaging":
			out.append(_chk(_any_point(pts, func(p: Vector2) -> bool: return p.x > 2.0 * f + 0.3 and p.y > 0.0),
				"把光源放在 u > 2f 处并运行，记录倒立缩小实像"))
			out.append(_chk(_any_point(pts, func(p: Vector2) -> bool: return absf(p.x - 2.0 * f) <= 0.6 and p.y > 0.0),
				"把光源移到 u = 2f 处，记录倒立等大实像"))
			out.append(_chk(_any_point(pts, func(p: Vector2) -> bool: return p.x > f + 0.5 and p.x < 2.0 * f - 0.5 and p.y > 0.0),
				"把光源移到 f < u < 2f 之间，记录倒立放大实像"))
			var saw_virtual: bool = _saw_virtual or _any_point(pts, func(p: Vector2) -> bool: return p.y < 0.0)
			var need_focus_step := _saw_at_focus and saw_virtual
			var focus_hint := "把光源移到 u < f 处观察正立放大虚像" if _saw_at_focus else "把光源移到 u = f 处观察不成像，再移到 u < f 处观察虚像"
			out.append(_chk(need_focus_step, focus_hint))
			out.append(_chk(pts.size() >= 4, "在记录页查看数据表与 u–v 图像（已记录 %d 组）" % pts.size()))
		"measure_focal":
			var fixed_rig := ok and absf(u - 30.0) <= 0.6 and has_rig
			out.append(_chk(fixed_rig, "把光源固定在距透镜 30 cm 处，光屏放在 10 cm 附近"))
			out.append(_chk(started and sharp, "点击「运行」，拖动光屏直到像变清晰"))
			out.append(_chk(_saw_sharp, "像最清晰时停下（观察清晰成像状态）"))
			var f_meas := 0.0
			if ok and real and absf(u + v) > 0.001:
				f_meas = u * v / (u + v)
			var measured := _saw_sharp and ok and real and absf(f_meas - f) <= 0.5 and not readings.is_empty()
			out.append(_chk(measured, "读出 u、v 并代入 1/f = 1/u + 1/v 求出焦距（当前测算 f = %.1f cm，标称 %.1f cm）" % [f_meas, f]))
		"concave_lens_imaging":
			var is_concave := _lens != null and _lens_kind == "concave"
			out.append(_chk(_source != null and is_concave and _screen != null, "保持光源、凹透镜与光屏都在光具座上"))
			out.append(_chk(started, "点击顶部「运行」"))
			out.append(_chk(started and is_concave and ok and _any_point(pts, func(p: Vector2) -> bool: return absf(p.x - f) <= 0.6 and p.y < -0.5),
				"把光源移到 u = f 处，观察正立、缩小的虚像（v = −f/2）"))
			var far_ok := is_concave and ok and _any_point(pts, func(p: Vector2) -> bool: return p.x >= 2.0 * f - 0.5 and p.y < -0.5 and absf(p.y) < f)
			out.append(_chk(pts.size() >= 2 and far_ok, "移动光源到不同物距（如 u = 20 cm），确认像距始终小于焦距并累积记录（当前 %d 组）" % pts.size()))
		"plane_mirror_imaging":
			var is_mirror := _mirror != null
			out.append(_chk(is_mirror and _source != null and _screen != null, "保持光源、平面镜与光屏都在光具座上"))
			out.append(_chk(started and is_mirror and ok and not bool(g.get("real", true)), "点击顶部「运行」，观察镜后的正立、等大虚像"))
			var near_ok := is_mirror and _any_point(pts, func(p: Vector2) -> bool: return p.x <= 12.0 and absf(p.y - p.x) <= 0.1)
			var far_m := is_mirror and _any_point(pts, func(p: Vector2) -> bool: return p.x >= 28.0 and absf(p.y - p.x) <= 0.1)
			out.append(_chk(near_ok and far_m, "把光源移到距镜面 10 cm 和 30 cm 处，验证像距始终等于物距"))
			out.append(_chk(is_mirror and _saw_virtual and pts.size() >= 3, "光屏放在镜后承接不到像，确认平面镜成虚像（已记录 %d 组）" % pts.size()))
		"law_of_reflection":
			var rig := _mirror != null and _laser != null and _protractor != null
			out.append(_chk(rig, "把平面镜、量角器和激光笔都放在实验台上"))
			out.append(_chk(started and rig and ok, "点击顶部「运行」，观察入射光线、反射光线与法线（i = r = %.0f°）" % float(g.get("i", 0.0))))
			var small_ok := _any_point(_angle_points, func(p: Vector2) -> bool: return p.x <= 30.5)
			var large_ok := _any_point(_angle_points, func(p: Vector2) -> bool: return p.x >= 49.5)
			out.append(_chk(small_ok and large_ok, "把入射角分别调到小角度（≤ 30°）与大角度（≥ 50°）各记录一次"))
			out.append(_chk(_angle_points.size() >= 3, "累积至少 3 组 i / r 记录，确认反射角始终等于入射角（当前 %d 组）" % _angle_points.size()))
			out.append(_chk(_saw_reverse, "打开激光笔属性里的「光路可逆」，让光沿反射光线反向射入"))
	return out


func _any_point(points: Array, pred: Callable) -> bool:
	for p in points:
		if p is Vector2 and bool(pred.call(p)):
			return true
	return false


func _chk(done: bool, hint: String) -> Dictionary:
	return {"done": done, "hint": "" if done else hint}
