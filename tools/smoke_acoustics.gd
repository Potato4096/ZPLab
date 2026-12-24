extends Node
## 声学板块自检（v0.10.0）：模块数据、音叉波形（频率 / 振幅）、示波器叠加、
## 真空罩抽气与声音衰减 / 真空无声 / 放气恢复、曲线与报告、步骤自动判定与实验台一键演示。

var _fails: Array[String] = []
var _mod: AcousticsModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("ACOU ok   ", what)
	else:
		_fails.append(what)
		print("ACOU FAIL ", what)


func _rig(exp: Dictionary) -> Array:
	var nodes: Array = []
	for item in exp.get("layout", []):
		var def: Dictionary = _mod.find_apparatus(str(item.get("def", "")))
		var n := ApparatusNode.new()
		n.setup(def, (item.get("props", {}) as Dictionary).duplicate())
		n.position = item.get("pos", Vector2.ZERO)
		nodes.append(n)
	return nodes


func _ctx(s: LabSolver, nodes: Array) -> Dictionary:
	return {
		"nodes": nodes,
		"running": s != null and s.running,
		"started": s != null and s.has_started(),
		"readings": s.readings() if s != null else [],
		"series": s.series() if s != null else {},
		"wires": 0,
		"left_mode": "apparatus",
		"solver": s,
	}


func _find(nodes: Array, def_id: String, index: int = 0) -> ApparatusNode:
	var k := 0
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == def_id:
			if k == index:
				return n as ApparatusNode
			k += 1
	return null


func _run_for(s: LabSolver, seconds: float) -> void:
	var steps := int(round(seconds / 0.05))
	for i in steps:
		s.step(0.05)


func _done(arr: Array) -> int:
	var c := 0
	for item in arr:
		if item is Dictionary and bool((item as Dictionary).get("done", false)):
			c += 1
	return c


func _last_reading(s: LabSolver, item: String) -> float:
	var rows: Array = s.readings()
	for i in range(rows.size() - 1, -1, -1):
		if str((rows[i] as Dictionary).get("item", "")) == item:
			return float((rows[i] as Dictionary).get("value", 0.0))
	return -999.0


