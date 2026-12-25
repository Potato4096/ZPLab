class_name ChemistrySolver
extends LabSolver
const ReactionEngine = preload("res://modules/chemistry/reaction_engine.gd")
const ChemRules = preload("res://modules/chemistry/chem_rules.gd")
## 化学模拟求解器：根据容器 content 状态生成现象叠加层（颜色 / 气泡 / 沉淀 / 析出铜），
## 处理酒精灯加热、温度变化与 CO₂ 体积采集，并把温度 / 气体数据写入记录。

const AMBIENT_TEMP := 25.0
const HEAT_RANGE := 240.0
const HEAT_MAX_TEMP := 85.0
const HEAT_RATE := 6.0
const COOL_RATE := 0.8
const HEAT_SPEEDUP := 1.8
const MAX_SERIES := 120
const EVAP_RATE := 26.0           # v0.27.0 蒸发皿对准外焰加热时水分蒸发速率（%/s；偏离火焰 ×0.55）
const FILTER_DRAIN_DELAY := 0.45  # 漏斗中滤液下滴到下方承接容器的延时（s）
const GAS_RANGE := 210.0          # 产气容器与集气瓶的收集距离（px）
const GAS_TROUGH_RANGE := 170.0   # 集气瓶与盛水水槽（排水法装置）的距离（px）
const GAS_FILL_GAIN := 8.5        # 集气瓶集气速率 = 产气 gas_rate × 该系数（%/s）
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
var _filter_t: Dictionary = {}      # 漏斗滤液下滴计时（节点 id → s）
var _filtered_done := false         # 本次会话发生过过滤（滤液穿过滤纸进入承接容器）
var _evap_done := false             # 本次会话蒸发皿蒸干并析出晶体
var _jar_method: Dictionary = {}    # 集气瓶当前收集方法缓存（节点 id → 方法字典）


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
	_filter_t.clear()
	_filtered_done = false
	_evap_done = false
	_jar_method.clear()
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


## v0.30.0（C3 批次 2）：页面重建求解器（增删器材 / 首次运行）时，继承上一求解器的会话历史，
## 避免「曾出现过」的状态与过滤 / 蒸发结晶 / 滴定突跃等过程标记丢失导致步骤判定回退。
func inherit_history(prev: Variant) -> void:
	if not (prev is ChemistrySolver) or prev == self:
		return
	var p := prev as ChemistrySolver
	for k in p._seen_states.keys():
		_seen_states[k] = true
	_filtered_done = _filtered_done or p._filtered_done
	_evap_done = _evap_done or p._evap_done
	_saw_red_phen = _saw_red_phen or p._saw_red_phen
	_saw_fade = _saw_fade or p._saw_fade
	_saw_neutral = _saw_neutral or p._saw_neutral
	_saw_basic = _saw_basic or p._saw_basic
	_saw_acidic = _saw_acidic or p._saw_acidic
	_saw_low_acid = _saw_low_acid or p._saw_low_acid
	_saw_excess_co2 = _saw_excess_co2 or p._saw_excess_co2
	_saw_reverse_drop = _saw_reverse_drop or p._saw_reverse_drop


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


