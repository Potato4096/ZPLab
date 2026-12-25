class_name ChemistrySolver
extends LabSolver
const ReactionEngine = preload("res://modules/chemistry/reaction_engine.gd")
## 化学模拟求解器：根据容器 content 状态生成现象叠加层（颜色 / 气泡 / 沉淀 / 析出铜），
## 处理酒精灯加热、温度变化与 CO₂ 体积采集，并把温度 / 气体数据写入记录。

const AMBIENT_TEMP := 25.0
const HEAT_RANGE := 240.0
const HEAT_MAX_TEMP := 85.0
const HEAT_RATE := 6.0
const COOL_RATE := 0.8
const HEAT_SPEEDUP := 1.8
const MAX_SERIES := 120
const TIT_NAOH_VOL := 20.0      # 烧杯中待测 NaOH 溶液体积（mL）
const TIT_NAOH_MMOL := 2.0      # 20.0 mL × 0.10 mol/L
const TIT_CONC := 0.10          # 稀盐酸浓度（mol/L）
const TIT_PHENOL_PH := 8.2      # 酚酞由红褪为无色的 pH 界限

var _temps: Dictionary = {}
var _gas: Dictionary = {}
var _last_state: Dictionary = {}
var _series: Array = []
var _seen_states: Dictionary = {}   # 容器曾出现过的物质状态（供步骤自动判定）
var _tit_points: Array = []         # 滴定曲线点集 Vector2(滴加体积 mL, pH)
var _tit_last_v := -999.0
var _tit_ph := 7.0
var _tit_mode := false
var _tit_burette: ApparatusNode = null
var _tit_container: ApparatusNode = null
var _tit_parts: Array = []
var _saw_red_phen := false          # 本次会话观察到酚酞遇碱变红
var _saw_fade := false              # 本次会话观察到酚酞褪为无色
var _saw_neutral := false           # 本次会话观察到 pH ≈ 7 的恰好完全反应点
var _saw_basic := false
var _saw_acidic := false
var _saw_low_acid := false          # 可溶碳酸盐 + 少量酸：碳酸氢盐中间体（无明显现象）
var _saw_excess_co2 := false        # 碳酸氢盐中间体继续加酸至过量：放出 CO₂
var _saw_reverse_drop := false      # 把碳酸钠溶液滴入稀盐酸：立即产生气泡


func _on_reset() -> void:
	_temps.clear()
	_gas.clear()
	_last_state.clear()
	_series.clear()
	_seen_states.clear()
	_tit_points.clear()
	_tit_last_v = -999.0
	_tit_ph = 7.0
	_tit_mode = false
	_tit_burette = null
	_tit_container = null
	_tit_parts = []
	_saw_red_phen = false
	_saw_fade = false
	_saw_neutral = false
	_saw_basic = false
	_saw_acidic = false
	_saw_low_acid = false
	_saw_excess_co2 = false
	_saw_reverse_drop = false
	for n in nodes:
		if n is ApparatusNode:
			_init_node(n as ApparatusNode)


func _on_start() -> void:
	for n in nodes:
		if n is ApparatusNode:
			_init_node(n as ApparatusNode)
	_refresh_titration()
	if _tit_mode:
		_push_titration_readings()
		_append_titration_point()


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


## 记录「用量 / 滴加顺序」相关的状态迁移：
## hcl_na2co3_1 为可溶碳酸盐 + 少量酸的碳酸氢盐中间体（无明显现象）；
## hcl_na2co3 为酸过量放出 CO₂（由中间体继续加酸，或把碳酸钠溶液滴入稀盐酸）。
func _note_transition(old_state: String, new_state: String) -> void:
	if new_state == "hcl_na2co3_1":
		_saw_low_acid = true
	elif new_state == "hcl_na2co3":
		if old_state == "hcl_na2co3_1":
			_saw_excess_co2 = true
		elif old_state == "hcl":
			_saw_reverse_drop = true


## 用量 / 滴加顺序摘要（供模块步骤判定，不依赖是否正在运行）。
func order_summary() -> Dictionary:
	return {
		"saw_low_acid": _saw_low_acid,
		"saw_excess_co2": _saw_excess_co2,
		"saw_reverse_drop": _saw_reverse_drop,
	}


func _is_container(node: ApparatusNode) -> bool:
	return node.props.has("content")


func start_message() -> String:
	_refresh_titration()
	if _tit_mode:
		return "开始记录 pH：调大滴定管「滴加体积」，每 %.2f s 采样一次" % sample_interval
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


## 自由沙盘（v0.22.0）：容器是否竖直对准点燃酒精灯的外焰（由 SandboxRules 按位置判定）。
func _is_flame_aligned(container: ApparatusNode) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var lamp := n as ApparatusNode
		if _lamp_lit(lamp) and bool(SandboxRules.heat_alignment(lamp, container).get("aligned", false)):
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


