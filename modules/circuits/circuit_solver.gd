class_name CircuitSolver
extends LabSolver
## 电路（直流电路）求解器：改进节点电压法（MNA，v0.24.0 起支持多端 / 非线性元件迭代）。
## - 电源：电池组 / 学生电源（电动势 E、内阻 r）；小灯泡（R = U额² / P额，多规格）；
##   开关（断开 = 不导通，闭合 ≈ 导线）、单刀双掷开关（公共端 A 掷向触点 1 / 2）；
##   电流表（≈ 导线，量程 0.6 / 3 A）、电压表（≈ 断路，量程 3 / 15 V）；
##   定值电阻（R 可调）、滑动变阻器（两端 + 滑片共 4 接线柱，按滑片位置分成两段电阻 + 滑片内侧节点）、
##   发光二极管（分段线性迭代模型：正向导通 Vf + 30 Ω，反向截止 ≈ 断路）、
##   电铃 / 电动机（电阻负载 + 通电动作叠加层）、保险丝（电流超额定累积时间后熔断为断路）。
## - 导线与接线柱来自 LabCanvas 的实时导线表（set_wires）；overlay 输出读数、警示与动画数据。

signal fault_changed(text: String)

const SMALL_R := 0.0001       # 闭合开关、电流表、导线的等效电阻
const VOLTMETER_R := 1.0e6    # 理想电压表近似（近似断路）
const SHORT_REXT := 0.15      # 外电路等效电阻低于该值视为短路
const MIN_R := 0.000001
const FUSE_R := 0.02          # 保险丝正常时等效电阻
const FUSE_BLOW_T := 0.30     # 过载累积时间阈值（按 电流/额定 加权；2 倍额定约 0.15 s 熔断）
const LED_RON := 30.0         # 发光二极管导通后的动态电阻
const LED_IOFF_G := 1.0e-9    # 截止时等效电导（≈ 断路）

var wires: Array = []
var status_text := "断路"      # 通路 | 断路 | 短路

var _batteries: Array = []    # 电池组 / 学生电源
var _bulbs: Array = []        # 小灯泡（多规格）
var _switches: Array = []     # 单刀单掷开关
var _dpdts: Array = []        # 单刀双掷开关
var _ammeters: Array = []
var _voltmeters: Array = []
var _resistors: Array = []    # 定值电阻
var _rheostats: Array = []    # 滑动变阻器
var _leds: Array = []         # 发光二极管
var _bells: Array = []        # 电铃
var _motors: Array = []       # 电动机
var _fuses: Array = []        # 保险丝

var _result: Dictionary = {}
var _record_data: Dictionary = {}
var _short := false
var _fuse_load: Dictionary = {}
var _fuse_acc: Dictionary = {}
var _led_state: Dictionary = {}

# v0.25.0：探究式实验数据轨迹。每次 _solve() 追加一份快照（通路 / 断路 / 短路），
# 跨 refresh_live() 保留、仅在 reset() 清空，供 step_checks 判断「多组不同电压 / 电阻 / 滑片」数据。
var trials: Array = []
# 会话事件统计：short 出现过短路 / blown 熔断次数 / blown_by_short 短路引起熔断 /
# conduct 出现过通路 / open 出现过断路 / reverse 电表正负接反 / over_range 电表超量程
var history: Dictionary = {"short": false, "blown": 0, "blown_by_short": false, "conduct": false, "open": false, "reverse": false, "over_range": false}

# 并查集 / 节点编号（_solve 期间的有效上下文）
var _uf_parent: Dictionary = {}
var _uf_root_net: Dictionary = {}
var _wiper: Dictionary = {}
var _total_nodes := 0


func _init() -> void:
	sample_interval = 0.25


func set_wires(list: Array) -> void:
	wires = list.duplicate()


func _on_reset() -> void:
	_collect()
	_result.clear()
	_record_data.clear()
	_short = false
	status_text = "断路"
	_fuse_load.clear()
	_fuse_acc.clear()
	_led_state.clear()
	trials.clear()
	history = {"short": false, "blown": 0, "blown_by_short": false, "conduct": false, "open": false, "reverse": false, "over_range": false}


func _on_start() -> void:
	_solve()
	_emit_readings()
	readings_changed.emit()


func _sample() -> void:
	# 静态电路：结果在 _solve / refresh_live 时写入，运行期间由 _step 处理保险丝熔断等时域事件
	pass


func _step(dt: float) -> void:
	if _fuses.is_empty():
		return
	var blown_any := false
	for f in _fuses:
		if bool(f.get_prop("blown", false)):
			continue
		var cur := absf(float(_fuse_load.get(f, 0.0)))
		var rated := maxf(float(f.get_prop("rated_current", 0.5)), 0.01)
		var id: String = "f%d" % f.get_instance_id()
		if cur > rated * 1.02:
			var acc := float(_fuse_acc.get(id, 0.0)) + dt * (cur / rated)
			_fuse_acc[id] = acc
			if acc >= FUSE_BLOW_T:
				_fuse_acc[id] = 0.0
				history["blown"] = int(history.get("blown", 0)) + 1
				if _short:
					history["blown_by_short"] = true
				f.set_prop("blown", true)
				blown_any = true
				fault_changed.emit("保险丝熔断：电流 %.2f A 超过额定 %.2f A" % [cur, rated])
		else:
			_fuse_acc[id] = maxf(float(_fuse_acc.get(id, 0.0)) - dt * 0.5, 0.0)
	if blown_any:
		_solve()
		readings_changed.emit()


