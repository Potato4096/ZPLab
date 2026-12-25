extends Node
## 热学板块自检（v0.7.0 / v0.13.0）：模块数据、加热 / 沸腾 / 熔化 / 比热容 / 冰熔化与水浴热传递求解器、
## 多曲线记录与报告、步骤自动判定与实验台一键演示。

var _fails: Array[String] = []
var _mod: ThermalModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("THERM ok   ", what)
	else:
		_fails.append(what)
		print("THERM FAIL ", what)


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
	get_tree().create_timer(75.0).timeout.connect(func() -> void:
		print("THERM_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = ThermalModule.new()
	_test_module()
	_test_boil()
	_test_compare()
	_test_melt()
	_test_ice()
	_test_bath()
	_test_alignment()
	await _test_page()
	_finish()


func _test_module() -> void:
	_check(_mod.id == "thermal" and _mod.is_available() and _mod.accent.to_html(false) == "ea580c",
		"模块 id=thermal、可用、主题色 #EA580C")
	_check(_mod.apparatus.size() == 8 and _mod.experiments.size() == 6, "器材 8 件、实验 6 个")
	_check(_mod.supports_preview() and _mod.categories.size() == 3, "支持预览、分类 3 个")
	_check(ResourceLoader.exists(_mod.icon) and ResourceLoader.exists("res://assets/apparatus/heater.svg"),
		"heat 图标与电加热器插画可加载")
	var ice_def := _mod.find_apparatus("ice_tube")
	_check(str(ice_def.get("vessel", "")) == "test_tube" and not (ice_def.get("props", []) as Array).is_empty(),
		"试管（冰）为 test_tube 容器、带质量参数")
	var all_demo := true
	for exp in _mod.experiments:
		if _mod.demo_plan(exp).is_empty():
			all_demo = false
	_check(all_demo, "6 个实验均提供一键演示脚本")
	_check(_mod.chapter_order().has("热学 · 物态变化"), "教材章序含「热学 · 物态变化」")
	var n := ApparatusNode.new()
	n.setup(_mod.find_apparatus("water_beaker"))
	var created: RefCounted = _mod.create_solver({}, [n])
	_check(created is ThermalSolver, "含烧杯（水）时 create_solver 返回 ThermalSolver")
	var lamp_only: RefCounted = _mod.create_solver({}, [ApparatusNode.new()])
	_check(lamp_only == null, "无容器时不创建求解器")


func _test_boil() -> void:
	var exp := _mod.find_experiment("boil_water")
	var nodes := _rig(exp)
	var water := _find(nodes, "water_beaker")
	var lamp := _find(nodes, "alcohol_lamp")
	var thermo := _find(nodes, "thermometer")
	var s := ThermalSolver.new()
	s.setup(_mod, exp, nodes)
	var ov0: Dictionary = s.overlay_for(water)
	_check(str(ov0.get("readout", "")) == "25.0 ℃" and str((ov0.get("chem", {}) as Dictionary).get("effect", "")) == "",
		"未运行预览：水 25.0 ℃、液态可见（无气泡）")
	_check(str(s.overlay_for(thermo).get("readout", "")) == "25.0 ℃", "温度计显示最近容器示数 25.0 ℃")
	_check((s.overlay_for(lamp) as Dictionary).is_empty(), "未点燃的酒精灯无火焰叠加")
	var c0 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(bool(c0[0].done) and not bool(c0[1].done) and not bool(c0[2].done), "初始：仅器材就位自动达成 1 / 4")

	lamp.set_prop("lit", true)
	var lov: Dictionary = s.overlay_for(lamp)
	_check(str((lov.get("chem", {}) as Dictionary).get("effect", "")) == "lamp" and str(lov.get("readout", "")) == "加热中",
		"点燃并靠近烧杯：火焰叠加 + 加热中")
	_check(not (s.overlay_for(lamp) as Dictionary).is_empty() and s.live_props(), "酒精灯火焰可见，热学求解器实时读取属性")

	s.start()
	_run_for(s, 4.0)
	var t4 := _last_reading(s, "水温度")
	# P=1800 W, m=50 g, c=4200 → dT/dt = 8.571 ℃/s；4 s 后约 59.3 ℃（首次采样在 0.25 s）
	_check(absf(t4 - (25.0 + 8.571 * 4.0)) < 1.2, "加热 4 s 采样水温约 %.1f ℃（理论 %.1f ℃）" % [t4, 25.0 + 8.571 * 4.0])
	_run_for(s, 6.2)
	_check(s.has_boiled() and s.boil_hold_samples() >= 4, "加热至沸腾后持续采样到温度不变（%d 次沸腾采样）" % s.boil_hold_samples())
	var wov: Dictionary = s.overlay_for(water)
	_check(str((wov.get("chem", {}) as Dictionary).get("effect", "")) == "bubbles" and str(wov.get("warning", "")).contains("沸腾"),
		"沸腾时烧杯叠加气泡效果与「沸腾中」提示")
	var t10 := _last_reading(s, "水温度")
	_check(absf(t10 - 100.0) < 0.05, "沸腾后温度保持 100.0 ℃（实际 %.2f ℃）" % t10)
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 3 and bool(c1[1].done) and bool(c1[2].done) and not bool(c1[3].done),
		"步骤页 3 / 4 自动达成，第 4 步思考题保持手动")
	var ser: Dictionary = s.series()
	_check(str(ser.get("title", "")) == "水温度–时间图像" and (ser.get("points", []) as Array).size() >= 30 and str(ser.get("unit", "")) == "℃",
		"温度–时间曲线累积 %d 个数据点" % (ser.get("points", []) as Array).size())

	# 量程警示
	thermo.set_prop("range", 80.0)
	var tow: Dictionary = s.overlay_for(thermo)
	_check(str(tow.get("readout", "")) == "100.0 ℃" and str(tow.get("warning", "")).contains("超过量程"),
		"量程 80 ℃ 时温度计提示超量程")

	# 熄灭后回落
	lamp.set_prop("lit", false)
	_run_for(s, 1.6)
	var tcool := _last_reading(s, "水温度")
	_check(tcool <= 100.0 - 0.9 and tcool >= 100.0 - 1.6 and s.saw_cooling() and not s.has_boiled() == false,
		"熄灭酒精灯 1.6 s 后水温回落至 %.1f ℃，并记录到降温过程" % tcool)
	var wov2: Dictionary = s.overlay_for(water)
	_check(str((wov2.get("chem", {}) as Dictionary).get("effect", "")) == "", "停止加热后气泡消失")


func _test_compare() -> void:
	var exp := _mod.find_experiment("compare_heat")
	var nodes := _rig(exp)
	var water := _find(nodes, "water_beaker")
	var oil := _find(nodes, "oil_beaker")
	var heat_w := _find(nodes, "heater", 0)
	var s := ThermalSolver.new()
	s.setup(_mod, exp, nodes)
	var hov: Dictionary = s.overlay_for(heat_w)
	_check(str(hov.get("readout", "")).contains("加热中") and float(hov.get("glow", 0.0)) > 0.5,
		"电加热器靠近烧杯：显示「加热中 · 500 W」并自发光")
	s.start()
	_run_for(s, 5.6)
	var tw := _last_reading(s, "水温度")
	var to := _last_reading(s, "煤油温度")
	# 水：500/(4200×0.1)=1.190 ℃/s → 31.67 ℃；煤油：500/(2100×0.1)=2.381 ℃/s → 38.33 ℃
	_check(absf(tw - (25.0 + 1.190 * 5.6)) < 1.2, "水 5.6 s 后约 %.1f ℃（理论 31.7 ℃）" % tw)
	_check(absf(to - (25.0 + 2.381 * 5.6)) < 1.8, "煤油 5.6 s 后约 %.1f ℃（理论 38.3 ℃）" % to)
	_check(to - tw >= 5.0 and s.saw_temp_gap(), "煤油升温明显快于水（温差 %.1f ℃）" % (to - tw))
	var ser: Dictionary = s.series()
	var more: Array = ser.get("more", [])
	_check(str(ser.get("title", "")) == "水与煤油温度–时间图像" and more.size() == 1 and (ser.get("legend", []) as Array).size() == 2,
		"series() 返回两条温度曲线与图例")
	if more.size() == 1:
		var mp: Array = (more[0] as Dictionary).get("points", [])
		_check(mp.size() >= 12 and (ser.get("points", []) as Array).size() >= 12, "两条曲线各含 %d / %d 个点" % [(ser.get("points", []) as Array).size(), mp.size()])
	var c := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c) == 4, "比较吸热能力 4 / 4 步自动达成")
	var svg := ZPReport.chart_svg(ser)
	_check(svg.count("<polyline") == 2 and svg.to_lower().contains("#2563eb") and svg.to_lower().contains("#ea580c") and svg.contains("煤油"),
		"报告折线图绘制两条对比曲线与图例")
	var md: String = ZPReport.build_markdown({"title": "比较不同物质的吸热能力", "series": ser, "readings": s.readings()})
	_check(md.contains("对比曲线") and md.contains("水与煤油温度–时间图像"), "Markdown 报告注明对比曲线")
	# 调节功率 / 质量实时生效（live_props）
	water.set_prop("mass", 200.0)
	var t_before := _last_reading(s, "水温度")
	_run_for(s, 1.0)
	var t_after := _last_reading(s, "水温度")
	_check(t_after - t_before > 0.2 and t_after - t_before < 0.9, "质量改为 200 g 后水温升高变慢（1 s 升 %.2f ℃，理论 0.60 ℃）" % (t_after - t_before))
	water.set_prop("mass", 100.0)