## 某容器当前的真实 pH（v0.30.0）：滴定模式下烧杯内溶液的 pH 由滴定模型实时给出（不再等于静态 content 的估算），
## 其它情况按通用 pH 规则估算。供 pH 试纸等道具读取与界面检验使用。
func effective_ph(node: Variant) -> float:
	_refresh_titration()
	if node is ApparatusNode:
		var n := node as ApparatusNode
		if _tit_mode and _tit_container != null and n == _tit_container:
			return _tit_ph
		return ReactionEngine.state_ph(str(n.get_prop("content", "")))
	return 7.0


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
		if node.props.has("gas_fill"):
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
	_evaporate_step(dt)
	_filter_step(dt)
	_collect_gas_step(dt)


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
		# v0.27.0：集气瓶记录收集进度；蒸发皿记录已蒸发水分
		if node.props.has("gas_fill"):
			var gst := str(node.get_prop("content", ""))
			if gst.begins_with(ReactionEngine.GAS_PREFIX):
				var gname := gst.trim_prefix(ReactionEngine.GAS_PREFIX)
				var gp := ChemRules.gas_props(gname)
				_push("收集 %s" % str(gp.get("formula", gname)), float(node.get_prop("gas_fill", 0.0)), "%")
			continue
		var state0 := str(node.get_prop("content", ""))
		if state0 == "":
			continue
		if node.props.has("evaporated"):
			_push("%s蒸发水分" % node.title, float(node.get_prop("evaporated", 0.0)), "%")
		elif node.def.has("filter"):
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
	# v0.31.0（C1 批次 3）：点滴板独立显色叠加（不当作普通容器参与加热 / 反应）
	if str(n.def.get("vessel", "")) == "spot_plate":
		return _spot_overlay(n)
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
		# v0.22.0 自由沙盘道具：胶头滴管在头顶胶囊显示已吸取的液体；v0.27.0 新增 pH 试纸
		var tk := str(n.def.get("tool_kind", ""))
		if tk == "dropper":
			var held := str(n.get_prop("state", ""))
			if held.strip_edges() == "":
				return {"readout": "空滴管"}
			return {"readout": "已吸取 %s" % str(ReactionEngine.state_info(held).get("name", held))}
		if tk == "ph_paper":
			if not bool(n.get_prop("dipped", false)):
				return {"readout": "pH 试纸（未蘸取）"}
			var phv := float(n.get_prop("ph", 7.0))
			return {"readout": "pH 试纸：pH %.1f · %s" % [phv, ReactionEngine.ph_kind(phv)],
				"swatch": {"color": _ph_color(phv)}}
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
	if n.props.has("evaporated"):
		var ev_ov := _evap_overlay(n)
		if not ev_ov.is_empty():
			return ev_ov
	if n.props.has("gas_fill"):
		return _gas_jar_overlay(n)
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
	# v0.27.0（C1 批次 2）：漏斗过滤状态与承接容器提示
	if bool(n.def.get("filter", false)):
		var fs := ReactionEngine.filter_split(state)
		if bool(fs.get("has_liquid", false)):
			if _find_receiver(n) == null:
				out["readout"] = "%s · 待过滤" % str(info.get("name", ""))
				out["warning"] = "漏斗下方未放置承接容器"
			else:
				out["readout"] = "过滤中 · 滤液下滴"
		else:
			out["readout"] = "滤纸上：%s" % str(info.get("name", ""))
	# v0.29.0（C3）：同一行内紧密并排的多个容器（如六支试管对照），读数胶囊交替上移，避免长药名标签互相遮挡
	if out.has("readout") and not out.has("pill_dy"):
		out["pill_dy"] = _pill_stagger(n)
	return out


## 通用读数胶囊防重叠：同一行（|Δy| ≤ 70）内相邻水平间距 < 135 px 的容器链成一簇，奇数位胶囊上移 32 px。
func _pill_stagger(n: ApparatusNode) -> float:
	var group: Array = []
	for m in nodes:
		if not (m is ApparatusNode):
			continue
		var o := m as ApparatusNode
		if not _is_container(o) or o.props.has("gas_fill") or o.props.has("evaporated") or bool(o.def.get("filter", false)):
			continue
		if str(o.get_prop("content", "")).strip_edges() == "":
			continue
		if absf(o.position.y - n.position.y) > 70.0:
			continue
		group.append(o)
	if group.is_empty():
		return 0.0
	group.append(n)
	group.sort_custom(func(a: ApparatusNode, b: ApparatusNode) -> bool: return a.position.x < b.position.x)
	var s := -1
	for k in group.size():
		if is_same(group[k], n):
			s = k
	if s < 0:
		return 0.0
	var left := 0
	var i := s
	while i > 0 and group[i].position.x - group[i - 1].position.x < 135.0:
		i -= 1
		left += 1
	var right := 0
	i = s
	while i < group.size() - 1 and group[i + 1].position.x - group[i].position.x < 135.0:
		i += 1
		right += 1
	if left + right < 1:
		return 0.0
	return -32.0 if left % 2 == 1 else 0.0