## 实时电路（v0.20.0）：元件参数 / 导线改动后原地重解，立即刷新读数、发光与动作叠加层。
func refresh_live() -> void:
	_collect()
	_fuse_acc.clear()
	_solve()
	_readings.clear()
	_started_once = true
	_emit_readings()
	readings_changed.emit()


func _collect() -> void:
	_batteries.clear()
	_bulbs.clear()
	_switches.clear()
	_dpdts.clear()
	_ammeters.clear()
	_voltmeters.clear()
	_resistors.clear()
	_rheostats.clear()
	_leds.clear()
	_bells.clear()
	_motors.clear()
	_fuses.clear()
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		match n.def_id:
			"battery", "power_supply":
				_batteries.append(n)
			"bulb", "bulb_small":
				_bulbs.append(n)
			"switch":
				_switches.append(n)
			"switch_dpdt":
				_dpdts.append(n)
			"ammeter":
				_ammeters.append(n)
			"voltmeter":
				_voltmeters.append(n)
			"resistor":
				_resistors.append(n)
			"rheostat":
				_rheostats.append(n)
			"led":
				_leds.append(n)
			"bell":
				_bells.append(n)
			"motor":
				_motors.append(n)
			"fuse":
				_fuses.append(n)


func _key(node: ApparatusNode, terminal: String) -> String:
	return "%d:%s" % [node.get_instance_id(), terminal]


# --------------------------------------------------------------------------
# 并查集：把导线连通的接线柱合并为电路节点
# --------------------------------------------------------------------------
func _find(parent: Dictionary, x: String) -> String:
	var root := x
	while parent.has(root) and str(parent[root]) != root:
		root = str(parent[root])
	var cur := x
	while parent.has(cur) and str(parent[cur]) != cur:
		var nxt := str(parent[cur])
		parent[cur] = root
		cur = nxt
	return root


func _union(parent: Dictionary, a: String, b: String) -> void:
	if not parent.has(a):
		parent[a] = a
	if not parent.has(b):
		parent[b] = b
	var ra := _find(parent, a)
	var rb := _find(parent, b)
	if ra != rb:
		parent[rb] = ra


func _tnode(node: ApparatusNode, terminal: String) -> int:
	var k := _key(node, terminal)
	if not _uf_parent.has(k):
		return -1
	return int(_uf_root_net.get(_find(_uf_parent, k), -1))


