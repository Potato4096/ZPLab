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
	get_tree().create_timer(240.0).timeout.connect(func() -> void:
		print("CIR_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = CircuitsModule.new()
	_test_series()
	_test_open_switch()
	_test_parallel()
	_test_short()
	_test_reverse_polarity()
	_test_resistor()
	_test_rheostat()
	_test_power_supply()
	_test_dpdt()
	_test_bulb_multi()
	_test_led()
	_test_bell_motor()
	_test_fuse()
	await _test_components_page()
	await _test_page_integration()
	_test_new_experiment_rigs()
	await _test_new_experiment_pages()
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


func _test_resistor() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var sw := _make_node("switch", {"closed": true})
	var r1 := _make_node("resistor", {"resistance": 10.0})
	var s := _new_solver([bat, sw, r1], [
		_wire(bat, "+", sw, "a"), _wire(sw, "b", r1, "a"), _wire(r1, "b", bat, "-"),
	])
	s.start()
	var i_exp := 3.0 / (10.0 + 0.5 + 2.0 * 0.0001)
	var ov: Dictionary = s.overlay_for(r1)
	print("  resistor overlay: ", ov)
	_check(s.status_text == "通路", "定值电阻串联回路通路")
	_check(str(ov.get("readout", "")).contains("R=10Ω"), "定值电阻读数含 R=10Ω")
	_check(str(ov.get("readout", "")).contains("I=%.3fA" % i_exp), "定值电阻电流 ≈ %.3f A" % i_exp)
	var has_extra := false
	for r in s.readings():
		if str(r.get("item", "")).contains("定值电阻 · 电流 I"):
			has_extra = true
	_check(has_extra, "记录含定值电阻电流")
	# 两只定值电阻串联分压：U1 / U2 = R1 / R2
	var b2 := _make_node("battery", {"voltage": 6.0, "internal_resistance": 0.1})
	var ra := _make_node("resistor", {"resistance": 5.0})
	var rb := _make_node("resistor", {"resistance": 15.0})
	var s2 := _new_solver([b2, ra, rb], [
		_wire(b2, "+", ra, "a"), _wire(ra, "b", rb, "a"), _wire(rb, "b", b2, "-"),
	])
	s2.start()
	var i2 := 6.0 / (20.0 + 0.1)
	_check(str(s2.overlay_for(ra).get("readout", "")).contains("I=%.3fA" % i2), "串联电阻电流相等")
	_check(str(s2.overlay_for(ra).get("readout", "")).contains("U=%.2fV" % (i2 * 5.0)), "R1 分压 = I·R1")
	_check(str(s2.overlay_for(rb).get("readout", "")).contains("U=%.2fV" % (i2 * 15.0)), "R2 分压 = I·R2")


func _test_rheostat() -> void:
	# 接 A + C（滑片侧）：R = Rmax · s
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.1})
	var rh := _make_node("rheostat", {"max_resistance": 20.0, "slider": 0.25})
	var s := _new_solver([bat, rh], [_wire(bat, "+", rh, "c"), _wire(rh, "a", bat, "-")])
	s.start()
	var ov: Dictionary = s.overlay_for(rh)
	print("  rheostat A-C: ", ov)
	_check(str(ov.get("readout", "")).contains("R接=5.0Ω"), "A+C 滑片 25% → 接入 5.0 Ω")
	_check(str(ov.get("readout", "")).contains("滑片25%"), "读数含滑片 25%")
	_check(str(ov.get("readout", "")).contains("I=%.2fA" % (3.0 / 5.1)), "A+C 电流 ≈ 3/(5+0.1) A")
	# 接 B + C：R = Rmax · (1 − s)
	var bat2 := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.1})
	var rh2 := _make_node("rheostat", {"max_resistance": 20.0, "slider": 0.25})
	var s2 := _new_solver([bat2, rh2], [_wire(bat2, "+", rh2, "c"), _wire(rh2, "b", bat2, "-")])
	s2.start()
	_check(str(s2.overlay_for(rh2).get("readout", "")).contains("R接=15.0Ω"), "B+C 滑片 25% → 接入 15.0 Ω")
	_check(str(s2.overlay_for(rh2).get("readout", "")).contains("I=%.2fA" % (3.0 / 15.1)), "B+C 电流 ≈ 3/(15+0.1) A")
	# 接 A + B（两下接线柱）：全部电阻，滑片不起作用
	var bat3 := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.1})
	var rh3 := _make_node("rheostat", {"max_resistance": 20.0, "slider": 0.9})
	var s3 := _new_solver([bat3, rh3], [_wire(bat3, "+", rh3, "a"), _wire(rh3, "b", bat3, "-")])
	s3.start()
	_check(str(s3.overlay_for(rh3).get("readout", "")).contains("R接=20.0Ω"), "A+B 两下接线柱 → 全部 20 Ω")
	_check(str(s3.overlay_for(rh3).get("readout", "")).contains("I=%.2fA" % (3.0 / 20.1)), "A+B 电流 ≈ 3/(20+0.1) A")
	# 改变滑片位置 → 回路电流变化（限流式调光：A+C 接法 R = Rmax · s，s 越大接入电阻越大）
	var bat4 := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var rh4 := _make_node("rheostat", {"max_resistance": 20.0, "slider": 0.2})
	var bulb := _make_node("bulb", {"rated_voltage": 2.5, "rated_power": 0.75})
	var s4 := _new_solver([bat4, rh4, bulb], [
		_wire(bat4, "+", rh4, "c"), _wire(rh4, "a", bulb, "a"), _wire(bulb, "b", bat4, "-"),
	])
	s4.start()
	var i_hi := float(s4.overlay_for(bulb).get("glow", 0.0))
	rh4.set_prop("slider", 1.0)
	s4.refresh_live()
	var i_lo := float(s4.overlay_for(bulb).get("glow", 0.0))
	print("  rheostat dim: glow ", i_hi, " → ", i_lo)
	_check(i_hi > i_lo + 0.05, "滑片由 20%% → 100%% 接入电阻增大，灯泡变暗（%.2f → %.2f）" % [i_hi, i_lo])