func _ready() -> void:
	get_tree().create_timer(85.0).timeout.connect(func() -> void:
		print("ACOU_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = AcousticsModule.new()
	_test_module()
	_test_fork()
	_test_bell()
	_test_intro()
	await _test_page()
	_finish()


func _test_module() -> void:
	_check(_mod.id == "acoustics" and _mod.is_available() and _mod.accent.to_html(false) == "0891b2",
		"模块 id=acoustics、可用、主题色 #0891B2")
	_check(_mod.apparatus.size() == 4 and _mod.experiments.size() == 3, "器材 4 件、实验 3 个")
	_check(_mod.supports_preview() and _mod.categories.size() == 3, "支持预览、分类 3 个")
	var assets_ok := ResourceLoader.exists(_mod.icon)
	for item in _mod.apparatus:
		assets_ok = assets_ok and ResourceLoader.exists(str(item.get("icon", "")))
	_check(assets_ok, "wave 图标与 4 件声学器材插画均可加载")
	var all_demo := true
	for exp in _mod.experiments:
		if _mod.demo_plan(exp).is_empty():
			all_demo = false
	_check(all_demo, "3 个实验均提供一键演示脚本")
	var osc := ApparatusNode.new()
	osc.setup(_mod.find_apparatus("oscilloscope"))
	var created: RefCounted = _mod.create_solver({}, [osc])
	_check(created is AcousticsSolver, "含示波器时 create_solver 返回 AcousticsSolver")
	var none: RefCounted = _mod.create_solver({}, [ApparatusNode.new()])
	_check(none == null, "无器材定义时不创建求解器")


func _test_fork() -> void:
	var exp := _mod.find_experiment("pitch_loudness")
	var nodes := _rig(exp)
	var fork := _find(nodes, "tuning_fork")
	var scope := _find(nodes, "oscilloscope")
	var s := AcousticsSolver.new()
	s.setup(_mod, exp, nodes)
	_check(str(s.overlay_for(fork).get("readout", "")) == "440 Hz · 静止", "未发声：音叉显示「440 Hz · 静止」")
	var sc0: Dictionary = s.overlay_for(scope)
	_check(str(sc0.get("readout", "")) == "无信号" and not bool((sc0.get("wave", {}) as Dictionary).get("active", true)),
		"无声源时示波器「无信号」且不绘制波形")
	fork.set_prop("striking", true)
	var sc1: Dictionary = s.overlay_for(scope)
	var w1: Dictionary = sc1.get("wave", {})
	_check(str(sc1.get("readout", "")) == "440 Hz · 振幅 60%" and bool(w1.get("active", false)) and absf(float(w1.get("amp", 0.0)) - 0.6) < 0.01,
		"音叉发声：示波器 440 Hz、振幅 60%、波形激活")
	_check(str(s.overlay_for(fork).get("readout", "")) == "440 Hz · 发声", "音叉发声叠加显示「440 Hz · 发声」")

	var s2 := AcousticsSolver.new()
	s2.setup(_mod, exp, nodes)
	s2.start()
	_run_for(s2, 1.0)
	_check(absf(_last_reading(s2, "音叉频率") - 440.0) < 0.01 and absf(_last_reading(s2, "振幅") - 60.0) < 0.01
		and absf(_last_reading(s2, "响度") - 50.0) < 0.01, "运行 1 s：记录 440 Hz / 60% / 响度 50.0 dB（20+50×0.6）")
	_check(s2.readings().size() >= 12, "采样记录 %d 条（每 0.25 s 三项）" % s2.readings().size())
	var c1 := _mod.step_checks(exp, _ctx(s2, nodes))
	_check(bool(c1[1].done) and not bool(c1[2].done) and not bool(c1[3].done), "步骤 1–2 达成，高频 / 高振幅待调")

	fork.set_prop("freq", 880.0)
	_run_for(s2, 0.6)
	var sc2: Dictionary = s2.overlay_for(scope)
	var w2: Dictionary = sc2.get("wave", {})
	_check(absf(float(w2.get("freq", 0.0)) - 880.0) < 0.01 and str(sc2.get("readout", "")) == "880 Hz · 振幅 60%",
		"频率改 880 Hz：示波器波形频率同步（%s）" % str(sc2.get("readout", "")))
	_check(absf(_last_reading(s2, "音叉频率") - 880.0) < 0.01 and _last_reading(s2, "响度") == 50.0,
		"频率升高响度不变（仍 50.0 dB）")
	var c2 := _mod.step_checks(exp, _ctx(s2, nodes))
	_check(bool(c2[2].done) and not bool(c2[3].done), "频率 ≥ 500 Hz：步骤 3 达成，高振幅待调")

	fork.set_prop("amp", 90.0)
	_run_for(s2, 0.6)
	var sc3: Dictionary = s2.overlay_for(scope)
	var w3: Dictionary = sc3.get("wave", {})
	_check(absf(float(w3.get("amp", 0.0)) - 0.9) < 0.01 and str(sc3.get("readout", "")) == "880 Hz · 振幅 90%",
		"振幅改 90%：波形高度同步为 0.90")
	_check(absf(_last_reading(s2, "响度") - 65.0) < 0.01, "振幅 90% 时响度 65.0 dB")
	var ser: Dictionary = s2.series()
	_check(str(ser.get("title", "")) == "振幅–响度图像" and str(ser.get("unit", "")) == "dB" and (ser.get("points", []) as Array).size() >= 3,
		"series() 返回振幅–响度图像（%d 点）" % (ser.get("points", []) as Array).size())
	var c3 := _mod.step_checks(exp, _ctx(s2, nodes))
	_check(_done(c3) == 5, "高频 + 高振幅 + 图像记录：5 / 5 步自动达成")
	var svg := ZPReport.chart_svg(ser)
	_check(svg.contains("<polyline") and svg.to_lower().contains("#0891b2") and svg.contains("振幅"), "报告折线图输出振幅–响度曲线")
	var md: String = ZPReport.build_markdown({"title": "探究音调、响度与波形的关系", "series": ser, "readings": s2.readings()})
	_check(md.contains("振幅–响度图像") and md.contains("dB"), "Markdown 报告包含图像标题与单位")

	fork.set_prop("striking", false)
	var sc4: Dictionary = s2.overlay_for(scope)
	_check(str(sc4.get("readout", "")) == "无信号" and not bool((sc4.get("wave", {}) as Dictionary).get("active", true)),
		"停止发声后示波器回到「无信号」、波形消失")


func _test_bell() -> void:
	var exp := _mod.find_experiment("sound_needs_medium")
	var nodes := _rig(exp)
	var bell := _find(nodes, "bell_jar")
	var pump := _find(nodes, "air_pump")
	var scope := _find(nodes, "oscilloscope")
	var s := AcousticsSolver.new()
	s.setup(_mod, exp, nodes)
	_check(str(s.overlay_for(bell).get("readout", "")) == "空气 100% · 响度 60 dB", "未抽气：闹钟响铃响度 60 dB")
	var sc0: Dictionary = s.overlay_for(scope)
	_check(str(sc0.get("readout", "")) == "440 Hz · 空气 100%" and bool((sc0.get("wave", {}) as Dictionary).get("active", false)),
		"示波器显示闹钟 440 Hz 波形（空气 100%）")
	_check(str(s.overlay_for(pump).get("readout", "")) == "待机", "抽气机待机提示")
	s.start()
	_run_for(s, 0.5)
	_check(absf(_last_reading(s, "罩内空气") - 100.0) < 0.01 and absf(_last_reading(s, "声音响度") - 60.0) < 0.01,
		"运行 0.5 s：记录空气 100% / 响度 60.0 dB")
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 2 and bool(c1[1].done), "初始运行：步骤 1–2 达成（2 / 5）")

	pump.set_prop("running", true)
	_run_for(s, 1.0)
	var air1 := float(bell.get_prop("air", 100.0))
	_check(absf(air1 - 75.0) < 0.6, "抽气 1 s：罩内空气降至 %.1f%%（理论 75%%）" % air1)
	var bov: Dictionary = s.overlay_for(bell)
	var db1 := 60.0 + 20.0 * log(air1 / 100.0) / log(10.0)
	_check(str(bov.get("readout", "")).contains("响度") and absf(float(str(bov.get("readout", "")).split("响度 ")[1].split(" dB")[0]) - db1) <= 1.2,
		"空气 75%% 时响度约 %.1f dB（叠加显示：%s）" % [db1, str(bov.get("readout", ""))])
	var w1: Dictionary = (s.overlay_for(scope).get("wave", {}) as Dictionary)
	_check(absf(float(w1.get("amp", 0.0)) - 0.85 * air1 / 100.0) < 0.02, "波形高度随空气减少而变矮（%.3f）" % float(w1.get("amp", 0.0)))
	var c2 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c2) == 3 and bool(c2[2].done) and not bool(c2[3].done), "抽气后步骤 3 达成（3 / 5）")

	_run_for(s, 3.2)
	var air2 := float(bell.get_prop("air", 100.0))
	_check(air2 <= 0.01, "抽气约 3.2 s 后空气接近 0%%（实际 %.2f%%）" % air2)
	var bov2: Dictionary = s.overlay_for(bell)
	_check(str(bov2.get("readout", "")).contains("听不到") and str(bov2.get("warning", "")).contains("真空"), "真空状态：闹钟听不到声音并给出真空提示")
	var sc2: Dictionary = s.overlay_for(scope)
	_check(str(sc2.get("readout", "")) == "真空 · 无波形" and str(sc2.get("warning", "")).contains("真空不能传声")
		and not bool((sc2.get("wave", {}) as Dictionary).get("active", true)), "真空时示波器波形变成直线并提示「真空不能传声」")
	var c3 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c3) == 4 and bool(c3[3].done) and not bool(c3[4].done), "抽到真空后步骤 4 达成（4 / 5）")

	pump.set_prop("running", false)
	bell.set_prop("air", 100.0)
	_run_for(s, 0.5)
	_check(absf(float(bell.get_prop("air", 100.0)) - 100.0) < 0.01, "停止抽气并把空气调回 100%：放气后保持 100%")
	_check(str((s.overlay_for(scope).get("wave", {}) as Dictionary).get("active", "")) == "true", "放气后示波器波形恢复")
	var c4 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c4) == 5, "放气恢复后 5 / 5 步自动达成")
	var ser: Dictionary = s.series()
	var pts: Array = ser.get("points", [])
	_check(str(ser.get("title", "")) == "空气含量–响度图像" and pts.size() >= 4, "series() 返回空气含量–响度图像（%d 点）" % pts.size())
	_check(pts.size() >= 2 and float((pts[0] as Vector2).x) >= 99.0 and float((pts[pts.size() - 1] as Vector2).x) >= 99.0, "曲线包含满空气（60 dB）与抽气 / 放气数据")
	var md: String = ZPReport.build_markdown({"title": "探究声音的传播需要介质", "series": ser, "readings": s.readings()})
	_check(md.contains("空气含量–响度图像") and md.contains("罩内空气"), "Markdown 报告包含空气含量–响度图像与记录")

	# 抽气机离真空罩太远（>220 px）时不抽气并提示
	var nodes2 := _rig(exp)
	var bell2 := _find(nodes2, "bell_jar")
	var pump2 := _find(nodes2, "air_pump")
	pump2.position = Vector2(400, 300)
	var s2 := AcousticsSolver.new()
	s2.setup(_mod, exp, nodes2)
	pump2.set_prop("running", true)
	var pov: Dictionary = s2.overlay_for(pump2)
	_check(str(pov.get("warning", "")).contains("靠近真空罩"), "抽气机远离真空罩时提示靠近")
	s2.start()
	_run_for(s2, 1.0)
	_check(absf(float(bell2.get_prop("air", 100.0)) - 100.0) < 0.01, "抽气机太远时空气保持 100%")