# --------------------------------------------------------------------------
# 主求解：导线网络编号 → 非线性迭代（LED 导通状态）→ 结果与叠加层
# --------------------------------------------------------------------------
func _solve() -> void:
	_result.clear()
	_record_data.clear()
	_short = false
	status_text = "断路"
	_fuse_load.clear()
	if _batteries.is_empty():
		return

	# 1) 端子并查集：所有器材的接线柱 + 导线
	_uf_parent = {}
	var all_terminals: Array = []
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		for t in n.terminals:
			var k := _key(n, str(t.get("id", "")))
			_uf_parent[k] = k
			all_terminals.append([n, str(t.get("id", ""))])
	for w in wires:
		var a = w.get("from_node")
		var b = w.get("to_node")
		if a == null or b == null or not is_instance_valid(a) or not is_instance_valid(b):
			continue
		var ka := _key(a, str(w.get("from_terminal", "")))
		var kb := _key(b, str(w.get("to_terminal", "")))
		if _uf_parent.has(ka) and _uf_parent.has(kb):
			_union(_uf_parent, ka, kb)

	_uf_root_net = {}
	for item in all_terminals:
		var k2 := _key(item[0], str(item[1]))
		var r := _find(_uf_parent, k2)
		if not _uf_root_net.has(r):
			_uf_root_net[r] = _uf_root_net.size()
	var base_nodes: int = _uf_root_net.size()
	_wiper = {}
	for rh in _rheostats:
		_wiper[rh.get_instance_id()] = base_nodes + _wiper.size()
	_total_nodes = base_nodes + _wiper.size()

	# 2) LED 分段线性迭代：先按上次状态试解，按两端电压 / 支路电流翻转状态直到稳定
	var cur := {}
	for led in _leds:
		var lid: int = int(led.get_instance_id())
		cur[lid] = bool(_led_state.get(lid, false))
	var out := {}
	var any_change := false
	for _iter in 12:
		any_change = false
		out = _solve_linear(cur)
		if not bool(out.get("ok", false)):
			return
		var v: Array = out.get("v_nodes", [])
		var led_i: Dictionary = out.get("led_i", {})
		for led in _leds:
			var id: int = int(led.get_instance_id())
			var na := _tnode(led, "+")
			var nc := _tnode(led, "-")
			if na < 0 or nc < 0:
				continue
			var vf := maxf(float(led.get_prop("forward_voltage", 2.0)), 0.5)
			var vdiff := float(v[na]) - float(v[nc])
			if bool(cur.get(id, false)):
				# 导通态：支路电流 i_b 为负表示正向电流；一旦不是明显的正向电流（反向或浮空为 0）即关断
				if float(led_i.get(id, 0.0)) > -1e-5:
					cur[id] = false
					any_change = true
			elif vdiff > vf + 0.002:
				cur[id] = true
				any_change = true
		if not any_change:
			break
	if any_change:
		out = _solve_linear(cur)
		if not bool(out.get("ok", false)):
			return
	_led_state = cur

	var v_nodes: Array = out.get("v_nodes", [])
	var resistors: Array = out.get("resistors", [])
	var branches: Array = out.get("branches", [])
	var branch_i: Array = out.get("branch_i", [])
	var led_i2: Dictionary = out.get("led_i", {})

	# 3) 电源读数
	var total_batt_i := 0.0
	var batt_info := []
	for bi in branches.size():
		var br: Array = branches[bi]
		if str(br[4]) != "batt":
			continue
		var nn3: int = int(br[0])
		var np3: int = int(br[1])
		var r_int3: float = float(br[2])
		var e3: float = float(br[3])
		var bat: ApparatusNode = br[5]
		var i_b: float = float(branch_i[bi])
		if nn3 == np3:
			i_b = e3 / r_int3
		var u_term: float = float(v_nodes[np3]) - float(v_nodes[nn3])
		var rext := INF
		if absf(i_b) > 1e-5:
			rext = absf(u_term / i_b)
		if nn3 == np3 or rext < SHORT_REXT:
			_short = true
		total_batt_i += absf(i_b)
		batt_info.append({"node": bat, "i": i_b, "u": u_term, "rext": rext, "e": e3, "short": (nn3 == np3 or rext < SHORT_REXT)})

	# 4) 小灯泡读数
	var bulb_res: Array = []
	for res in resistors:
		if str(res[3]) != "bulb":
			continue
		var b: ApparatusNode = res[4]
		var r_b: float = 1.0 / float(res[2])
		var u_b: float = absf(float(v_nodes[int(res[0])]) - float(v_nodes[int(res[1])]))
		var i_bulb := u_b / r_b
		var p_b := u_b * i_bulb
		var ur_b := maxf(float(b.get_prop("rated_voltage", 2.5)), 0.1)
		var pr_b := maxf(float(b.get_prop("rated_power", 0.75)), 0.01)
		var ratio := p_b / pr_b
		bulb_res.append({"node": b, "u": u_b, "i": i_bulb, "p": p_b, "ratio": ratio, "p_rated": pr_b})

	var any_current := false
	for info in batt_info:
		if absf(float(info["i"])) > 1e-4:
			any_current = true

	if _short:
		status_text = "短路"
	elif any_current:
		status_text = "通路"
	else:
		status_text = "断路"

	var topo := _topology(bulb_res, total_batt_i)

	for info in batt_info:
		var bat2: ApparatusNode = info["node"]
		var i_show := absf(float(info["i"]))
		var data := {}
		if not any_current and not _short:
			data["readout"] = "断路  I = 0.00 A"
			data["warning"] = "电路未接通（断路）"
		elif bool(info["short"]):
			data["readout"] = "短路  I = %.1f A" % minf(i_show, 999.0 if i_show < 1000.0 else 999.0)
			data["warning"] = "短路：电流过大"
		else:
			data["readout"] = "I = %.2f A  U = %.2f V  %s" % [i_show, absf(float(info["u"])), topo]
		data["vectors"] = []
		_result[bat2] = data

	for item in bulb_res:
		var b2: ApparatusNode = item["node"]
		var data2 := {}
		var p_b2: float = item["p"]
		data2["glow"] = clampf(float(item["ratio"]), 0.0, 1.3)
		if _short:
			data2["readout"] = "短路：灯泡被导线旁路"
			data2["warning"] = "短路危险"
		elif p_b2 < 0.0005:
			data2["readout"] = "U = 0.00 V  I = 0.00 A"
		else:
			data2["readout"] = "U = %.2f V  I = %.2f A  P = %.2f W" % [float(item["u"]), float(item["i"]), p_b2]
		if float(item["ratio"]) > 1.06 and not _short:
			var wrn := "超过额定功率 %.2f W" % float(item["p_rated"])
			if float(item["ratio"]) > 1.8:
				wrn += "，过高可能烧毁灯丝"
			data2["warning"] = wrn
		data2["vectors"] = []
		_result[b2] = data2

	# 5) 电流表 / 电压表读数（沿用 MNA 电阻支路）
	for res in resistors:
		var kind := str(res[3])
		if kind == "ammeter":
			var am: ApparatusNode = res[4]
			var g: float = float(res[2])
			var i_am: float = (float(v_nodes[int(res[1])]) - float(v_nodes[int(res[0])])) * g
			var range_a := maxf(float(am.get_prop("range", 0.6)), 0.05)
			var data := {}
			if _short:
				data["readout"] = "短路  I = %.1f A" % minf(absf(i_am), 999.0)
				data["warning"] = "短路：电流过大"
			else:
				data["readout"] = "I = %.3f A" % absf(i_am)
				if i_am < -0.0005:
					data["warning"] = "正负接线柱接反"
					history["reverse"] = true
				elif absf(i_am) > range_a + 0.0005:
					data["warning"] = "超出量程 %.1f A" % range_a
					history["over_range"] = true
			data["vectors"] = []
			_result[am] = data
		elif kind == "voltmeter":
			var vm: ApparatusNode = res[4]
			var u_vm: float = float(v_nodes[int(res[1])]) - float(v_nodes[int(res[0])])
			var range_v := maxf(float(vm.get_prop("range", 3.0)), 0.5)
			var data := {}
			data["readout"] = "U = %.2f V" % absf(u_vm)
			if u_vm < -0.005:
				data["warning"] = "正负接线柱接反"
				history["reverse"] = true
			elif absf(u_vm) > range_v + 0.005:
				data["warning"] = "超出量程 %.0f V" % range_v
				history["over_range"] = true
			data["vectors"] = []
			_result[vm] = data

	# 6) 新增元件读数与叠加层
	var extra: Array = []

	for rn in _resistors:
		var na := _tnode(rn, "a")
		var nb2 := _tnode(rn, "b")
		var rval := clampf(float(rn.get_prop("resistance", 10.0)), 1.0, 5000.0)
		var u_r := 0.0
		if na >= 0 and nb2 >= 0:
			u_r = absf(float(v_nodes[na]) - float(v_nodes[nb2]))
		var i_r := u_r / rval
		_result[rn] = {"readout": "R=%.0fΩ  U=%.2fV  I=%.3fA" % [rval, u_r, i_r], "vectors": []}
		extra.append({"item": "%s · 电流 I" % rn.title, "value": i_r, "unit": "A"})

	for rh in _rheostats:
		var rmax := clampf(float(rh.get_prop("max_resistance", 20.0)), 1.0, 1000.0)
		var s := clampf(float(rh.get_prop("slider", 0.5)), 0.0, 1.0)
		var eff := _rheostat_effective(rh, s, rmax)
		var widx := int(_wiper.get(rh.get_instance_id(), -1))
		var na_a := _tnode(rh, "a")
		var na_b := _tnode(rh, "b")
		var used_rh: Dictionary = eff.get("used", {})
		var i_rh := 0.0
		if widx >= 0:
			if used_rh.has("b") and not used_rh.has("a") and na_b >= 0:
				i_rh = absf(float(v_nodes[na_b]) - float(v_nodes[widx])) / maxf(rmax * (1.0 - s), 0.01)
			elif na_a >= 0:
				i_rh = absf(float(v_nodes[na_a]) - float(v_nodes[widx])) / maxf(rmax * s, 0.01)
		var s_pct := int(round(s * 100.0))
		_result[rh] = {
			"readout": "R接=%.1fΩ 滑片%d%% I=%.2fA" % [float(eff.get("r", 0.0)), s_pct, i_rh],
			"vectors": [],
			"optics_marks": [
				{"type": "dot", "x": lerpf(-46.0, 46.0, s), "y": -35.0, "r": 4.0, "color": Color("#F59E0B")},
				{"type": "text", "text": "滑片 %d%%" % s_pct, "x": 0.0, "y": -43.0, "size": 11, "align": "center", "color": Color("#B45309")},
			],
		}
		extra.append({"item": "%s · 接入电阻" % rh.title, "value": float(eff.get("r", 0.0)), "unit": "Ω"})

	for dp in _dpdts:
		var t2 := bool(dp.get_prop("throw2", false))
		var tgt := "c" if t2 else "b"
		var tpos: Vector2 = dp.terminal_local(tgt)
		_result[dp] = {
			"readout": "掷向触点 %s" % ("2" if t2 else "1"),
			"vectors": [],
			"optics_marks": [{"type": "dot", "x": tpos.x, "y": tpos.y, "r": 5.0, "color": Color("#F59E0B")}],
		}

	for bl in _bells:
		var na_b := _tnode(bl, "a")
		var nb_b := _tnode(bl, "b")
		var rb := clampf(float(bl.get_prop("resistance", 20.0)), 1.0, 5000.0)
		var u_bell := 0.0
		if na_b >= 0 and nb_b >= 0:
			u_bell = absf(float(v_nodes[na_b]) - float(v_nodes[nb_b]))
		var i_bell := u_bell / rb
		var active := i_bell > 0.03 and not _short
		var d_bell := {"vectors": [], "ring": {"active": active, "color": Color("#F59E0B")}}
		if active:
			d_bell["readout"] = "响铃中 · I = %.2f A" % i_bell
		else:
			d_bell["readout"] = "未通电"
		if i_bell > 0.6:
			d_bell["warning"] = "电流过大"
		_result[bl] = d_bell
		extra.append({"item": "%s · 电流 I" % bl.title, "value": i_bell, "unit": "A"})

	for mo in _motors:
		var na_m := _tnode(mo, "a")
		var nb_m := _tnode(mo, "b")
		var rm := clampf(float(mo.get_prop("resistance", 10.0)), 1.0, 5000.0)
		var u_mot := 0.0
		if na_m >= 0 and nb_m >= 0:
			u_mot = absf(float(v_nodes[na_m]) - float(v_nodes[nb_m]))
		var i_mot := u_mot / rm
		var m_active := i_mot > 0.02 and not _short
		var d_mot := {"vectors": [], "spin": {"active": m_active, "speed": clampf(i_mot * 3.0, 0.4, 5.0), "color": Color("#0EA5E9")}}
		if m_active:
			d_mot["readout"] = "转动中 · I = %.2f A  U = %.2f V" % [i_mot, u_mot]
		else:
			d_mot["readout"] = "静止"
		_result[mo] = d_mot
		extra.append({"item": "%s · 电流 I" % mo.title, "value": i_mot, "unit": "A"})

	for fu in _fuses:
		if bool(fu.get_prop("blown", false)):
			_result[fu] = {"readout": "已熔断 · 电路断开", "warning": "保险丝熔断，请更换（属性面板切换「熔断」）", "vectors": []}
			_fuse_load[fu] = 0.0
			continue
		var na_f := _tnode(fu, "a")
		var nb_f := _tnode(fu, "b")
		var u_f := 0.0
		if na_f >= 0 and nb_f >= 0:
			u_f = absf(float(v_nodes[na_f]) - float(v_nodes[nb_f]))
		var i_f := u_f / FUSE_R
		var rated := maxf(float(fu.get_prop("rated_current", 0.5)), 0.01)
		var d_fu := {"readout": "I = %.2f A / 额定 %.1f A" % [i_f, rated], "vectors": []}
		if i_f > rated * 1.02:
			d_fu["warning"] = "电流超额定值，保险丝将熔断"
		_result[fu] = d_fu
		_fuse_load[fu] = i_f
		extra.append({"item": "%s · 电流 I" % fu.title, "value": i_f, "unit": "A"})

	for led in _leds:
		var lid2: int = int(led.get_instance_id())
		var on := bool(cur.get(lid2, false))
		var na_l := _tnode(led, "+")
		var nc_l := _tnode(led, "-")
		var i_led := maxf(-float(led_i2.get(lid2, 0.0)), 0.0) if on else 0.0
		var d_led := {"vectors": [], "led": {"on": on, "i": i_led, "color": Color("#EF4444")}}
		if on:
			d_led["readout"] = "正向导通 · I = %.1f mA" % (i_led * 1000.0)
			if i_led > 0.05:
				d_led["warning"] = "超过最大工作电流 50 mA"
		else:
			var vdiff2 := 0.0
			if na_l >= 0 and nc_l >= 0:
				vdiff2 = float(v_nodes[na_l]) - float(v_nodes[nc_l])
			d_led["readout"] = "反向截止 · 不发光" if vdiff2 < -0.05 else "未导通 · 不发光"
		_result[led] = d_led
		extra.append({"item": "发光二极管 · 电流", "value": i_led, "unit": "A"})

	_record_data = {
		"status": status_text,
		"topology": topo,
		"batt": batt_info,
		"bulbs": bulb_res,
		"resistors": resistors,
		"v_nodes": v_nodes,
		"extra": extra,
	}
	_record_trial(batt_info, bulb_res, v_nodes, cur, led_i2, total_batt_i)
	if _short:
		history["short"] = true
	elif any_current:
		history["conduct"] = true
	else:
		history["open"] = true