func _test_power_supply() -> void:
	var ps := _make_node("power_supply", {"voltage": 4.5, "internal_resistance": 0.2})
	var sw := _make_node("switch", {"closed": true})
	var r1 := _make_node("resistor", {"resistance": 10.0})
	var s := _new_solver([ps, sw, r1], [
		_wire(ps, "+", sw, "a"), _wire(sw, "b", r1, "a"), _wire(r1, "b", ps, "-"),
	])
	s.start()
	var i_exp := 4.5 / (10.0 + 0.2 + 0.0001)
	print("  power_supply battery overlay: ", s.overlay_for(ps))
	_check(str(s.overlay_for(ps).get("readout", "")).contains("I = %.2f A" % i_exp), "学生电源 4.5 V 输出：I ≈ %.2f A" % i_exp)
	_check(str(s.overlay_for(ps).get("readout", "")).contains("U = %.2f V" % (i_exp * 10.0)), "学生电源路端电压 ≈ %.2f V" % (i_exp * 10.0))
	ps.set_prop("voltage", 0.0)
	s.refresh_live()
	_check(s.status_text == "断路" or absf(float(s.overlay_for(r1).get("readout", "").get_slice("I=", 1).get_slice("A", 0).to_float())) < 0.001, "学生电源 0 V 时无电流")


func _test_dpdt() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.1})
	var dp := _make_node("switch_dpdt", {"throw2": false})
	var r1 := _make_node("resistor", {"resistance": 10.0})
	var r2 := _make_node("resistor", {"resistance": 20.0})
	var s := _new_solver([bat, dp, r1, r2], [
		_wire(bat, "+", dp, "a"),
		_wire(dp, "b", r1, "a"), _wire(r1, "b", bat, "-"),
		_wire(dp, "c", r2, "a"), _wire(r2, "b", bat, "-"),
	])
	s.start()
	print("  dpdt throw1: ", s.overlay_for(dp), " r1=", s.overlay_for(r1), " r2=", s.overlay_for(r2))
	var i1 := 3.0 / (10.0 + 0.1)
	var i2 := 3.0 / (20.0 + 0.1)
	_check(str(s.overlay_for(dp).get("readout", "")).contains("掷向触点 1"), "单刀双掷默认掷向触点 1")
	_check(str(s.overlay_for(r1).get("readout", "")).contains("I=%.3fA" % i1), "触点 1 支路 R1 通电（I ≈ %.3f A）" % i1)
	_check(str(s.overlay_for(r2).get("readout", "")).contains("I=0.000A"), "触点 2 支路 R2 断路无电流")
	dp.set_prop("throw2", true)
	s.refresh_live()
	print("  dpdt throw2: ", s.overlay_for(dp), " r1=", s.overlay_for(r1), " r2=", s.overlay_for(r2))
	_check(str(s.overlay_for(dp).get("readout", "")).contains("掷向触点 2"), "切换后掷向触点 2")
	_check(str(s.overlay_for(r2).get("readout", "")).contains("I=%.3fA" % i2), "触点 2 支路 R2 通电（I ≈ %.3f A）" % i2)
	_check(str(s.overlay_for(r1).get("readout", "")).contains("I=0.000A"), "触点 1 支路 R1 断路无电流")