func _find_titration() -> void:
	_tit_burette = null
	_tit_container = null
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == "burette":
			_tit_burette = n as ApparatusNode
			break
	if _tit_burette == null:
		return
	var best: ApparatusNode = null
	var best_d := INF
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var c := n as ApparatusNode
		if not _is_container(c):
			continue
		var st := str(c.get_prop("content", ""))
		if st == "":
			continue
		var parts: Array = ReactionEngine.state_info(st).get("parts", [])
		if not (parts.has("naoh") or parts.has("hcl")):
			continue
		var d := c.position.distance_to(_tit_burette.position)
		if d < best_d:
			best_d = d
			best = c
	_tit_container = best


func _tit_volume() -> float:
	if _tit_burette == null:
		return 0.0
	return clampf(float(_tit_burette.get_prop("volume", 0.0)), 0.0, 25.0)


## 中和滴定 pH 模型：20.0 mL 0.10 mol/L NaOH 用 0.10 mol/L 盐酸滴定（1 cm³ = 1 mL = 1e-3 L）。
## 恰好完全反应时 V(HCl) = 20.0 mL、pH = 7；不足按过量 OH⁻、过量按剩余 H⁺ 取对数计算。
func _compute_titration_ph() -> float:
	if _tit_container == null:
		return 7.0
	var st := str(_tit_container.get_prop("content", ""))
	var parts: Array = ReactionEngine.state_info(st).get("parts", [])
	if parts.has("naoh") and parts.has("hcl"):
		return 7.0
	if parts.has("hcl") and not parts.has("naoh"):
		return 1.0
	if not parts.has("naoh"):
		return 7.0
	var n_acid := TIT_CONC * _tit_volume()
	var diff := TIT_NAOH_MMOL - n_acid
	if absf(diff) < 0.0001:
		return 7.0
	var v_total := TIT_NAOH_VOL + _tit_volume()
	if diff > 0.0:
		var oh := diff / v_total
		return clampf(14.0 + log(oh) / log(10.0), 0.0, 14.0)
	var h := -diff / v_total
	return clampf(-log(h) / log(10.0), 0.0, 14.0)


func _refresh_titration() -> void:
	_find_titration()
	_tit_mode = false
	_tit_parts = []
	if _tit_burette == null or _tit_container == null:
		return
	var st := str(_tit_container.get_prop("content", ""))
	var parts: Array = ReactionEngine.state_info(st).get("parts", [])
	if not (parts.has("naoh") or parts.has("hcl")):
		return
	_tit_mode = true
	_tit_parts = parts
	_seen_states[st] = true
	_tit_ph = _compute_titration_ph()
	if _tit_ph >= 10.0:
		_saw_basic = true
	if _tit_ph <= 4.0:
		_saw_acidic = true
	if _tit_ph >= 6.5 and _tit_ph <= 7.5:
		_saw_neutral = true
	if _tit_parts.has("phenolphthalein"):
		if _tit_ph > TIT_PHENOL_PH:
			_saw_red_phen = true
		elif _saw_red_phen:
			_saw_fade = true


func _titration_view(parts: Array, ph: float) -> Dictionary:
	var kind := "中性"
	if ph < 6.8:
		kind = "酸性"
	elif ph > 7.2:
		kind = "碱性"
	if parts.has("phenolphthalein"):
		if ph > TIT_PHENOL_PH:
			return {"name": "酚酞变红 · %s" % kind, "color": Color("#F472B6"),
				"note": "pH > 8.2，无色酚酞遇碱变红"}
		return {"name": "酚酞褪色 · %s" % kind, "color": Color("#E0F2FE"),
			"note": "pH ≤ 8.2，红色酚酞褪为无色"}
	if parts.has("litmus"):
		if ph < 5.0:
			return {"name": "石蕊变红 · 酸性", "color": Color("#EF4444"), "note": "pH < 5，石蕊遇酸变红"}
		if ph <= 8.0:
			return {"name": "石蕊呈紫 · 中性", "color": Color("#A78BFA"), "note": "5 ≤ pH ≤ 8，石蕊呈紫色"}
		return {"name": "石蕊变蓝 · 碱性", "color": Color("#3B82F6"), "note": "pH > 8，石蕊遇碱变蓝"}
	if ph < 6.8:
		return {"name": "稀盐酸过量 · 酸性", "color": Color("#93C5FD"), "note": "盐酸过量，溶液显酸性"}
	if ph > 7.2:
		return {"name": "氢氧化钠溶液 · 碱性", "color": Color("#BAE6FD"), "note": "氢氧化钠过量，溶液显碱性"}
	return {"name": "氯化钠溶液 · 中性", "color": Color("#E0F2FE"), "note": "酸碱恰好完全反应，生成氯化钠和水"}


func _push_titration_readings() -> void:
	_push("滴加 HCl 体积", _tit_volume(), "mL")
	_push("溶液 pH", _tit_ph, "")


func _append_titration_point() -> void:
	var v := _tit_volume()
	if absf(v - _tit_last_v) <= 0.001:
		return
	_tit_points.append(Vector2(v, _tit_ph))
	if _tit_points.size() > MAX_SERIES:
		_tit_points.pop_front()
	_tit_last_v = v


