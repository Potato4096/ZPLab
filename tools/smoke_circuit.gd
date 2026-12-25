extends Node
## P2 电学模拟内核自检：串联 / 断路 / 并联 / 短路 / 电表极性 / 亮度，以及实验台连线、撤销、存档集成。

var _fails: Array[String] = []
var _mod: LabModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("CIR ok   ", what)
	else:
		_fails.append(what)
		print("CIR FAIL ", what)


func _make_node(def_id: String, props: Dictionary = {}) -> ApparatusNode:
	var def: Dictionary = _mod.find_apparatus(def_id)
	var n := ApparatusNode.new()
	n.setup(def, props)
	return n


func _wire(a: ApparatusNode, at: String, b: ApparatusNode, bt: String) -> Dictionary:
	return {"from_node": a, "from_terminal": at, "to_node": b, "to_terminal": bt}


func _new_solver(nodes: Array, wires: Array) -> CircuitSolver:
	var exp: Dictionary = _mod.find_experiment("ohm_law")
	var s: CircuitSolver = _mod.create_solver(exp, nodes) as CircuitSolver
	s.set_wires(wires)
	s.setup(_mod, exp, nodes)
	return s


func _ready() -> void:
	get_tree().create_timer(30.0).timeout.connect(func() -> void:
		print("CIR_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = CircuitsModule.new()
	_test_series()
	_test_open_switch()
	_test_parallel()
	_test_short()
	_test_reverse_polarity()
	await _test_page_integration()
	_finish()


func _test_series() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var am := _make_node("ammeter", {"range": 0.6})
	var sw := _make_node("switch", {"closed": true})
	var bulb := _make_node("bulb", {"rated_voltage": 2.5, "rated_power": 0.75})
	var vm := _make_node("voltmeter", {"range": 3.0})
	var nodes := [bat, am, sw, bulb, vm]
	var wires := [
		_wire(bat, "+", bulb, "b"), _wire(bulb, "a", sw, "b"), _wire(sw, "a", am, "+"),
		_wire(am, "-", bat, "-"), _wire(bulb, "a", vm, "-"), _wire(bulb, "b", vm, "+"),
	]
	var s := _new_solver(nodes, wires)
	_check(s.overlay_for(bulb).is_empty(), "未开始时无叠加层")
	s.start()
	var r_bulb := 2.5 * 2.5 / 0.75
	var i_exp := 3.0 / (r_bulb + 0.5 + 0.0002)
	var u_exp := i_exp * r_bulb
	_check(s.status_text == "通路", "串联电路状态为通路")
	var ov_b: Dictionary = s.overlay_for(bulb)
	print("  bulb overlay: ", ov_b)
	_check(str(ov_b.get("readout", "")).contains("%.2f V" % u_exp), "灯泡电压 ≈ %.2f V" % u_exp)
	_check(str(ov_b.get("readout", "")).contains("%.2f A" % i_exp), "灯泡电流 ≈ %.2f A" % i_exp)
	var ratio := (u_exp * i_exp) / 0.75
	_check(absf(float(ov_b.get("glow", 0.0)) - ratio) < 0.03, "发光强度 glow ≈ %.2f" % ratio)
	_check(str(ov_b.get("warning", "")).contains("超过额定功率"), "3V 供电超过额定功率提示")
	var ov_am: Dictionary = s.overlay_for(am)
	print("  ammeter overlay: ", ov_am)
	_check(str(ov_am.get("readout", "")).contains("0.340"), "电流表示数 ≈ 0.340 A")
	_check(not ov_am.has("warning"), "电流表未超量程")
	var ov_vm: Dictionary = s.overlay_for(vm)
	print("  voltmeter overlay: ", ov_vm)
	_check(str(ov_vm.get("readout", "")).contains("%.2f V" % u_exp), "电压表示数 ≈ %.2f V" % u_exp)
	var ov_bat: Dictionary = s.overlay_for(bat)
	print("  battery overlay: ", ov_bat)
	_check(str(ov_bat.get("readout", "")).contains("串联"), "识别为串联拓扑")
	var readings: Array = s.readings()
	var has_am := false
	var has_vm := false
	for r in readings:
		if str(r.get("item", "")) == "电流表示数":
			has_am = absf(float(r.get("value", 0.0)) - i_exp) < 0.01
		if str(r.get("item", "")) == "电压表示数":
			has_vm = absf(float(r.get("value", 0.0)) - u_exp) < 0.02
	_check(has_am, "记录含电流表示数")
	_check(has_vm, "记录含电压表示数")
	_check(s.start_message().contains("通路"), "start_message 提示通路")
	# 电流表超量程：6V 电池 + 1.5V/1W 灯泡（R=2.25Ω）→ I≈2.55A > 0.6A
	var bat2 := _make_node("battery", {"voltage": 6.0, "internal_resistance": 0.1})
	var am2 := _make_node("ammeter", {"range": 0.6})
	var bulb2 := _make_node("bulb", {"rated_voltage": 1.5, "rated_power": 1.0})
	var sw2 := _make_node("switch", {"closed": true})
	var s3 := _new_solver([bat2, am2, sw2, bulb2], [
		_wire(bat2, "+", bulb2, "b"), _wire(bulb2, "a", sw2, "b"), _wire(sw2, "a", am2, "+"), _wire(am2, "-", bat2, "-"),
	])
	s3.start()
	var big_i := 6.0 / (1.5 * 1.5 / 1.0 + 0.1)
	print("  over range I = %.3f A, overlay: %s" % [big_i, str(s3.overlay_for(am2))])
	_check(str(s3.overlay_for(am2).get("warning", "")).contains("超出量程"), "电流超过 0.6A 量程提示")


func _test_open_switch() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var sw := _make_node("switch", {"closed": false})
	var bulb := _make_node("bulb", {})
	var s := _new_solver([bat, sw, bulb], [
		_wire(bat, "+", bulb, "b"), _wire(bulb, "a", sw, "b"), _wire(sw, "a", bat, "-"),
	])
	s.start()
	_check(s.status_text == "断路", "开关断开时状态为断路")
	_check(str(s.overlay_for(bat).get("warning", "")).contains("断路"), "电池提示断路：%s" % str(s.overlay_for(bat).get("warning", "")))
	_check(float(s.overlay_for(bulb).get("glow", 1.0)) < 0.001, "断开时灯泡不发光")
	_check(str(s.overlay_for(bulb).get("readout", "")).contains("U = 0.00 V"), "断开时灯泡电压为 0")
	# 未接任何导线
	var b2 := _make_node("battery", {})
	var l2 := _make_node("bulb", {})
	var s2 := _new_solver([b2, l2], [])
	s2.start()
	_check(s2.status_text == "断路", "未接线时断路")


func _test_parallel() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.1})
	var b1 := _make_node("bulb", {"rated_voltage": 2.5, "rated_power": 0.75})
	var b2 := _make_node("bulb", {"rated_voltage": 2.5, "rated_power": 0.75})
	var s := _new_solver([bat, b1, b2], [
		_wire(bat, "+", b1, "b"), _wire(b1, "a", bat, "-"),
		_wire(bat, "+", b2, "b"), _wire(b2, "a", bat, "-"),
	])
	s.start()
	var r := 2.5 * 2.5 / 0.75
	var u := 3.0 / (r / 2.0 + 0.1) * (r / 2.0)
	var i_each := u / r
	var ov1: Dictionary = s.overlay_for(b1)
	var ov_bat: Dictionary = s.overlay_for(bat)
	print("  parallel: ", ov_bat, " / ", ov1)
	_check(s.status_text == "通路", "并联电路通路")
	_check(str(ov_bat.get("readout", "")).contains("并联"), "识别为并联拓扑")
	_check(str(ov_bat.get("readout", "")).contains("%.2f A" % (i_each * 2.0)), "干路电流 = 2 × 支路电流")
	_check(str(ov1.get("readout", "")).contains("%.2f A" % i_each), "每只灯泡电流 ≈ %.3f A" % i_each)
	var glow_exp := minf((u * i_each) / 0.75, 1.3)
	_check(absf(float(ov1.get("glow", 0.0)) - glow_exp) < 0.05, "并联灯泡亮度合理（钳制到 %.2f）" % glow_exp)


