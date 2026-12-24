extends Node
## P4 化学自检：反应规则引擎（变色 / 气泡 / 沉淀 / 置换 / 无现象混合）+ ChemistrySolver（加热 / 温度 / CO₂ 体积 / 记录 / 曲线）+ 实验台药品交互与存档。

var _fails: Array[String] = []
var _mod: ChemistryModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("CHEM ok   ", what)
	else:
		_fails.append(what)
		print("CHEM FAIL ", what)


func _make_node(def_id: String, props: Dictionary = {}) -> ApparatusNode:
	var def: Dictionary = _mod.find_apparatus(def_id)
	var n := ApparatusNode.new()
	n.setup(def, props)
	return n


func _ready() -> void:
	get_tree().create_timer(90.0).timeout.connect(func() -> void:
		print("CHEM_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = ChemistryModule.new()
	_test_rules()
	_test_solver()
	_test_titration()
	await _test_page_integration()
	await _test_titration_page()
	_finish()


func _test_rules() -> void:
	_check(_mod.status == "available" and _mod.is_available(), "化学板块状态为 available")
	_check(_mod.reagents.size() == 8, "药品库 8 种药品")
	_check(_mod.apparatus.size() == 8 and _mod.experiments.size() == 4, "8 件器材 / 4 个可运行实验")
	for e in _mod.experiments:
		_check(not (e.get("layout", []) as Array).is_empty(), "实验「%s」带初始布局" % str(e.get("title", "")))

	var r1: Dictionary = ReactionEngine.mix("", "caco3")
	_check(str(r1.state) == "caco3" and r1.effect == "solid", "空容器加入碳酸钙 → 白色固体")
	var r2: Dictionary = ReactionEngine.mix("caco3", "hcl")
	_check(str(r2.state) == "caco3_hcl" and r2.effect == "bubbles" and str(r2.note).contains("CO₂"), "碳酸钙 + 稀盐酸 → 产生 CO₂ 气泡")
	var r2b: Dictionary = ReactionEngine.mix("hcl", "caco3")
	_check(str(r2b.state) == "caco3_hcl", "先加稀盐酸再加碳酸钙同样反应（与顺序无关）")
	var r3: Dictionary = ReactionEngine.mix("naoh", "cuso4")
	_check(str(r3.state) == "naoh_cuso4" and r3.effect == "precipitate", "氢氧化钠 + 硫酸铜 → 蓝色沉淀")
	var r4: Dictionary = ReactionEngine.mix("fe", "cuso4")
	_check(str(r4.state) == "fe_cuso4" and r4.effect == "copper", "铁钉 + 硫酸铜 → 析出铜")
	var r5: Dictionary = ReactionEngine.mix("litmus", "hcl")
	_check(str(r5.state) == "hcl_litmus" and ReactionEngine.state_info(r5.state).color == Color("#EF4444"), "石蕊遇酸变红")
	var r6: Dictionary = ReactionEngine.mix(r5.state, "naoh")
	_check(str(r6.state) == "naoh_litmus" and ReactionEngine.state_info(r6.state).color == Color("#3B82F6"), "红色石蕊遇碱变蓝")
	var r7: Dictionary = ReactionEngine.mix("phenolphthalein", "naoh")
	_check(str(r7.state) == "naoh_phen", "酚酞遇碱变红")
	var r8: Dictionary = ReactionEngine.mix(r7.state, "hcl")
	_check(str(r8.state) == "hcl_phen", "红色酚酞遇酸褪色")
	var r9: Dictionary = ReactionEngine.mix("hcl", "naoh")
	_check(str(r9.state) == "hcl_naoh" and str(r9.note).contains("中和"), "盐酸 + 氢氧化钠 → 中和反应")
	var r10: Dictionary = ReactionEngine.mix("hcl", "cuso4")
	_check(str(r10.state) == "mix:cuso4+hcl" and r10.effect == "" and str(r10.note).contains("未观察到明显现象"), "无现象组合记为混合液")
	var r11: Dictionary = ReactionEngine.mix(r10.state, "water")
	_check(str(r11.state) == "mix:cuso4+hcl+water", "混合液可继续加入药品")
	var r12: Dictionary = ReactionEngine.mix("hcl", "hcl")
	_check(not r12.changed and str(r12.note).contains("已在"), "重复加入同种药品不变化")
	_check(ReactionEngine.state_info("mix:cuso4+hcl").name.contains("硫酸铜溶液") and ReactionEngine.state_info("").name == "空容器", "状态名称解析正确")


func _test_solver() -> void:
	var tube := _make_node("test_tube", {"content": "caco3_hcl"})
	var lamp := _make_node("alcohol_lamp", {"lit": true})
	var therm := _make_node("thermometer", {})
	lamp.position = Vector2(-100, 40)
	therm.position = Vector2(100, 0)
	var empty := _make_node("beaker", {"content": ""})
	empty.position = Vector2(300, 0)
	var nodes := [tube, lamp, therm, empty]
	var exp: Dictionary = _mod.find_experiment("ca_co3_hcl")
	var s: ChemistrySolver = _mod.create_solver(exp, nodes) as ChemistrySolver
	_check(s != null, "化学模块创建 ChemistrySolver")
	if s == null:
		return
	s.setup(_mod, exp, nodes)
	var ov: Dictionary = s.overlay_for(tube)
	print("  tube overlay: ", ov)
	_check(str(ov.get("chem", {}).get("effect", "")) == "bubbles" and str(ov.readout).contains("冒气泡"), "容器叠加层显示气泡现象")
	_check(str(ov.get("warning", "")).contains("加热"), "靠近点燃酒精灯时提示加热中")
	var ol: Dictionary = s.overlay_for(lamp)
	_check(float(ol.get("flame", 0.0)) > 0.5 and str(ol.get("readout", "")) == "加热中", "酒精灯叠加层显示火焰与加热中")
	_check(str(s.overlay_for(therm).get("readout", "")) == "25.0 ℃", "温度计初始读数 25.0 ℃")
	_check(s.overlay_for(empty).is_empty(), "空容器无现象叠加层")
	_check(s.live_props(), "化学求解器声明实时读取属性")
	s.start()
	for i in 20:
		s.step(0.05)
	print("  readings n=", s.readings().size(), " time=", s.time)
	var temp_val := -1.0
	var gas_val := -1.0
	for r in s.readings():
		if str(r.get("item", "")) == "试管温度":
			temp_val = float(r.get("value", 0.0))
		if str(r.get("item", "")).contains("CO₂"):
			gas_val = float(r.get("value", 0.0))
	_check(absf(temp_val - 31.0) < 0.05, "加热 1 s 后温度 ≈ 31.0 ℃（实际 %.2f）" % temp_val)
	_check(absf(gas_val - 4.32) < 0.05, "加热 1 s 生成 CO₂ ≈ 4.32 mL（实际 %.2f）" % gas_val)
	_check(str(s.overlay_for(therm).get("readout", "")) == "31.0 ℃", "温度计读数随加热上升到 31.0 ℃")
	var ser: Dictionary = s.series()
	_check((ser.get("points", []) as Array).size() >= 2 and str(ser.get("unit", "")) == "℃", "温度–时间曲线有数据点")
	# 熄灯冷却
	lamp.set_prop("lit", false)
	for i in 10:
		s.step(0.05)
	print("  cooling temp overlay: ", s.overlay_for(therm))
	_check(str(s.overlay_for(therm).get("readout", "")) == "30.6 ℃", "熄灯 0.5 s 后温度下降到 30.6 ℃")
	_check(s.overlay_for(lamp).is_empty(), "熄灭后酒精灯无火焰叠加层")
	_check(str(s.start_message()).contains("采样"), "start_message 提示采样记录")


func _test_titration() -> void:
	var b_def: Dictionary = _mod.find_apparatus("burette")
	var m_def: Dictionary = _mod.find_apparatus("ph_meter")
	_check(not b_def.is_empty() and _mod.default_props(b_def).has("volume"), "新增滴定管（滴加体积 0–25 mL）")
	_check(not m_def.is_empty() and ResourceLoader.exists(str(b_def.get("icon", ""))) and ResourceLoader.exists(str(m_def.get("icon", ""))), "滴定管 / pH 计自绘插画存在")
	var exp: Dictionary = _mod.find_experiment("neutralization_titration")
	_check(not exp.is_empty() and (exp.get("steps", []) as Array).size() == 5 and (exp.get("layout", []) as Array).size() == 3,
		"中和滴定实验 5 步 / 3 件器材布局")
	if exp.is_empty():
		return
	var beaker := _make_node("beaker", {"content": "naoh"})
	beaker.position = Vector2(10, 70)
	var burette := _make_node("burette", {"volume": 0.0})
	burette.position = Vector2(-95, -75)
	var meter := _make_node("ph_meter", {})
	meter.position = Vector2(135, 70)
	var nodes := [beaker, burette, meter]
	var s: ChemistrySolver = _mod.create_solver(exp, nodes) as ChemistrySolver
	_check(s != null, "化学模块为滴定装置创建 ChemistrySolver")
	if s == null:
		return
	s.setup(_mod, exp, nodes)
	var ov0: Dictionary = s.overlay_for(burette)
	_check(str(ov0.get("readout", "")) == "已滴加 0.0 mL", "滴定管读数 已滴加 0.0 mL")
	var ov_b: Dictionary = s.overlay_for(beaker)
	_check(str(ov_b.get("readout", "")).contains("碱性") and (ov_b.get("chem", {}).get("color", Color.BLACK) as Color) == Color("#BAE6FD"),
		"NaOH 溶液未加指示剂时显示碱性")
	var m0: Dictionary = s.overlay_for(meter)
	_check(str(m0.get("readout", "")) == "pH 13.00 · 碱性", "pH 计 0 mL 时读数为 pH 13.00 · 碱性")
	# 加无色酚酞 → 红色
	var mixr: Dictionary = _mod.mix_content("naoh", "phenolphthalein")
	beaker.set_prop("content", str(mixr.get("state", "")))
	var ov_red: Dictionary = s.overlay_for(beaker)
	_check(str(beaker.get_prop("content", "")) == "naoh_phen" and str(ov_red.get("readout", "")).contains("酚酞变红")
		and (ov_red.get("chem", {}).get("color", Color.BLACK) as Color) == Color("#F472B6"), "加入无色酚酞后溶液变红")
	var ctx := {"nodes": nodes, "solver": s, "readings": s.readings(), "left_mode": "reagents"}
	var c0: Array = _mod.step_checks(exp, ctx)
	_check(bool(c0[0].done) and not bool(c0[1].done) and not bool(c0[2].done) and not bool(c0[3].done) and not bool(c0[4].done),
		"滴定初始：仅第 1 步（加酚酞）自动达成 1 / 5")
	s.start()
	for i in 6:
		s.step(0.05)
	var has_ph := false
	var has_vol := false
	for r in s.readings():
		if str(r.get("item", "")) == "溶液 pH" and absf(float(r.get("value", 0.0)) - 13.0) < 0.01:
			has_ph = true
		if str(r.get("item", "")) == "滴加 HCl 体积":
			has_vol = true
	_check(has_ph and has_vol, "运行后记录 溶液 pH 与 滴加 HCl 体积")
	# 19.5 mL → pH 11.10（仍在酚酞变色区以上，红色）
	burette.set_prop("volume", 19.5)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 11.10 · 碱性", "滴加 19.5 mL：pH 11.10 · 碱性")
	_check(str(s.overlay_for(beaker).get("readout", "")).contains("酚酞变红"), "pH 11.10 时酚酞仍为红色")
	var c1: Array = _mod.step_checks(exp, ctx)
	_check(not bool(c1[1].done) and not bool(c1[2].done), "19.5 mL 时褪色 / 恰好完全反应步骤尚未达成")
	# 20.0 mL → pH 7.00 恰好完全反应，酚酞褪为无色
	burette.set_prop("volume", 20.0)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 7.00 · 中性", "滴加 20.0 mL：pH 7.00 · 中性（恰好完全反应）")
	var ov_fade: Dictionary = s.overlay_for(beaker)
	_check(str(ov_fade.get("readout", "")).contains("酚酞褪色") and (ov_fade.get("chem", {}).get("color", Color.BLACK) as Color) == Color("#E0F2FE"),
		"pH ≤ 8.2 时酚酞由红色褪为无色")
	var c2: Array = _mod.step_checks(exp, ctx)
	_check(bool(c2[1].done) and bool(c2[2].done) and not bool(c2[3].done), "20.0 mL 时褪色与恰好完全反应两步达成，酸性突跃未达成")
	# 20.5 mL → pH 2.91（过量 0.05 mmol HCl）
	burette.set_prop("volume", 20.5)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 2.91 · 酸性", "滴加 20.5 mL：pH 突跃到 2.91 · 酸性")
	_check(str(s.overlay_for(beaker).get("readout", "")).contains("酸性"), "过量盐酸时酚酞无色、溶液显酸性")
	var c3: Array = _mod.step_checks(exp, ctx)
	_check(bool(c3[3].done) and not bool(c3[4].done), "pH 突跃后第 4 步达成，数据组数仍不足 5 组")
	# 21.0 mL → pH 2.61；不同体积 0 / 19.5 / 20.0 / 20.5 / 21.0 共 5 组
	burette.set_prop("volume", 21.0)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 2.61 · 酸性", "滴加 21.0 mL：pH 2.61 · 酸性")
	var ser: Dictionary = s.series()
	var pts: Array = ser.get("points", [])
	_check(str(ser.get("title", "")) == "溶液 pH–滴加体积图像" and str(ser.get("x_label", "")) == "V(HCl)"
		and str(ser.get("x_unit", "")) == "mL" and str(ser.get("y_label", "")) == "pH" and str(ser.get("unit", "")) == "",
		"series() 返回 pH–滴加体积图像与轴标签（无单位无量纲）")
	var seen_v := {}
	for p in pts:
		seen_v[snappedf((p as Vector2).x, 0.05)] = true
	_check(pts.size() >= 5 and seen_v.size() >= 5, "曲线包含 5 组不同滴加体积（实际 %d 点 / %d 组）" % [pts.size(), seen_v.size()])
	var p20 := false
	for p in pts:
		if absf((p as Vector2).x - 20.0) < 0.01 and absf((p as Vector2).y - 7.0) < 0.01:
			p20 = true
	_check(p20, "曲线在 V(HCl) = 20.0 mL 处取 pH = 7（突跃中点）")
	# 突跃幅度：19.5 → 20.5 pH 从 11.10 降到 2.91
	var has_basic_pt := false
	var has_acid_pt := false
	for p in pts:
		if (p as Vector2).y >= 10.0:
			has_basic_pt = true
		if (p as Vector2).y <= 4.0:
			has_acid_pt = true
	_check(has_basic_pt and has_acid_pt, "曲线上同时有 pH ≥ 10 与 pH ≤ 4 的数据点（S 形突跃）")
	var c4: Array = _mod.step_checks(exp, ctx)
	_check(_all_done(c4), "滴定实验 5 / 5 步全部自动达成")


func _all_done(arr: Array) -> bool:
	if arr.size() < 5:
		return false
	for a in arr:
		if not bool(a.get("done", false)):
			return false
	return true


func _test_page_integration() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var lab: Control = host.get_child(0)
	var canvas: LabCanvas = lab.get("canvas")
	_check(lab.get("module") is ChemistryModule, "实验台加载化学模块")
	_check(canvas != null and canvas.get_nodes().size() == 3, "碳酸钙实验初始 3 件器材")
	if canvas == null:
		return
	var tube: ApparatusNode = null
	var lamp: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			tube = n
		elif n.def_id == "alcohol_lamp":
			lamp = n
	_check(tube != null and lamp != null, "找到试管与酒精灯")
	if tube == null or lamp == null:
		return
	# 左侧模式切换：药品页签
	var mode_row: Control = lab.get("_left_mode_row")
	_check(mode_row != null and mode_row.visible, "化学板块显示 器材 / 药品 切换")
	var btns: Dictionary = lab.get("_reagent_mode_btns")
	_check(btns.has("apparatus") and btns.has("reagents"), "模式切换包含器材与药品两个按钮")
	(btns["reagents"] as Button).button_pressed = true
	(btns["reagents"] as Button).pressed.emit()
	await get_tree().process_frame
	var grid: GridContainer = lab.get("_apparatus_grid")
	_check(grid != null and grid.get_child_count() == 8 and grid.get_child(0) is ReagentCard, "药品页签显示 8 张药品卡片")
	# 未选中容器时点击药品只提示
	canvas.select_node(null)
	lab.call("_on_reagent_clicked", "hcl")
	_check(str(tube.get_prop("content", "")) == "", "未选中容器时不加入药品")
	# 选中试管后加药品
	canvas.select_node(tube)
	lab.call("_on_reagent_clicked", "caco3")
	_check(str(tube.get_prop("content", "")) == "caco3", "加入碳酸钙 → 容器状态 caco3")
	lab.call("_on_reagent_clicked", "hcl")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "caco3_hcl", "再加入稀盐酸 → 容器状态 caco3_hcl")
	print("  tube overlay after add: ", tube.solver_overlay)
	_check(str(tube.solver_overlay.get("chem", {}).get("effect", "")) == "bubbles", "未运行也能预览气泡现象")
	_check(lab.get("solver") is ChemistrySolver, "未运行时预创建 ChemistrySolver 用于预览")
	# 撤销 / 重做
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "caco3", "撤销后回到 caco3")
	_check(str(tube.solver_overlay.get("chem", {}).get("effect", "")) == "solid", "撤销后预览固体状态")
	lab.call("_do_redo")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "caco3_hcl", "重做后回到 caco3_hcl")
	# 属性面板显示容器内容
	lab.set("_right_tab", "props")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	# 点燃酒精灯 → 火焰；运行 → 采样
	canvas.select_node(lamp)
	lab.call("_apply_prop", lamp, "lit", true)
	await get_tree().process_frame
	_check(float(lamp.solver_overlay.get("flame", 0.0)) > 0.5, "点燃酒精灯后显示火焰")
	lab.call("_toggle_run")
	_check(bool(lab.get("_running")), "点击运行进入运行状态")
	var solver: ChemistrySolver = lab.get("solver") as ChemistrySolver
	_check(solver != null, "实验台使用 ChemistrySolver")
	if solver != null:
		for i in 20:
			lab.call("_process", 0.05)
		var has_gas := false
		for r in solver.readings():
			if str(r.get("item", "")).contains("CO₂") and float(r.get("value", 0.0)) > 4.0:
				has_gas = true
		_check(has_gas, "实验台运行产生 CO₂ 体积记录")
		_check(str(tube.solver_overlay.get("warning", "")).contains("加热"), "运行中加热提示显示在容器上")
	lab.set("_right_tab", "records")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	_check(lab.get("_panel_body") != null and (lab.get("_panel_body") as Control).get_child_count() > 0, "记录页渲染成功")
	lab.call("_toggle_run")
	_check(not bool(lab.get("_running")), "再次点击暂停")
	# 清空容器（容器属性行按钮对应逻辑）
	lab.call("_apply_prop", tube, "content", "")
	_check(str(tube.get_prop("content", "")) == "" and tube.solver_overlay.is_empty(), "清空容器后叠加层消失")
	lab.call("_apply_prop", tube, "content", "fe_cuso4")
	_check(str(tube.get_prop("content", "")) == "fe_cuso4", "直接设置混合状态 fe_cuso4")
	# 保存 → 清空 → 打开恢复内容
	lab.call("_save_experiment")
	var save_path := "user://experiments/碳酸钙与稀盐酸的反应.zplab"
	var saved_txt := ""
	if FileAccess.file_exists(save_path):
		var f := FileAccess.open(save_path, FileAccess.READ)
		saved_txt = f.get_as_text()
		f.close()
	_check(saved_txt.contains("\"content\"") and saved_txt.contains("fe_cuso4"), "存档 JSON 含容器 content 状态")
	canvas.clear()
	_check(canvas.get_nodes().is_empty(), "清空画布")
	lab.call("_load_save", save_path)
	await get_tree().process_frame
	await get_tree().process_frame
	var restored: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			restored = n
	_check(canvas.get_nodes().size() == 3 and restored != null and str(restored.get_prop("content", "")) == "fe_cuso4", "打开存档恢复容器内容与 3 件器材")
	lab.call("_reset_to_initial")
	await get_tree().process_frame
	var reset_tube: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			reset_tube = n
	_check(reset_tube != null and str(reset_tube.get_prop("content", "")) == "", "重置后容器恢复为空")
	# 切换到铁与硫酸铜实验
	Router.navigate("lab", {"module": "chemistry", "experiment": "iron_cuso4"})
	await get_tree().process_frame
	await get_tree().process_frame
	var lab2: Control = host.get_child(0)
	var canvas2: LabCanvas = lab2.get("canvas")
	_check(canvas2 != null and canvas2.get_nodes().size() == 2, "铁与硫酸铜实验初始 2 件器材")
	if canvas2 != null:
		var beaker: ApparatusNode = null
		for n in canvas2.get_nodes():
			if n.def_id == "beaker":
				beaker = n
		if beaker != null:
			canvas2.select_node(beaker)
			lab2.set("_left_mode", "reagents")
			lab2.call("_refresh_apparatus_grid")
			lab2.call("_on_reagent_clicked", "fe")
			lab2.call("_on_reagent_clicked", "cuso4")
			await get_tree().process_frame
			_check(str(beaker.get_prop("content", "")) == "fe_cuso4" and str(beaker.solver_overlay.get("chem", {}).get("effect", "")) == "copper", "烧杯中加入铁钉与硫酸铜 → 析出铜现象")


