class_name ThermalSolver
extends LabSolver
## 热学模拟求解器（v0.7.0 / v0.13.0）：水 / 煤油的升温与沸腾、海波与冰的熔化曲线。
## 加热源按距离作用：酒精灯（点燃，等效功率 1800 W，约 240 px）与电加热器（功率可调，约 190 px），
## 且只直接加热距加热源最近的容器（水浴时外层烧杯先受热）。
## v0.33.0：酒精灯外焰对准（与化学共用 SandboxRules.heat_alignment 空间关系）时功率 ×1.2，叠加层显示「外焰加热中」。
## 热传递（v0.13.0）：相距 BATH_RANGE 内的两个容器按温差交换热量 P = K·(T高 − T低)，高温放热、低温吸热，
## 用于模拟水浴加热与热平衡；冰在 0 ℃ 熔化时吸热但温度不变，完全熔化成水后才继续升温。
## 吸热升温 dT = P·dt / (c·m)；达到沸点后继续吸热温度不变；采样写入各容器「XX温度（℃）」。

const AMBIENT_TEMP := 25.0
const LAMP_POWER := 1800.0        # 酒精灯等效加热功率（教学加速模型，W）
const LAMP_ALIGN_BONUS := 1.2     # 容器竖直对准外焰时的功率倍率（v0.33.0）
const LAMP_RANGE := 240.0
const HEATER_RANGE := 190.0
const BATH_RANGE := 150.0         # 水浴 / 热传递有效距离（px）
const BATH_K := 45.0              # 热传递功率系数（W/℃），教学示意
const COOL_RATE := 0.8            # 停止加热后向环境回落速率（℃/s）
const RESOLIDIFY_RATE := 0.04     # 海波熔化中停止加热时的凝固速率（每秒熔化比例）
const MAX_SERIES := 160

const CONTAINERS := {
	"water_beaker": {
		"name": "水", "kind": "liquid", "c": 4200.0, "boil": 100.0,
		"color": Color("#93C5FD"), "line": Color("#2563EB"),
	},
	"oil_beaker": {
		"name": "煤油", "kind": "liquid", "c": 2100.0, "boil": 150.0,
		"color": Color("#FCD34D"), "line": Color("#EA580C"),
	},
	"hypo_tube": {
		"name": "海波", "kind": "melt", "c_solid": 1700.0, "c_liquid": 2100.0,
		"melt": 48.0, "latent": 100000.0,
		"color": Color("#C4B5FD"), "line": Color("#7C3AED"),
	},
	"ice_tube": {
		"name": "冰", "kind": "melt", "c_solid": 2100.0, "c_liquid": 4200.0,
		"melt": 0.0, "latent": 40000.0, "start": -10.0, "freeze": true,
		"color": Color("#7DD3FC"), "line": Color("#0D9488"),
	},
}

var _state: Dictionary = {}       # node instance id -> {t, melt, boiling}
var _series: Dictionary = {}      # node instance id -> Array[Vector2]
var _boiled: Dictionary = {}
var _melt_started: Dictionary = {}
var _melt_done: Dictionary = {}
var _liquid_rose: Dictionary = {}
var _boil_hold := 0
var _melt_hold := 0               # 处于熔化平台（0 ℃ / 48 ℃）的采样次数
var _saw_heat := false
var _saw_cooling := false
var _saw_temp_gap := false


func supports_thermal(node: ApparatusNode) -> bool:
	return CONTAINERS.has(node.def_id)


func _is_container(node: ApparatusNode) -> bool:
	return CONTAINERS.has(node.def_id)


func _on_reset() -> void:
	_state.clear()
	_series.clear()
	_boiled.clear()
	_melt_started.clear()
	_melt_done.clear()
	_liquid_rose.clear()
	_boil_hold = 0
	_melt_hold = 0
	_saw_heat = false
	_saw_cooling = false
	_saw_temp_gap = false
	for n in nodes:
		if n is ApparatusNode:
			_ensure_state(n as ApparatusNode)


func _on_start() -> void:
	for n in nodes:
		if n is ApparatusNode:
			_ensure_state(n as ApparatusNode)