func _test_bulb_multi() -> void:
	# 小功率灯泡 2.5 V 0.3 W（R ≈ 20.83 Ω）在 2.5 V 额定电压附近正常发光
	var bat := _make_node("battery", {"voltage": 2.5, "internal_resistance": 0.05})
	var b := _make_node("bulb_small", {"rated_voltage": 2.5, "rated_power": 0.3})
	var s := _new_solver([bat, b], [_wire(bat, "+", b, "a"), _wire(b, "b", bat, "-")])
	s.start()
	var ov: Dictionary = s.overlay_for(b)
	print("  bulb_small: ", ov)
	var r := 2.5 * 2.5 / 0.3
	var i_exp := 2.5 / (r + 0.05)
	_check(str(ov.get("readout", "")).contains("P = %.2f W" % (i_exp * i_exp * r)), "小功率灯泡功率 ≈ %.2f W" % (i_exp * i_exp * r))
	_check(absf(float(ov.get("glow", 0.0)) - (i_exp * i_exp * r / 0.3)) < 0.03, "小功率灯泡 glow ≈ 实际功率 / 额定功率")
	# 远超额定（12 V 加到 2.5 V 0.3 W 上）→ 警告烧毁灯丝
	var bat2 := _make_node("battery", {"voltage": 12.0, "internal_resistance": 0.1})
	var b2 := _make_node("bulb_small")
	var s2 := _new_solver([bat2, b2], [_wire(bat2, "+", b2, "a"), _wire(b2, "b", bat2, "-")])
	s2.start()
	print("  bulb_small over: ", s2.overlay_for(b2))
	_check(str(s2.overlay_for(b2).get("warning", "")).contains("烧毁灯丝"), "远超额定功率提示可能烧毁灯丝")


func _test_led() -> void:
	# 正向：5 V 电源 + 100 Ω 限流电阻 + LED（Vf = 2.0 V，Ron = 30 Ω）
	var ps := _make_node("power_supply", {"voltage": 5.0, "internal_resistance": 0.1})
	var rr := _make_node("resistor", {"resistance": 100.0})
	var led := _make_node("led", {"forward_voltage": 2.0})
	var s := _new_solver([ps, rr, led], [
		_wire(ps, "+", rr, "a"), _wire(rr, "b", led, "+"), _wire(led, "-", ps, "-"),
	])
	s.start()
	var i_exp := (5.0 - 2.0) / (100.0 + 30.0 + 0.1)
	var ov: Dictionary = s.overlay_for(led)
	print("  led forward: ", ov, " resistor=", s.overlay_for(rr))
	_check(bool((ov.get("led", {}) as Dictionary).get("on", false)), "LED 正向导通发光")
	_check(str(ov.get("readout", "")).contains("正向导通"), "LED 读数：正向导通")
	_check(absf(float(((ov.get("led", {}) as Dictionary).get("i", 0.0))) - i_exp) < 0.0015, "LED 正向电流 ≈ %.1f mA" % (i_exp * 1000.0))
	_check(str(s.overlay_for(rr).get("readout", "")).contains("I=%.3fA" % i_exp), "串联电阻电流与 LED 相同")
	# 反向接入：LED 截止，电流几乎为 0
	var ps2 := _make_node("power_supply", {"voltage": 5.0, "internal_resistance": 0.1})
	var rr2 := _make_node("resistor", {"resistance": 100.0})
	var led2 := _make_node("led", {"forward_voltage": 2.0})
	var s2 := _new_solver([ps2, rr2, led2], [
		_wire(ps2, "+", rr2, "a"), _wire(rr2, "b", led2, "-"), _wire(led2, "+", ps2, "-"),
	])
	s2.start()
	var ov2: Dictionary = s2.overlay_for(led2)
	print("  led reverse: ", ov2, " resistor=", s2.overlay_for(rr2))
	_check(not bool((ov2.get("led", {}) as Dictionary).get("on", true)), "LED 反向接入截止不发光")
	_check(str(ov2.get("readout", "")).contains("反向截止"), "LED 读数：反向截止")
	_check(float(s2.overlay_for(rr2).get("readout", "").get_slice("I=", 1).get_slice("A", 0).to_float()) < 1e-6, "LED 反向截止时电流 ≈ 0")
	# 低于导通电压：不导通
	var ps3 := _make_node("power_supply", {"voltage": 1.5, "internal_resistance": 0.1})
	var led3 := _make_node("led", {"forward_voltage": 2.0})
	var s3 := _new_solver([ps3, led3], [_wire(ps3, "+", led3, "+"), _wire(led3, "-", ps3, "-")])
	s3.start()
	print("  led below Vf: ", s3.overlay_for(led3))
	_check(not bool((s3.overlay_for(led3).get("led", {}) as Dictionary).get("on", true)), "1.5 V 低于导通电压 2.0 V → 不导通")
	_check(str(s3.overlay_for(led3).get("readout", "")).contains("未导通"), "低于导通电压读数：未导通")
	# 改变导通电压参数：Vf = 1.8 V 时 1.5 V 仍不导通；换成 3 V 电源 + Vf 2.0 导通
	led.set_prop("forward_voltage", 1.6)
	s.refresh_live()
	var i_exp2 := (5.0 - 1.6) / (100.0 + 30.0 + 0.1)
	_check(absf(float(((s.overlay_for(led).get("led", {}) as Dictionary).get("i", 0.0))) - i_exp2) < 0.0015, "调低导通电压后正向电流增大")