# --------------------------------------------------------------------------
# v0.27.0（C1 批次 2）：蒸发结晶 / 过滤 / 气体收集 / pH 试纸 的通用物性过程
# 只读节点位置与物质对象属性（溶解度 / 溶解性 / 密度 / 水溶性 / pH），不写死具体药品对。
# --------------------------------------------------------------------------
const _PH_STOPS := [
	[1.0, Color("#DC2626")], [3.0, Color("#F97316")], [5.0, Color("#FACC15")],
	[7.0, Color("#22C55E")], [9.0, Color("#06B6D4")], [11.0, Color("#2563EB")],
	[14.0, Color("#7C3AED")],
]


## pH 试纸颜色带：pH 1（红）→ 4（橙）→ 5（黄）→ 7（绿）→ 9（青）→ 11（蓝）→ 14（紫）。
func _ph_color(ph: float) -> Color:
	var v := clampf(ph, 1.0, 14.0)
	for i in range(_PH_STOPS.size() - 1):
		var a: Array = _PH_STOPS[i]
		var b: Array = _PH_STOPS[i + 1]
		if v <= float(b[0]):
			var t := (v - float(a[0])) / maxf(float(b[0]) - float(a[0]), 0.001)
			return (a[1] as Color).lerp(b[1] as Color, clampf(t, 0.0, 1.0))
	return _PH_STOPS[_PH_STOPS.size() - 1][1]


## 漏斗下方 / 旁边的承接容器：水平偏差 ≤ 100 px，且容器口部位于漏斗下端下方合理范围。
func _find_receiver(funnel: ApparatusNode) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := INF
	var fb := funnel.position.y + funnel.size.y * 0.5 * funnel.scale.y
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var c := n as ApparatusNode
		if c == funnel or not c.props.has("content") or c.props.has("gas_fill") or c.props.has("evaporated"):
			continue
		if c.def.has("tool_kind") or bool(c.def.get("filter", false)):
			continue
		if c.position.y <= funnel.position.y:
			continue
		var dx := absf(c.position.x - funnel.position.x)
		if dx > 100.0:
			continue
		var ctop := c.position.y - c.size.y * 0.5 * c.scale.y
		var dy := ctop - fb
		if dy < -70.0 or dy > 130.0:
			continue
		var d := absf(dx) + absf(dy) * 0.5
		if d < best_d:
			best_d = d
			best = c
	return best


## 蒸发：蒸发皿（props.has("evaporated")）内有水且受热 → 水分按速率减少；蒸干后 content 变为干态溶质（晶体）。
func _evaporate_step(dt: float) -> void:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var dish := n as ApparatusNode
		if not dish.props.has("evaporated"):
			continue
		var st := str(dish.get_prop("content", ""))
		if st.strip_edges() == "":
			continue
		var ev := float(dish.get_prop("evaporated", 0.0))
		var einfo := ReactionEngine.evap_info(st)
		if not bool(einfo.get("has_water", false)):
			continue
		if ev >= 99.5:
			# 蒸干后又加入含水溶液（如向晶体中加水）：重新开始蒸发
			dish.set_prop("evaporated", 0.0)
			ev = 0.0
		if not _is_heated(dish):
			continue
		var factor := 1.0 if _is_flame_aligned(dish) else 0.55
		var new_ev := minf(100.0, ev + EVAP_RATE * factor * dt)
		if new_ev >= 99.5:
			dish.set_prop("evaporated", 100.0)
			dish.set_prop("content", str(einfo.get("dry_state", "")))
			var dst := str(dish.get_prop("content", ""))
			if dst != "":
				_seen_states[dst] = true
			_evap_done = true
		else:
			dish.set_prop("evaporated", new_ev)