func _ensure_state(node: ApparatusNode) -> void:
	if not _is_container(node):
		return
	var key := node.get_instance_id()
	if not _state.has(key):
		_state[key] = {"t": float(CONTAINERS[node.def_id].get("start", AMBIENT_TEMP)), "melt": 0.0, "boiling": false}
	if not _series.has(key):
		_series[key] = []


func live_props() -> bool:
	return true


func start_message() -> String:
	return "开始记录温度：每 %.2f s 采样一次" % sample_interval


## 会话观察标记（供步骤自动判定）。
func has_boiled() -> bool:
	return not _boiled.is_empty()


func has_melt_started() -> bool:
	return not _melt_started.is_empty()


func has_melt_done() -> bool:
	return not _melt_done.is_empty()


func has_liquid_rose() -> bool:
	return not _liquid_rose.is_empty()


func boil_hold_samples() -> int:
	return _boil_hold


func melt_hold_samples() -> int:
	return _melt_hold


func saw_heat() -> bool:
	return _saw_heat


func saw_cooling() -> bool:
	return _saw_cooling


func saw_temp_gap() -> bool:
	return _saw_temp_gap


func _temp_of_key(key: int) -> float:
	var st: Dictionary = _state.get(key, {})
	return float(st.get("t", AMBIENT_TEMP))


func _lamp_lit(node: ApparatusNode) -> bool:
	return node.def_id == "alcohol_lamp" and bool(node.get_prop("lit", false))


## 加热源是否直接加热该容器：只作用于量程内距离加热源最近的容器（水浴时外层烧杯先受热，管内物质靠热传递吸热）。
func _is_direct_target(container: ApparatusNode, source_pos: Vector2, max_dist: float) -> bool:
	var best: ApparatusNode = null
	var best_d := INF
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var c := n as ApparatusNode
		if not _is_container(c):
			continue
		var d := c.position.distance_to(source_pos)
		if d <= max_dist and d < best_d:
			best_d = d
			best = c
	return best == container


## 容器底部是否竖直对准该酒精灯外焰（与化学共用 SandboxRules.heat_alignment）。
func _lamp_aligned(lamp: ApparatusNode, container: ApparatusNode) -> bool:
	return bool(SandboxRules.heat_alignment(lamp, container).get("aligned", false))


## 容器获得的直接加热功率（W）：附近点燃的酒精灯 + 附近电加热器的功率之和（均须为最近容器）；
## 酒精灯对正对外焰的容器按 LAMP_ALIGN_BONUS 加成（v0.33.0）。
func _power_for(container: ApparatusNode) -> float:
	var p := 0.0
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var a := n as ApparatusNode
		if a == container:
			continue
		if _lamp_lit(a):
			if _is_direct_target(container, a.position, LAMP_RANGE):
				p += LAMP_POWER * (LAMP_ALIGN_BONUS if _lamp_aligned(a, container) else 1.0)
		elif a.def_id == "heater":
			if _is_direct_target(container, a.position, HEATER_RANGE):
				p += maxf(float(a.get_prop("power", 500.0)), 0.0)
	return p


## 净热功率（W）= 直接加热功率 + 与 BATH_RANGE 内相邻容器的热传递（正为从高温邻居吸热，负为向低温邻居放热）。
func _net_power(container: ApparatusNode, temps: Dictionary) -> float:
	var p := _power_for(container)
	var tk := float(temps.get(container.get_instance_id(), AMBIENT_TEMP))
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var o := n as ApparatusNode
		if o == container or not _is_container(o):
			continue
		if o.position.distance_to(container.position) > BATH_RANGE:
			continue
		var to := float(temps.get(o.get_instance_id(), AMBIENT_TEMP))
		p += BATH_K * (to - tk)
	return p


func _nearest_container(pos: Vector2, max_dist: float) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := max_dist
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var c := n as ApparatusNode
		if not _is_container(c):
			continue
		var d := c.position.distance_to(pos)
		if d <= best_d:
			best_d = d
			best = c
	return best


func _step(dt: float) -> void:
	# 成对热传递按同一时刻温度快照计算，保证吸热与放热对称（能量守恒）
	var temps := {}
	for n in nodes:
		if n is ApparatusNode and _is_container(n as ApparatusNode):
			var c := n as ApparatusNode
			_ensure_state(c)
			temps[c.get_instance_id()] = _temp_of_key(c.get_instance_id())
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if not _is_container(node):
			continue
		_ensure_state(node)
		var key := node.get_instance_id()
		var st: Dictionary = _state[key]
		var info: Dictionary = CONTAINERS[node.def_id]
		var mass := maxf(float(node.get_prop("mass", 100.0)), 5.0) / 1000.0
		var power := _net_power(node, temps)
		if str(info.get("kind", "")) == "melt":
			_step_melt(info, st, key, mass, power, dt)
		else:
			_step_liquid(info, st, key, mass, power, dt)
		_state[key] = st


