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
	get_tree().create_timer(75.0).timeout.connect(func() -> void:
		print("OPT_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = OpticsModule.new()
	_test_module()
	_test_solver_optics()
	var s := _test_solver_cases()
	_test_recording(s)
	_test_concave_and_mirror()
	_test_reflection()
	await _test_page_integration()
	_finish()


func _test_module() -> void:
	_check(_mod.id == "optics" and _mod.status == "available" and _mod.is_available(), "光学板块注册为 available")
	_check(_mod.apparatus.size() == 8 and _mod.experiments.size() == 6, "8 件器材 / 6 个实验")
	_check(_mod.categories == ["光学元件", "光具座"], "分类：光学元件 / 光具座")
	_check(_mod.supports_preview(), "光学板块声明支持实时预览叠加")
	_check(_mod.find_apparatus("convex_lens").get("props", []).size() == 1, "凸透镜带焦距参数")
	_check(_mod.find_apparatus("concave_lens").get("props", []).size() == 1, "凹透镜带焦距参数")
	_check(_mod.find_apparatus("plane_mirror").get("props", []).is_empty(), "平面镜无额外参数")
	for e in _mod.experiments:
		var layout: Array = e.get("layout", [])
		var has_core := false
		for item in layout:
			if str(item.get("def", "")) in ["convex_lens", "concave_lens", "plane_mirror"]:
				has_core = true
		_check(layout.size() >= 3 and has_core, "实验「%s」带器材初始布局" % str(e.get("title", "")))
	var nodes := [_make_node("light_source"), _make_node("convex_lens")]
	_check(_mod.create_solver({}, nodes) is OpticsSolver, "含光源 / 凸透镜时创建 OpticsSolver")
	_check(_mod.create_solver({}, [_make_node("light_source"), _make_node("concave_lens")]) is OpticsSolver, "含光源 / 凹透镜时创建 OpticsSolver")
	_check(_mod.create_solver({}, [_make_node("light_source"), _make_node("plane_mirror")]) is OpticsSolver, "含光源 / 平面镜时创建 OpticsSolver")
	_check(_mod.create_solver({}, [_make_node("laser_pen"), _make_node("plane_mirror")]) is OpticsSolver, "含激光笔 / 平面镜时创建 OpticsSolver")
	_check(_mod.create_solver({}, [_make_node("optical_bench")]) == null, "仅光具座不创建求解器")
	_check(_mod.chapter_order() == ["光学 · 入门", "光学 · 光现象", "光学 · 透镜及其应用"], "章序含平面镜成像（光现象）与透镜应用")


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


func _test_concave_and_mirror() -> void:
	# ---------------- 凹透镜（v0.14.0） ----------------
	var src := _make_node("light_source", {"height": 4.0})
	var clens := _make_node("concave_lens", {"focal": 10.0})
	var scr := _make_node("screen", {})
	src.position = Vector2(-240, 40)
	clens.position = Vector2(0, 40)
	scr.position = Vector2(160, 40)
	var cnodes := [src, clens, scr]
	var s: OpticsSolver = OpticsSolver.new()
	s.setup(_mod, _mod.find_experiment("concave_lens_imaging"), cnodes)
	var ov: Dictionary = s.overlay_for(clens)
	_check(str(ov.get("readout", "")).contains("v=-7.5cm") and str(ov.get("readout", "")).contains("m=0.25") and str(ov.get("readout", "")).contains("正立缩小虚像"), "凹透镜 u=30 f=10 → v=-7.5cm m=0.25 正立缩小虚像")
	var csolid := 0
	var cdashed := 0
	for r in ov.get("rays", []):
		if bool(r.get("dashed", false)):
			cdashed += 1
		else:
			csolid += 1
	_check(csolid == 3 and cdashed == 3, "凹透镜光路：3 条实线（平行发散 / 过光心 / 射向 F′）+ 主光轴与两条反向延长虚线")
	var cm: Array = ov.get("optics_marks", [])
	var cva: Dictionary = cm[cm.size() - 1] if cm.size() == 3 else {}
	_check(cm.size() == 3 and bool(cva.get("dashed", false)) and str(cva.get("label", "")) == "虚像" and float(cva.get("h", 0.0)) < 0.0, "凹透镜：F / F′ 标记 + 正立虚线虚像箭头")
	var sov: Dictionary = s.overlay_for(scr)
	_check(str(sov.get("readout", "")).contains("虚像不能用光屏承接") and str(sov.get("warning", "")).contains("凹透镜"), "凹透镜：光屏提示虚像不能用光屏承接")
	src.position = Vector2(-80, 40)
	var ov_f: Dictionary = s.overlay_for(clens)
	_check(str(ov_f.get("readout", "")).contains("v=-5.0cm") and str(ov_f.get("readout", "")).contains("m=0.50"), "凹透镜 u=f=10 → v=-5.0cm m=0.50")
	src.position = Vector2(-160, 40)
	_check(str(s.overlay_for(clens).get("readout", "")).contains("v=-6.7cm"), "凹透镜 u=20 → v=-6.7cm（像距小于焦距）")
	src.position = Vector2(-40, 40)
	var ov_near: Dictionary = s.overlay_for(clens)
	_check(str(ov_near.get("readout", "")).contains("v=-3.3cm") and str(ov_near.get("readout", "")).contains("正立缩小虚像"), "凹透镜 u=5<f 仍成正立缩小虚像")
	src.position = Vector2(100, 40)
	var ov_w: Dictionary = s.overlay_for(clens)
	_check(str(ov_w.get("warning", "")).contains("左侧") and (ov_w.get("rays", []) as Array).is_empty(), "凹透镜：光源在右侧时警示并停止绘制光路")
	src.position = Vector2(-8, 40)
	_check(str(s.overlay_for(clens).get("warning", "")).contains("太靠近"), "凹透镜：u<2cm 提示太靠近")
	src.position = Vector2(-240, 40)
	clens.set_prop("focal", 15.0)
	_check(str(s.overlay_for(clens).get("readout", "")).contains("v=-10.0cm") and str(s.overlay_for(clens).get("readout", "")).contains("m=0.33"), "凹透镜 f=15 u=30 → v=-10.0cm m=0.33")
	clens.set_prop("focal", 10.0)
	# 凹透镜记录与步骤判定
	s.setup(_mod, _mod.find_experiment("concave_lens_imaging"), cnodes.duplicate())
	s.start()
	_check(s.readings().size() == 4 and _find_reading(s.readings(), "像距 v") == -7.5 and _find_reading(s.readings(), "放大率 m") == 0.25, "凹透镜开始运行写入记录 v=-7.5 m=0.25")
	src.position = Vector2(-80, 40)
	for i in 12:
		s.step(0.05)
	_check(s.series().get("points", []).size() == 2 and _last_reading(s, "像距 v") == -5.0, "凹透镜移动光源后追加 u=10 / v=-5.0 记录")
	var c_ctx := {"started": true, "nodes": cnodes, "readings": s.readings()}
	var cchk: Array = s.step_checks("concave_lens_imaging", c_ctx)
	_check(cchk.size() == 4 and _done_count(cchk) == 4, "凹透镜实验步骤自动判定 4 / 4（%d）" % _done_count(cchk))
	var c_ctx0 := {"started": false, "nodes": cnodes, "readings": []}
	var sp := OpticsSolver.new()
	sp.setup(_mod, _mod.find_experiment("concave_lens_imaging"), cnodes.duplicate())
	var cchk0: Array = sp.step_checks("concave_lens_imaging", c_ctx0)
	_check(cchk0.size() == 4 and bool(cchk0[0].done) and not bool(cchk0[1].done) and not bool(cchk0[2].done), "凹透镜预览态：仅器材就位达成")
	s.pause()

	# ---------------- 平面镜成像（v0.14.0） ----------------
	var msrc := _make_node("light_source", {"height": 4.0})
	var mir := _make_node("plane_mirror", {})
	var mscr := _make_node("screen", {})
	msrc.position = Vector2(-160, 40)
	mir.position = Vector2(0, 40)
	mscr.position = Vector2(160, 40)
	var mnodes := [msrc, mir, mscr]
	var ms: OpticsSolver = OpticsSolver.new()
	ms.setup(_mod, _mod.find_experiment("plane_mirror_imaging"), mnodes)
	var mov: Dictionary = ms.overlay_for(mir)
	_check(str(mov.get("readout", "")).contains("v=20.0cm") and str(mov.get("readout", "")).contains("m=1.00") and str(mov.get("readout", "")).contains("正立等大虚像"), "平面镜 u=20 → v=20.0cm m=1.00 正立等大虚像")
	var msolid := 0
	var mdashed := 0
	for r in mov.get("rays", []):
		if bool(r.get("dashed", false)):
			mdashed += 1
		else:
			msolid += 1
	_check(msolid == 2 and mdashed == 3, "平面镜光路：2 条入射 / 反射实线 + 主光轴与两条镜后反向延长虚线")
	var mm: Array = mov.get("optics_marks", [])
	_check(mm.size() == 1 and bool(mm[0].get("dashed", false)) and str(mm[0].get("label", "")) == "虚像" and float(mm[0].get("x", 0.0)) == 160.0 and float(mm[0].get("h", 0.0)) == -32.0, "平面镜：镜后 20cm 处正立等大虚像箭头")
	var msov: Dictionary = ms.overlay_for(mscr)
	_check(str(msov.get("readout", "")).contains("虚像不能用光屏承接") and str(msov.get("warning", "")).contains("平面镜成虚像"), "平面镜：镜后光屏提示虚像不能用光屏承接")
	var msrc_ov: Dictionary = ms.overlay_for(msrc)
	_check(str(msrc_ov.get("readout", "")).contains("u=20.0cm") and str(msrc_ov.get("readout", "")).contains("h=4.0cm"), "平面镜：光源读数显示物距与物高")
	mscr.position = Vector2(-160, 40)
	var msov2: Dictionary = ms.overlay_for(mscr)
	_check(str(msov2.get("readout", "")).contains("光屏在镜前") and str(msov2.get("warning", "")).contains("镜后"), "平面镜：光屏放在镜前时提示移到镜后")
	mscr.position = Vector2(160, 40)
	msrc.position = Vector2(-80, 40)
	var mov2: Dictionary = ms.overlay_for(mir)
	_check(str(mov2.get("readout", "")).contains("v=10.0cm") and str(mov2.get("readout", "")).contains("m=1.00"), "平面镜 u=10 → v=10.0cm 仍等大")
	msrc.position = Vector2(-240, 40)
	_check(str(ms.overlay_for(mir).get("readout", "")).contains("v=30.0cm"), "平面镜 u=30 → v=30.0cm")
	msrc.position = Vector2(60, 40)
	_check(str(ms.overlay_for(mir).get("warning", "")).contains("左侧"), "平面镜：物体在镜后时警示放回镜前")
	msrc.position = Vector2(-8, 40)
	_check(str(ms.overlay_for(mir).get("warning", "")).contains("太靠近"), "平面镜：物距 < 2cm 提示太靠近")
	msrc.set_prop("height", 6.0)
	msrc.position = Vector2(-160, 40)
	var mov6: Dictionary = ms.overlay_for(mir)
	_check(str(mov6.get("readout", "")).contains("v=20.0cm") and (mov6.get("optics_marks", []) as Array).size() == 1 and float(mov6.optics_marks[0].get("h", 0.0)) == -48.0, "平面镜：物高改为 6 cm 后虚像等比例变大")
	msrc.set_prop("height", 4.0)
	# 平面镜记录与步骤判定
	ms.setup(_mod, _mod.find_experiment("plane_mirror_imaging"), mnodes.duplicate())
	ms.start()
	_check(ms.readings().size() == 4 and _find_reading(ms.readings(), "物距 u") == 20.0 and _find_reading(ms.readings(), "像距 v") == 20.0 and _find_reading(ms.readings(), "放大率 m") == 1.0, "平面镜开始运行写入记录 u=20 v=20 m=1.00")
	msrc.position = Vector2(-80, 40)
	for i in 12:
		ms.step(0.05)
	_check(ms.series().get("points", []).size() == 2 and _last_reading(ms, "像距 v") == 10.0, "平面镜移动物体后追加 u=10 / v=10 记录")
	var m_ctx := {"started": true, "nodes": mnodes, "readings": ms.readings()}
	var mchk: Array = ms.step_checks("plane_mirror_imaging", m_ctx)
	_check(mchk.size() == 4 and _done_count(mchk) == 2 and not bool(mchk[2].done) and not bool(mchk[3].done), "平面镜步骤：前 2 步达成，还需移远到 30cm 并累积 3 组记录（%d / 4）" % _done_count(mchk))
	msrc.position = Vector2(-240, 40)
	for i in 12:
		ms.step(0.05)
	mchk = ms.step_checks("plane_mirror_imaging", m_ctx)
	_check(_done_count(mchk) == 4, "平面镜步骤自动判定 4 / 4（%d）" % _done_count(mchk))
	var m_ctx0 := {"started": false, "nodes": mnodes, "readings": []}
	var mchk0: Array = ms.step_checks("plane_mirror_imaging", m_ctx0)
	_check(mchk0.size() == 4 and bool(mchk0[0].done) and not bool(mchk0[1].done), "平面镜预览态：仅器材就位达成")
	ms.pause()


func _test_reflection() -> void:
	# ---------------- 光的反射定律与光路可逆（v0.16.0） ----------------
	var prot := _make_node("protractor", {})
	var rmir := _make_node("plane_mirror", {})
	var laser := _make_node("laser_pen", {"angle": 40.0, "reverse": false})
	prot.position = Vector2(64, 72)
	rmir.position = Vector2(64, 72)
	laser.position = Vector2(-105, -41)
	var rnodes := [prot, rmir, laser]
	var rs: OpticsSolver = OpticsSolver.new()
	rs.setup(_mod, _mod.find_experiment("law_of_reflection"), rnodes)
	var rov: Dictionary = rs.overlay_for(rmir)
	_check(str(rov.get("readout", "")) == "i = 40° · r = 40°", "反射：i=40° → 读数 i = 40° · r = 40°")
	var rrays: Array = rov.get("rays", [])
	_check(rrays.size() == 3 and bool(rrays[0].get("dashed", false)) and bool(rrays[1].get("arrow", false)) and bool(rrays[2].get("arrow", false)), "反射光路：法线虚线 + 入射 / 反射两条带箭头实线")
	var rmarks: Array = rov.get("optics_marks", [])
	var arc_i: Dictionary = {}
	var arc_r: Dictionary = {}
	for m in rmarks:
		if str(m.get("type", "")) == "arc":
			if str(m.get("label", "")) == "i=40°":
				arc_i = m
			elif str(m.get("label", "")) == "r=40°":
				arc_r = m
	_check(not arc_i.is_empty() and not arc_r.is_empty()
		and absf(float(arc_i.get("a1", 0.0)) - float(arc_i.get("a0", 0.0)) - deg_to_rad(40.0)) < 0.001
		and absf(float(arc_r.get("a1", 0.0)) - float(arc_r.get("a0", 0.0)) - deg_to_rad(40.0)) < 0.001,
		"反射：入射角弧与反射角弧均张开 40°")
	_check(absf(float(arc_i.get("a0", 0.0)) - PI) < 0.001 and absf(float(arc_r.get("a1", 0.0)) - PI) < 0.001, "反射：两条角弧都以法线（π）为一边、分居法线两侧")
	_check(str(rs.overlay_for(laser).get("readout", "")).contains("40°"), "激光笔读数显示入射角")
	_check(rrays[1].points[1] == Vector2.ZERO and rrays[2].points[0] == Vector2.ZERO, "反射：入射光射向 O 点、反射光从 O 点射出")
	var s_in: Vector2 = rrays[1].points[0]
	var s_out: Vector2 = rrays[2].points[1]
	var ang_in := rad_to_deg(absf(s_in.angle_to(Vector2(-1, 0))))
	var ang_out := rad_to_deg(absf(s_out.angle_to(Vector2(-1, 0))))
	_check(absf(ang_in - 40.0) < 0.01 and absf(ang_out - 40.0) < 0.01, "反射：入射角 = 反射角 = 40°（光线与法线夹角相等）")
	_check(s_in.y < 0.0 and s_out.y > 0.0, "反射：入射光线与反射光线分居法线上下两侧")
	laser.set_prop("angle", 20.0)
	var rov20: Dictionary = rs.overlay_for(rmir)
	_check(str(rov20.get("readout", "")) == "i = 20° · r = 20°", "反射：入射角 20° 时 r = i = 20°")
	var in20: Vector2 = (rov20.get("rays", []) as Array)[1].points[0]
	_check(absf(rad_to_deg(absf(in20.angle_to(Vector2(-1, 0)))) - 20.0) < 0.01, "反射：入射角 20° 时入射光线方向随之偏转")
	laser.set_prop("angle", 40.0)
	laser.set_prop("reverse", true)
	var rov_rev: Dictionary = rs.overlay_for(rmir)
	_check(str(rov_rev.get("readout", "")).contains("光路可逆"), "光路可逆：镜面读数提示光路可逆")
	var rev_rays: Array = rov_rev.get("rays", [])
	_check(rev_rays.size() == 3 and rev_rays[1].points[0] == s_out and rev_rays[2].points[1] == s_in, "光路可逆：入射光 / 反射光方向与原来恰好互换")
	_check(str(rs.overlay_for(laser).get("readout", "")).contains("光路可逆"), "光路可逆：激光笔读数提示沿反射光反向射入")
	# 缺器材提示
	var rs_nomir := OpticsSolver.new()
	rs_nomir.setup(_mod, _mod.find_experiment("law_of_reflection"), [prot, laser])
	_check(str(rs_nomir.overlay_for(laser).get("warning", "")).contains("平面镜"), "反射：缺平面镜时激光笔提示")
	# 记录与步骤判定
	laser.set_prop("reverse", false)
	laser.set_prop("angle", 40.0)
	rs.setup(_mod, _mod.find_experiment("law_of_reflection"), rnodes.duplicate())
	rs.start()
	_check(rs.readings().size() == 3 and _find_reading(rs.readings(), "入射角 i") == 40.0 and _find_reading(rs.readings(), "反射角 r") == 40.0 and _find_reading(rs.readings(), "r − i") == 0.0, "反射开始运行写入 i=40 r=40 r−i=0")
	laser.set_prop("angle", 20.0)
	for i in 12:
		rs.step(0.05)
	laser.set_prop("angle", 60.0)
	for i in 12:
		rs.step(0.05)
	var rser: Dictionary = rs.series()
	var rpts: Array = rser.get("points", [])
	_check(rpts.size() == 3 and rpts[0] == Vector2(40, 40) and rpts[1] == Vector2(20, 20) and rpts[2] == Vector2(60, 60), "i–r 图像累积 (40,40) (20,20) (60,60) 三个点")
	_check(str(rser.get("x_label", "")) == "i" and str(rser.get("y_label", "")) == "r" and str(rser.get("unit", "")) == "°", "反射 series 提供 i / r 轴标签与单位")
	var r_ctx := {"started": true, "nodes": rnodes, "readings": rs.readings()}
	var rchk: Array = rs.step_checks("law_of_reflection", r_ctx)
	_check(rchk.size() == 5 and _done_count(rchk) == 4 and not bool(rchk[4].done), "反射步骤：前 4 步达成，还差验证光路可逆（%d / 5）" % _done_count(rchk))
	laser.set_prop("reverse", true)
	for i in 12:
		rs.step(0.05)
	rchk = rs.step_checks("law_of_reflection", r_ctx)
	_check(rchk.size() == 5 and _done_count(rchk) == 5, "反射步骤自动判定 5 / 5（开启光路可逆后）")
	var rsp := OpticsSolver.new()
	rsp.setup(_mod, _mod.find_experiment("law_of_reflection"), rnodes.duplicate())
	var rchk0: Array = rsp.step_checks("law_of_reflection", {"started": false, "nodes": rnodes.duplicate(), "readings": []})
	_check(rchk0.size() == 5 and bool(rchk0[0].done) and not bool(rchk0[1].done), "反射预览态：仅器材就位达成")
	rs.pause()


func _done_count(checks: Array) -> int:
	var n := 0
	for c in checks:
		if bool(c.get("done", false)):
			n += 1
	return n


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
	_check(cards == 8, "左侧器材库显示 8 张光学器材卡片（实际 %d）" % cards)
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
	page.call("_ensure_running")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(bool(page.get("_running")) and solver != null and solver.running, "实时模式下求解器保持运行中")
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
	page.call("_pause_realtime")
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
	# v0.14.0：凹透镜成像实验台（预览叠加 + 一键演示自动 4 / 4）
	Router.navigate("lab", {"module": "optics", "experiment": "concave_lens_imaging"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var cpage: Node = host.get_child(0)
	var ccanvas: LabCanvas = cpage.get("canvas")
	_check(str(cpage.get("experiment").get("id", "")) == "concave_lens_imaging" and ccanvas != null and ccanvas.get_nodes().size() == 4, "凹透镜成像实验台加载 4 件器材")
	if ccanvas != null:
		var clens2: ApparatusNode = null
		var cscr2: ApparatusNode = null
		for n in ccanvas.get_nodes():
			if n.def_id == "concave_lens":
				clens2 = n
			elif n.def_id == "screen":
				cscr2 = n
		cpage.call("_preview_overlay")
		_check(clens2 != null and str(clens2.solver_overlay.get("readout", "")).contains("正立缩小虚像"), "凹透镜实验台预览：凹透镜读数显示正立缩小虚像")
		_check(cscr2 != null and str(cscr2.solver_overlay.get("readout", "")).contains("虚像不能用光屏承接"), "凹透镜实验台预览：光屏提示虚像不能承接")
		cpage.call("_toggle_demo")
		_check(bool(cpage.get("_demo_active")), "凹透镜实验：点击一键演示进入演示状态")
		var cw := 0.0
		while bool(cpage.get("_demo_active")) and cw < 26.0:
			await get_tree().create_timer(0.25).timeout
			cw += 0.25
		_check(not bool(cpage.get("_demo_active")) and not bool(cpage.get("_running")), "凹透镜演示自动播放完毕并暂停（%.1f s）" % cw)
		cpage.call("_eval_steps")
		var cauto: Array = cpage.get("_auto_steps")
		_check(cauto.size() == 4 and _done_count(cauto) == 4, "凹透镜演示后步骤 4 / 4 自动达成（%d）" % _done_count(cauto))
	# v0.14.0：平面镜成像实验台（预览叠加 + 一键演示自动 4 / 4）
	Router.navigate("lab", {"module": "optics", "experiment": "plane_mirror_imaging"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var mpage: Node = host.get_child(0)
	var mcanvas: LabCanvas = mpage.get("canvas")
	_check(str(mpage.get("experiment").get("id", "")) == "plane_mirror_imaging" and mcanvas != null and mcanvas.get_nodes().size() == 4, "平面镜成像实验台加载 4 件器材")
	if mcanvas != null:
		var mmir2: ApparatusNode = null
		var mscr2: ApparatusNode = null
		for n in mcanvas.get_nodes():
			if n.def_id == "plane_mirror":
				mmir2 = n
			elif n.def_id == "screen":
				mscr2 = n
		mpage.call("_preview_overlay")
		_check(mmir2 != null and str(mmir2.solver_overlay.get("readout", "")).contains("正立等大虚像"), "平面镜实验台预览：平面镜读数显示正立等大虚像")
		_check(mscr2 != null and str(mscr2.solver_overlay.get("warning", "")).contains("平面镜成虚像"), "平面镜实验台预览：镜后光屏提示平面镜成虚像")
		mpage.call("_toggle_demo")
		_check(bool(mpage.get("_demo_active")), "平面镜实验：点击一键演示进入演示状态")
		var mw := 0.0
		while bool(mpage.get("_demo_active")) and mw < 26.0:
			await get_tree().create_timer(0.25).timeout
			mw += 0.25
		_check(not bool(mpage.get("_demo_active")) and not bool(mpage.get("_running")), "平面镜演示自动播放完毕并暂停（%.1f s）" % mw)
		mpage.call("_eval_steps")
		var mauto: Array = mpage.get("_auto_steps")
		_check(mauto.size() == 4 and _done_count(mauto) == 4, "平面镜演示后步骤 4 / 4 自动达成（%d）" % _done_count(mauto))


func _finish() -> void:
	if _fails.is_empty():
		print("OPT_RESULT OK")
		get_tree().quit(0)
	else:
		print("OPT_RESULT FAIL: ", _fails)
		get_tree().quit(1)