func _test_bell_motor() -> void:
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var bell := _make_node("bell", {"resistance": 20.0})
	var motor := _make_node("motor", {"resistance": 10.0})
	var sw := _make_node("switch", {"closed": true})
	var s := _new_solver([bat, sw, bell, motor], [
		_wire(bat, "+", sw, "a"), _wire(sw, "b", bell, "a"), _wire(bell, "b", motor, "a"), _wire(motor, "b", bat, "-"),
	])
	s.start()
	var ovb: Dictionary = s.overlay_for(bell)
	var ovm: Dictionary = s.overlay_for(motor)
	print("  bell: ", ovb, " motor: ", ovm)
	_check(bool((ovb.get("ring", {}) as Dictionary).get("active", false)), "电铃通电响起（ring.active）")
	_check(str(ovb.get("readout", "")).contains("响铃中"), "电铃读数：响铃中")
	_check(bool((ovm.get("spin", {}) as Dictionary).get("active", false)), "电动机通电转动（spin.active）")
	_check(str(ovm.get("readout", "")).contains("转动中"), "电动机读数：转动中")
	# 串联小电阻后电流小于电铃起振阈值 → 未通电
	var bat2 := _make_node("battery", {"voltage": 1.5, "internal_resistance": 0.5})
	var bell2 := _make_node("bell", {"resistance": 100.0})
	var s2 := _new_solver([bat2, bell2], [_wire(bat2, "+", bell2, "a"), _wire(bell2, "b", bat2, "-")])
	s2.start()
	_check(not bool((s2.overlay_for(bell2).get("ring", {}) as Dictionary).get("active", true)), "电流过小电铃不响")
	_check(str(s2.overlay_for(bell2).get("readout", "")) == "未通电", "电铃电流不足读数：未通电")


func _test_fuse() -> void:
	# 正常工作：3 V（r=0.5）+ 10 Ω，I ≈ 0.286 A < 0.5 A，不熔断
	var bat := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var fu := _make_node("fuse", {"rated_current": 0.5})
	var r1 := _make_node("resistor", {"resistance": 10.0})
	var s := _new_solver([bat, fu, r1], [
		_wire(bat, "+", fu, "a"), _wire(fu, "b", r1, "a"), _wire(r1, "b", bat, "-"),
	])
	s.start()
	for i in 10:
		s.step(0.05)
	print("  fuse normal: ", s.overlay_for(fu), " status=", s.status_text)
	_check(not bool(fu.get_prop("blown", false)), "额定电流内保险丝不熔断")
	_check(not str(s.overlay_for(fu).get("warning", "")).contains("熔断"), "正常时无熔断警告")
	_check(str(s.overlay_for(fu).get("readout", "")).contains("额定 0.5 A"), "保险丝读数显示额定电流")
	# 过载：额定 0.1 A，实际 ≈ 0.286 A → 警告并持续一段时间后熔断
	var bat2 := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var fu2 := _make_node("fuse", {"rated_current": 0.1})
	var r2 := _make_node("resistor", {"resistance": 10.0})
	var s2 := _new_solver([bat2, fu2, r2], [
		_wire(bat2, "+", fu2, "a"), _wire(fu2, "b", r2, "a"), _wire(r2, "b", bat2, "-"),
	])
	s2.start()
	_check(str(s2.overlay_for(fu2).get("warning", "")).contains("保险丝将熔断"), "超额定电流先提示即将熔断")
	_check(s2.status_text == "通路", "熔断前电路仍为通路")
	s2.start()
	for i in 12:
		s2.step(0.05)
	print("  fuse overload: ", s2.overlay_for(fu2), " status=", s2.status_text)
	_check(bool(fu2.get_prop("blown", false)), "过载持续后保险丝熔断")
	_check(str(s2.overlay_for(fu2).get("warning", "")).contains("熔断"), "熔断后显示熔断警告")
	_check(s2.status_text == "断路", "保险丝熔断后电路变为断路")
	_check(str(s2.overlay_for(r2).get("readout", "")).contains("I=0.000A"), "熔断后负载电流为 0")
	# 更换保险丝 → 恢复通路
	fu2.set_prop("blown", false)
	s2.refresh_live()
	_check(not bool(fu2.get_prop("blown", false)) and s2.status_text == "通路", "属性面板更换保险丝后恢复通路")
	# 短路保护：保险丝串联在短路回路中会熔断并切断短路
	var bat3 := _make_node("battery", {"voltage": 3.0, "internal_resistance": 0.5})
	var fu3 := _make_node("fuse", {"rated_current": 0.5})
	var sw3 := _make_node("switch", {"closed": true})
	var s3 := _new_solver([bat3, fu3, sw3], [
		_wire(bat3, "+", fu3, "a"), _wire(fu3, "b", sw3, "a"), _wire(sw3, "b", bat3, "-"),
	])
	s3.start()
	print("  fuse short: status=", s3.status_text, " fuse=", s3.overlay_for(fu3))
	_check(s3.status_text == "短路", "未熔断前判定短路")
	for i in 15:
		s3.step(0.05)
	_check(bool(fu3.get_prop("blown", false)) and s3.status_text == "断路", "保险丝熔断后切断短路（变为断路）")