func _test_short() -> void:
	# 闭合开关直接跨接电池两端
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var sw := _make_node("switch", {"closed": true})
	var bulb := _make_node("bulb", {})
	var s := _new_solver([bat, sw, bulb], [
		_wire(bat, "+", sw, "b"), _wire(sw, "a", bat, "-"),
	])
	s.start()
	print("  short: status=", s.status_text, " bat=", s.overlay_for(bat))
	_check(s.status_text == "短路", "开关直接跨接电池判定为短路")
	_check(str(s.overlay_for(bat).get("warning", "")).contains("短路"), "电池显示短路警示")
	_check(str(s.overlay_for(bulb).get("warning", "")).contains("短路"), "灯泡显示短路警示")
	var has_short_reading := false
	for r in s.readings():
		if str(r.get("item", "")).contains("短路警示"):
			has_short_reading = true
	_check(has_short_reading, "记录含短路警示")
	_check(s.start_message().contains("短路"), "start_message 提示短路")
	# 导线直连电池两端
	var bat2 := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var s2 := _new_solver([bat2], [_wire(bat2, "+", bat2, "-")])
	s2.start()
	_check(s2.status_text == "短路", "导线直连电源两极判定为短路")


func _test_reverse_polarity() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var am := _make_node("ammeter", {"range": 0.6})
	var bulb := _make_node("bulb", {})
	var s := _new_solver([bat, am, bulb], [
		_wire(bat, "+", am, "-"), _wire(am, "+", bulb, "b"), _wire(bulb, "a", bat, "-"),
	])
	s.start()
	var ov: Dictionary = s.overlay_for(am)
	print("  reverse ammeter overlay: ", ov)
	_check(str(ov.get("warning", "")).contains("接反"), "电流表反接提示正负接线柱接反")