## 过滤：漏斗（def.filter）内是固液混合物且下方有承接容器 → 延时后滤液穿过滤纸进入承接容器、固体截留。
func _filter_step(dt: float) -> void:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var f := n as ApparatusNode
		if not bool(f.def.get("filter", false)) or not f.props.has("content"):
			continue
		var key := f.get_instance_id()
		var st := str(f.get_prop("content", ""))
		if st.strip_edges() == "":
			_filter_t.erase(key)
			continue
		var split := ReactionEngine.filter_split(st)
		if not bool(split.get("ok", false)) or not bool(split.get("has_liquid", false)):
			_filter_t.erase(key)
			continue
		var recv := _find_receiver(f)
		if recv == null:
			_filter_t[key] = 0.0
			continue
		var t := float(_filter_t.get(key, 0.0)) + dt
		if t < FILTER_DRAIN_DELAY:
			_filter_t[key] = t
			continue
		_filter_t[key] = 0.0
		var filtrate_state := str(split.get("filtrate_state", ""))
		var r_old := str(recv.get_prop("content", ""))
		var res := ReactionEngine.mix_states(r_old, filtrate_state)
		if bool(res.get("changed", false)):
			recv.set_prop("content", str(res.get("state", r_old)))
			_seen_states[str(recv.get_prop("content", ""))] = true
		f.set_prop("content", str(split.get("retained_state", "")))
		_filtered_done = true


## 集气瓶收集方案：附近有盛水水槽 → 排水法；否则按集气瓶正放 / 倒放与气体密度、水溶性判定。
func _jar_plan(jar: ApparatusNode, gname: String) -> Dictionary:
	var near_water := false
	for w in nodes:
		if not (w is ApparatusNode):
			continue
		var tn := w as ApparatusNode
		if tn == jar or not tn.props.has("content"):
			continue
		if str(tn.def.get("vessel", "")) != "water_trough":
			continue
		if tn.position.distance_to(jar.position) > GAS_TROUGH_RANGE:
			continue
		if ReactionEngine.state_parts(str(tn.get_prop("content", ""))).has("water"):
			near_water = true
	return ChemRules.collect_method(gname, bool(jar.get_prop("inverted", false)), near_water)


## 气体收集：产气容器（state_info.gas_rate > 0）GAS_RANGE 内的集气瓶按方案累积集气进度。
func _collect_gas_step(dt: float) -> void:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var src := n as ApparatusNode
		if not _is_container(src) or src.props.has("gas_fill") or src.props.has("evaporated"):
			continue
		var st := str(src.get_prop("content", ""))
		if st.strip_edges() == "":
			continue
		var info := ReactionEngine.state_info(st)
		var rate := float(info.get("gas_rate", 0.0))
		if rate <= 0.0:
			continue
		var gname := str(info.get("gas_name", ReactionEngine.GAS_CO2))
		var boost := HEAT_SPEEDUP if _is_heated(src) else 1.0
		for m in nodes:
			if not (m is ApparatusNode):
				continue
			var jar := m as ApparatusNode
			if not jar.props.has("gas_fill") or jar == src:
				continue
			if jar.position.distance_to(src.position) > GAS_RANGE:
				continue
			var plan := _jar_plan(jar, gname)
			_jar_method[jar.get_instance_id()] = plan
			if not bool(plan.get("ok", false)):
				continue
			var jst := str(jar.get_prop("content", ""))
			if jst.begins_with(ReactionEngine.GAS_PREFIX) and jst != ReactionEngine.gas_state(gname):
				continue
			var fill := float(jar.get_prop("gas_fill", 0.0))
			if fill >= 100.0:
				continue
			var nf := minf(100.0, fill + rate * GAS_FILL_GAIN * boost * dt)
			if nf > fill + 0.0001:
				jar.set_prop("gas_fill", nf)
				if not jst.begins_with(ReactionEngine.GAS_PREFIX):
					jar.set_prop("content", ReactionEngine.gas_state(gname))