func _step_liquid(info: Dictionary, st: Dictionary, key: int, mass: float, power: float, dt: float) -> void:
	var t := float(st.get("t", AMBIENT_TEMP))
	var boiling := bool(st.get("boiling", false))
	var c := float(info.get("c", 4200.0))
	if power > 0.0001:
		_saw_heat = true
		var tb := float(info.get("boil", 100.0))
		if t >= tb - 0.0001:
			t = tb
			boiling = true
			_boiled[key] = true
		else:
			t += power * dt / (c * mass)
			if t >= tb:
				t = tb
				boiling = true
				_boiled[key] = true
			else:
				boiling = false
	elif power < -0.0001:
		# 向相邻低温容器放热（热传递）：按放出的热量精确降温
		boiling = false
		t = maxf(0.0, t + power * dt / (c * mass))
	else:
		boiling = false
		if t > AMBIENT_TEMP + 0.0001:
			var nt := maxf(AMBIENT_TEMP, t - COOL_RATE * dt)
			if nt < t - 0.0001:
				_saw_cooling = true
			t = nt
	st["t"] = t
	st["boiling"] = boiling


## 相变物质（海波 48 ℃ / 冰 0 ℃）：按能量推进温度与熔化比例；冰支持凝固（freeze）与低于熔点启动。
func _step_melt(info: Dictionary, st: Dictionary, key: int, mass: float, power: float, dt: float) -> void:
	var tm := float(info.get("melt", 48.0))
	var c_s := float(info.get("c_solid", 1700.0))
	var c_l := float(info.get("c_liquid", 2100.0))
	var latent := float(info.get("latent", 100000.0))
	var can_freeze := bool(info.get("freeze", false))
	var rest := float(info.get("start", AMBIENT_TEMP))
	var t := float(st.get("t", AMBIENT_TEMP))
	var melt := float(st.get("melt", 0.0))
	if power > 0.0001:
		_saw_heat = true
		var e := power * dt
		if melt >= 1.0:
			t += e / (c_l * mass)
		elif t < tm - 0.0001:
			var need := (tm - t) * c_s * mass
			if e < need:
				t += e / (c_s * mass)
			else:
				t = tm
				melt = minf(1.0, melt + (e - need) / (latent * mass))
		else:
			t = tm
			melt = minf(1.0, melt + e / (latent * mass))
		if melt > 0.0:
			_melt_started[key] = true
		if melt >= 1.0:
			_melt_done[key] = true
			if t > tm + 2.0:
				_liquid_rose[key] = true
		if absf(t) < 0.005:
			t = 0.0  # 避免 -0.00 的显示
		st["t"] = t
		st["melt"] = melt
		return
	if power < -0.0001:
		var e2 := power * dt
		if melt >= 1.0:
			t += e2 / (c_l * mass)
			if can_freeze and t < tm:
				var excess := (tm - t) * c_l * mass
				var cap := latent * mass
				if excess <= cap:
					melt = clampf(1.0 - excess / cap, 0.0, 1.0)
					t = tm
				else:
					melt = 0.0
					t = maxf(rest, tm - (excess - cap) / (c_s * mass))
		elif melt > 0.0:
			t = tm
			melt = clampf(melt + e2 / (latent * mass), 0.0, 1.0)
		else:
			t = maxf(rest, t + e2 / (c_s * mass))
		if absf(t) < 0.005:
			t = 0.0
		st["t"] = t
		st["melt"] = melt
		return
	# 无净热量：海波熔化中停热会缓慢凝固；冰水在热平衡时保持；完全液态向室温回落
	if melt > 0.0 and melt < 1.0:
		if not can_freeze:
			melt = maxf(0.0, melt - RESOLIDIFY_RATE * dt)
			t = minf(t, tm)
	elif melt >= 1.0 and t > AMBIENT_TEMP + 0.0001:
		var nt := maxf(AMBIENT_TEMP, t - COOL_RATE * dt)
		if nt < t - 0.0001:
			_saw_cooling = true
		t = nt
	if absf(t) < 0.005:
		t = 0.0
	st["t"] = t
	st["melt"] = melt


