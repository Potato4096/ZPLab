class_name ChemistrySolver
extends LabSolver
## 化学模拟求解器：根据容器 content 状态生成现象叠加层（颜色 / 气泡 / 沉淀 / 析出铜），
## 处理酒精灯加热、温度变化与 CO₂ 体积采集，并把温度 / 气体数据写入记录。

const AMBIENT_TEMP := 25.0
const HEAT_RANGE := 240.0
const HEAT_MAX_TEMP := 85.0
const HEAT_RATE := 6.0
const COOL_RATE := 0.8
const HEAT_SPEEDUP := 1.8
const MAX_SERIES := 120

var _temps: Dictionary = {}
var _gas: Dictionary = {}
var _last_state: Dictionary = {}
var _series: Array = []
var _seen_states: Dictionary = {}   # 容器曾出现过的物质状态（供步骤自动判定）


func _on_reset() -> void:
	_temps.clear()
	_gas.clear()
	_last_state.clear()
	_series.clear()
	_seen_states.clear()
	for n in nodes:
		if n is ApparatusNode:
			_init_node(n as ApparatusNode)


func _on_start() -> void:
	for n in nodes:
		if n is ApparatusNode:
			_init_node(n as ApparatusNode)


func _init_node(node: ApparatusNode) -> void:
	if not _is_container(node):
		return
	var key := node.get_instance_id()
	_temps[key] = AMBIENT_TEMP
	_gas[key] = 0.0
	var st := str(node.get_prop("content", ""))
	_last_state[key] = st
	if st != "":
		_seen_states[st] = true


## 本次求解器生命周期内容器曾出现过的物质状态集合（id → true）。
func seen_states() -> Dictionary:
	return _seen_states


func _is_container(node: ApparatusNode) -> bool:
	return node.props.has("content")


func start_message() -> String:
	return "开始记录实验数据：每 %.2f s 采样一次" % sample_interval


func live_props() -> bool:
	return true


func _temp_of(node: ApparatusNode) -> float:
	var key := node.get_instance_id()
	return float(_temps.get(key, AMBIENT_TEMP))


func _lamp_lit(node: ApparatusNode) -> bool:
	return node.def_id == "alcohol_lamp" and bool(node.get_prop("lit", false))


func _is_heated(container: ApparatusNode) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var lamp := n as ApparatusNode
		if _lamp_lit(lamp) and lamp.position.distance_to(container.position) <= HEAT_RANGE:
			return true
	return false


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
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if not _is_container(node):
			continue
		var key := node.get_instance_id()
		var state := str(node.get_prop("content", ""))
		if state != "":
			_seen_states[state] = true
		if str(_last_state.get(key, "")) != state:
			_last_state[key] = state
			_gas[key] = 0.0
			if state != "":
				_seen_states[state] = true
		if not _temps.has(key):
			_temps[key] = AMBIENT_TEMP
		var heated := _is_heated(node)
		var t := float(_temps[key])
		if heated:
			t = minf(t + HEAT_RATE * dt, HEAT_MAX_TEMP)
		else:
			t = maxf(AMBIENT_TEMP, t - COOL_RATE * dt)
		_temps[key] = t
		var info := ReactionEngine.state_info(state)
		var rate := float(info.get("gas_rate", 0.0))
		if rate > 0.0:
			if heated:
				rate *= HEAT_SPEEDUP
			_gas[key] = float(_gas.get(key, 0.0)) + rate * dt


func _sample() -> void:
	var series_done := false
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if not _is_container(node):
			continue
		var state := str(node.get_prop("content", ""))
		if state == "":
			continue
		var key := node.get_instance_id()
		var info := ReactionEngine.state_info(state)
		var t := float(_temps.get(key, AMBIENT_TEMP))
		_push("%s温度" % node.title, t, "℃")
		if float(info.get("gas_rate", 0.0)) > 0.0:
			_push("生成 CO₂ 体积", float(_gas.get(key, 0.0)), "mL")
		if not series_done:
			_series.append(Vector2(time, t))
			if _series.size() > MAX_SERIES:
				_series.pop_front()
			series_done = true


func series() -> Dictionary:
	if _series.size() < 2:
		return {}
	return {
		"title": "溶液温度–时间图像",
		"unit": "℃",
		"points": _series.duplicate(),
		"color": Color("#10B981"),
	}


func overlay_for(node: Variant) -> Dictionary:
	if not (node is ApparatusNode):
		return {}
	var n := node as ApparatusNode
	if n.def_id == "alcohol_lamp":
		if _lamp_lit(n):
			var heating := false
			for other in nodes:
				if other is ApparatusNode and _is_container(other as ApparatusNode):
					if (other as ApparatusNode).position.distance_to(n.position) <= HEAT_RANGE:
						heating = true
			return {"flame": 1.0, "readout": "加热中" if heating else "已点燃",
				"chem": {"effect": "lamp", "lit": 1.0, "color": Color("#F59E0B")}}
		return {}
	if n.def_id == "thermometer":
		var c := _nearest_container(n.position, 280.0)
		if c != null:
			return {"readout": "%.1f ℃" % _temp_of(c)}
		return {}
	if not _is_container(n):
		return {}
	var state := str(n.get_prop("content", ""))
	if state == "":
		return {}
	_seen_states[state] = true
	var info := ReactionEngine.state_info(state)
	var rate := float(info.get("gas_rate", 0.0))
	var heated2 := rate > 0.0 and _is_heated(n)
	var out := {
		"readout": str(info.get("name", "")),
		"chem": {
			"effect": str(info.get("effect", "")),
			"color": info.get("color", Color("#E2E8F0")),
			"precip_color": info.get("precip_color", Color("#2563EB")),
			"state": state,
			"bubbling": rate > 0.0,
			"heated": heated2,
		},
	}
	if heated2:
		out["warning"] = "加热中 · 反应加快"
	return out