## 空集气瓶附近最近的产气容器及其收集方案（用于提示「应倒放 / 不宜排水法」等）。
func _nearest_gas_plan(jar: ApparatusNode) -> Dictionary:
	var best_src: ApparatusNode = null
	var best_d := GAS_RANGE
	var best_gas := ""
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var src := n as ApparatusNode
		if src == jar or not _is_container(src) or src.props.has("gas_fill") or src.props.has("evaporated"):
			continue
		var st := str(src.get_prop("content", ""))
		if st.strip_edges() == "":
			continue
		var info := ReactionEngine.state_info(st)
		if float(info.get("gas_rate", 0.0)) <= 0.0:
			continue
		var d := src.position.distance_to(jar.position)
		if d <= best_d:
			best_d = d
			best_src = src
			best_gas = str(info.get("gas_name", ReactionEngine.GAS_CO2))
	if best_src == null:
		return {}
	return {"gas": best_gas, "plan": _jar_plan(jar, best_gas)}


func _evap_overlay(n: ApparatusNode) -> Dictionary:
	var st := str(n.get_prop("content", ""))
	if st.strip_edges() == "":
		return {}
	var ev := float(n.get_prop("evaporated", 0.0))
	var einfo := ReactionEngine.evap_info(st)
	if not bool(einfo.get("ok", false)):
		return {}
	var has_water := bool(einfo.get("has_water", false))
	if ev >= 99.5 and not has_water:
		var ccol: Color = einfo.get("crystal_color", Color("#F8FAFC"))
		return {"readout": "%s · 已蒸干" % str(einfo.get("crystal_name", "晶体")),
			"chem": {"effect": "crystals", "color": ccol, "crystal_color": ccol, "crystals": 1.0}}
	if not has_water:
		return {}
	if ev >= 99.5:
		ev = 0.0
	var onset := float(einfo.get("crystal_onset", 100.0))
	var amt := 0.0
	if ev > onset:
		amt = clampf((ev - onset) / maxf(100.0 - onset, 1.0), 0.0, 1.0)
	var fill := maxf(0.03, 0.52 * (1.0 - ev / 100.0))
	var ccol2: Color = einfo.get("crystal_color", Color("#F8FAFC"))
	var chem := {"effect": "", "color": einfo.get("solution_color", Color("#E2E8F0")), "fill": fill,
		"crystals": amt, "crystal_color": ccol2}
	var readout := "%s · 已蒸发 %d%%" % [str(ReactionEngine.state_info(st).get("name", "")), int(round(ev))]
	if amt > 0.02:
		readout += " · 析出晶体"
	return {"readout": readout, "chem": chem}


func _gas_jar_overlay(n: ApparatusNode) -> Dictionary:
	var st := str(n.get_prop("content", ""))
	if st.begins_with(ReactionEngine.GAS_PREFIX):
		var g := st.trim_prefix(ReactionEngine.GAS_PREFIX)
		var fill := clampf(float(n.get_prop("gas_fill", 0.0)), 0.0, 100.0)
		var plan := _jar_plan(n, g)
		var gp := ChemRules.gas_props(g)
		var gname := str(gp.get("name", g))
		var method := str(plan.get("method", ""))
		var readout := ""
		if fill >= 99.5:
			readout = "%s · 已集满（%s）" % [gname, method]
		else:
			readout = "%s · %d%%（%s）" % [gname, int(round(fill)), method]
		var out := {"readout": readout}
		if not bool(plan.get("ok", true)):
			out["warning"] = str(plan.get("note", ""))
		return out
	var near := _nearest_gas_plan(n)
	if not near.is_empty():
		var g2 := str(near.get("gas", ""))
		var plan2: Dictionary = near.get("plan", {})
		if bool(plan2.get("ok", false)):
			return {"readout": "集气准备：%s（%s）" % [str(ChemRules.gas_props(g2).get("name", g2)), str(plan2.get("method", ""))]}
		return {"readout": "集气瓶（空）", "warning": str(plan2.get("note", ""))}
	return {}