func _test_melt() -> void:
	var exp := _mod.find_experiment("melt_hypo")
	var nodes := _rig(exp)
	var tube := _find(nodes, "hypo_tube")
	var lamp := _find(nodes, "alcohol_lamp")
	var s := ThermalSolver.new()
	s.setup(_mod, exp, nodes)
	var ov0: Dictionary = s.overlay_for(tube)
	_check(str((ov0.get("chem", {}) as Dictionary).get("effect", "")) == "solid" and str(ov0.get("readout", "")) == "25.0 ℃",
		"海波初始为白色固态、25.0 ℃")
	lamp.set_prop("lit", true)
	s.start()
	_run_for(s, 4.0)
	var t4 := _last_reading(s, "海波温度")
	var ov4: Dictionary = s.overlay_for(tube)
	_check(absf(t4 - 48.0) < 0.05 and s.has_melt_started() and not s.has_melt_done(), "加热 4 s：海波达到熔点 48.0 ℃ 并处于熔化中")
	_check(str((ov4.get("chem", {}) as Dictionary).get("effect", "")) == "solid" and str(ov4.get("readout", "")).contains("熔化"),
		"熔化中仍显示固态并标注熔化进度（%s）" % str(ov4.get("readout", "")))
	var c_mid := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c_mid) == 2 and bool(c_mid[1].done) and not bool(c_mid[2].done), "熔化中步骤 2 自动达成，步骤 3 待全部熔化后升温")
	_run_for(s, 6.0)
	var t10 := _last_reading(s, "海波温度")
	# 2.17 s 到 48 ℃；再 5.56 s 熔化完；剩余约 2.27 s 液态升温 8.57 ℃/s → 约 67.5 ℃
	_check(s.has_melt_done() and s.has_liquid_rose() and absf(t10 - (48.0 + 8.571 * (10.0 - 7.73))) < 2.0,
		"10 s 时全部熔化并升温至 %.1f ℃（理论约 67.5 ℃）" % t10)
	var ov10: Dictionary = s.overlay_for(tube)
	_check(str((ov10.get("chem", {}) as Dictionary).get("effect", "")) == "", "全部熔化后显示液态")
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 4, "海波熔化 4 / 4 步自动达成")

	# 未点燃酒精灯直接运行：温度不变
	var nodes2 := _rig(exp)
	var s2 := ThermalSolver.new()
	s2.setup(_mod, exp, nodes2)
	s2.start()
	_run_for(s2, 1.0)
	_check(absf(_last_reading(s2, "海波温度") - 25.0) < 0.05 and not s2.has_melt_started(), "未加热时海波温度保持 25.0 ℃")


