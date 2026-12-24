class_name CircuitSolver
extends LabSolver
## 物理 · 电学（直流电路）求解器：改进节点电压法（MNA）。
## - 支持任意串 / 并联组合：电池组（电动势 E、内阻 r）、小灯泡（R = U额² / P额）、
##   开关（断开 = 不导通，闭合 ≈ 导线）、电流表（≈ 导线，量程 0.6 / 3 A）、电压表（≈ 断路，量程 3 / 15 V）。
## - 导线与接线柱来自 LabCanvas 的实时导线表（set_wires）。
## - 输出：各器材读数、灯泡发光强度 glow、短路 / 断路 / 超量程 / 正负接线柱接反 等提示。
## - 电路是静态的：开始运行（或单步）时求解一次并写入记录，之后保持不变。

signal fault_changed(text: String)

const SMALL_R := 0.0001       # 闭合开关、电流表、导线的等效电阻
const VOLTMETER_R := 1.0e6    # 理想电压表近似（近似断路）
const SHORT_REXT := 0.15      # 外电路等效电阻低于该值视为短路
const MIN_R := 0.000001

var wires: Array = []
var status_text := "断路"      # 通路 | 断路 | 短路

var _batteries: Array = []
var _bulbs: Array = []
var _switches: Array = []
var _ammeters: Array = []
var _voltmeters: Array = []
var _result: Dictionary = {}
var _short := false


func _init() -> void:
	sample_interval = 0.25


func set_wires(list: Array) -> void:
	wires = list.duplicate()


func _on_reset() -> void:
	_collect()
	_result.clear()
	_short = false
	status_text = "断路"


func _on_start() -> void:
	_solve()
	_emit_readings()
	readings_changed.emit()


func _sample() -> void:
	# 静态电路：结果在 _on_start 求解后写入记录，运行期间不重复采样
	pass


func _step(_dt: float) -> void:
	pass


## 实时电路（v0.20.0）：开关 / 电池电压 / 灯泡电阻或导线一改动就原地重解电路，
## 立即刷新灯泡亮度与电表读数；不改变当前运行 / 暂停状态（会话时间由 _advance 累计，静态电路采样不变）。
func refresh_live() -> void:
	_collect()
	_solve()
	_readings.clear()
	_started_once = true
	_emit_readings()
	readings_changed.emit()


func _collect() -> void:
	_batteries.clear()
	_bulbs.clear()
	_switches.clear()
	_ammeters.clear()
	_voltmeters.clear()
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		match n.def_id:
			"battery":
				_batteries.append(n)
			"bulb":
				_bulbs.append(n)
			"switch":
				_switches.append(n)
			"ammeter":
				_ammeters.append(n)
			"voltmeter":
				_voltmeters.append(n)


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