func _sample() -> void:
	var temps := {}
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if not _is_container(node):
			continue
		_ensure_state(node)
		var key := node.get_instance_id()
		var st: Dictionary = _state[key]
		var info: Dictionary = CONTAINERS[node.def_id]
		var t := float(st.get("t", AMBIENT_TEMP))
		_push("%s温度" % str(info.get("name", "")), t, "℃")
		temps[node.def_id] = t
		if bool(st.get("boiling", false)):
			_boil_hold += 1
		if str(info.get("kind", "")) == "melt":
			var mv := float(st.get("melt", 0.0))
			if mv > 0.0 and mv < 1.0:
				_melt_hold += 1
		var pts: Array = _series[key]
		pts.append(Vector2(time, t))
		if pts.size() > MAX_SERIES:
			pts.pop_front()
		_series[key] = pts
	if temps.has("water_beaker") and temps.has("oil_beaker"):
		if float(temps["oil_beaker"]) - float(temps["water_beaker"]) >= 5.0:
			_saw_temp_gap = true


## 温度–时间曲线：首个容器为主曲线，其余容器作为附加曲线（more + legend）同图对比。
func series() -> Dictionary:
	var entries: Array = []
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if not _is_container(node):
			continue
		var key := node.get_instance_id()
		var pts: Array = _series.get(key, [])
		if pts.size() >= 1:
			entries.append([node, pts])
	if entries.is_empty():
		return {}
	var primary: Array = entries[0][1]
	var pinfo: Dictionary = CONTAINERS[entries[0][0].def_id]
	if entries.size() == 1:
		return {
			"title": "%s温度–时间图像" % str(pinfo.get("name", "")),
			"unit": "℃",
			"points": primary.duplicate(),
			"color": pinfo.get("line", Color("#2563EB")),
			"x_label": "t",
			"x_unit": "s",
			"y_label": "温度 T",
		}
	var names: PackedStringArray = []
	var legend: Array = []
	var more: Array = []
	for e in entries:
		var node2: ApparatusNode = e[0]
		var info2: Dictionary = CONTAINERS[node2.def_id]
		var nm := str(info2.get("name", ""))
		names.append(nm)
		legend.append({"label": nm, "color": info2.get("line", Color("#2563EB"))})
	var first := true
	for e in entries:
		if first:
			first = false
			continue
		var node3: ApparatusNode = e[0]
		var info3: Dictionary = CONTAINERS[node3.def_id]
		more.append({
			"label": str(info3.get("name", "")),
			"points": (e[1] as Array).duplicate(),
			"color": info3.get("line", Color("#EA580C")),
		})
	return {
		"title": "%s温度–时间图像" % "与".join(names),
		"unit": "℃",
		"points": primary.duplicate(),
		"color": pinfo.get("line", Color("#2563EB")),
		"x_label": "t",
		"x_unit": "s",
		"y_label": "温度 T",
		"more": more,
		"legend": legend,
	}