func _test_ice() -> void:
	# 水浴法冰熔化：烧杯水 200 g（25 ℃）+ 试管冰 100 g（-10 ℃），无外加热源，靠热传递
	var exp := _mod.find_experiment("melt_ice")
	var nodes := _rig(exp)
	var water := _find(nodes, "water_beaker")
	var ice := _find(nodes, "ice_tube")
	var tw_t := _find(nodes, "thermometer", 0)
	var ti_t := _find(nodes, "thermometer", 1)
	var s := ThermalSolver.new()
	s.setup(_mod, exp, nodes)
	var iov0: Dictionary = s.overlay_for(ice)
	_check(str(iov0.get("readout", "")) == "-10.0 ℃" and str((iov0.get("chem", {}) as Dictionary).get("effect", "")) == "solid",
		"试管（冰）初始 -10.0 ℃、固态白色冰堆")
	_check(str(s.overlay_for(water).get("readout", "")) == "25.0 ℃", "水浴烧杯初始 25.0 ℃")
	_check(str(s.overlay_for(tw_t).get("readout", "")) == "25.0 ℃" and str(s.overlay_for(ti_t).get("readout", "")) == "-10.0 ℃",
		"两支温度计分别显示最近容器：水温 25.0 ℃ / 冰温 -10.0 ℃")
	var c0 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c0) == 1 and bool(c0[0].done) and not bool(c0[1].done), "初始仅「器材就位」达成 1 / 4")

	s.start()
	_run_for(s, 1.0)
	var t_w1 := _last_reading(s, "水温度")
	var t_i1 := _last_reading(s, "冰温度")
	_check(t_i1 > -8.0 and t_i1 < 0.0 and t_w1 < 25.0 and t_w1 > 20.0,
		"水浴 1 s：冰升到 %.1f ℃、水降到 %.1f ℃（热量由水传给冰）" % [t_i1, t_w1])
	_check(s.saw_heat(), "热传递使冰吸热（saw_heat）")

	# 推进到开始熔化
	var total := 1.0
	while not s.has_melt_started() and total < 12.0:
		_run_for(s, 0.25)
		total += 0.25
	_check(s.has_melt_started(), "约 %.2f s 后冰升到 0 ℃ 开始熔化" % total)
	_run_for(s, 2.5)
	total += 2.5
	var t_im := _last_reading(s, "冰温度")
	var iov_m: Dictionary = s.overlay_for(ice)
	_check(absf(t_im) < 0.05 and str(iov_m.get("readout", "")).contains("熔化") and str((iov_m.get("chem", {}) as Dictionary).get("effect", "")) == "solid",
		"熔化中：冰温保持 0.0 ℃（实际 %.2f ℃），读数「%s」" % [t_im, str(iov_m.get("readout", ""))])
	_check(s.melt_hold_samples() >= 3, "熔化平台已采样 %d 次（0 ℃ 温度不变）" % s.melt_hold_samples())
	var c_mid := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c_mid) == 3 and bool(c_mid[1].done) and bool(c_mid[2].done) and not bool(c_mid[3].done),
		"熔化中：步骤 1~3 达成、第 4 步待全部熔化后升温")
	# 推进到全部熔化并升温
	while (not s.has_melt_done() or not s.has_liquid_rose()) and total < 25.0:
		_run_for(s, 0.25)
		total += 0.25
	_check(s.has_melt_done() and s.has_liquid_rose(), "约 %.2f s 后冰全部熔化成水，温度继续升高" % total)
	var iov_d: Dictionary = s.overlay_for(ice)
	_check(str((iov_d.get("chem", {}) as Dictionary).get("effect", "")) == "", "全部熔化后试管内显示液态水")
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 4, "冰熔化 4 / 4 步自动达成")
	var ser: Dictionary = s.series()
	var more: Array = ser.get("more", [])
	_check(str(ser.get("title", "")) == "水与冰温度–时间图像" and more.size() == 1 and (ser.get("legend", []) as Array).size() == 2,
		"series() 返回「水与冰温度–时间图像」两条曲线与图例")
	if more.size() == 1:
		_check(str((ser.get("legend", []) as Array)[1].get("label", "")) == "冰" and ((more[0] as Dictionary).get("points", []) as Array).size() >= 12,
			"第二条曲线为冰（%d 个点）" % ((more[0] as Dictionary).get("points", []) as Array).size())
	var md: String = ZPReport.build_markdown({"title": "探究冰熔化时温度的变化规律", "series": ser, "readings": s.readings()})
	_check(md.contains("水与冰温度–时间图像") and md.contains("对比曲线"), "Markdown 报告包含水与冰对比曲线")

	# 远离烧杯后不再热传递：单独放置的冰保持 -10 ℃
	var nodes2 := _rig(exp)
	var ice2 := _find(nodes2, "ice_tube")
	ice2.position = Vector2(600, 0)
	var s2 := ThermalSolver.new()
	s2.setup(_mod, exp, nodes2)
	s2.start()
	_run_for(s2, 1.5)
	_check(absf(_last_reading(s2, "冰温度") + 10.0) < 0.05 and not s2.has_melt_started(), "远离烧杯的冰不吸热，保持 -10 ℃")