func _solve() -> void:
	_result.clear()
	_short = false
	status_text = "断路"
	if _batteries.is_empty():
		return

	# 1) 端子并查集：所有器材的接线柱 + 导线
	var parent := {}
	var all_terminals: Array = []
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		for t in n.terminals:
			var k := _key(n, str(t.get("id", "")))
			parent[k] = k
			all_terminals.append([n, str(t.get("id", ""))])
	for w in wires:
		var a = w.get("from_node")
		var b = w.get("to_node")
		if a == null or b == null or not is_instance_valid(a) or not is_instance_valid(b):
			continue
		var ka := _key(a, str(w.get("from_terminal", "")))
		var kb := _key(b, str(w.get("to_terminal", "")))
		if parent.has(ka) and parent.has(kb):
			_union(parent, ka, kb)

	# 2) 电路节点编号
	var root_to_node := {}
	for item in all_terminals:
		var k := _key(item[0], str(item[1]))
		var r := _find(parent, k)
		if not root_to_node.has(r):
			root_to_node[r] = root_to_node.size()
	var node_count: int = root_to_node.size()

	var tnode := func(n: ApparatusNode, terminal: String) -> int:
		var k := _key(n, terminal)
		if not parent.has(k):
			return -1
		return int(root_to_node.get(_find(parent, k), -1))

	# 3) 元件列表（电阻型 + 电池支路）
	var resistors: Array = []   # [node_a, node_b, G, kind, ref_node]
	for b in _bulbs:
		var ur := maxf(float(b.get_prop("rated_voltage", 2.5)), 0.1)
		var pr := maxf(float(b.get_prop("rated_power", 0.75)), 0.01)
		var r := ur * ur / pr
		resistors.append([tnode.call(b, "a"), tnode.call(b, "b"), 1.0 / r, "bulb", b])
	for sw in _switches:
		if bool(sw.get_prop("closed", false)):
			resistors.append([tnode.call(sw, "a"), tnode.call(sw, "b"), 1.0 / SMALL_R, "switch", sw])
	for am in _ammeters:
		resistors.append([tnode.call(am, "-"), tnode.call(am, "+"), 1.0 / SMALL_R, "ammeter", am])
	for vm in _voltmeters:
		resistors.append([tnode.call(vm, "-"), tnode.call(vm, "+"), 1.0 / VOLTMETER_R, "voltmeter", vm])

	var branches: Array = []    # [node_n, node_p, r, E, battery]
	for bat in _batteries:
		var e := maxf(float(bat.get_prop("voltage", 3.0)), 0.0)
		var r_int := maxf(float(bat.get_prop("internal_resistance", 0.5)), MIN_R)
		var nn: int = tnode.call(bat, "-")
		var np: int = tnode.call(bat, "+")
		if nn < 0 or np < 0:
			continue
		branches.append([nn, np, r_int, e, bat])

	if branches.is_empty():
		return

	# 4) 连通分量 → 每个分量选一个参考节点（优先电池负极，否则编号最小）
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
		var a: int = res[0]
		var c: int = res[1]
		if a >= 0 and c >= 0:
			var ra: int = cfind.call(a)
			var rc: int = cfind.call(c)
			if ra != rc:
				comp[rc] = ra
	for br in branches:
		var ra2: int = cfind.call(br[0])
		var rc2: int = cfind.call(br[1])
		if ra2 != rc2:
			comp[rc2] = ra2

	var refs := {}
	for br in branches:
		var rr: int = cfind.call(br[0])
		if not refs.has(rr):
			refs[rr] = br[0]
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
		return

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
		stamp_g.call(res[0], res[1], float(res[2]))

	for bi in nb:
		var br: Array = branches[bi]
		var nn2: int = br[0]
		var np2: int = br[1]
		var r_int2: float = br[2]
		var e2: float = br[3]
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

	# 5) 计算各器材读数
	var total_batt_i := 0.0
	var batt_info := []
	for bi in nb:
		var br: Array = branches[bi]
		var nn3: int = br[0]
		var np3: int = br[1]
		var r_int3: float = br[2]
		var e3: float = br[3]
		var bat: ApparatusNode = br[4]
		var i_b: float = sol[nv + bi]
		if nn3 == np3:
			i_b = e3 / r_int3
		var u_term: float = float(v_nodes[np3]) - float(v_nodes[nn3])
		var rext := INF
		if absf(i_b) > 1e-5:
			rext = absf(u_term / i_b)
		if nn3 == np3 or rext < SHORT_REXT:
			_short = true
		total_batt_i += absf(i_b)
		batt_info.append({"node": bat, "i": i_b, "u": u_term, "rext": rext, "short": (nn3 == np3 or rext < SHORT_REXT)})

	var bulb_res: Array = []
	for res in resistors:
		if str(res[3]) != "bulb":
			continue
		var b: ApparatusNode = res[4]
		var r_b: float = 1.0 / float(res[2])
		var u_b: float = absf(float(v_nodes[res[0]]) - float(v_nodes[res[1]]))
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
		var bat: ApparatusNode = info["node"]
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
		_result[bat] = data

	for item in bulb_res:
		var b: ApparatusNode = item["node"]
		var data := {}
		var p_b: float = item["p"]
		data["glow"] = clampf(float(item["ratio"]), 0.0, 1.3)
		if _short:
			data["readout"] = "短路：灯泡被导线旁路"
			data["warning"] = "短路危险"
		elif p_b < 0.0005:
			data["readout"] = "U = 0.00 V  I = 0.00 A"
		else:
			data["readout"] = "U = %.2f V  I = %.2f A  P = %.2f W" % [float(item["u"]), float(item["i"]), p_b]
		if float(item["ratio"]) > 1.06 and not _short:
			data["warning"] = "超过额定功率 %.2f W" % float(item["p_rated"])
		data["vectors"] = []
		_result[b] = data

	for res in resistors:
		var kind := str(res[3])
		if kind == "ammeter":
			var am: ApparatusNode = res[4]
			var g: float = float(res[2])
			var i_am: float = (float(v_nodes[res[1]]) - float(v_nodes[res[0]])) * g
			var range_a := maxf(float(am.get_prop("range", 0.6)), 0.05)
			var data := {}
			if _short:
				data["readout"] = "短路  I = %.1f A" % minf(absf(i_am), 999.0)
				data["warning"] = "短路：电流过大"
			else:
				data["readout"] = "I = %.3f A" % absf(i_am)
				if i_am < -0.0005:
					data["warning"] = "正负接线柱接反"
				elif absf(i_am) > range_a + 0.0005:
					data["warning"] = "超出量程 %.1f A" % range_a
			data["vectors"] = []
			_result[am] = data
		elif kind == "voltmeter":
			var vm: ApparatusNode = res[4]
			var g2: float = float(res[2])
			var u_vm: float = (float(v_nodes[res[1]]) - float(v_nodes[res[0]])) * 1.0
			var range_v := maxf(float(vm.get_prop("range", 3.0)), 0.5)
			var data := {}
			data["readout"] = "U = %.2f V" % absf(u_vm)
			if u_vm < -0.005:
				data["warning"] = "正负接线柱接反"
			elif absf(u_vm) > range_v + 0.005:
				data["warning"] = "超出量程 %.0f V" % range_v
			data["vectors"] = []
			_result[vm] = data

	# 汇总数据供记录页写入
	_record_data = {
		"status": status_text,
		"topology": topo,
		"batt": batt_info,
		"bulbs": bulb_res,
		"resistors": resistors,
		"v_nodes": v_nodes,
	}


var _record_data: Dictionary = {}


func _topology(bulb_res: Array, total_batt_i: float) -> String:
	if bulb_res.is_empty():
		return "无负载"
	var max_i := 0.0
	var sum_i := 0.0
	var first := -1.0
	var all_same := true
	for item in bulb_res:
		var cur := float(item["i"])
		max_i = maxf(max_i, cur)
		sum_i += cur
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
			var i_am: float = (float(d["v_nodes"][res[1]]) - float(d["v_nodes"][res[0]])) * float(res[2])
			_push("电流表示数", absf(i_am), "A")
		elif kind == "voltmeter":
			var vm: ApparatusNode = res[4]
			var u_vm: float = float(d["v_nodes"][res[1]]) - float(d["v_nodes"][res[0]])
			_push("电压表示数", absf(u_vm), "V")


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