func overlay_for(node: Variant) -> Dictionary:
	if not (node is ApparatusNode):
		return {}
	var n := node as ApparatusNode
	if n.def_id == "alcohol_lamp":
		if _lamp_lit(n):
			var heating := false
			var aligned := false
			for other in nodes:
				if other is ApparatusNode and _is_container(other as ApparatusNode):
					if _is_direct_target(other as ApparatusNode, n.position, LAMP_RANGE):
						heating = true
						aligned = _lamp_aligned(n, other as ApparatusNode)
			return {
				"flame": 1.0,
				"readout": ("外焰加热中" if aligned else "加热中") if heating else "已点燃",
				"chem": {"effect": "lamp", "lit": 1.0, "color": Color("#F59E0B")},
			}
		return {}
	if n.def_id == "heater":
		var p := float(n.get_prop("power", 500.0))
		var heating2 := false
		for other in nodes:
			if other is ApparatusNode and _is_container(other as ApparatusNode):
				if _is_direct_target(other as ApparatusNode, n.position, HEATER_RANGE):
					heating2 = true
		if heating2:
			return {"readout": "加热中 · %d W" % int(round(p)), "glow": 0.95}
		return {"readout": "待机 · %d W" % int(round(p))}
	if n.def_id == "thermometer":
		var c := _nearest_container(n.position, 280.0)
		if c == null:
			return {}
		var t := _temp_of_key(c.get_instance_id())
		var rng := float(n.get_prop("range", 100.0))
		if t > rng + 0.05:
			return {"readout": "%.1f ℃" % t, "warning": "超过量程 %.0f ℃" % rng}
		return {"readout": "%.1f ℃" % t}
	if not _is_container(n):
		return {}
	_ensure_state(n)
	var key := n.get_instance_id()
	var st: Dictionary = _state[key]
	var info: Dictionary = CONTAINERS[n.def_id]
	var temp := float(st.get("t", AMBIENT_TEMP))
	var out: Dictionary = {"readout": "%.1f ℃" % temp}
	var effect := ""
	if str(info.get("kind", "")) == "melt":
		var melt := float(st.get("melt", 0.0))
		if melt < 1.0:
			effect = "solid"
			if melt > 0.0:
				out["readout"] = "%.1f ℃ · 熔化 %d%%" % [temp, int(round(melt * 100.0))]
	else:
		if bool(st.get("boiling", false)):
			effect = "bubbles"
			out["readout"] = "%.1f ℃ · 沸腾" % temp
	if bool(st.get("boiling", false)):
		out["warning"] = "沸腾中 · 持续吸热温度不变"
	out["chem"] = {
		"effect": effect,
		"color": info.get("color", Color("#93C5FD")),
		"precip_color": info.get("color", Color("#93C5FD")),
		"bubbling": bool(st.get("boiling", false)),
	}
	if effect == "solid":
		out["chem"]["melt"] = clampf(float(st.get("melt", 0.0)), 0.0, 1.0)
	return out