## 记录一次求解快照（v0.25.0）：供探究式实验的步骤判定统计多组不同条件的数据点。
func _record_trial(batt_info: Array, bulb_res: Array, v_nodes: Array, led_on: Dictionary, led_i_map: Dictionary, total_batt_i: float) -> void:
	var e0 := 0.0
	var u_term := 0.0
	if not batt_info.is_empty():
		e0 = absf(float(batt_info[0].get("e", 0.0)))
		u_term = absf(float(batt_info[0].get("u", 0.0)))
	var res_list: Array = []
	for rn in _resistors:
		var na := _tnode(rn, "a")
		var nb := _tnode(rn, "b")
		var rval := clampf(float(rn.get_prop("resistance", 10.0)), 1.0, 5000.0)
		var u_r := 0.0
		if na >= 0 and nb >= 0:
			u_r = absf(float(v_nodes[na]) - float(v_nodes[nb]))
		res_list.append({"r": rval, "u": u_r, "i": u_r / rval})
	var rh_list: Array = []
	for rh in _rheostats:
		var rmax := clampf(float(rh.get_prop("max_resistance", 20.0)), 1.0, 1000.0)
		var s := clampf(float(rh.get_prop("slider", 0.5)), 0.0, 1.0)
		var eff := _rheostat_effective(rh, s, rmax)
		rh_list.append({"r": float(eff.get("r", 0.0)), "slider": s})
	var bulb_list: Array = []
	for item in bulb_res:
		var b: ApparatusNode = item["node"]
		bulb_list.append({
			"u": float(item["u"]), "i": float(item["i"]), "p": float(item["p"]),
			"ratio": float(item["ratio"]),
			"rated_v": maxf(float(b.get_prop("rated_voltage", 2.5)), 0.1),
			"rated_p": maxf(float(b.get_prop("rated_power", 0.75)), 0.01),
		})
	var vm_list: Array = []
	for vm in _voltmeters:
		var na_v := _tnode(vm, "-")
		var nb_v := _tnode(vm, "+")
		var u_v := 0.0
		if na_v >= 0 and nb_v >= 0:
			u_v = absf(float(v_nodes[nb_v]) - float(v_nodes[na_v]))
		vm_list.append({"u": u_v})
	var am_list: Array = []
	for am in _ammeters:
		var na_a := _tnode(am, "-")
		var nb_a := _tnode(am, "+")
		var i_a := 0.0
		if na_a >= 0 and nb_a >= 0:
			i_a = absf((float(v_nodes[nb_a]) - float(v_nodes[na_a])) / SMALL_R)
		am_list.append({"i": i_a})
	var led_list: Array = []
	for led in _leds:
		var lid3: int = int(led.get_instance_id())
		var on3 := bool(led_on.get(lid3, false))
		var i_l := maxf(-float(led_i_map.get(lid3, 0.0)), 0.0) if on3 else 0.0
		led_list.append({"on": on3, "i": i_l})
	var dp_list: Array = []
	for dp in _dpdts:
		dp_list.append({"throw2": bool(dp.get_prop("throw2", false))})
	var fu_list: Array = []
	for fu in _fuses:
		fu_list.append({"blown": bool(fu.get_prop("blown", false)), "i": absf(float(_fuse_load.get(fu, 0.0)))})
	var sw_list: Array = []
	for sw in _switches:
		sw_list.append(bool(sw.get_prop("closed", false)))
	trials.append({
		"status": status_text,
		"e": e0,
		"u_term": u_term,
		"i_src": absf(total_batt_i),
		"resistors": res_list,
		"rheostats": rh_list,
		"bulbs": bulb_list,
		"voltmeters": vm_list,
		"ammeters": am_list,
		"leds": led_list,
		"dpdt": dp_list,
		"fuses": fu_list,
		"switches": sw_list,
	})
	if trials.size() > 200:
		trials.pop_front()


