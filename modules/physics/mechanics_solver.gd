class_name MechanicsSolver
extends LabSolver
## 物理 · 力学求解器：
## - 斜面 + 小车：重力分解 G、支持力 N、摩擦力 f、加速度 a = g(sinθ - μcosθ)（驱动力不足时静止），
##   积分得到速度 v 与位移 s，按 v-t 记录数据并绘制图像。
## - 弹簧测力计：胡克定律 F = kx（k = 50 N/m），以小车质量作为悬挂载荷，超量程给出提示。

const G := 9.8
const SPRING_K := 50.0
const V_REF := 4.0

var _plane: ApparatusNode
var _cart: ApparatusNode
var _scale: ApparatusNode

var _has_plane_pair := false
var _has_spring := false
var _angle := 0.0
var _mu := 0.0
var _mass := 0.0
var _g_force := 0.0
var _n_force := 0.0
var _drive := 0.0
var _f_friction := 0.0
var _a := 0.0
var _v := 0.0
var _s := 0.0

var _spring_f := 0.0
var _spring_x := 0.0
var _spring_range := 5.0

var _v_points: Array = []


func _init() -> void:
	sample_interval = 0.25


func _on_reset() -> void:
	_plane = null
	_cart = null
	_scale = null
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		match n.def_id:
			"inclined_plane":
				if _plane == null:
					_plane = n
			"cart":
				if _cart == null:
					_cart = n
			"spring_scale":
				if _scale == null:
					_scale = n
	_has_plane_pair = _plane != null and _cart != null
	_has_spring = _scale != null
	_angle = 0.0
	_mu = 0.0
	_mass = 0.0
	_a = 0.0
	_v = 0.0
	_s = 0.0
	_spring_f = 0.0
	_spring_x = 0.0
	_v_points = []

	if _has_plane_pair:
		_angle = deg_to_rad(clampf(float(_plane.get_prop("angle", 30.0)), 1.0, 89.0))
		_mu = maxf(float(_plane.get_prop("friction", 0.2)), 0.0)
		_mass = maxf(float(_cart.get_prop("mass", 0.5)), 0.01)
		_g_force = _mass * G
		_n_force = _g_force * cos(_angle)
		_drive = _g_force * sin(_angle)
		var f_max := _mu * _n_force
		if _drive > f_max + 0.0001:
			_f_friction = f_max
			_a = G * (sin(_angle) - _mu * cos(_angle))
		else:
			_f_friction = _drive
			_a = 0.0

	if _has_spring:
		_spring_range = maxf(float(_scale.get_prop("range", 5.0)), 0.1)
		var load_m := maxf(float(_cart.get_prop("mass", 0.0)), 0.0) if _cart != null else 0.0
		_spring_f = load_m * G
		_spring_x = _spring_f / SPRING_K * 100.0


func _on_start() -> void:
	_v = 0.0
	_s = 0.0
	_v_points = [Vector2(0.0, 0.0)]
	if _has_plane_pair:
		_push("加速度 a", _a, "m/s²")
		_push("速度 v", 0.0, "m/s")
		_push("位移 s", 0.0, "m")
	if _has_spring:
		_push("弹力 F", _spring_f, "N")
		_push("形变量 x", _spring_x, "cm")
	readings_changed.emit()


func _step(dt: float) -> void:
	if _has_plane_pair:
		_v += _a * dt
		_s += _v * dt


func _sample() -> void:
	if _has_plane_pair:
		_v_points.append(Vector2(snappedf(time, 0.01), _v))
		_push("速度 v", _v, "m/s")
		_push("位移 s", _s, "m")
	if _has_spring:
		_push("形变量 x", _spring_x, "cm")


func series() -> Dictionary:
	if _has_plane_pair and _v_points.size() >= 2:
		return {
			"title": "v-t 图像（速度随时间变化）",
			"unit": "m/s",
			"points": _v_points.duplicate(),
			"color": ZPPalette.PHYSICS,
		}
	return {}


func overlay_for(node) -> Dictionary:
	if not _started_once:
		return {}
	if node == _cart and _has_plane_pair:
		var down := Vector2(cos(_angle), sin(_angle))      # 沿斜面向下
		var normal := Vector2(sin(_angle), -cos(_angle))   # 垂直斜面向上
		var vectors := [
			{"origin": Vector2(0, -4), "dir": Vector2.DOWN, "frac": 1.0, "label": "G=%.2fN" % _g_force, "color": ZPPalette.DANGER},
			{"origin": Vector2(0, -4), "dir": normal, "frac": _n_force / _g_force, "label": "N=%.2fN" % _n_force, "color": ZPPalette.PHYSICS},
			{"origin": Vector2(0, -4), "dir": -down, "frac": _f_friction / _g_force, "label": "f=%.2fN" % _f_friction, "color": ZPPalette.CHEMISTRY},
		]
		if _v > 0.01:
			vectors.append({"origin": Vector2(0, -4), "dir": down, "frac": _v / V_REF, "label": "v=%.2fm/s" % _v, "color": Color("#7C3AED")})
		return {
			"readout": "a = %.2f m/s²   v = %.2f m/s" % [_a, _v],
			"vectors": vectors,
		}
	if node == _scale and _has_spring:
		var over := _spring_f > _spring_range + 0.0001
		var data := {
			"readout": "F = %.2f N   x = %.1f cm" % [_spring_f, _spring_x],
			"vectors": [
				{"origin": Vector2(0, 8), "dir": Vector2.DOWN, "frac": minf(_spring_f / _spring_range, 1.25), "label": "F=%.2fN" % _spring_f, "color": ZPPalette.DANGER},
			],
		}
		if over:
			data["warning"] = "超出量程 %.1f N" % _spring_range
		return data
	return {}