## 步骤自动判定（热学六个实验）：标志来自本次求解器会话，节点类条件直接看当前器材。
func step_checks(exp_id: String, ctx: Dictionary) -> Array:
	var nodes: Array = ctx.get("nodes", [])
	var readings: Array = ctx.get("readings", [])
	var series: Dictionary = ctx.get("series", {})
	var started := bool(ctx.get("started", false))
	var out: Array = []
	match exp_id:
		"intro_thermal":
			out.append(_chk(_count_def(nodes, "water_beaker") >= 1 and _count_def(nodes, "thermometer") >= 1
				and _count_def(nodes, "alcohol_lamp") >= 1 and _count_def(nodes, "iron_stand") >= 1,
				"从左侧器材库补齐铁架台、烧杯（水）、温度计与酒精灯"))
			out.append(_chk(_lamp_heating(nodes), "选中酒精灯，把「点燃」打开并放在烧杯附近（约 240 像素内）"))
			out.append(_chk(started and saw_heat() and _has_reading(readings, "水温度"),
				"点击顶栏「运行」，观察温度计示数上升"))
			out.append(_chk(started and saw_cooling(), "把酒精灯熄灭并继续运行片刻，观察水温回落"))
		"boil_water":
			out.append(_chk(_count_def(nodes, "water_beaker") >= 1 and _count_def(nodes, "thermometer") >= 1
				and _count_def(nodes, "alcohol_lamp") >= 1,
				"备齐烧杯（水）、温度计与酒精灯"))
			out.append(_chk(started and saw_heat() and _readings_count(readings, "水温度") >= 2,
				"点燃酒精灯并靠近烧杯，点击「运行」，观察水温升高"))
			out.append(_chk(boil_hold_samples() >= 4,
				"继续加热到 100 ℃ 沸腾：观察大量气泡，沸腾后温度保持不变"))
			out.append({"done": false, "hint": "在记录页查看水温–时间图像并导出报告；思考沸腾后温度不变的原因后手动勾选"})
		"compare_heat":
			out.append(_chk(_count_def(nodes, "water_beaker") >= 1 and _count_def(nodes, "oil_beaker") >= 1
				and _count_def(nodes, "thermometer") >= 1 and _count_def(nodes, "heater") >= 1,
				"准备烧杯（水）、烧杯（煤油）、温度计与电加热器各就位"))
			out.append(_chk(started and saw_heat() and _has_reading(readings, "水温度") and _has_reading(readings, "煤油温度"),
				"点击「运行」，观察两杯液体的初温与温度计示数变化"))
			out.append(_chk(saw_temp_gap() and readings.size() >= 20,
				"同时加热一段时间（约 5 s），比较水与煤油升温的快慢"))
			var more: Array = series.get("more", [])
			out.append(_chk(started and more.size() >= 1 and (series.get("points", []) as Array).size() >= 12
				and ((more[0] as Dictionary).get("points", []) as Array).size() >= 12,
				"在记录页查看两条温度–时间曲线并导出实验报告"))
		"melt_hypo":
			out.append(_chk(_count_def(nodes, "hypo_tube") >= 1 and _count_def(nodes, "thermometer") >= 1
				and _count_def(nodes, "alcohol_lamp") >= 1,
				"备齐试管（海波）、温度计与酒精灯"))
			out.append(_chk(started and has_melt_started(),
				"点燃酒精灯并点击「运行」，加热到 48 ℃ 开始熔化"))
			out.append(_chk(has_melt_done() and has_liquid_rose(),
				"继续加热：观察熔化时温度不变，全部熔化后温度继续升高"))
			out.append(_chk(started and has_melt_done() and readings.size() >= 24
				and (series.get("points", []) as Array).size() >= 12,
				"在记录页查看温度–时间图像，找出 48 ℃ 的水平段并导出报告"))
		"melt_ice":
			out.append(_chk(_count_def(nodes, "water_beaker") >= 1 and _count_def(nodes, "ice_tube") >= 1
				and _count_def(nodes, "thermometer") >= 2,
				"按水浴法组装：烧杯（水）、试管（冰）与两支温度计（分别测水温和冰温）"))
			out.append(_chk(started and saw_heat() and _readings_count(readings, "冰温度") >= 2,
				"点击「运行」：冰从水浴吸热，温度从 -10 ℃ 升高，烧杯中的水温下降"))
			out.append(_chk(has_melt_started() and melt_hold_samples() >= 3,
				"观察熔化过程：冰在 0 ℃ 开始熔化，继续吸热但温度保持 0 ℃ 不变"))
			out.append(_chk(started and has_melt_done() and has_liquid_rose() and _readings_count(readings, "冰温度") >= 12,
				"冰全部熔化成水后温度继续升高；在记录页查看水与冰两条曲线并导出报告"))
		"bath_water":
			out.append(_chk(_count_def(nodes, "iron_stand") >= 1 and _count_def(nodes, "water_beaker") >= 1
				and _count_def(nodes, "ice_tube") >= 1 and _count_def(nodes, "thermometer") >= 2
				and _count_def(nodes, "alcohol_lamp") >= 1,
				"备齐铁架台、烧杯（水）、试管（冰）、两支温度计与酒精灯"))
			out.append(_chk(_lamp_heating(nodes),
				"点燃酒精灯并靠近烧杯（约 240 像素内）：酒精灯先加热烧杯里的水"))
			out.append(_chk(started and has_melt_started() and melt_hold_samples() >= 3,
				"点击「运行」：热量由水传给冰（热传递），冰在 0 ℃ 熔化并保持温度不变"))
			out.append(_chk(started and has_melt_done() and has_liquid_rose() and _readings_count(readings, "冰温度") >= 12,
				"冰全部熔化后温度继续升高；在记录页对比水与冰两条曲线并导出报告"))
	return out


func _chk(done: bool, hint: String) -> Dictionary:
	return {"done": done, "hint": "" if done else hint}


func _count_def(nodes: Array, def_id: String) -> int:
	var c := 0
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == def_id:
			c += 1
	return c


func _lamp_heating(nodes: Array) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var lamp := n as ApparatusNode
		if not _lamp_lit(lamp):
			continue
		for c in nodes:
			if c is ApparatusNode and _is_container(c as ApparatusNode):
				if _is_direct_target(c as ApparatusNode, lamp.position, LAMP_RANGE):
					return true
	return false


func _has_reading(readings: Array, item: String) -> bool:
	return _readings_count(readings, item) >= 1


func _readings_count(readings: Array, item: String) -> int:
	var c := 0
	for r in readings:
		if r is Dictionary and str((r as Dictionary).get("item", "")) == item:
			c += 1
	return c
