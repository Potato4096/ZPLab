extends Node
## P3 光学自检：OpticsModule / OpticsSolver（薄透镜公式、虚实像、特殊点、光路叠加、记录与 u–v 图像）
## + 实验台运行、拖动光源采样、预览叠加、记录页折线图与实验切换。

var _fails: Array[String] = []
var _mod: OpticsModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("OPT ok   ", what)
	else:
		_fails.append(what)
		print("OPT FAIL ", what)


func _make_node(def_id: String, props: Dictionary = {}) -> ApparatusNode:
	var def: Dictionary = _mod.find_apparatus(def_id)
	var n := ApparatusNode.new()
	n.setup(def, props)
	return n


func _ready() -> void:
	get_tree().create_timer(30.0).timeout.connect(func() -> void:
		print("OPT_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = OpticsModule.new()
	_test_module()
	_test_solver_optics()
	var s := _test_solver_cases()
	_test_recording(s)
	await _test_page_integration()
	_finish()


func _test_module() -> void:
	_check(_mod.id == "optics" and _mod.status == "available" and _mod.is_available(), "光学板块注册为 available")
	_check(_mod.apparatus.size() == 4 and _mod.experiments.size() == 3, "4 件器材 / 3 个实验")
	_check(_mod.categories == ["光学元件", "光具座"], "分类：光学元件 / 光具座")
	_check(_mod.supports_preview(), "光学板块声明支持实时预览叠加")
	_check(_mod.find_apparatus("convex_lens").get("props", []).size() == 1, "凸透镜带焦距参数")
	for e in _mod.experiments:
		var layout: Array = e.get("layout", [])
		var has_lens := false
		for item in layout:
			if str(item.get("def", "")) == "convex_lens":
				has_lens = true
		_check(layout.size() == 4 and has_lens, "实验「%s」带 4 件器材初始布局" % str(e.get("title", "")))
	var nodes := [_make_node("light_source"), _make_node("convex_lens")]
	_check(_mod.create_solver({}, nodes) is OpticsSolver, "含光源 / 凸透镜时创建 OpticsSolver")
	_check(_mod.create_solver({}, [_make_node("optical_bench")]) == null, "仅光具座不创建求解器")


func _make_rig(focal: float = 10.0, source_x: float = -240.0, screen_x: float = 120.0) -> Dictionary:
	var src := _make_node("light_source", {"height": 4.0})
	var lens := _make_node("convex_lens", {"focal": focal})
	var scr := _make_node("screen", {})
	src.position = Vector2(source_x, 40)
	lens.position = Vector2(0, 40)
	scr.position = Vector2(screen_x, 40)
	return {"src": src, "lens": lens, "scr": scr, "nodes": [src, lens, scr]}


func _test_solver_optics() -> void:
	var rig := _make_rig(10.0, -240.0, 120.0)
	var nodes: Array = rig.nodes
	var s: OpticsSolver = OpticsSolver.new()
	s.setup(_mod, _mod.find_experiment("convex_lens_imaging"), nodes)
	_check(s.live_props(), "光学求解器声明实时读取属性")
	var base: Dictionary = s.overlay_for(rig.lens)
	_check((base.get("rays", []) as Array).size() >= 4, "未运行也输出光路预览（轴线 + 三条特殊光线）")
	_check(str(base.get("readout", "")).contains("v=15.0cm") and str(base.get("readout", "")).contains("倒立缩小实像"), "u=30 f=10 → v=15 倒立缩小实像")
	_check(not base.has("warning"), "清晰成像时无警示")
	var rays: Array = base.get("rays", [])
	var dashed := 0
	var solid := 0
	for r in rays:
		if bool(r.get("dashed", false)):
			dashed += 1
		else:
			solid += 1
	_check(dashed == 1 and solid == 3, "实像：1 条虚线主光轴 + 3 条实线特殊光线")
	var marks: Array = base.get("optics_marks", [])
	_check(marks.size() == 3, "透镜叠加层含 F / F′ 标记与实像箭头")
	var so: Dictionary = s.overlay_for(rig.scr)
	_check(str(so.get("readout", "")).contains("清晰成像") and not so.has("warning"), "光屏在像距处显示清晰成像")
	var smk: Array = so.get("optics_marks", [])
	_check(smk.size() == 1 and float(smk[0].get("h", 0.0)) > 0.0 and bool(smk[0].get("glow", false)), "光屏上的实像倒立且有清晰光晕")
	var src_ov: Dictionary = s.overlay_for(rig.src)
	_check(str(src_ov.get("readout", "")).contains("u=30.0cm") and str(src_ov.get("readout", "")).contains("h=4.0cm"), "光源读数显示物距与物高")


func _test_solver_cases() -> OpticsSolver:
	var rig := _make_rig(10.0, -240.0, 120.0)
	var src: ApparatusNode = rig.src
	var lens: ApparatusNode = rig.lens
	var scr: ApparatusNode = rig.scr
	var nodes: Array = rig.nodes
	var s: OpticsSolver = OpticsSolver.new()
	s.setup(_mod, _mod.find_experiment("convex_lens_imaging"), nodes)

	# 光屏偏离像距 → 模糊 + 提示目标位置
	scr.position = Vector2(80.0, 40.0)
	var blurred: Dictionary = s.overlay_for(scr)
	_check(str(blurred.get("readout", "")).contains("像模糊") and str(blurred.get("warning", "")).contains("15.0cm"), "光屏偏离像距时提示模糊与目标位置")
	var bmk: Array = blurred.get("optics_marks", [])
	_check(bmk.size() == 1 and float(bmk[0].get("blur", 0.0)) > 1.0 and not bool(bmk[0].get("glow", false)), "模糊像带散焦光斑")

	# u = 2f
	src.position = Vector2(-160.0, 40.0)
	scr.position = Vector2(160.0, 40.0)
	var ov2f: Dictionary = s.overlay_for(lens)
	_check(str(ov2f.readout).contains("v=20.0cm") and str(ov2f.readout).contains("m=1.00") and str(ov2f.readout).contains("倒立等大实像"), "u=2f → v=2f 倒立等大实像")
	_check(str(s.overlay_for(scr).get("readout", "")).contains("清晰成像"), "u=2f 时光屏在 2f 处清晰")

	# f < u < 2f
	src.position = Vector2(-120.0, 40.0)
	scr.position = Vector2(240.0, 40.0)
	var ov3: Dictionary = s.overlay_for(lens)
	_check(str(ov3.readout).contains("v=30.0cm") and str(ov3.readout).contains("m=2.00") and str(ov3.readout).contains("倒立放大实像"), "f<u<2f → v=30 倒立放大实像")

	# u = f 不成像
	src.position = Vector2(-80.0, 40.0)
	var ovf: Dictionary = s.overlay_for(lens)
	_check(str(ovf.get("warning", "")).contains("不成像") and (ovf.get("rays", []) as Array).size() == 3, "u=f：警示不成像，只画平行主光轴与过光心两条光线")
	_check((ovf.get("optics_marks", []) as Array).size() == 2, "u=f：只有 F / F′ 标记，无像箭头")
	_check(str(s.overlay_for(scr).get("warning", "")).contains("无像"), "u=f 时光屏提示无像")

	# u < f 虚像
	src.position = Vector2(-40.0, 40.0)
	var ovv: Dictionary = s.overlay_for(lens)
	_check(str(ovv.readout).contains("v=-10.0cm") and str(ovv.readout).contains("m=2.00") and str(ovv.readout).contains("正立放大虚像"), "u=5<f → v=-10 正立放大虚像")
	var vdash := 0
	for r in ovv.get("rays", []):
		if bool(r.get("dashed", false)):
			vdash += 1
	_check(vdash >= 3, "虚像：主光轴 + 两条反向延长虚线")
	var vmarks: Array = ovv.get("optics_marks", [])
	var v_arrow: Dictionary = vmarks[vmarks.size() - 1] if vmarks.size() >= 3 else {}
	_check(bool(v_arrow.get("dashed", false)) and str(v_arrow.get("label", "")) == "虚像" and float(v_arrow.get("h", 0.0)) < 0.0, "虚像箭头为正立虚线并标注「虚像」")
	_check(str(s.overlay_for(scr).get("readout", "")).contains("虚像不能") and str(s.overlay_for(scr).get("warning", "")).contains("无像"), "u<f 时光屏提示虚像不能用光屏承接")

	# 光源放在透镜右侧
	src.position = Vector2(100.0, 40.0)
	var ovw: Dictionary = s.overlay_for(lens)
	_check(str(ovw.get("warning", "")).contains("左侧") and (ovw.get("rays", []) as Array).is_empty(), "光源在透镜右侧时警示并停止绘制光路")

	# 光源太靠近透镜
	src.position = Vector2(-8.0, 40.0)
	_check(str(s.overlay_for(lens).get("warning", "")).contains("太靠近"), "u < 2 cm 时提示光源太靠近透镜")

	# 调节物高与焦距
	src.position = Vector2(-240.0, 40.0)
	scr.position = Vector2(120.0, 40.0)
	src.set_prop("height", 6.0)
	lens.set_prop("focal", 15.0)
	var ov15: Dictionary = s.overlay_for(lens)
	_check(str(ov15.readout).contains("v=30.0cm") and str(ov15.readout).contains("m=1.00"), "f=15 u=30 → v=30 等大")
	_check(str(s.overlay_for(src).readout).contains("h=6.0cm"), "物高改为 6 cm 后光源读数更新")
	return s


func _test_recording(s: OpticsSolver) -> void:
	var src: ApparatusNode = null
	var lens: ApparatusNode = null
	var scr: ApparatusNode = null
	for n in s.nodes:
		if n.def_id == "light_source":
			src = n
		elif n.def_id == "convex_lens":
			lens = n
		elif n.def_id == "screen":
			scr = n
	src.position = Vector2(-240.0, 40.0)
	scr.position = Vector2(120.0, 40.0)
	lens.set_prop("focal", 10.0)
	s.setup(_mod, _mod.find_experiment("convex_lens_imaging"), s.nodes.duplicate())
	s.start()
	var r0: Array = s.readings()
	_check(r0.size() == 4, "开始运行即写入 4 条初始记录（u / v / m / h′）")
	_check(_find_reading(r0, "像距 v") == 15.0 and _find_reading(r0, "放大率 m") == 0.5, "初始记录 v=15.0 m=0.50")
	_check(s.series().is_empty(), "仅 1 个数据点时不出图像")
	for i in 11:
		s.step(0.05)
	_check(s.readings().size() == 4, "装置未变化时不重复写入相同数据")
	src.position = Vector2(-160.0, 40.0)
	for i in 11:
		s.step(0.05)
	_check(s.readings().size() == 8 and _last_reading(s, "像距 v") == 20.0, "移动光源后追加 u=20 / v=20 记录")
	lens.set_prop("focal", 15.0)
	for i in 11:
		s.step(0.05)
	var ser: Dictionary = s.series()
	var pts: Array = ser.get("points", [])
	_check(pts.size() == 3 and pts[0] == Vector2(30.0, 15.0) and pts[1] == Vector2(20.0, 20.0), "u–v 图像累积 3 个点且前两点为 (30,15) (20,20)")
	_check(str(ser.get("x_label", "")) == "u" and str(ser.get("y_label", "")) == "v" and str(ser.get("unit", "")) == "cm", "series 提供 u / v 轴标签与单位")
	_check(s.readings().size() == 12 and _last_reading(s, "像距 v") == 60.0, "f=15 时 u=20 → v=60 记录正确")
	_check(str(s.start_message()).contains("自动记录"), "start_message 说明自动记录方式")
	s.pause()


func _find_reading(rows: Array, item: String) -> float:
	for r in rows:
		if str(r.get("item", "")) == item:
			return float(r.get("value", 0.0))
	return -9999.0


func _last_reading(s: OpticsSolver, item: String) -> float:
	for i in range(s.readings().size() - 1, -1, -1):
		var r: Dictionary = s.readings()[i]
		if str(r.get("item", "")) == item:
			return float(r.get("value", 0.0))
	return -9999.0


func _count_type(root: Node, type_name: String) -> int:
	var n := 0
	for c in root.get_children():
		if c.get_script() != null and str(c.get_script().resource_path).ends_with(type_name):
			n += 1
		n += _count_type(c, type_name)
	return n


func _test_page_integration() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "optics", "experiment": "convex_lens_imaging"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 4, "光学实验台加载 4 件器材")
	if canvas == null:
		return
	var cards := _count_type(page, "apparatus_card.gd")
	_check(cards == 4, "左侧器材库显示 4 张光学器材卡片（实际 %d）" % cards)
	var src: ApparatusNode = null
	var lens: ApparatusNode = null
	var scr: ApparatusNode = null
	for n in canvas.get_nodes():
		match n.def_id:
			"light_source":
				src = n
			"convex_lens":
				lens = n
			"screen":
				scr = n
	_check(src != null and lens != null and scr != null, "初始布局含光源 / 凸透镜 / 光屏")
	if src == null or lens == null or scr == null:
		return
	# 未运行：通过 _preview_overlay 可生成光路叠加（与拖动/调节参数时一致）
	page.call("_preview_overlay")
	var solver: LabSolver = page.get("solver")
	_check(solver is OpticsSolver, "未运行时预览创建 OpticsSolver")
	_check(not lens.solver_overlay.is_empty() and (lens.solver_overlay.get("rays", []) as Array).size() >= 4, "凸透镜节点已写入光路叠加层")
	_check(str(scr.solver_overlay.get("readout", "")).contains("清晰成像"), "光屏叠加层显示清晰成像")
	page.call("_toggle_run")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(bool(page.get("_running")) and solver != null and solver.running, "点击运行后求解器运行中")
	_check(str(lens.solver_overlay.get("readout", "")).contains("倒立缩小实像"), "运行中凸透镜读数显示成像性质")
	# 运行中移动光源（模拟拖动）→ _process 刷新叠加并在下一个采样周期追加记录
	src.position = Vector2(-160.0, 40.0)
	await get_tree().create_timer(0.7).timeout
	_check(str(lens.solver_overlay.get("readout", "")).contains("等大"), "运行中拖动光源后读数实时更新为倒立等大实像")
	var readings: Array = solver.readings()
	_check(readings.size() >= 8, "运行中装置变化后记录追加（当前 %d 条）" % readings.size())
	_check(solver.series().get("points", []).size() >= 2, "u–v 图像累积 ≥ 2 个数据点")
	page.set("_right_tab", "records")
	page.call("_refresh_panel")
	await get_tree().process_frame
	var charts := _count_type(page, "line_chart.gd")
	_check(charts >= 1, "记录页显示 u–v 折线图")
	page.call("_toggle_run")
	# 切换实验：u = 2f = 30 时初始光屏就在像的位置
	Router.navigate("lab", {"module": "optics", "experiment": "intro_optics"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var canvas2: LabCanvas = page.get("canvas")
	_check(canvas2 != null and canvas2.get_nodes().size() == 4, "切换到认识光学器材实验：4 件器材")
	if canvas2 != null:
		var lens2: ApparatusNode = null
		var scr2: ApparatusNode = null
		for n in canvas2.get_nodes():
			if n.def_id == "convex_lens":
				lens2 = n
			elif n.def_id == "screen":
				scr2 = n
		page.call("_preview_overlay")
		_check(lens2 != null and str(lens2.solver_overlay.get("readout", "")).contains("倒立等大实像"), "认识光学器材实验：u=v=2f 倒立等大实像")
		_check(scr2 != null and str(scr2.solver_overlay.get("readout", "")).contains("清晰成像"), "u=v=2f 时光屏清晰成像")
	# 测定焦距实验：光屏初始偏离像距 → 预览即提示模糊
	Router.navigate("lab", {"module": "optics", "experiment": "measure_focal"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var canvas3: LabCanvas = page.get("canvas")
	if canvas3 != null:
		var scr3: ApparatusNode = null
		for n in canvas3.get_nodes():
			if n.def_id == "screen":
				scr3 = n
		page.call("_preview_overlay")
		_check(scr3 != null and str(scr3.solver_overlay.get("readout", "")).contains("像模糊"), "测定焦距实验：初始光屏偏离像距，提示像模糊")
		_check(scr3 != null and str(scr3.solver_overlay.get("warning", "")).contains("20.0cm"), "测定焦距实验：提示应把光屏移到 20.0 cm 处")


func _finish() -> void:
	if _fails.is_empty():
		print("OPT_RESULT OK")
		get_tree().quit(0)
	else:
		print("OPT_RESULT FAIL: ", _fails)
		get_tree().quit(1)