## 当前求解快照（供模块 step_checks 以鸭子类型读取，避免跨模块类型依赖）。
func snapshot_trials() -> Array:
	return trials


func snapshot_history() -> Dictionary:
	return history


## 滑动变阻器 4 接线柱几何模型：下方 A/B 接电阻丝两端，上方 C/D 经滑杆接滑片。
## 按实际用到的接线柱组合计算接入电阻：A + 上：R·s；B + 上：R·(1−s)；A + B：全阻值；仅上方：≈0。
func _rheostat_effective(rh: ApparatusNode, s: float, rmax: float) -> Dictionary:
	var used := {}
	for w in wires:
		var a = w.get("from_node")
		var b = w.get("to_node")
		if a == rh and is_instance_valid(a):
			used[str(w.get("from_terminal", ""))] = true
		if b == rh and is_instance_valid(b):
			used[str(w.get("to_terminal", ""))] = true
	var la := used.has("a")
	var lb := used.has("b")
	var up := used.has("c") or used.has("d")
	var eff := 0.0
	var note := ""
	if la and lb:
		eff = rmax
		note = "两下接线柱 · 全部电阻"
	elif la and up:
		eff = rmax * s
		note = "A + 滑片侧"
	elif lb and up:
		eff = rmax * (1.0 - s)
		note = "B + 滑片侧"
	elif up and not la and not lb:
		eff = 0.0
		note = "仅接上接线柱（电阻极小）"
	else:
		eff = 0.0
		note = "未接入"
	return {"r": eff, "note": note, "used": used}