func _test_titration_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "neutralization_titration"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 3, "滴定实验台载入 3 件器材（烧杯 / 滴定管 / pH 计）")
	if canvas == null:
		return
	var beaker: ApparatusNode = null
	var burette: ApparatusNode = null
	var meter: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "beaker":
			beaker = n
		elif n.def_id == "burette":
			burette = n
		elif n.def_id == "ph_meter":
			meter = n
	_check(beaker != null and burette != null and meter != null, "找到烧杯 / 滴定管 / pH 计")
	if beaker == null or burette == null or meter == null:
		return
	_check(str(beaker.solver_overlay.get("readout", "")).contains("碱性") and str(meter.solver_overlay.get("readout", "")) == "pH 13.00 · 碱性",
		"预览：烧杯显碱性、pH 计读数 pH 13.00 · 碱性")
	_check(str(burette.solver_overlay.get("readout", "")) == "已滴加 0.0 mL", "预览：滴定管读数 已滴加 0.0 mL")
	canvas.select_node(beaker)
	page.set("_left_mode", "reagents")
	page.call("_on_reagent_clicked", "phenolphthalein")
	await get_tree().process_frame
	_check(str(beaker.get_prop("content", "")) == "naoh_phen" and str(beaker.solver_overlay.get("readout", "")).contains("酚酞变红"),
		"加酚酞后预览立即变红（未运行）")
	page.call("_toggle_demo")
	var waited := 0.0
	while bool(page.get("_demo_active")) and waited < 30.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(page.get("_demo_active")), "滴定一键演示自动播放完毕（%.1f s）" % waited)
	page.call("_eval_steps")
	var auto: Array = page.get("_auto_steps")
	_check(auto.size() == 5 and _all_done(auto), "演示完成后 5 / 5 步自动判定达成")
	_check(not bool(page.get("_running")), "演示结束时已自动暂停模拟")
	# 演示开始前会重置到初始布局并重建节点，重新取得当前节点引用
	beaker = null
	burette = null
	meter = null
	for n in canvas.get_nodes():
		if n.def_id == "beaker":
			beaker = n
		elif n.def_id == "burette":
			burette = n
		elif n.def_id == "ph_meter":
			meter = n
	if beaker == null or burette == null or meter == null:
		_check(false, "演示后重新取得烧杯 / 滴定管 / pH 计节点")
		return
	var solver: ChemistrySolver = page.get("solver") as ChemistrySolver
	_check(solver != null, "化学实验台使用 ChemistrySolver")
	if solver != null:
		var ser: Dictionary = solver.series()
		var pts: Array = ser.get("points", [])
		var seen_v := {}
		for p in pts:
			seen_v[snappedf((p as Vector2).x, 0.05)] = true
		_check(str(ser.get("title", "")).contains("pH") and seen_v.size() >= 5,
			"演示生成 pH–滴加体积曲线（%d 个数据点 / %d 组体积）" % [pts.size(), seen_v.size()])
	_check(str(meter.solver_overlay.get("readout", "")) == "pH 2.61 · 酸性", "演示结束 pH 计显示 pH 2.61 · 酸性（实际 %s）" % str(meter.solver_overlay.get("readout", "")))
	_check(str(beaker.solver_overlay.get("readout", "")).contains("酚酞褪色") and str(beaker.solver_overlay.get("readout", "")).contains("酸性"),
		"演示结束烧杯为酚酞褪色 · 酸性")
	_check(str(burette.solver_overlay.get("readout", "")) == "已滴加 21.0 mL", "演示结束滴定管读数 已滴加 21.0 mL")


func _finish() -> void:
	print("CHEM_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