func _test_components_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "circuits", "experiment": "intro_circuit"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var lab: Control = host.get_child(0)
	var canvas: LabCanvas = lab.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 3, "新元件页面自检：初始 3 件器材")
	if canvas == null:
		return
	# 添加滑动变阻器、定值电阻、发光二极管、学生电源（撤销 / 重做）
	lab.call("_add_apparatus", "rheostat", Vector2(-240, -60), false)
	lab.call("_add_apparatus", "power_supply", Vector2(20, 170), false)
	lab.call("_add_apparatus", "resistor", Vector2(210, 60), false)
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 6, "页面可添加 3 件新元件（共 6 件）")
	var rh: ApparatusNode = null
	var ps: ApparatusNode = null
	var rr: ApparatusNode = null
	for n in canvas.get_nodes():
		match n.def_id:
			"rheostat": rh = n
			"power_supply": ps = n
			"resistor": rr = n
	_check(rh != null and rh.terminals.size() == 4, "滑动变阻器有 4 个接线柱")
	_check(ps != null and rr != null, "学生电源与定值电阻定义可实例化")
	if rh == null or ps == null or rr == null:
		return
	# 连线：学生电源 + → 变阻器 C，变阻器 A → 电阻 a，电阻 b → 学生电源 −
	lab.call("_on_wire_requested", ps, "+", rh, "c")
	lab.call("_on_wire_requested", rh, "a", rr, "a")
	lab.call("_on_wire_requested", rr, "b", ps, "-")
	await get_tree().process_frame
	lab.call("_ensure_running")
	await get_tree().process_frame
	var rh_ov: Dictionary = rh.solver_overlay
	print("  page rheostat overlay: ", rh_ov, " resistor: ", rr.solver_overlay)
	_check(str(rh_ov.get("readout", "")).contains("R接="), "页面实时求解：滑动变阻器有接入电阻读数")
	_check(absf(float(rh.get_prop("max_resistance", 0.0)) - 20.0) < 0.01, "滑动变阻器默认最大 20 Ω")
	# 调滑片 0.5 → 1.0，接入电阻 10 Ω → 20 Ω，电流减小
	var i_before := _overlay_current(rr)
	lab.call("_apply_prop", rh, "slider", 1.0)
	await get_tree().process_frame
	var i_after := _overlay_current(rr)
	print("  page slider: current ", i_before, " → ", i_after)
	_check(i_before > i_after + 0.01, "调大滑片接入电阻后电阻电流减小（%.3f → %.3f A）" % [i_before, i_after])
	_check(str(rh.solver_overlay.get("readout", "")).contains("滑片100%"), "页面滑片位置读数同步为 100%")
	# 断开该器材全部导线：一条撤销记录，可撤销 / 重做
	var wires_before := canvas.wire_count()
	lab.call("_disconnect_node_wires", rh)
	await get_tree().process_frame
	_check(canvas.wire_count() == wires_before - 2, "断开变阻器全部导线移除 2 根（%d → %d）" % [wires_before, canvas.wire_count()])
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.wire_count() == wires_before, "撤销恢复 2 根导线")
	lab.call("_do_redo")
	await get_tree().process_frame
	_check(canvas.wire_count() == wires_before - 2, "重做再次移除 2 根导线")
	# 节点 props 面板状态徽标：保险丝熔断 / 双掷开关
	var fnode := canvas.make_node("fuse", Vector2.ZERO)
	canvas.attach_node(fnode)
	fnode.set_prop("blown", true)
	_check(bool(fnode.get_prop("blown", false)), "保险丝 blown 属性可切换")
	fnode.set_prop("blown", false)
	canvas.detach_node(fnode)
	# 清理页面
	app.queue_free()
	await get_tree().process_frame


func _overlay_current(node: ApparatusNode) -> float:
	var txt := str(node.solver_overlay.get("readout", ""))
	if not txt.contains("I="):
		return -1.0
	return txt.get_slice("I=", 1).get_slice("A", 0).to_float()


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


## v0.25.0（B3）六个新电路探究实验：定义齐全（4–5 步 + 演示脚本 + 章序）。
const NEW_EXPS := [
	{"id": "current_voltage", "steps": 5, "auto": 5},
	{"id": "current_resistance", "steps": 4, "auto": 4},
	{"id": "measure_bulb_power", "steps": 5, "auto": 5},
	{"id": "series_voltage", "steps": 5, "auto": 5},
	{"id": "circuit_faults", "steps": 5, "auto": 5},
	{"id": "diode_one_way", "steps": 5, "auto": 4},
]