func _test_bath() -> void:
	# 酒精灯加热水浴：只直接加热最近的烧杯，冰靠热传递吸热
	var exp := _mod.find_experiment("bath_water")
	var nodes := _rig(exp)
	var water := _find(nodes, "water_beaker")
	var ice := _find(nodes, "ice_tube")
	var lamp := _find(nodes, "alcohol_lamp")
	var s := ThermalSolver.new()
	s.setup(_mod, exp, nodes)
	var c0 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c0) == 1 and bool(c0[0].done), "水浴加热：初始仅器材就位达成 1 / 4")
	lamp.set_prop("lit", true)
	_check(str(s.overlay_for(lamp).get("readout", "")) == "加热中", "点燃酒精灯：显示「加热中」")
	_check(s._is_direct_target(water, lamp.position, ThermalSolver.LAMP_RANGE)
		and not s._is_direct_target(ice, lamp.position, ThermalSolver.LAMP_RANGE),
		"酒精灯只直接加热最近的烧杯，不直接加热试管中的冰")
	var c1 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c1) == 2 and bool(c1[1].done), "点燃并靠近烧杯后步骤 2 达成")
	s.start()
	_run_for(s, 1.0)
	var t_i1 := _last_reading(s, "冰温度")
	var t_w1 := _last_reading(s, "水温度")
	_check(t_i1 > -6.0 and t_i1 < 2.0 and t_w1 > 24.5, "加热 1 s：冰升至 %.1f ℃（靠水浴热传递），水温 %.1f ℃" % [t_i1, t_w1])
	var total := 1.0
	while not s.has_melt_started() and total < 12.0:
		_run_for(s, 0.25)
		total += 0.25
	_check(s.has_melt_started(), "约 %.2f s 后冰开始熔化" % total)
	_run_for(s, 2.0)
	total += 2.0
	_check(s.melt_hold_samples() >= 3 and absf(_last_reading(s, "冰温度")) < 0.05
		and _last_reading(s, "水温度") > 26.0,
		"熔化中：冰温保持 0.0 ℃，水浴温度缓慢升到 %.1f ℃（热量主要被冰吸收）" % _last_reading(s, "水温度"))
	var c_mid := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c_mid) == 3, "熔化中步骤 3 达成")
	while (not s.has_melt_done() or not s.has_liquid_rose()) and total < 30.0:
		_run_for(s, 0.25)
		total += 0.25
	_check(s.has_melt_done() and s.has_liquid_rose(), "约 %.2f s 后冰全部熔化成水并继续升温" % total)
	var c2 := _mod.step_checks(exp, _ctx(s, nodes))
	_check(_done(c2) == 4, "水浴加热 4 / 4 步自动达成")

	# 熄灭酒精灯后水浴温度回落
	lamp.set_prop("lit", false)
	var t_before := _last_reading(s, "水温度")
	_run_for(s, 2.0)
	var t_after := _last_reading(s, "水温度")
	_check(t_after < t_before - 0.5, "熄灭酒精灯 2 s 后水浴降温（%.1f → %.1f ℃）" % [t_before, t_after])