func _test_intro() -> void:
	var exp := _mod.find_experiment("intro_acoustics")
	var nodes := _rig(exp)
	var fork := _find(nodes, "tuning_fork")
	var s := AcousticsSolver.new()
	s.setup(_mod, exp, nodes)
	var c0 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c0) == 1 and bool(c0[0].done) and not bool(c0[1].done), "认识声学器材：初始仅器材就位达成（1 / 4）")
	s.start()
	fork.set_prop("striking", true)
	_run_for(s, 0.6)
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 2 and bool(c1[1].done), "打开音叉发声并运行：步骤 2 达成")
	fork.set_prop("freq", 660.0)
	_run_for(s, 0.5)
	var c2 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c2) == 3 and bool(c2[2].done), "改变频率后步骤 3 达成（3 / 4）")
	fork.set_prop("striking", false)
	_run_for(s, 0.3)
	var c3 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c3) == 4, "关闭发声后 4 / 4 步自动达成")


func _test_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")

	# 真空罩实验台：加载即预览波形，3 件器材
	Router.navigate("lab", {"module": "acoustics", "experiment": "sound_needs_medium"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var vpage: Node = host.get_child(0)
	_check(vpage != null and str(vpage.get("module").id) == "acoustics", "加载声学实验台（sound_needs_medium）")
	if vpage == null:
		return
	var vcanvas: LabCanvas = vpage.get("canvas")
	_check(vcanvas != null and vcanvas.get_nodes().size() == 3, "真空罩实验台载入 3 件器材（真空罩 / 抽气机 / 示波器）")
	var vscope: ApparatusNode = _find(vcanvas.get_nodes(), "oscilloscope")
	if vscope != null:
		var vov: Dictionary = vscope.get("solver_overlay")
		_check(bool((vov.get("wave", {}) as Dictionary).get("active", false)), "未运行即预览闹钟波形（示波器叠加 wave）")
	var vcards := 0
	for c in vpage.get("_apparatus_grid").get_children():
		if c is Control:
			vcards += 1
	_check(vcards == 4, "声学器材库显示 4 张卡片")

	# 音调与响度实验台：一键演示全流程 + 自动判定 5 / 5 + 记录与报告
	Router.navigate("lab", {"module": "acoustics", "experiment": "pitch_loudness"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var page: Node = host.get_child(0)
	_check(page != null and str(page.get("experiment").get("id", "")) == "pitch_loudness", "切换音调与响度实验台")
	if page == null:
		return
	page.call("_toggle_demo")
	_check(bool(page.get("_demo_active")), "点击一键演示进入演示状态")
	var waited := 0.0
	while bool(page.get("_demo_active")) and waited < 30.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(page.get("_demo_active")), "演示脚本自动播放完毕（%.1f s）" % waited)
	_check(not bool(page.get("_running")), "演示结束时已自动暂停")
	var solver: LabSolver = page.get("solver")
	_check(solver is AcousticsSolver and solver.readings().size() >= 12, "演示过程采样记录 %d 条" % (solver.readings().size() if solver != null else 0))
	page.call("_eval_steps")
	var auto1: Array = page.get("_auto_steps")
	_check(_done(auto1) == 5, "演示完成后 5 / 5 步自动判定达成")
	page.set("_right_tab", "records")
	page.call("_refresh_panel")
	await get_tree().process_frame
	var charts := 0
	for ch in page.get("_panel_body").get_children():
		if ch is Control and ch.get("more") != null:
			charts += 1
	_check(charts >= 1, "记录页渲染振幅–响度折线图控件")
	page.call("_export_report")
	var rp := str(page.get("last_report_path"))
	var mp := str(page.get("last_report_md_path"))
	var html_ok := false
	if rp != "" and FileAccess.file_exists(rp):
		var f := FileAccess.open(rp, FileAccess.READ)
		var html := f.get_as_text()
		f.close()
		html_ok = html.contains("探究音调、响度与波形的关系") and html.contains("<polyline") and html.to_lower().contains("#0891b2") and html.contains("自动判定")
	_check(html_ok, "HTML 报告含实验标题、振幅–响度曲线与自动判定")
	if rp != "" and FileAccess.file_exists(rp):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(rp))
	if mp != "" and FileAccess.file_exists(mp):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(mp))


func _finish() -> void:
	print("ACOU_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