# --------------------------------------------------------------------------
# 线性网络求解（给定 LED 导通状态）：返回节点电压、支路电流与元件表
# --------------------------------------------------------------------------
func _solve_linear(led_on: Dictionary) -> Dictionary:
	var resistors: Array = []   # [node_a, node_b, G, kind, ref]
	var branches: Array = []    # [nn, np, r, E, kind, ref]

	# 小灯泡
	for b in _bulbs:
		var ur := maxf(float(b.get_prop("rated_voltage", 2.5)), 0.1)
		var pr := maxf(float(b.get_prop("rated_power", 0.75)), 0.01)
		var r := ur * ur / pr
		resistors.append([_tnode(b, "a"), _tnode(b, "b"), 1.0 / r, "bulb", b])
	# 单刀单掷开关
	for sw in _switches:
		if bool(sw.get_prop("closed", false)):
			resistors.append([_tnode(sw, "a"), _tnode(sw, "b"), 1.0 / SMALL_R, "switch", sw])
	# 单刀双掷开关：公共端 A 与所选触点（1 = b / 2 = c）闭合
	for dp in _dpdts:
		var tt := "c" if bool(dp.get_prop("throw2", false)) else "b"
		resistors.append([_tnode(dp, "a"), _tnode(dp, tt), 1.0 / SMALL_R, "dpdt", dp])
	# 电流表 / 电压表
	for am in _ammeters:
		resistors.append([_tnode(am, "-"), _tnode(am, "+"), 1.0 / SMALL_R, "ammeter", am])
	for vm in _voltmeters:
		resistors.append([_tnode(vm, "-"), _tnode(vm, "+"), 1.0 / VOLTMETER_R, "voltmeter", vm])
	# 定值电阻
	for rn in _resistors:
		var rv := clampf(float(rn.get_prop("resistance", 10.0)), 1.0, 5000.0)
		resistors.append([_tnode(rn, "a"), _tnode(rn, "b"), 1.0 / rv, "resistor", rn])
	# 滑动变阻器：A—W 段 R·s、B—W 段 R·(1−s)，C / D 与滑片内侧节点 W 近似直连
	for rh in _rheostats:
		var widx := int(_wiper.get(rh.get_instance_id(), -1))
		if widx < 0:
			continue
		var rmax := clampf(float(rh.get_prop("max_resistance", 20.0)), 1.0, 1000.0)
		var s := clampf(float(rh.get_prop("slider", 0.5)), 0.0, 1.0)
		var rac := maxf(rmax * s, 0.01)
		var rbc := maxf(rmax * (1.0 - s), 0.01)
		resistors.append([_tnode(rh, "a"), widx, 1.0 / rac, "rheostat", rh])
		resistors.append([_tnode(rh, "b"), widx, 1.0 / rbc, "rheostat", rh])
		resistors.append([_tnode(rh, "c"), widx, 1.0 / SMALL_R, "rheostat_upper", rh])
		resistors.append([_tnode(rh, "d"), widx, 1.0 / SMALL_R, "rheostat_upper", rh])
	# 电铃 / 电动机
	for bl in _bells:
		var rb := clampf(float(bl.get_prop("resistance", 20.0)), 1.0, 5000.0)
		resistors.append([_tnode(bl, "a"), _tnode(bl, "b"), 1.0 / rb, "bell", bl])
	for mo in _motors:
		var rm := clampf(float(mo.get_prop("resistance", 10.0)), 1.0, 5000.0)
		resistors.append([_tnode(mo, "a"), _tnode(mo, "b"), 1.0 / rm, "motor", mo])
	# 保险丝（未熔断时近似小电阻；熔断后不接入）
	for fu in _fuses:
		if not bool(fu.get_prop("blown", false)):
			resistors.append([_tnode(fu, "a"), _tnode(fu, "b"), 1.0 / FUSE_R, "fuse", fu])
	# 发光二极管：导通 = 正向电压源 Vf 串联 30 Ω（支路 p = 阳极，n = 阴极）；截止 ≈ 断路电阻
	for led in _leds:
		var na := _tnode(led, "+")
		var nc := _tnode(led, "-")
		var vf := maxf(float(led.get_prop("forward_voltage", 2.0)), 0.5)
		if bool(led_on.get(led.get_instance_id(), false)):
			branches.append([nc, na, LED_RON, vf, "led", led])
		else:
			resistors.append([na, nc, LED_IOFF_G, "led_off", led])
	# 电源（电池组 / 学生电源）
	for bat in _batteries:
		var e := maxf(float(bat.get_prop("voltage", 3.0)), 0.0)
		var r_int := maxf(float(bat.get_prop("internal_resistance", 0.5)), MIN_R)
		var nn := _tnode(bat, "-")
		var np := _tnode(bat, "+")
		if nn < 0 or np < 0:
			continue
		branches.append([nn, np, r_int, e, "batt", bat])

	var has_batt := false
	for br in branches:
		if str(br[4]) == "batt":
			has_batt = true
	if not has_batt:
		return {"ok": false}

	# 连通分量 → 每个分量选一个参考节点（优先电池负极，否则编号最小）
	var node_count := _total_nodes
	var comp := []
	for i in node_count:
		comp.append(i)
	var cfind := func(x: int) -> int:
		var r: int = x
		while int(comp[r]) != r:
			r = int(comp[r])
		var cur: int = x
		while int(comp[cur]) != cur:
			var nxt: int = int(comp[cur])
			comp[cur] = r
			cur = nxt
		return r
	for res in resistors:
		var a: int = int(res[0])
		var c: int = int(res[1])
		if a >= 0 and c >= 0 and a != c:
			var ra: int = cfind.call(a)
			var rc: int = cfind.call(c)
			if ra != rc:
				comp[rc] = ra
	for br in branches:
		var a2: int = int(br[0])
		var c2: int = int(br[1])
		if a2 >= 0 and c2 >= 0 and a2 != c2:
			var ra2: int = cfind.call(a2)
			var rc2: int = cfind.call(c2)
			if ra2 != rc2:
				comp[rc2] = ra2

	var refs := {}
	for br in branches:
		if str(br[4]) == "batt":
			var rr: int = cfind.call(int(br[0]))
			if not refs.has(rr):
				refs[rr] = int(br[0])
	for i in node_count:
		var rr2: int = cfind.call(i)
		if not refs.has(rr2):
			refs[rr2] = i

	var vindex := {}
	for i in node_count:
		if not refs.values().has(i):
			vindex[i] = vindex.size()
	var nv: int = vindex.size()
	var nb: int = branches.size()
	var size_n: int = nv + nb
	if size_n == 0:
		return {"ok": false}

	var a_mat: Array = []
	var rhs: Array = []
	for i in size_n:
		var row: Array = []
		row.resize(size_n)
		row.fill(0.0)
		a_mat.append(row)
		rhs.append(0.0)

	var stamp_g := func(na: int, nb2: int, g: float) -> void:
		if na < 0 or nb2 < 0 or na == nb2:
			return
		var ia: int = vindex.get(na, -1)
		var ib: int = vindex.get(nb2, -1)
		if ia >= 0:
			a_mat[ia][ia] += g
		if ib >= 0:
			a_mat[ib][ib] += g
		if ia >= 0 and ib >= 0:
			a_mat[ia][ib] -= g
			a_mat[ib][ia] -= g

	for res in resistors:
		stamp_g.call(int(res[0]), int(res[1]), float(res[2]))

	for bi in nb:
		var br: Array = branches[bi]
		var nn2: int = int(br[0])
		var np2: int = int(br[1])
		var r_int2: float = float(br[2])
		var e2: float = float(br[3])
		var col: int = nv + bi
		var ip: int = vindex.get(np2, -1)
		var ineg: int = vindex.get(nn2, -1)
		if ip >= 0:
			a_mat[ip][col] -= 1.0
		if ineg >= 0:
			a_mat[ineg][col] += 1.0
		if ip >= 0:
			a_mat[col][ip] += 1.0
		if ineg >= 0:
			a_mat[col][ineg] -= 1.0
		a_mat[col][col] += r_int2
		rhs[col] += e2

	var sol := _gauss(a_mat, rhs)
	var v_nodes := []
	v_nodes.resize(node_count)
	v_nodes.fill(0.0)
	for node_i in vindex.keys():
		v_nodes[int(node_i)] = sol[int(vindex[node_i])]

	var branch_i: Array = []
	var led_i := {}
	for bi in nb:
		var cur_i := float(sol[nv + bi])
		branch_i.append(cur_i)
		var br2: Array = branches[bi]
		if str(br2[4]) == "led":
			var led: ApparatusNode = br2[5]
			led_i[led.get_instance_id()] = cur_i

	return {
		"ok": true,
		"v_nodes": v_nodes,
		"resistors": resistors,
		"branches": branches,
		"branch_i": branch_i,
		"led_i": led_i,
	}