func _test_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")

	# 沸腾实验台：加载即预览液态水，步骤页 1 / 4
	Router.navigate("lab", {"module": "thermal", "experiment": "boil_water"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var page: Node = host.get_child(0)
	_check(page != null and str(page.get("module").id) == "thermal", "加载热学实验台（boil_water）")
	if page == null:
		return
	var canvas: LabCanvas = page.get("canvas")
	var water: ApparatusNode = null
	var lamp: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "water_beaker":
			water = n
		elif n.def_id == "alcohol_lamp":
			lamp = n
	_check(water != null and lamp != null and canvas.get_nodes().size() == 4, "实验台载入 4 件器材（铁架台 / 烧杯 / 温度计 / 酒精灯）")
	if water != null:
		var pv: Dictionary = water.get("solver_overlay")
		_check(str(pv.get("readout", "")) == "25.0 ℃" and not (pv.get("chem", {}) as Dictionary).is_empty(),
			"实验台加载即显示未运行预览：烧杯内水的液面与温度读数")
	page.set("_right_tab", "steps")
	page.call("_refresh_panel")
	await get_tree().process_frame
	var auto0: Array = page.get("_auto_steps")
	_check(auto0.size() == 4 and bool(auto0[0].done) and not bool(auto0[1].done), "步骤页初始 1 / 4（器材就位）")

	# 比较吸热能力：一键演示全流程 + 自动判定 4 / 4 + 报告导出
	Router.navigate("lab", {"module": "thermal", "experiment": "compare_heat"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var cpage: Node = host.get_child(0)
	_check(cpage != null and str(cpage.get("experiment").get("id", "")) == "compare_heat", "切换比较吸热能力实验台")
	if cpage == null:
		return
	cpage.call("_toggle_demo")
	_check(bool(cpage.get("_demo_active")), "点击一键演示进入演示状态")
	var waited := 0.0
	while bool(cpage.get("_demo_active")) and waited < 26.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(cpage.get("_demo_active")), "演示脚本自动播放完毕（%.1f s）" % waited)
	_check(not bool(cpage.get("_running")), "演示结束时已自动暂停")
	var solver: LabSolver = cpage.get("solver")
	_check(solver is ThermalSolver and solver.readings().size() >= 40, "演示过程采样记录 %d 条" % (solver.readings().size() if solver != null else 0))
	cpage.call("_eval_steps")
	var auto1: Array = cpage.get("_auto_steps")
	_check(_done(auto1) == 4, "演示完成后 4 / 4 步自动判定达成")
	# 记录页：多曲线图表 + 报告
	cpage.set("_right_tab", "records")
	cpage.call("_refresh_panel")
	await get_tree().process_frame
	var charts := 0
	for ch in cpage.get("_panel_body").get_children():
		if ch is Control and ch.get("more") != null:
			charts += 1
	_check(charts >= 1, "记录页渲染多曲线折线图控件")
	cpage.call("_export_report")
	var rp := str(cpage.get("last_report_path"))
	var mp := str(cpage.get("last_report_md_path"))
	var html_ok := false
	if rp != "" and FileAccess.file_exists(rp):
		var f := FileAccess.open(rp, FileAccess.READ)
		var html := f.get_as_text()
		f.close()
		html_ok = html.contains("比较不同物质的吸热能力") and html.count("<polyline") >= 2 and html.contains("煤油") and html.contains("自动判定")
	_check(html_ok, "HTML 报告含实验标题、两条温度曲线与自动判定")
	if rp != "" and FileAccess.file_exists(rp):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(rp))
	if mp != "" and FileAccess.file_exists(mp):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(mp))
	# 热学器材库 8 张卡片
	var left_count := 0
	for c in cpage.get("_apparatus_grid").get_children():
		if c is Control:
			left_count += 1
	_check(left_count == 8, "热学器材库显示 8 张器材卡片")

	# 冰熔化实验台：加载即预览固态冰与 -10 ℃，步骤页 1 / 4
	Router.navigate("lab", {"module": "thermal", "experiment": "melt_ice"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var ipage: Node = host.get_child(0)
	_check(ipage != null and str(ipage.get("experiment").get("id", "")) == "melt_ice", "切换冰熔化实验台（melt_ice）")
	if ipage == null:
		return
	var icanvas: LabCanvas = ipage.get("canvas")
	var ice_node: ApparatusNode = null
	for n in icanvas.get_nodes():
		if n.def_id == "ice_tube":
			ice_node = n
	_check(ice_node != null and icanvas.get_nodes().size() == 4, "实验台载入 4 件器材（烧杯 / 试管冰 / 两支温度计）")
	if ice_node != null:
		var ipv: Dictionary = ice_node.get("solver_overlay")
		# v0.20.0 实时运算：进入实验台冰已在水浴中实时吸热升温（略高于初始 -10 ℃，尚未熔化成水）
		_check(str(ipv.get("readout", "")).ends_with("℃") and float(str(ipv.get("readout", "-99")).replace(" ℃", "")) > -10.0 \
			and str((ipv.get("chem", {}) as Dictionary).get("effect", "")) == "solid",
			"加载即实时运算：试管（冰）固态并由 -10 ℃ 实时升温（当前 %s）" % str(ipv.get("readout", "")))
	ipage.set("_right_tab", "steps")
	ipage.call("_refresh_panel")
	await get_tree().process_frame
	var iauto: Array = ipage.get("_auto_steps")
	_check(iauto.size() == 4 and bool(iauto[0].done) and not bool(iauto[1].done), "冰熔化步骤页初始 1 / 4")
	# 水浴加热实验台：载入 6 件器材
	Router.navigate("lab", {"module": "thermal", "experiment": "bath_water"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var bpage: Node = host.get_child(0)
	var bcanvas: LabCanvas = bpage.get("canvas") if bpage != null else null
	_check(bcanvas != null and bcanvas.get_nodes().size() == 6 and str(bpage.get("experiment").get("id", "")) == "bath_water",
		"水浴加热实验台载入 6 件器材（铁架台 / 烧杯 / 试管冰 / 两支温度计 / 酒精灯）")


func _test_alignment() -> void:
	var exp := _mod.find_experiment("intro_thermal")
	var nodes := _rig(exp)
	var beaker := _find(nodes, "water_beaker")
	var lamp := _find(nodes, "alcohol_lamp")
	var s := ThermalSolver.new()
	s.setup(_mod, exp, nodes)
	_check(SandboxRules.is_heatable(beaker) and not SandboxRules.is_heatable(lamp),
		"热学烧杯（无 content、带 vessel）可判定为可加热容器，酒精灯本身不可加热")
	lamp.set_prop("lit", true)
	_check(absf(s._power_for(beaker) - ThermalSolver.LAMP_POWER) < 0.01
		and str(s.overlay_for(lamp).get("readout", "")) == "加热中",
		"酒精灯放在烧杯旁：未对准外焰，功率 1800 W、叠加层「加热中」")
	var drop_pos := Vector2(lamp.position.x + 30.0, lamp.position.y - 110.0)
	_check(SandboxRules.nearest_lit_lamp(nodes, beaker, drop_pos) == lamp,
		"烧杯拖到点燃酒精灯附近可识别吸附目标（热学）")
	beaker.position = SandboxRules.snap_heat_pos(lamp, beaker)
	var align := SandboxRules.heat_alignment(lamp, beaker)
	_check(bool(align.get("aligned", false)) and float(align.get("strength", 0.0)) >= 0.99,
		"烧杯吸附到外焰上方后 aligned、对准强度 1.0")
	_check(absf(s._power_for(beaker) - ThermalSolver.LAMP_POWER * ThermalSolver.LAMP_ALIGN_BONUS) < 0.01,
		"外焰对准功率 = 1800 × 1.2 = 2160 W")
	_check(str(s.overlay_for(lamp).get("readout", "")) == "外焰加热中",
		"外焰对准时酒精灯叠加层显示「外焰加热中」")
	s.start()
	_run_for(s, 2.0)
	var t_aligned := _last_reading(s, "水温度")
	var nodes2 := _rig(_mod.find_experiment("intro_thermal"))
	var beaker2 := _find(nodes2, "water_beaker")
	var lamp2 := _find(nodes2, "alcohol_lamp")
	var s2 := ThermalSolver.new()
	s2.setup(_mod, _mod.find_experiment("intro_thermal"), nodes2)
	lamp2.set_prop("lit", true)
	s2.start()
	_run_for(s2, 2.0)
	var t_side := _last_reading(s2, "水温度")
	_check(t_aligned > t_side + 0.8,
		"同样加热 2 s：外焰对准升温（%.1f ℃）明显高于旁置（%.1f ℃）" % [t_aligned, t_side])
	beaker.position = Vector2(lamp.position.x + 560.0, lamp.position.y - 40.0)
	_check(absf(s._power_for(beaker)) < 0.01 and str(s.overlay_for(lamp).get("readout", "")) == "已点燃",
		"烧杯拖远后失去直接加热（功率 0、叠加层「已点燃」）")


func _finish() -> void:
	print("THERM_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
