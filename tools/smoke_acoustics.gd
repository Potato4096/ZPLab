extends Node
## 声学板块自检（v0.10.0 · 声学二期 v0.15.0）：模块数据、音叉波形（频率 / 振幅）、示波器叠加、
## 真空罩抽气与声音衰减 / 真空无声 / 放气恢复、回声墙距离–回声时间与可区分距离、噪声等级与隔音板、
## 曲线与报告、步骤自动判定与实验台一键演示。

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
	get_tree().create_timer(160.0).timeout.connect(func() -> void:
		print("ACOU_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = AcousticsModule.new()
	_test_module()
	_test_fork()
	_test_bell()
	_test_intro()
	_test_echo()
	_test_noise()
	await _test_page()
	_finish()


func _test_module() -> void:
	_check(_mod.id == "acoustics" and _mod.is_available() and _mod.accent.to_html(false) == "0891b2",
		"模块 id=acoustics、可用、主题色 #0891B2")
	_check(_mod.apparatus.size() == 8 and _mod.experiments.size() == 5, "器材 8 件、实验 5 个")
	_check(_mod.supports_preview() and _mod.categories.size() == 3, "支持预览、分类 3 个")
	_check(_mod.chapter_order() == ["声学 · 入门", "声学 · 声现象", "声学 · 声的利用", "声学 · 噪声的危害和控制"], "章序 4 章（入门 → 声现象 → 声的利用 → 噪声）")
	_check(_mod.find_experiment("echo_ranging").get("title", "") == "回声测距与声音的反射"
		and _mod.find_experiment("noise_control").get("title", "") == "探究噪声的强弱与防治", "新增回声测距与噪声防治 2 个实验")
	var assets_ok := ResourceLoader.exists(_mod.icon)
	for item in _mod.apparatus:
		assets_ok = assets_ok and ResourceLoader.exists(str(item.get("icon", "")))
	_check(assets_ok, "wave 图标与 8 件声学器材插画均可加载")
	var all_demo := true
	for exp in _mod.experiments:
		if _mod.demo_plan(exp).is_empty():
			all_demo = false
	_check(all_demo, "5 个实验均提供一键演示脚本")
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


func _test_echo() -> void:
	var exp := _mod.find_experiment("echo_ranging")
	var nodes := _rig(exp)
	var fork := _find(nodes, "tuning_fork")
	var wall := _find(nodes, "echo_wall")
	var s := AcousticsSolver.new()
	s.setup(_mod, exp, nodes)
	var ov0: Dictionary = s.overlay_for(wall)
	_check(str(ov0.get("readout", "")) == "距声源 30 m" and str(ov0.get("warning", "")).contains("声源"),
		"未发声：回声墙显示距离并提示附近没有正在发声的声源")
	fork.set_prop("striking", true)
	var ov: Dictionary = s.overlay_for(wall)
	_check(str(ov.get("readout", "")) == "距声源 30 m · 回声 0.18 s · 40 dB" and not ov.has("warning"),
		"音叉发声：回声墙 30 m / 0.18 s / 40 dB（原声 50 dB − 10 dB）（%s）" % str(ov.get("readout", "")))
	_check(s.series().is_empty(), "未运行前 series() 为空")
	s.start()
	_run_for(s, 0.3)
	_check(absf(_last_reading(s, "回声距离") - 30.0) < 0.01 and absf(_last_reading(s, "回声时间") - 2.0 * 30.0 / 340.0) < 0.002
		and absf(_last_reading(s, "回声响度") - 40.0) < 0.01, "运行：记录回声距离 30 m / 时间 0.176 s / 响度 40 dB")
	var c0 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c0) == 2 and bool(c0[0].done) and bool(c0[1].done), "回声实验：器材就位 + 运行记录 2 步达成（2 / 5）")
	wall.set_prop("distance", 15.0)
	_run_for(s, 0.3)
	ov = s.overlay_for(wall)
	_check(str(ov.get("warning", "")).contains("不足 0.1 s") and absf(_last_reading(s, "回声时间") - 2.0 * 15.0 / 340.0) < 0.002,
		"距离 15 m：回声 0.088 s，提示间隔不足 0.1 s 与原声混在一起")
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 3 and bool(c1[2].done) and not bool(c1[3].done), "初始 30 m 已见远距离、再调到 15 m：步骤 3 达成（3 / 5）")
	wall.set_prop("distance", 25.0)
	_run_for(s, 0.3)
	var c2 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c2) == 4 and bool(c2[4].done) and not bool(c2[3].done), "调到 25 m：已记录 3 个距离（步骤 5 达成），80 m 尚未观测")
	wall.set_prop("distance", 80.0)
	_run_for(s, 0.3)
	_check(absf(_last_reading(s, "回声时间") - 2.0 * 80.0 / 340.0) < 0.003, "80 m 时回声时间约 0.47 s（t = 2s/v）")
	var c3 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c3) == 5 and bool(c3[3].done), "距离 80 m：步骤 4 达成，5 / 5 步全部达成")
	var ser: Dictionary = s.series()
	var pts: Array = ser.get("points", [])
	_check(str(ser.get("title", "")) == "距离–回声时间图像" and str(ser.get("x_label", "")) == "距离"
		and str(ser.get("y_label", "")) == "回声时间" and str(ser.get("unit", "")) == "s",
		"series() 返回距离–回声时间图像（y 单位 s）")
	var slope_ok := false
	if pts.size() >= 2:
		var p0: Vector2 = pts[0]
		var p1: Vector2 = pts[pts.size() - 1]
		slope_ok = absf(p1.x - p0.x) > 1.0 and absf((p1.y - p0.y) / (p1.x - p0.x) - 2.0 / 340.0) < 0.0005
	_check(slope_ok and _distinct_x(pts) >= 4, "图像斜率 ≈ 2/340 s/m，含 30 / 15 / 25 / 80 m 多个距离点")
	var c4 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c4) == 5, "记录图像后 5 / 5 步全部达成")
	_check(pts.size() >= 5, "累计 %d 个采样点" % pts.size())
	var svg := ZPReport.chart_svg(ser)
	_check(svg.contains("<polyline") and svg.contains("回声时间"), "报告折线图输出距离–回声时间曲线")
	var md: String = ZPReport.build_markdown({"title": "回声测距与声音的反射", "series": ser, "readings": s.readings()})
	_check(md.contains("距离–回声时间图像") and md.contains("回声时间"), "Markdown 报告包含回声图像与记录")
	# 声源离墙超过 320 px：不反射、不记录
	var nodes2 := _rig(exp)
	var fork2 := _find(nodes2, "tuning_fork")
	var wall2 := _find(nodes2, "echo_wall")
	wall2.position = Vector2(420, 20)
	fork2.set_prop("striking", true)
	var s2 := AcousticsSolver.new()
	s2.setup(_mod, exp, nodes2)
	s2.start()
	_run_for(s2, 0.5)
	_check(str(s2.overlay_for(wall2).get("readout", "")) == "距声源 30 m" and s2.readings().is_empty(),
		"声源离回声墙超过 320 px：不反射回声、不写入记录")
	# 闹钟作为声源：响度 60 dB → 回声 50 dB
	wall2.position = Vector2(90, 20)
	var bell := ApparatusNode.new()
	bell.setup(_mod.find_apparatus("bell_jar"), {"air": 100.0, "ringing": true})
	bell.position = Vector2(-120, 20)
	nodes2.append(bell)
	var s3 := AcousticsSolver.new()
	s3.setup(_mod, exp, nodes2)
	_check(str(s3.overlay_for(wall2).get("readout", "")) == "距声源 30 m · 回声 0.18 s · 50 dB",
		"闹钟响铃 60 dB 作声源：回声响度 50 dB")