## 过程摘要（供模块步骤判定 / 冒烟）：汇总过滤、蒸发结晶、集气、pH 试纸读数（不依赖求解器是否运行）。
func process_summary() -> Dictionary:
	var out := {"filtered": _filtered_done, "crystals": _evap_done, "gas": {}, "gas_method": {},
		"ph": -1.0, "evaporated": 0.0, "ph_kind": "", "gas_any": false}
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if bool(node.def.get("filter", false)):
			var st := str(node.get_prop("content", ""))
			if st != "":
				var sp := ReactionEngine.filter_split(st)
				if bool(sp.get("has_solid", false)) and not bool(sp.get("has_liquid", true)):
					out["filtered"] = true
		if node.props.has("evaporated"):
			var ev := float(node.get_prop("evaporated", 0.0))
			out["evaporated"] = maxf(float(out.get("evaporated", 0.0)), ev)
			if ev >= 99.5:
				var st2 := str(node.get_prop("content", ""))
				if st2 != "" and not bool(ReactionEngine.evap_info(st2).get("has_water", false)):
					out["crystals"] = true
		if node.props.has("gas_fill"):
			var gst := str(node.get_prop("content", ""))
			if gst.begins_with(ReactionEngine.GAS_PREFIX):
				var g := gst.trim_prefix(ReactionEngine.GAS_PREFIX)
				var fill := float(node.get_prop("gas_fill", 0.0))
				var gd: Dictionary = out["gas"]
				gd[g] = maxf(float(gd.get(g, 0.0)), fill)
				out["gas_method"][g] = str(_jar_plan(node, g).get("method", ""))
				if fill > 0.0:
					out["gas_any"] = true
		if node.def.has("tool_kind") and str(node.def.get("tool_kind", "")) == "ph_paper" and bool(node.get_prop("dipped", false)):
			out["ph"] = float(node.get_prop("ph", 7.0))
			out["ph_kind"] = ReactionEngine.ph_kind(out["ph"])
	return out


# --------------------------------------------------------------------------
# v0.31.0（C1 批次 3）：点滴板显色叠加 —— 6 孔白瓷比色板
# --------------------------------------------------------------------------
const SPOT_WELL_POS := [
	Vector2(-42.0, -15.0), Vector2(0.0, -15.0), Vector2(42.0, -15.0),
	Vector2(-42.0, 17.0), Vector2(0.0, 17.0), Vector2(42.0, 17.0),
]


## 点滴板叠加：解析 "spot::s1|…|s6"，孔穴颜色由通用规则 ReactionEngine.state_info(state).color 决定
## （指示剂显色 / 沉淀颜色 / 离子颜色全部来自试剂对象属性，不在此写死任何药品对）。
func _spot_overlay(n: ApparatusNode) -> Dictionary:
	var raw := str(n.get_prop("wells", ""))
	var body := raw.trim_prefix("spot::") if raw.begins_with("spot::") else ""
	var parts := body.split("|", true) if body != "" else PackedStringArray()
	var wells: Array = []
	var last_name := ""
	for i in SPOT_WELL_POS.size():
		if i >= parts.size() or str(parts[i]) == "":
			continue
		var st := str(parts[i])
		_seen_states[st] = true
		var info := ReactionEngine.state_info(st)
		wells.append({"x": SPOT_WELL_POS[i].x, "y": SPOT_WELL_POS[i].y, "r": 11.0,
			"color": info.get("color", Color("#E2E8F0")), "state": st})
		last_name = str(info.get("name", st))
	if wells.is_empty():
		return {"readout": "点滴板（空）", "chem": {"effect": "spot", "wells": []}}
	return {"readout": "点滴板：%d 孔 · %s" % [wells.size(), last_name],
		"chem": {"effect": "spot", "wells": wells}}