func _test_page_integration() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "circuits", "experiment": "ohm_law"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var lab: Control = host.get_child(0)
	var canvas: LabCanvas = lab.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 5, "欧姆定律实验加载 5 件器材")
	_check(canvas != null and canvas.wire_count() == 6, "初始带 6 根导线，实际 %d" % (canvas.wire_count() if canvas != null else -1))
	if canvas == null:
		return
	var bulb: ApparatusNode = null
	var bat: ApparatusNode = null
	var sw: ApparatusNode = null
	for n in canvas.get_nodes():
		match n.def_id:
			"bulb": bulb = n
			"battery": bat = n
			"switch": sw = n
	# 实时电路求解（v0.20.0）：进入实验台已自动求解，无需点击运行
	_check(bool(lab.get("_running")), "进入电路实验台即自动实时运算")
	var solver: LabSolver = lab.get("solver")
	_check(solver is CircuitSolver, "实验台使用 CircuitSolver")
	if solver != null:
		_check(solver.readings().size() >= 5, "电学实验产生记录 %d 条" % solver.readings().size())
	_check(bulb != null and float(bulb.solver_overlay.get("glow", 0.0)) > 0.5, "灯泡挂载发光叠加层")
	lab.set("_right_tab", "records")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	lab.call("_toggle_run")
	_check(not bool(lab.get("_running")), "再次点击暂停")
	# 删除导线 → 实时重算（不中断实时模式）→ 撤销恢复
	lab.call("_ensure_running")
	var w0: Dictionary = canvas.get_live_wires()[0]
	lab.call("_on_wire_remove_requested", w0)
	await get_tree().process_frame
	_check(canvas.wire_count() == 5, "删除一根导线后剩 5 根")
	_check(bool(lab.get("_running")) and lab.get("solver") is CircuitSolver, "改导线后实时电路立即重算且保持运行")
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.wire_count() == 6, "撤销恢复导线到 6 根")
	# 新连一根导线（开关 b → 灯泡 b）→ 撤销 → 重做
	lab.call("_on_wire_requested", sw, "b", bulb, "b")
	await get_tree().process_frame
	_check(canvas.wire_count() == 7, "连线工具新增导线到 7 根")
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.wire_count() == 6, "撤销连线回到 6 根")
	lab.call("_do_redo")
	await get_tree().process_frame
	_check(canvas.wire_count() == 7, "重做连线回到 7 根")
	lab.call("_do_undo")
	await get_tree().process_frame
	# 保存包含导线；打开后恢复
	lab.call("_save_experiment")
	var save_path := "user://experiments/%s.zplab" % "探究电流与电压、电阻的关系"
	var saved_txt := ""
	if FileAccess.file_exists(save_path):
		var f := FileAccess.open(save_path, FileAccess.READ)
		saved_txt = f.get_as_text()
		f.close()
	_check(saved_txt.contains("\"wires\"") and saved_txt.contains("from_terminal"), "存档 JSON 包含 wires 字段")
	# 清空后通过打开存档恢复导线
	canvas.clear()
	_check(canvas.wire_count() == 0 and canvas.get_nodes().is_empty(), "清空画布同时清除导线")
	lab.call("_load_save", save_path)
	await get_tree().process_frame
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 5 and canvas.wire_count() == 6, "打开存档恢复 5 件器材与 6 根导线")
	# 重置恢复初始布局与导线
	lab.call("_reset_to_initial")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 5 and canvas.wire_count() == 6, "重置恢复初始布局与导线")
	# 断开开关 → 再运行 → 断路
	var sw2: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "switch":
			sw2 = n
	lab.call("_ensure_running")
	var solver_before: LabSolver = lab.get("solver")
	lab.call("_apply_prop", sw2, "closed", false)
	var solver2: CircuitSolver = lab.get("solver") as CircuitSolver
	_check(solver2 != null and solver2 == solver_before and solver2.status_text == "断路", "开关断开瞬间原地重解判定断路（无需点击运行）")
	lab.call("_apply_prop", sw2, "closed", true)
	_check(solver2 != null and solver2.status_text == "通路", "开关闭合瞬间实时恢复通路判定")
	lab.call("_pause_realtime")
	# 认识电学器材实验：3 件器材 3 根导线，默认开关断开
	Router.navigate("lab", {"module": "circuits", "experiment": "intro_circuit"})
	await get_tree().process_frame
	await get_tree().process_frame
	var lab2: Control = host.get_child(0)
	var canvas2: LabCanvas = lab2.get("canvas")
	_check(canvas2 != null and canvas2.get_nodes().size() == 3 and canvas2.wire_count() == 3, "认识电学器材实验 3 件器材 3 根导线")


func _finish() -> void:
	print("CIR_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