func _test_noise() -> void:
	var exp := _mod.find_experiment("noise_control")
	var nodes := _rig(exp)
	var src := _find(nodes, "noise_source")
	var meter := _find(nodes, "sound_meter")
	var barrier := _find(nodes, "sound_barrier")
	var s := AcousticsSolver.new()
	s.setup(_mod, exp, nodes)
	_check(str(s.overlay_for(src).get("readout", "")) == "关闭 · 90 dB", "噪声源未开启：显示「关闭 · 90 dB」")
	_check(str(s.overlay_for(meter).get("readout", "")) == "无声源" and str(s.overlay_for(meter).get("warning", "")).contains("320"),
		"无声源时声级计「无声源」并提示放到 320 px 内")
	_check(str(s.overlay_for(barrier).get("warning", "")).contains("160"), "隔音板远离声级计时提示放到附近")
	src.set_prop("on", true)
	var mov: Dictionary = s.overlay_for(meter)
	_check(str(mov.get("readout", "")) == "90 dB · 噪声超标" and str(mov.get("warning", "")).contains("保护听力"),
		"噪声源 90 dB：声级计「90 dB · 噪声超标」并给出听力警告")
	_check(str(s.overlay_for(src).get("readout", "")) == "开启 · 90 dB · 噪声超标", "噪声源叠加：开启 · 90 dB · 噪声超标")
	s.start()
	_run_for(s, 0.3)
	_check(absf(_last_reading(s, "噪声源声级") - 90.0) < 0.01 and absf(_last_reading(s, "实测声级") - 90.0) < 0.01
		and absf(_last_reading(s, "隔音板衰减") - 0.0) < 0.01, "运行：记录噪声源 90 dB / 衰减 0 dB / 实测 90 dB")
	var c0 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c0) == 2 and bool(c0[0].done) and bool(c0[1].done), "噪声实验：器材 + 超标读数 2 步达成（2 / 5）")
	src.set_prop("level", 65.0)
	_run_for(s, 0.3)
	_check(str(s.overlay_for(meter).get("readout", "")) == "65 dB · 一般", "声级调到 65 dB：声级计「65 dB · 一般」")
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 3 and bool(c1[2].done), "降低声源声级：步骤 3 达成（3 / 5）")
	src.set_prop("level", 90.0)
	_run_for(s, 0.3)
	_check(str(s.overlay_for(meter).get("readout", "")) == "90 dB · 噪声超标", "声级调回 90 dB：再次显示噪声超标")
	barrier.position = Vector2(60, 140)
	var mov2: Dictionary = s.overlay_for(meter)
	_check(str(mov2.get("readout", "")) == "65 dB · 一般 · 降 25 dB" and not mov2.has("warning"),
		"隔音板靠近（120 px）：实测 65 dB · 一般 · 降 25 dB")
	_check(str(s.overlay_for(barrier).get("readout", "")) == "隔音板 · 遮蔽中 −25 dB", "隔音板叠加显示「遮蔽中 −25 dB」")
	_run_for(s, 0.3)
	_check(absf(_last_reading(s, "实测声级") - 65.0) < 0.01 and absf(_last_reading(s, "隔音板衰减") - 25.0) < 0.01,
		"运行记录：实测 65 dB / 隔音板衰减 25 dB")
	var c2 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c2) == 5 and bool(c2[3].done), "隔音板生效：步骤 4 达成（数据已满 3 组不同组合，5 / 5 步达成）")
	var ser: Dictionary = s.series()
	var pts: Array = ser.get("points", [])
	_check(str(ser.get("title", "")) == "噪声源声级–实测声级图像" and str(ser.get("unit", "")) == "dB"
		and str(ser.get("x_label", "")) == "噪声源声级" and str(ser.get("y_label", "")) == "实测声级",
		"series() 返回噪声源声级–实测声级图像")
	_check(pts.size() >= 4 and _distinct_pairs(pts) >= 3, "图像包含隔音前后 3 组以上不同数据点（%d 点）" % pts.size())
	var c3 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c3) == 5, "记录图像后 5 / 5 步达成")
	var md: String = ZPReport.build_markdown({"title": "探究噪声的强弱与防治", "series": ser, "readings": s.readings()})
	_check(md.contains("噪声源声级–实测声级图像") and md.contains("隔音板衰减"), "Markdown 报告包含噪声图像与隔音数据")
	# 隔音效果 40 dB / 110 dB → 70 dB
	src.set_prop("level", 110.0)
	barrier.set_prop("reduction", 40.0)
	barrier.position = Vector2(130, 20)
	_check(str(s.overlay_for(meter).get("readout", "")) == "70 dB · 较吵 · 降 40 dB", "隔音效果 40 dB：110 dB 降到 70 dB（较吵，未超标）")
	# 下限保护：40 dB 被 40 dB 隔音板完全挡住 → 0 dB
	src.set_prop("level", 40.0)
	_check(str(s.overlay_for(meter).get("readout", "")) == "0 dB · 安静 · 降 40 dB", "最低声级 40 dB 被完全挡住：实测 0 dB · 安静")
	# 等级阈值
	_check(s._noise_level(49.9) == "安静" and s._noise_level(50.0) == "一般" and s._noise_level(70.0) == "较吵"
		and s._noise_level(89.9) == "较吵" and s._noise_level(90.0) == "噪声超标", "等级阈值：<50 安静 / 50–70 一般 / 70–90 较吵 / ≥90 噪声超标")
	# 声源太远
	src.position = Vector2(-520, 20)
	_check(str(s.overlay_for(meter).get("readout", "")) == "无声源", "声源远离（> 320 px）时声级计显示无声源")
	# 隔音板稍微超出 160 px 不生效
	src.position = Vector2(-140, 20)
	barrier.position = Vector2(60, 190)
	_check(str(s.overlay_for(meter).get("readout", "")) == "40 dB · 安静", "隔音板距离 170 px（> 160）时不生效")