func _topology(bulb_res: Array, total_batt_i: float) -> String:
	if bulb_res.is_empty():
		return "无负载"
	var max_i := 0.0
	var first := -1.0
	var all_same := true
	for item in bulb_res:
		var cur := float(item["i"])
		max_i = maxf(max_i, cur)
		if first < 0.0:
			first = cur
		elif absf(cur - first) > maxf(0.002, absf(first) * 0.02):
			all_same = false
	if max_i < 1e-4:
		return "无电流"
	if bulb_res.size() == 1:
		return "串联"
	# 串联：每只灯泡电流都等于干路（电源）电流；并联：各支路电流相等且小于干路电流
	if all_same and absf(first - total_batt_i) <= maxf(0.002, total_batt_i * 0.03):
		return "串联"
	if all_same:
		return "并联"
	return "混联"


func _emit_readings() -> void:
	if _record_data.is_empty():
		return
	var d := _record_data
	for info in d.get("batt", []):
		var bat: ApparatusNode = info["node"]
		if bool(info["short"]):
			_push("短路警示（%s）" % bat.title, 1.0, "!")
			continue
		_push("电源电流 I", absf(float(info["i"])), "A")
		_push("路端电压 U", absf(float(info["u"])), "V")
	for item in d.get("bulbs", []):
		var b: ApparatusNode = item["node"]
		_push("%s · 电压 U" % b.title, float(item["u"]), "V")
		_push("%s · 电流 I" % b.title, float(item["i"]), "A")
		_push("%s · 功率 P" % b.title, float(item["p"]), "W")
	for res in d.get("resistors", []):
		var kind := str(res[3])
		if kind == "ammeter":
			var am: ApparatusNode = res[4]
			var i_am: float = (float(d["v_nodes"][int(res[1])]) - float(d["v_nodes"][int(res[0])])) * float(res[2])
			_push("电流表示数", absf(i_am), "A")
		elif kind == "voltmeter":
			var vm: ApparatusNode = res[4]
			var u_vm: float = float(d["v_nodes"][int(res[1])]) - float(d["v_nodes"][int(res[0])])
			_push("电压表示数", absf(u_vm), "V")
	for e in d.get("extra", []):
		_push(str(e.get("item", "")), float(e.get("value", 0.0)), str(e.get("unit", "")))