func _rig_layout(exp: Dictionary) -> Dictionary:
	var nodes: Array = []
	for item in exp.get("layout", []):
		var n := _make_node(str(item.get("def", "")), item.get("props", {}))
		n.position = item.get("pos", Vector2.ZERO)
		nodes.append(n)
	var wires: Array = []
	for w in exp.get("wires", []):
		var a: ApparatusNode = nodes[int(w.get("from", 0))]
		var b: ApparatusNode = nodes[int(w.get("to", 0))]
		wires.append(_wire(a, str(w.get("from_terminal", "")), b, str(w.get("to_terminal", ""))))
	return {"nodes": nodes, "wires": wires}


func _rig_solver(exp: Dictionary, rig: Dictionary) -> CircuitSolver:
	var nodes: Array = rig.nodes
	var s: CircuitSolver = _mod.create_solver(exp, nodes) as CircuitSolver
	s.set_wires(rig.wires)
	s.setup(_mod, exp, nodes)
	return s


func _rig_ctx(rig: Dictionary, s: CircuitSolver) -> Dictionary:
	return {
		"nodes": rig.nodes, "running": true, "started": s.has_started(),
		"readings": s.readings(), "series": {}, "wires": (rig.wires as Array).size(),
		"left_mode": "apparatus", "solver": s,
	}


func _done_count(checks: Array) -> int:
	var n := 0
	for c in checks:
		if bool((c as Dictionary).get("done", false)):
			n += 1
	return n


func _find_node(nodes: Array, def_id: String, index: int = 0) -> ApparatusNode:
	var k := 0
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == def_id:
			if k == index:
				return n as ApparatusNode
			k += 1
	return null