func _distinct_x(pts: Array) -> int:
	var seen: Array = []
	for p in pts:
		if p is Vector2:
			var x := snappedf((p as Vector2).x, 0.1)
			if not seen.has(x):
				seen.append(x)
	return seen.size()


func _distinct_pairs(pts: Array) -> int:
	var seen: Array = []
	for p in pts:
		if p is Vector2:
			var key := Vector2(snappedf((p as Vector2).x, 0.1), snappedf((p as Vector2).y, 0.1))
			if not seen.has(key):
				seen.append(key)
	return seen.size()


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
	_check(vcards == 8, "声学器材库显示 8 张卡片")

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

	# v0.15.0：噪声防治实验台一键演示（含移动隔音板）→ 5 / 5 步 + 噪声图像
	Router.navigate("lab", {"module": "acoustics", "experiment": "noise_control"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var n_page: Node = host.get_child(0)
	_check(n_page != null and str(n_page.get("experiment").get("id", "")) == "noise_control", "切换噪声防治实验台")
	if n_page == null:
		return
	var ncanvas: LabCanvas = n_page.get("canvas")
	_check(ncanvas != null and ncanvas.get_nodes().size() == 3, "噪声实验台载入 3 件器材（噪声源 / 声级计 / 隔音板）")
	var nmeter: ApparatusNode = _find(ncanvas.get_nodes(), "sound_meter")
	_check(nmeter != null and str(nmeter.get("solver_overlay").get("readout", "")) == "无声源", "未开启噪声源时声级计预览「无声源」")
	n_page.call("_toggle_demo")
	var nw := 0.0
	while bool(n_page.get("_demo_active")) and nw < 40.0:
		await get_tree().create_timer(0.25).timeout
		nw += 0.25
	_check(not bool(n_page.get("_demo_active")), "噪声演示脚本自动播放完毕（%.1f s）" % nw)
	n_page.call("_eval_steps")
	var n_auto: Array = n_page.get("_auto_steps")
	_check(_done(n_auto) == 5, "噪声演示完成后 5 / 5 步自动判定达成")
	var n_solver: LabSolver = n_page.get("solver")
	_check(n_solver is AcousticsSolver and str(n_solver.series().get("title", "")) == "噪声源声级–实测声级图像"
		and _distinct_pairs(n_solver.series().get("points", [])) >= 3, "噪声演示记录到 3 组以上隔音前后数据点")

	# v0.15.0：回声测距实验台一键演示 → 5 / 5 步 + 回声图像
	Router.navigate("lab", {"module": "acoustics", "experiment": "echo_ranging"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var e_page: Node = host.get_child(0)
	_check(e_page != null and str(e_page.get("experiment").get("id", "")) == "echo_ranging", "切换回声测距实验台")
	if e_page == null:
		return
	var ecanvas: LabCanvas = e_page.get("canvas")
	var ewall: ApparatusNode = _find(ecanvas.get_nodes(), "echo_wall")
	_check(ewall != null and str(ewall.get("solver_overlay").get("readout", "")) == "距声源 30 m", "回声墙预览显示距声源 30 m")
	e_page.call("_toggle_demo")
	var ew := 0.0
	while bool(e_page.get("_demo_active")) and ew < 40.0:
		await get_tree().create_timer(0.25).timeout
		ew += 0.25
	_check(not bool(e_page.get("_demo_active")), "回声演示脚本自动播放完毕（%.1f s）" % ew)
	e_page.call("_eval_steps")
	var e_auto: Array = e_page.get("_auto_steps")
	_check(_done(e_auto) == 5, "回声演示完成后 5 / 5 步自动判定达成")
	var e_solver: LabSolver = e_page.get("solver")
	_check(e_solver is AcousticsSolver and str(e_solver.series().get("title", "")) == "距离–回声时间图像"
		and _distinct_x(e_solver.series().get("points", [])) >= 4, "回声演示记录到 4 个不同距离的数据点")


func _finish() -> void:
	print("ACOU_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