## 供模块步骤判定读取的滴定摘要（不依赖是否正在运行）。
func titration_summary() -> Dictionary:
	_refresh_titration()
	if not _tit_mode:
		return {"active": false, "ph": 7.0, "volume": 0.0, "distinct": 0, "points": [],
			"saw_fade": false, "saw_neutral": false, "saw_basic": false, "saw_acidic": false,
			"saw_red_phen": false}
	var seen_v := {}
	for p in _tit_points:
		seen_v[snappedf((p as Vector2).x, 0.05)] = true
	return {
		"active": true,
		"ph": _tit_ph,
		"volume": _tit_volume(),
		"distinct": seen_v.size(),
		"points": _tit_points.duplicate(),
		"saw_fade": _saw_fade,
		"saw_neutral": _saw_neutral,
		"saw_basic": _saw_basic,
		"saw_acidic": _saw_acidic,
		"saw_red_phen": _saw_red_phen,
	}


func _step(dt: float) -> void:
	_refresh_titration()
	if _tit_mode:
		if absf(_tit_volume() - _tit_last_v) > 0.001:
			_push_titration_readings()
			_append_titration_point()
		return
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
		var prev_state := str(_last_state.get(key, ""))
		if prev_state != state:
			_note_transition(prev_state, state)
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
	_refresh_titration()
	if _tit_mode:
		_push_titration_readings()
		_append_titration_point()
		return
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
			_push("生成 %s 体积" % str(info.get("gas_name", "CO₂")), float(_gas.get(key, 0.0)), "mL")
		if not series_done:
			_series.append(Vector2(time, t))
			if _series.size() > MAX_SERIES:
				_series.pop_front()
			series_done = true


func series() -> Dictionary:
	_refresh_titration()
	if _tit_mode:
		if _tit_points.size() < 2:
			return {}
		return {
			"title": "溶液 pH–滴加体积图像",
			"unit": "",
			"points": _tit_points.duplicate(),
			"color": Color("#10B981"),
			"x_label": "V(HCl)",
			"x_unit": "mL",
			"y_label": "pH",
		}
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
	_refresh_titration()
	if _tit_mode:
		if n == _tit_burette:
			return {"readout": "已滴加 %.1f mL" % _tit_volume()}
		if n.def_id == "ph_meter":
			var kind := "中性"
			if _tit_ph < 6.8:
				kind = "酸性"
			elif _tit_ph > 7.2:
				kind = "碱性"
			return {"readout": "pH %.2f · %s" % [_tit_ph, kind]}
		if n == _tit_container:
			var view := _titration_view(_tit_parts, _tit_ph)
			return {
				"readout": str(view.get("name", "")),
				"chem": {
					"effect": "",
					"color": view.get("color", Color("#E2E8F0")),
					"state": str(n.get_prop("content", "")),
				},
			}
	if n.def.has("bottle_of"):
		# v0.22.0 自由沙盘：试剂瓶头顶胶囊显示瓶内药品名
		var bottle_state := str(n.get_prop("content", str(n.def.get("bottle_of", ""))))
		return {"readout": str(ReactionEngine.state_info(bottle_state).get("name", bottle_state))}
	if n.def.has("tool_kind"):
		# v0.22.0 自由沙盘道具：胶头滴管在头顶胶囊显示已吸取的液体
		if str(n.def.get("tool_kind", "")) == "dropper":
			var held := str(n.get_prop("state", ""))
			if held.strip_edges() == "":
				return {"readout": "空滴管"}
			return {"readout": "已吸取 %s" % str(ReactionEngine.state_info(held).get("name", held))}
		return {}
	if n.def_id == "alcohol_lamp":
		if _lamp_lit(n):
			var heating := false
			var aligned_heat := false
			for other in nodes:
				if other is ApparatusNode and _is_container(other as ApparatusNode):
					if (other as ApparatusNode).position.distance_to(n.position) <= HEAT_RANGE:
						heating = true
						if bool(SandboxRules.heat_alignment(n, other as ApparatusNode).get("aligned", false)):
							aligned_heat = true
			var lamp_readout := "已点燃"
			if aligned_heat:
				lamp_readout = "外焰加热中"
			elif heating:
				lamp_readout = "加热中"
			return {"flame": 1.0, "readout": lamp_readout,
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
		if n.def_id == "measuring_cylinder":
			return {"readout": "量筒读数 %.1f mL" % float(n.get_prop("reading", 0.0))}
		return {}
	_seen_states[state] = true
	var nkey := n.get_instance_id()
	var prev_st := str(_last_state.get(nkey, ""))
	if prev_st != state:
		_note_transition(prev_st, state)
		_last_state[nkey] = state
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
		out["warning"] = "外焰加热中 · 反应加快" if _is_flame_aligned(n) else "加热中 · 反应加快"
	# v0.26.0（C1）：量筒精确读数显示在读数胶囊（药品名 · 读数 mL）
	if n.def_id == "measuring_cylinder":
		out["readout"] = "%s · %.1f mL" % [str(info.get("name", "")), float(n.get_prop("reading", 0.0))]
	return out