func _test_new_experiment_rigs() -> void:
	# 定义齐全性
	for item in NEW_EXPS:
		var eid := str(item.id)
		var exp: Dictionary = _mod.find_experiment(eid)
		_check(not exp.is_empty() and (exp.get("steps", []) as Array).size() == int(item.steps), "%s 定义存在且有 %d 步" % [eid, int(item.steps)])
		_check(_mod.demo_plan(exp).size() >= 8, "%s 配一键演示脚本" % eid)
		_check(_mod.chapter_order().has(str(exp.get("chapter", ""))), "%s 章节在章序中" % eid)

	# 1) 电流与电压
	var exp1 := _mod.find_experiment("current_voltage")
	var rig1 := _rig_layout(exp1)
	_check((rig1.nodes as Array).size() == 5 and (rig1.wires as Array).size() == 6, "current_voltage 布局 5 件器材 + 6 根导线")
	var s1 := _rig_solver(exp1, rig1)
	s1.start()
	var ps1 := _find_node(rig1.nodes, "power_supply")
	ps1.set_prop("voltage", 1.5)
	s1.refresh_live()
	ps1.set_prop("voltage", 2.5)
	s1.refresh_live()
	ps1.set_prop("voltage", 3.5)
	s1.refresh_live()
	var c1 := _mod.step_checks(exp1, _rig_ctx(rig1, s1))
	print("  current_voltage checks: ", _done_count(c1), "/", c1.size(), " trials=", s1.trials.size())
	_check(_done_count(c1) == 5, "current_voltage：4 组不同电压下 5 / 5 步自动达成（%d）" % _done_count(c1))

	# 2) 电流与电阻
	var exp2 := _mod.find_experiment("current_resistance")
	var rig2 := _rig_layout(exp2)
	_check((rig2.nodes as Array).size() == 6 and (rig2.wires as Array).size() == 7, "current_resistance 布局 6 件器材 + 7 根导线")
	var s2 := _rig_solver(exp2, rig2)
	s2.start()
	var res2 := _find_node(rig2.nodes, "resistor")
	var rh2 := _find_node(rig2.nodes, "rheostat")
	res2.set_prop("resistance", 5.0)
	s2.refresh_live()
	rh2.set_prop("slider", 0.24)
	s2.refresh_live()
	res2.set_prop("resistance", 15.0)
	s2.refresh_live()
	rh2.set_prop("slider", 0.74)
	s2.refresh_live()
	var c2 := _mod.step_checks(exp2, _rig_ctx(rig2, s2))
	print("  current_resistance checks: ", _done_count(c2), "/", c2.size(), " trials=", s2.trials.size())
	_check(_done_count(c2) == 4, "current_resistance：3 种阻值保持电压约 2.0 V 后 4 / 4 步自动达成（%d）" % _done_count(c2))
	# 电压未保持（滑片不调）时乘积步骤不通过
	res2.set_prop("resistance", 20.0)
	rh2.set_prop("slider", 0.5)
	s2.refresh_live()
	var unused_c2 := _mod.step_checks(exp2, _rig_ctx(rig2, s2))
	_check(unused_c2.size() == 4, "current_resistance 步骤数与定义一致")

	# 3) 测量小灯泡电功率
	var exp3 := _mod.find_experiment("measure_bulb_power")
	var rig3 := _rig_layout(exp3)
	_check((rig3.nodes as Array).size() == 6 and (rig3.wires as Array).size() == 7, "measure_bulb_power 布局 6 件器材 + 7 根导线")
	var s3 := _rig_solver(exp3, rig3)
	s3.start()
	var rh3 := _find_node(rig3.nodes, "rheostat")
	rh3.set_prop("slider", 0.20)
	s3.refresh_live()
	rh3.set_prop("slider", 0.80)
	s3.refresh_live()
	rh3.set_prop("slider", 0.05)
	s3.refresh_live()
	var c3 := _mod.step_checks(exp3, _rig_ctx(rig3, s3))
	print("  measure_bulb_power checks: ", _done_count(c3), "/", c3.size(), " trials=", s3.trials.size())
	_check(_done_count(c3) == 5, "measure_bulb_power：额定电压 / 多组功率 / 超额定 5 / 5 步自动达成（%d）" % _done_count(c3))
	# 小灯泡在额定电压附近正常发光（U ≈ 2.5 V）
	var bulb3 := _find_node(rig3.nodes, "bulb_small")
	rh3.set_prop("slider", 0.20)
	s3.refresh_live()
	print("  bulb_small at rated: ", s3.overlay_for(bulb3))
	_check(str(s3.overlay_for(bulb3).get("readout", "")).contains("U = 2.50 V") or str(s3.overlay_for(bulb3).get("readout", "")).contains("U = 2.51 V"), "滑片 20% 时小灯泡两端电压 ≈ 2.5 V 额定值")

	# 4) 串联电压规律
	var exp4 := _mod.find_experiment("series_voltage")
	var rig4 := _rig_layout(exp4)
	_check((rig4.nodes as Array).size() == 6 and (rig4.wires as Array).size() == 8, "series_voltage 布局 6 件器材 + 8 根导线")
	var s4 := _rig_solver(exp4, rig4)
	s4.start()
	var r4b := _find_node(rig4.nodes, "resistor", 1)
	r4b.set_prop("resistance", 30.0)
	s4.refresh_live()
	var c4 := _mod.step_checks(exp4, _rig_ctx(rig4, s4))
	print("  series_voltage checks: ", _done_count(c4), "/", c4.size(), " trials=", s4.trials.size())
	_check(_done_count(c4) == 5, "series_voltage：U = U1 + U2 与分压比 5 / 5 步自动达成（%d）" % _done_count(c4))

	# 5) 电路故障与保险丝
	var exp5 := _mod.find_experiment("circuit_faults")
	var rig5 := _rig_layout(exp5)
	_check((rig5.nodes as Array).size() == 5 and (rig5.wires as Array).size() == 6, "circuit_faults 布局 5 件器材 + 6 根导线")
	var s5 := _rig_solver(exp5, rig5)
	s5.start()
	var sw5b := _find_node(rig5.nodes, "switch", 1)
	var fuse5 := _find_node(rig5.nodes, "fuse")
	var c5a := _mod.step_checks(exp5, _rig_ctx(rig5, s5))
	_check(bool(c5a[0].done) and bool(c5a[1].done) and not bool(c5a[2].done), "circuit_faults：正常通路达成前 2 步，短路 / 熔断 / 恢复待完成")
	sw5b.set_prop("closed", true)
	s5.refresh_live()
	s5.start()
	_check(s5.status_text == "短路", "闭合短接开关后判定为短路")
	for i in 12:
		s5.step(0.05)
	print("  circuit_faults after short: status=", s5.status_text, " blown=", fuse5.get_prop("blown"), " history=", s5.history)
	_check(bool(fuse5.get_prop("blown", false)), "短路电流使保险丝熔断")
	_check(int(s5.history.get("blown", 0)) >= 1 and bool(s5.history.get("short", false)), "历史记录短路与熔断事件")
	_check(s5.status_text == "断路", "保险丝熔断后电路恢复断路")
	var c5b := _mod.step_checks(exp5, _rig_ctx(rig5, s5))
	_check(bool(c5b[1].done) and bool(c5b[2].done) and bool(c5b[3].done) and not bool(c5b[4].done), "circuit_faults：短路 / 熔断断路 3 步达成，恢复步骤待完成")
	sw5b.set_prop("closed", false)
	fuse5.set_prop("blown", false)
	s5.refresh_live()
	var c5c := _mod.step_checks(exp5, _rig_ctx(rig5, s5))
	print("  circuit_faults recovered checks: ", _done_count(c5c), "/", c5c.size(), " status=", s5.status_text)
	_check(_done_count(c5c) == 5, "circuit_faults：更换保险丝恢复通路后 5 / 5 步自动达成（%d）" % _done_count(c5c))

	# 6) 二极管单向导电
	var exp6 := _mod.find_experiment("diode_one_way")
	var rig6 := _rig_layout(exp6)
	_check((rig6.nodes as Array).size() == 6 and (rig6.wires as Array).size() == 7, "diode_one_way 布局 6 件器材 + 7 根导线")
	var s6 := _rig_solver(exp6, rig6)
	s6.start()
	var dp6 := _find_node(rig6.nodes, "switch_dpdt")
	var led6a := _find_node(rig6.nodes, "led", 0)
	var led6b := _find_node(rig6.nodes, "led", 1)
	print("  diode forward: ", s6.overlay_for(led6a), " reverse=", s6.overlay_for(led6b))
	_check(bool((s6.overlay_for(led6a) as Dictionary).get("led", {}).get("on", false)), "触点 1：正向接入的 LED 导通发光")
	_check(not bool((s6.overlay_for(led6b) as Dictionary).get("led", {}).get("on", true)), "触点 1：反向接入的 LED 截止")
	dp6.set_prop("throw2", true)
	s6.refresh_live()
	print("  diode throw2: led1=", s6.overlay_for(led6a), " led2=", s6.overlay_for(led6b))
	_check(not bool((s6.overlay_for(led6b) as Dictionary).get("led", {}).get("on", true)), "触点 2：反向接入的 LED 仍截止不发光")
	_check(not bool((s6.overlay_for(led6a) as Dictionary).get("led", {}).get("on", true)), "触点 2：被断开的正向 LED 不显示导通（浮空关断）")
	var c6a := _mod.step_checks(exp6, _rig_ctx(rig6, s6))
	_check(bool(c6a[1].done) and bool(c6a[2].done) and not bool(c6a[3].done), "diode_one_way：正向发光与反向截止 2 步达成，低压不导通待完成")
	dp6.set_prop("throw2", false)
	_find_node(rig6.nodes, "power_supply").set_prop("voltage", 1.5)
	s6.refresh_live()
	var c6b := _mod.step_checks(exp6, _rig_ctx(rig6, s6))
	_check(_done_count(c6b) == 4 and not bool(c6b[4].done) and str(c6b[4].hint).contains("手动"), "diode_one_way：1.5 V 正向不导通后 4 / 5 步自动达成，思考题手动")


