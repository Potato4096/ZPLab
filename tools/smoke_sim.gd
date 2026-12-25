extends Node
## P1 力学模拟内核自检：求解器单元（斜面小车 / 弹簧超量程 / 静止临界）+ 实验台运行/单步/记录/导出集成。

var _fails: Array[String] = []
var _mod: LabModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("SIM ok   ", what)
	else:
		_fails.append(what)
		print("SIM FAIL ", what)


func _make_node(def_id: String, props: Dictionary = {}, mod: LabModule = null) -> ApparatusNode:
	var m: LabModule = mod if mod != null else _mod
	var def: Dictionary = m.find_apparatus(def_id)
	var n := ApparatusNode.new()
	n.setup(def, props)
	return n


func _ready() -> void:
	get_tree().create_timer(25.0).timeout.connect(func() -> void:
		print("SIM_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = PhysicsModule.new()
	_test_plane_cart()
	_test_static_and_spring()
	await _test_page_integration()
	_finish()


func _test_plane_cart() -> void:
	var exp: Dictionary = _mod.find_experiment("intro_mechanics")
	var plane := _make_node("inclined_plane")
	var cart := _make_node("cart")
	var scale := _make_node("spring_scale")
	var nodes := [plane, cart, scale]
	var s: RefCounted = _mod.create_solver(exp, nodes)
	_check(s is MechanicsSolver, "物理模块创建 MechanicsSolver")
	if not (s is MechanicsSolver):
		return
	var solver: MechanicsSolver = s
	solver.setup(_mod, exp, nodes)
	_check(not solver.running, "初始未运行")
	_check(solver.overlay_for(cart).is_empty(), "未开始时无叠加层")
	solver.start()
	_check(solver.running, "start 后 running=true")
	var expected_a := 9.8 * (sin(deg_to_rad(30.0)) - 0.2 * cos(deg_to_rad(30.0)))
	for i in 15:
		solver.step(0.05)
	var readings: Array = solver.readings()
	_check(absf(solver.time - 0.75) < 0.01, "0.75s 后 time=%.3f" % solver.time)
	var last_v := -1.0
	for r in readings:
		if str(r.get("item", "")) == "速度 v":
			last_v = float(r.get("value", 0.0))
	var exp_v := expected_a * solver.time
	_check(absf(last_v - exp_v) < 0.05, "末速度 %.3f ≈ a·t %.3f" % [last_v, exp_v])
	var has_a := false
	for r in readings:
		if str(r.get("item", "")) == "加速度 a":
			has_a = absf(float(r.get("value", 0.0)) - expected_a) < 0.01
	_check(has_a, "记录包含理论加速度 %.3f m/s²" % expected_a)
	var ov: Dictionary = solver.overlay_for(cart)
	_check(str(ov.get("readout", "")).contains("a ="), "小车叠加层含读数")
	_check((ov.get("vectors", []) as Array).size() >= 4, "受力箭头 G/N/f/v 共 %d 个" % (ov.get("vectors", []) as Array).size())
	var ovs: Dictionary = solver.overlay_for(scale)
	_check(str(ovs.get("readout", "")).contains("F ="), "弹簧测力计读数 %s" % str(ovs.get("readout", "")))
	_check(not ovs.has("warning"), "0.5kg 未超量程")
	var series: Dictionary = solver.series()
	_check((series.get("points", []) as Array).size() >= 3, "v-t 图像数据点 %d 个" % (series.get("points", []) as Array).size())
	solver.reset()
	_check(solver.readings().is_empty() and not solver.running, "reset 清空记录")


func _test_static_and_spring() -> void:
	var exp: Dictionary = _mod.find_experiment("hooke_law")
	# 摩擦足够大 → 静止
	var plane := _make_node("inclined_plane", {"angle": 20.0, "friction": 0.8})
	var cart := _make_node("cart", {"mass": 1.0})
	var scale := _make_node("spring_scale", {"range": 5.0})
	var nodes := [plane, cart, scale]
	var solver: MechanicsSolver = _mod.create_solver(exp, nodes) as MechanicsSolver
	solver.setup(_mod, exp, nodes)
	solver.start()
	for i in 8:
		solver.step(0.05)
	var has_static_a := false
	for r in solver.readings():
		if str(r.get("item", "")) == "加速度 a":
			has_static_a = is_zero_approx(float(r.get("value", 1.0)))
	_check(has_static_a, "静摩擦足够时 a=0（静止）")
	var ov: Dictionary = solver.overlay_for(scale)
	_check(str(ov.get("warning", "")) != "", "1kg 挂弹簧测力计超量程提示：%s" % str(ov.get("warning", "")))
	var ov_cart: Dictionary = solver.overlay_for(cart)
	_check(not ov_cart.is_empty(), "静止小车仍有受力叠加层")
	# 暂停后 step 不再推进
	solver.pause()
	var t0 := solver.time
	solver.step(0.05)
	_check(is_equal_approx(solver.time, t0), "暂停后 step 不推进时间")
	solver.step_once(0.05)
	_check(absf(solver.time - t0 - 0.05) < 0.001, "单步推进 0.05s")
	# 电学实验创建电路求解器（v0.23.0 起电学归 circuits 板块）
	var cir: LabModule = CircuitsModule.new()
	var circuit: Dictionary = cir.find_experiment("ohm_law")
	var battery := _make_node("battery", {}, cir)
	var bulb := _make_node("bulb", {}, cir)
	_check(cir.create_solver(circuit, [battery, bulb]) is CircuitSolver, "电学实验创建 CircuitSolver")


func _test_page_integration() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var lab: Control = host.get_child(0)
	_check(lab != null and lab.get("canvas") != null, "进入实验台")
	if lab == null:
		return
	var canvas: LabCanvas = lab.get("canvas")
	# v0.20.0：进入实验台已自动开始实时运算，无需点击运行按钮
	_check(bool(lab.get("_running")), "进入实验台后自动进入实时运行状态")
	var solver: LabSolver = lab.get("solver")
	_check(solver != null, "实验台持有 solver")
	# 手动推进若干帧，保证采样发生
	for i in 25:
		if bool(lab.get("_running")):
			solver.step(0.05)
		await get_tree().process_frame
	_check(solver != null and solver.readings().size() > 0, "运行后产生记录 %d 条" % (solver.readings().size() if solver != null else 0))
	var cart_node: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "cart":
			cart_node = n
	_check(cart_node != null and not cart_node.solver_overlay.is_empty(), "画布器材挂载叠加层")
	lab.call("_toggle_run")
	_check(not bool(lab.get("_running")), "再次点击暂停")
	lab.set("_right_tab", "records")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	var chart_count := 0
	for c in lab.get("_panel_body").get_children():
		if c.get_script() != null and str(c.get_script().resource_path).ends_with("line_chart.gd"):
			chart_count += 1
	_check(chart_count == 1, "记录页显示 v-t 折线图")
	lab.call("_export_csv")
	var dir := DirAccess.open("user://exports")
	var csv_path := ""
	if dir != null:
		for f in dir.get_files():
			if f.ends_with(".csv"):
				csv_path = "user://exports/" + f
	_check(csv_path != "", "导出 CSV 文件 %s" % csv_path)
	if csv_path != "":
		var f := FileAccess.open(csv_path, FileAccess.READ)
		var txt := f.get_as_text() if f != null else ""
		if f != null:
			f.close()
		_check(txt.contains("序号,时间(s),项目,数值,单位") and txt.contains("速度 v"), "CSV 表头与速度记录完整")
	lab.call("_step_once")
	_check(not bool(lab.get("_running")), "单步时自动暂停")
	# v0.20.0 实时模式下改参数 / 加减器材不中断：保持实时运行并按新参数立即重算
	lab.call("_ensure_running")
	for n in canvas.get_nodes():
		if n.def_id == "cart":
			lab.call("_apply_prop", n, "mass", 0.8)
	_check(bool(lab.get("_running")) and lab.get("solver") != null, "实时运行中改质量后仍保持实时运算")
	var any_overlay := false
	for n in canvas.get_nodes():
		if not n.solver_overlay.is_empty():
			any_overlay = true
	_check(any_overlay, "实时改参数后向量 / 读数叠加立即刷新")
	var count_before: int = canvas.get_nodes().size()
	lab.call("_add_apparatus", "spring_scale", Vector2(120, 120), false)
	_check(canvas.get_nodes().size() == count_before + 1 and bool(lab.get("_running")) and lab.get("solver") != null,
		"实时运行中新增器材不暂停，自动纳入求解器继续运算")


func _finish() -> void:
	print("SIM_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