func overlay_for(node) -> Dictionary:
	if not _started_once:
		return {}
	return _result.get(node, {})


func start_message() -> String:
	match status_text:
		"短路":
			return "电路求解完成：检测到短路，请检查导线连接"
		"断路":
			return "电路求解完成：电路未接通（断路）"
		_:
			return "电路求解完成：通路，各电表已有示数"


# --------------------------------------------------------------------------
# 高斯消元（列主元）
# --------------------------------------------------------------------------
func _gauss(a_in: Array, b_in: Array) -> Array:
	var n := b_in.size()
	var a: Array = []
	for i in n:
		a.append((a_in[i] as Array).duplicate())
	var b: Array = b_in.duplicate()
	for col in n:
		var pivot := col
		var best := absf(float(a[col][col]))
		for r in range(col + 1, n):
			var v := absf(float(a[r][col]))
			if v > best:
				best = v
				pivot = r
		if best < 1e-12:
			continue
		if pivot != col:
			var tmp: Variant = a[col]
			a[col] = a[pivot]
			a[pivot] = tmp
			var tb: Variant = b[col]
			b[col] = b[pivot]
			b[pivot] = tb
		var piv := float(a[col][col])
		for r in range(col + 1, n):
			var factor := float(a[r][col]) / piv
			if absf(factor) < 1e-15:
				continue
			for c in range(col, n):
				a[r][c] = float(a[r][c]) - factor * float(a[col][c])
			b[r] = float(b[r]) - factor * float(b[col])
	var x: Array = []
	x.resize(n)
	x.fill(0.0)
	for i in range(n - 1, -1, -1):
		var sum := float(b[i])
		for c in range(i + 1, n):
			sum -= float(a[i][c]) * float(x[c])
		var diag := float(a[i][i])
		if absf(diag) < 1e-12:
			x[i] = 0.0
		else:
			x[i] = sum / diag
	return x