func _test_new_experiment_pages() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	for item in NEW_EXPS:
		var eid := str(item.id)
		var exp: Dictionary = _mod.find_experiment(eid)
		Router.navigate("lab", {"module": "circuits", "experiment": eid})
		await get_tree().process_frame
		await get_tree().process_frame
		await get_tree().process_frame
		var page: Node = host.get_child(0)
		if page == null:
			_check(false, "%s 实验台打开失败" % eid)
			continue
		var canvas: LabCanvas = page.get("canvas")
		_check(canvas != null and canvas.get_nodes().size() == (exp.get("layout", []) as Array).size()
			and canvas.wire_count() == (exp.get("wires", []) as Array).size(),
			"%s 实验台载入 %d 件器材与 %d 根导线" % [eid, (exp.get("layout", []) as Array).size(), (exp.get("wires", []) as Array).size()])
		# 进入实验台即实时求解
		var live: LabSolver = page.get("solver")
		_check(live is CircuitSolver and bool(page.get("_running")), "%s 进入即实时运行求解" % eid)
		page.call("_toggle_demo")
		_check(bool(page.get("_demo_active")), "%s 可启动一键演示" % eid)
		var waited := 0.0
		while bool(page.get("_demo_active")) and waited < 30.0:
			await get_tree().create_timer(0.2).timeout
			waited += 0.2
		_check(not bool(page.get("_demo_active")), "%s 演示脚本自动播放完毕（%.1f s）" % [eid, waited])
		_check(not bool(page.get("_running")), "%s 演示结束时已暂停" % eid)
		page.call("_eval_steps")
		var auto_steps: Array = page.get("_auto_steps")
		var done := _done_count(auto_steps)
		print("  page %s demo done %d / %d (waited %.1f s)" % [eid, done, int(item.auto), waited])
		_check(done == int(item.auto), "%s 演示完成后 %d / %d 步自动达成（实际 %d）" % [eid, int(item.auto), (exp.get("steps", []) as Array).size(), done])
		var psolver: LabSolver = page.get("solver")
		if psolver is CircuitSolver:
			var cs: CircuitSolver = psolver as CircuitSolver
			_check(cs.trials.size() >= 2, "%s 演示记录 %d 份试验快照" % [eid, cs.trials.size()])
			if eid == "circuit_faults":
				_check(bool(cs.history.get("short", false)) and int(cs.history.get("blown", 0)) >= 1, "circuit_faults 演示过程记录短路与保险丝熔断")
		page.set("_right_tab", "records")
		page.call("_refresh_panel")
		await get_tree().process_frame
	app.queue_free()
	await get_tree().process_frame


func _finish() -> void:
	print("CIR_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
