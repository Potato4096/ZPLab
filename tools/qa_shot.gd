extends Node
## 开发期页面截图自检：启动参数 -- --zp-shot=home|library|lab|lab_select|lab_settings
## 截图保存到 res://.godot/qa/<name>.png，打印 QA_SHOT <绝对路径> 后退出。

var shot := ""


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--zp-shot="):
			shot = a.trim_prefix("--zp-shot=")
	RunIt()


func RunIt() -> void:
	await _frames(3)
	# v0.11.0：每次截图从干净的学习进度开始，避免上次截图残留的徽标影响画面
	AppState.clear_progress()
	var host: Node = get_parent().get_node_or_null("PageHost")
	match shot:
		"home":
			# v0.11.0：预置示例学习进度，检查主页进度条与板块完成数（截图后清除）
			_seed_progress()
			Router.navigate("home")
		"library":
			Router.navigate("library")
		"library_textbook":
			_seed_progress()
			Router.navigate("library")
		"library_progress":
			# v0.12.0：预置示例进度后按「进行中」筛选
			_seed_progress()
			Router.navigate("library")
		"library_continue":
			# v0.19.0：预置进度与上次实验，检查顶栏「继续上次实验」、卡片「上次实验」徽标与「继续实验」提示
			_seed_progress()
			Router.navigate("library")
		"lab":
			Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
		"lab_select":
			Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
		"lab_settings":
			Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
		"lab_run":
			Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
		"lab_records":
			Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
		"lab_circuit":
			Router.navigate("lab", {"module": "circuits", "experiment": "ohm_law"})
		"lab_open":
			Router.navigate("lab", {"module": "circuits", "experiment": "intro_circuit"})
		"lab_parallel":
			Router.navigate("lab", {"module": "circuits", "experiment": "series_parallel"})
		"lab_circuit_components":
			Router.navigate("lab", {"module": "circuits", "experiment": "intro_circuit"})
		"lab_circuit_actuators":
			Router.navigate("lab", {"module": "circuits", "experiment": "intro_circuit"})
		"lab_circuit_voltage":
			Router.navigate("lab", {"module": "circuits", "experiment": "current_voltage"})
		"lab_circuit_resistance":
			Router.navigate("lab", {"module": "circuits", "experiment": "current_resistance"})
		"lab_circuit_power":
			Router.navigate("lab", {"module": "circuits", "experiment": "measure_bulb_power"})
		"lab_circuit_series_voltage":
			Router.navigate("lab", {"module": "circuits", "experiment": "series_voltage"})
		"lab_circuit_faults":
			Router.navigate("lab", {"module": "circuits", "experiment": "circuit_faults"})
		"lab_circuit_diode":
			Router.navigate("lab", {"module": "circuits", "experiment": "diode_one_way"})
		"lab_chem":
			Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
		"lab_chem_reagents":
			Router.navigate("lab", {"module": "chemistry", "experiment": "acid_base_indicator"})
		"lab_chem_records":
			Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
		"lab_chem_titration":
			Router.navigate("lab", {"module": "chemistry", "experiment": "neutralization_titration"})
		"lab_chem_titration_curve":
			Router.navigate("lab", {"module": "chemistry", "experiment": "neutralization_titration"})
		"lab_chem_order":
			Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
		"lab_chem_hydrogen":
			Router.navigate("lab", {"module": "chemistry", "experiment": "zn_h2so4_hydrogen"})
		"lab_sandbox_pour":
			Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
		"lab_sandbox_heat":
			Router.navigate("lab", {"module": "chemistry", "experiment": "zn_h2so4_hydrogen"})
		"lab_sandbox_tools":
			Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
		"lab_sandbox_bottle":
			Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
		"lab_chem_glassware":
			Router.navigate("lab", {"module": "chemistry", "experiment": "acid_base_indicator"})
		"lab_chem_process":
			Router.navigate("lab", {"module": "chemistry", "experiment": "acid_base_indicator"})
		"lab_chem_gas":
			Router.navigate("lab", {"module": "chemistry", "experiment": "zn_h2so4_hydrogen"})
		"lab_chem_c3_metal":
			Router.navigate("lab", {"module": "chemistry", "experiment": "metal_activity_order"})
		"lab_chem_c3_precip":
			Router.navigate("lab", {"module": "chemistry", "experiment": "precipitate_colors"})
		"lab_chem_c3_indicator":
			Router.navigate("lab", {"module": "chemistry", "experiment": "indicator_family"})
		"lab_chem_c3_salt":
			Router.navigate("lab", {"module": "chemistry", "experiment": "pure_salt_purification"})
		"lab_chem_c3_prepare":
			Router.navigate("lab", {"module": "chemistry", "experiment": "prepare_solution"})
		"lab_chem_c3_neutral":
			Router.navigate("lab", {"module": "chemistry", "experiment": "neutralization_ph"})
		"lab_chem_c3_sandbox":
			Router.navigate("lab", {"module": "chemistry", "experiment": "free_sandbox"})
		"lab_chem_solid_tools":
			Router.navigate("lab", {"module": "chemistry", "experiment": "free_sandbox"})
		"lab_chem_c1_aux":
			Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
		"lab_optics":
			Router.navigate("lab", {"module": "optics", "experiment": "convex_lens_imaging"})
		"lab_optics_virtual":
			Router.navigate("lab", {"module": "optics", "experiment": "convex_lens_imaging"})
		"lab_optics_records":
			Router.navigate("lab", {"module": "optics", "experiment": "convex_lens_imaging"})
		"lab_optics_measure":
			Router.navigate("lab", {"module": "optics", "experiment": "measure_focal"})
		"lab_optics_concave":
			Router.navigate("lab", {"module": "optics", "experiment": "concave_lens_imaging"})
		"lab_optics_mirror":
			Router.navigate("lab", {"module": "optics", "experiment": "plane_mirror_imaging"})
		"lab_optics_reflection":
			Router.navigate("lab", {"module": "optics", "experiment": "law_of_reflection"})
		"lab_optics_reverse":
			Router.navigate("lab", {"module": "optics", "experiment": "law_of_reflection"})
		"lab_steps":
			Router.navigate("lab", {"module": "optics", "experiment": "convex_lens_imaging"})
		"lab_steps_chem":
			Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
		"lab_thermal":
			Router.navigate("lab", {"module": "thermal", "experiment": "boil_water"})
		"lab_thermal_melt":
			Router.navigate("lab", {"module": "thermal", "experiment": "melt_hypo"})
		"lab_thermal_compare":
			Router.navigate("lab", {"module": "thermal", "experiment": "compare_heat"})
		"lab_thermal_ice":
			Router.navigate("lab", {"module": "thermal", "experiment": "melt_ice"})
		"lab_thermal_bath":
			Router.navigate("lab", {"module": "thermal", "experiment": "bath_water"})
		"lab_thermal_flame":
			Router.navigate("lab", {"module": "thermal", "experiment": "boil_water"})
		"lab_acoustics":
			Router.navigate("lab", {"module": "acoustics", "experiment": "pitch_loudness"})
		"lab_acoustics_vacuum":
			Router.navigate("lab", {"module": "acoustics", "experiment": "sound_needs_medium"})
		"lab_acoustics_records":
			Router.navigate("lab", {"module": "acoustics", "experiment": "pitch_loudness"})
		"lab_acoustics_echo":
			Router.navigate("lab", {"module": "acoustics", "experiment": "echo_ranging"})
		"lab_acoustics_noise":
			Router.navigate("lab", {"module": "acoustics", "experiment": "noise_control"})
		_:
			Router.navigate("home")
	await _frames(4)
	if host != null and host.get_child_count() > 0:
		var page: Node = host.get_child(0)
		if shot == "lab_select" or shot == "lab_settings":
			var canvas: LabCanvas = page.get("canvas")
			if canvas != null and canvas.get_nodes().size() > 0:
				canvas.select_node(canvas.get_nodes()[0])
		if shot == "lab_settings":
			var dlg_script = load("res://ui/dialogs/settings_dialog.gd")
			if dlg_script != null:
				Modal.open("设置", dlg_script.new(), 460)
		if shot == "lab_run" or shot == "lab_records" or shot == "lab_circuit" or shot == "lab_open" or shot == "lab_parallel":
			if shot == "lab_circuit":
				var cc: LabCanvas = page.get("canvas")
				if cc != null:
					for n in cc.get_nodes():
						if n.def_id == "bulb":
							cc.select_node(n)
			page.call("_ensure_running")
			await _frames(60)
			if shot == "lab_records":
				page.set("_right_tab", "records")
				page.call("_refresh_panel")
			elif shot == "lab_run":
				var canvas2: LabCanvas = page.get("canvas")
				if canvas2 != null:
					for n in canvas2.get_nodes():
						if n.def_id == "cart":
							canvas2.select_node(n)
			elif shot == "lab_circuit":
				await _frames(40)
	if (shot == "lab_chem_titration" or shot == "lab_chem_titration_curve") and host != null and host.get_child_count() > 0:
		# v0.17.0：中和滴定——加酚酞变红，运行后滴加稀盐酸观察 pH 与颜色（曲线截图切记录页）
		var tp: Node = host.get_child(0)
		var tc: LabCanvas = tp.get("canvas")
		if tc != null:
			var t_beaker: ApparatusNode = null
			var t_burette: ApparatusNode = null
			for n in tc.get_nodes():
				if n.def_id == "beaker":
					t_beaker = n
				elif n.def_id == "burette":
					t_burette = n
			tp.set("_left_mode", "reagents")
			tp.call("_refresh_left_mode")
			tp.call("_refresh_apparatus_grid")
			if t_beaker != null:
				tc.select_node(t_beaker)
				tp.call("_on_reagent_clicked", "phenolphthalein")
			tp.call("_ensure_running")
			await get_tree().create_timer(0.4).timeout
			if t_burette != null:
				for vol in [10.0, 18.0, 19.5]:
					tp.call("_apply_prop", t_burette, "volume", vol)
					await get_tree().create_timer(0.4).timeout
			if shot == "lab_chem_titration":
				if t_burette != null:
					tc.select_node(t_burette)
				await _frames(10)
			else:
				if t_burette != null:
					for vol in [20.0, 20.5, 21.0]:
						tp.call("_apply_prop", t_burette, "volume", vol)
						await get_tree().create_timer(0.4).timeout
				tp.set("_right_tab", "records")
				tp.call("_refresh_panel")
				await _frames(20)
	if (shot == "lab_chem_order" or shot == "lab_chem_hydrogen") and host != null and host.get_child_count() > 0:
		# v0.18.0：用量与滴加顺序（两杯对照）/ 锌与稀硫酸制氢气（加热加快）
		var op: Node = host.get_child(0)
		var oc: LabCanvas = op.get("canvas")
		if oc != null:
			op.set("_left_mode", "reagents")
			op.call("_refresh_left_mode")
			op.call("_refresh_apparatus_grid")
			if shot == "lab_chem_order":
				var obs: Array = []
				for n in oc.get_nodes():
					if n.def_id == "beaker":
						obs.append(n)
				if obs.size() >= 2:
					oc.select_node(obs[0])
					op.call("_on_reagent_clicked", "hcl")
					op.call("_on_reagent_clicked", "hcl")
					oc.select_node(obs[1])
					op.call("_on_reagent_clicked", "na2co3")
				op.call("_ensure_running")
				await get_tree().create_timer(0.9).timeout
				if obs.size() >= 2:
					oc.select_node(obs[0])
				await _frames(12)
			else:
				var otube: ApparatusNode = null
				var olamp: ApparatusNode = null
				for n in oc.get_nodes():
					if n.def_id == "test_tube":
						otube = n
					elif n.def_id == "alcohol_lamp":
						olamp = n
				if otube != null:
					oc.select_node(otube)
					op.call("_on_reagent_clicked", "zn")
					op.call("_on_reagent_clicked", "h2so4")
				if olamp != null:
					op.call("_apply_prop", olamp, "lit", true)
					oc.move_node_to(olamp, Vector2(-86, 36))
				op.call("_ensure_running")
				await get_tree().create_timer(1.2).timeout
				if otube != null:
					oc.select_node(otube)
				await _frames(12)
	if (shot == "lab_sandbox_pour" or shot == "lab_sandbox_heat") and host != null and host.get_child_count() > 0:
		# v0.22.0：自由沙盘——两容器靠近浮出倾倒操作条 / 试管吸附到酒精灯外焰加热
		var sp: Node = host.get_child(0)
		var sc: LabCanvas = sp.get("canvas")
		if sc != null:
			sp.set("_left_mode", "reagents")
			sp.call("_refresh_left_mode")
			sp.call("_refresh_apparatus_grid")
			if shot == "lab_sandbox_pour":
				var sbs: Array = []
				for n in sc.get_nodes():
					if n.def_id == "beaker":
						sbs.append(n)
				if sbs.size() >= 2:
					sc.move_node_to(sbs[0], Vector2(-62, 40))
					sc.move_node_to(sbs[1], Vector2(62, 40))
					sc.select_node(sbs[0])
				sp.call("_ensure_running")
				await get_tree().create_timer(0.9).timeout
				sp.set("_sandbox_tick", 0.0)
				sp.call("_tick_sandbox", 0.1)
				await _frames(20)
			else:
				var ht: ApparatusNode = null
				var hl: ApparatusNode = null
				for n in sc.get_nodes():
					if n.def_id == "test_tube":
						ht = n
					elif n.def_id == "alcohol_lamp":
						hl = n
				if ht != null and hl != null:
					sc.select_node(ht)
					sp.call("_on_reagent_clicked", "zn")
					sp.call("_on_reagent_clicked", "h2so4")
					sp.call("_apply_prop", hl, "lit", true)
					sc.move_node_to(ht, SandboxRules.snap_heat_pos(hl, ht))
					sp.call("_ensure_running")
					await get_tree().create_timer(1.0).timeout
					sc.select_node(ht)
					await _frames(15)
	if shot == "lab_sandbox_tools" and host != null and host.get_child_count() > 0:
		# v0.22.0：自由沙盘道具——器材库「道具」分类 + 胶头滴管吸取稀盐酸后的读数与属性
		var tp2: Node = host.get_child(0)
		var tc2: LabCanvas = tp2.get("canvas")
		if tc2 != null:
			var bs: Array = []
			for n in tc2.get_nodes():
				if n.def_id == "beaker":
					bs.append(n)
			if bs.size() >= 2:
				tc2.move_node_to(bs[0], Vector2(-80, 60))
				tc2.move_node_to(bs[1], Vector2(90, 60))
			tp2.call("_ensure_running")
			await get_tree().create_timer(0.4).timeout
			tp2.call("_add_apparatus", "dropper", Vector2(-10, -230), true)
			await get_tree().process_frame
			var dr: ApparatusNode = tc2.get_selected()
			if dr != null and bs.size() >= 2:
				tp2.call("_on_drag_finished", dr, dr.position, bs[1].position)
			await get_tree().create_timer(0.4).timeout
			if dr != null:
				tc2.select_node(dr)
			tp2.set("_category", "道具")
			tp2.set("_left_mode", "apparatus")
			tp2.call("_refresh_left_mode")
			tp2.call("_refresh_category_chips")
			tp2.call("_refresh_apparatus_grid")
			await _frames(15)
	if shot == "lab_sandbox_bottle" and host != null and host.get_child_count() > 0:
		# v0.22.0：自由摆放的药品试剂瓶拖近稀盐酸烧杯 → 浮出「把碳酸钠溶液倒入烧杯」
		var bp: Node = host.get_child(0)
		var bc: LabCanvas = bp.get("canvas")
		if bc != null:
			bp.set("_left_mode", "reagents")
			bp.call("_refresh_left_mode")
			bp.call("_refresh_apparatus_grid")
			var bks: Array = []
			for n in bc.get_nodes():
				if n.def_id == "beaker":
					bks.append(n)
			bp.call("_ensure_running")
			await get_tree().create_timer(0.4).timeout
			bc.select_node(null)
			bp.call("_on_reagent_clicked", "na2co3")
			await get_tree().process_frame
			var rb: ApparatusNode = bc.get_selected()
			if bks.size() >= 2 and rb != null:
				bc.move_node_to(bks[0], Vector2(-180, 40))
				bc.move_node_to(bks[1], Vector2(110, 40))
				bc.move_node_to(rb, Vector2(-20, 40))
				bc.select_node(rb)
			await get_tree().create_timer(0.5).timeout
			bp.set("_sandbox_tick", 0.0)
			bp.call("_tick_sandbox", 0.1)
			await _frames(20)
	if (shot == "lab_circuit_components" or shot == "lab_circuit_actuators") and host != null and host.get_child_count() > 0:
		# v0.24.0：电路常见元件——学生电源 + 单刀双掷开关 + 滑动变阻器 + 定值电阻 + 发光二极管 /
		# 电池组 + 开关 + 保险丝 + 电铃 + 电动机
		var ccp: Node = host.get_child(0)
		var ccc: LabCanvas = ccp.get("canvas")
		if ccc != null:
			ccc.clear()
			await get_tree().process_frame
			if shot == "lab_circuit_components":
				ccp.call("_add_apparatus", "power_supply", Vector2(-340, 60), false)
				ccp.call("_add_apparatus", "switch_dpdt", Vector2(-160, -100), false)
				ccp.call("_add_apparatus", "rheostat", Vector2(30, -100), false)
				ccp.call("_add_apparatus", "resistor", Vector2(250, -100), false)
				ccp.call("_add_apparatus", "led", Vector2(300, 80), false)
				await get_tree().process_frame
				var ns := {}
				for n in ccc.get_nodes():
					ns[n.def_id] = n
				var ps: ApparatusNode = ns.get("power_supply")
				var dp: ApparatusNode = ns.get("switch_dpdt")
				var rh: ApparatusNode = ns.get("rheostat")
				var rr: ApparatusNode = ns.get("resistor")
				var led2: ApparatusNode = ns.get("led")
				if ps != null and dp != null and rh != null and rr != null and led2 != null:
					ps.set_prop("voltage", 5.0)
					rh.set_prop("max_resistance", 20.0)
					rh.set_prop("slider", 0.3)
					rr.set_prop("resistance", 30.0)
					dp.set_prop("throw2", false)
					ccp.call("_on_wire_requested", ps, "+", dp, "a")
					ccp.call("_on_wire_requested", dp, "b", rh, "c")
					ccp.call("_on_wire_requested", rh, "a", rr, "a")
					ccp.call("_on_wire_requested", rr, "b", led2, "+")
					ccp.call("_on_wire_requested", led2, "-", ps, "-")
				ccp.call("_ensure_running")
				await get_tree().process_frame
				if rh != null:
					ccc.select_node(rh)
				ccc.fit_view()
				await _frames(40)
			else:
				ccp.call("_add_apparatus", "battery", Vector2(-300, 60), false)
				ccp.call("_add_apparatus", "switch", Vector2(-120, 160), false)
				ccp.call("_add_apparatus", "fuse", Vector2(60, 160), false)
				ccp.call("_add_apparatus", "bell", Vector2(230, 80), false)
				ccp.call("_add_apparatus", "motor", Vector2(230, -170), false)
				await get_tree().process_frame
				var ns2 := {}
				for n in ccc.get_nodes():
					ns2[n.def_id] = n
				var bat: ApparatusNode = ns2.get("battery")
				var sw: ApparatusNode = ns2.get("switch")
				var fu: ApparatusNode = ns2.get("fuse")
				var bl: ApparatusNode = ns2.get("bell")
				var mo: ApparatusNode = ns2.get("motor")
				if bat != null and sw != null and fu != null and bl != null and mo != null:
					bat.set_prop("voltage", 3.0)
					bat.set_prop("internal_resistance", 0.5)
					sw.set_prop("closed", true)
					fu.set_prop("rated_current", 0.5)
					ccp.call("_on_wire_requested", bat, "+", sw, "a")
					ccp.call("_on_wire_requested", sw, "b", fu, "a")
					ccp.call("_on_wire_requested", fu, "b", bl, "a")
					ccp.call("_on_wire_requested", bl, "b", mo, "a")
					ccp.call("_on_wire_requested", mo, "b", bat, "-")
				ccp.call("_ensure_running")
				await get_tree().process_frame
				if fu != null:
					ccc.select_node(fu)
				ccc.fit_view()
				await _frames(40)
	if (shot == "lab_circuit_voltage" or shot == "lab_circuit_resistance" or shot == "lab_circuit_power" or shot == "lab_circuit_series_voltage" or shot == "lab_circuit_faults" or shot == "lab_circuit_diode") and host != null and host.get_child_count() > 0:
		# v0.25.0：B3 六个电路探究实验布局截图；故障实验额外闭合短接开关观察保险丝熔断
		var np: Node = host.get_child(0)
		var nc: LabCanvas = np.get("canvas")
		if nc != null:
			np.call("_ensure_running")
			await _frames(20)
			var sel_def := ""
			match shot:
				"lab_circuit_voltage":
					sel_def = "power_supply"
				"lab_circuit_resistance":
					sel_def = "rheostat"
				"lab_circuit_power":
					sel_def = "rheostat"
				"lab_circuit_series_voltage":
					sel_def = "voltmeter"
				"lab_circuit_faults":
					sel_def = "fuse"
				"lab_circuit_diode":
					sel_def = "switch_dpdt"
			if shot == "lab_circuit_faults":
				var sw_bypass: ApparatusNode = null
				for n in nc.get_nodes():
					if n.def_id == "switch" and not bool(n.get_prop("closed", false)):
						sw_bypass = n
				if sw_bypass != null:
					np.call("_apply_prop", sw_bypass, "closed", true)
					await get_tree().create_timer(0.7).timeout
			for n in nc.get_nodes():
				if sel_def != "" and n.def_id == sel_def:
					nc.select_node(n)
					break
			nc.fit_view()
			await _frames(30)
	if shot == "lab_chem_glassware" and host != null and host.get_child_count() > 0:
		# v0.26.0（C1 批次 1）：常见容器与量取器材——各 vessel 几何液体绘制、量筒读数、漏斗滤纸层
		var gp: Node = host.get_child(0)
		var gc: LabCanvas = gp.get("canvas")
		if gc != null:
			gc.clear()
			await get_tree().process_frame
			gp.call("_add_apparatus", "conical_flask", Vector2(-330, -70), false)
			gp.call("_add_apparatus", "round_flask", Vector2(-195, -75), false)
			gp.call("_add_apparatus", "measuring_cylinder", Vector2(-65, -30), false)
			gp.call("_add_apparatus", "gas_jar", Vector2(50, -65), false)
			gp.call("_add_apparatus", "evaporating_dish", Vector2(175, -75), false)
			gp.call("_add_apparatus", "funnel", Vector2(300, -65), false)
			gp.call("_add_apparatus", "water_trough", Vector2(-285, 120), false)
			gp.call("_add_apparatus", "wide_mouth_bottle", Vector2(-120, 105), false)
			gp.call("_add_apparatus", "narrow_mouth_bottle", Vector2(15, 105), false)
			gp.call("_add_apparatus", "wire_gauze", Vector2(155, 135), false)
			await get_tree().process_frame
			var gns := {}
			for n in gc.get_nodes():
				if not gns.has(n.def_id):
					gns[n.def_id] = n
			var set_g := func(key: String, prop: String, value: Variant) -> void:
				var gn: ApparatusNode = gns.get(key)
				if gn != null:
					gp.call("_apply_prop", gn, prop, value)
			set_g.call("conical_flask", "content", "naoh_cuso4")
			set_g.call("round_flask", "content", "hcl_litmus")
			set_g.call("measuring_cylinder", "content", "cuso4")
			set_g.call("measuring_cylinder", "reading", 45.0)
			set_g.call("evaporating_dish", "content", "na2co3")
			set_g.call("funnel", "content", "caco3")
			set_g.call("water_trough", "content", "water")
			set_g.call("wide_mouth_bottle", "content", "caco3")
			set_g.call("narrow_mouth_bottle", "content", "h2so4")
			gp.call("_ensure_running")
			await get_tree().process_frame
			var gsel: ApparatusNode = gns.get("conical_flask")
			if gsel != null:
				gc.select_node(gsel)
			gc.fit_view()
			await _frames(12)
			# 展示容器绘制：暂时不显示靠近倾倒操作条（避免浮动按钮遮住读数胶囊）
			gp.set("_sandbox_tick", -60.0)
			gp.set("_sandbox_pair", {})
			gc.set_pour_hint({})
			var gbar: Control = gp.get("_sandbox_bar")
			if gbar != null:
				gbar.visible = false
			await _frames(30)
	if shot == "lab_chem_process" and host != null and host.get_child_count() > 0:
		# v0.27.0（C1 批次 2）：过滤（漏斗滤纸上一层固体 + 承接烧杯滤液）、pH 试纸显色、蒸发皿析晶
		var pp: Node = host.get_child(0)
		var pc: LabCanvas = pp.get("canvas")
		if pc != null:
			pc.clear()
			await get_tree().process_frame
			pp.call("_add_apparatus", "funnel", Vector2(-285, -95), false)
			pp.call("_add_apparatus", "beaker", Vector2(-285, 90), false)
			pp.call("_add_apparatus", "ph_paper", Vector2(-165, 5), false)
			pp.call("_add_apparatus", "ph_paper", Vector2(35, 5), false)
			pp.call("_add_apparatus", "evaporating_dish", Vector2(235, -95), false)
			await get_tree().process_frame
			var pns: Array = []
			for n in pc.get_nodes():
				pns.append(n)
			if pns.size() >= 5:
				pp.call("_apply_prop", pns[0], "content", "caco3")
				pp.call("_apply_prop", pns[1], "content", "water")
				pp.call("_apply_prop", pns[2], "ph", 13.0)
				pp.call("_apply_prop", pns[2], "dipped", true)
				pp.call("_apply_prop", pns[3], "ph", 1.0)
				pp.call("_apply_prop", pns[3], "dipped", true)
				pp.call("_apply_prop", pns[4], "content", "mix:cuso4+water")
				pp.call("_apply_prop", pns[4], "evaporated", 78.0)
			pp.call("_ensure_running")
			await get_tree().process_frame
			pc.call("_select", null)
			pc.fit_view()
			await _frames(12)
			pp.set("_sandbox_tick", -60.0)
			pp.set("_sandbox_pair", {})
			pc.set_pour_hint({})
			var pbar: Control = pp.get("_sandbox_bar")
			if pbar != null:
				pbar.visible = false
			await _frames(30)
	if shot == "lab_chem_gas" and host != null and host.get_child_count() > 0:
		# v0.27.0（C1 批次 2）：气体收集——H₂ 试管 + 倒放集气瓶、CO₂ 向上排空气、水槽旁排水法集 H₂
		var gp2: Node = host.get_child(0)
		var gc2: LabCanvas = gp2.get("canvas")
		if gc2 != null:
			gc2.clear()
			await get_tree().process_frame
			gp2.call("_add_apparatus", "test_tube", Vector2(-350, -45), false)
			gp2.call("_add_apparatus", "gas_jar", Vector2(-190, -90), false)
			gp2.call("_add_apparatus", "gas_jar", Vector2(15, -90), false)
			gp2.call("_add_apparatus", "water_trough", Vector2(230, 115), false)
			gp2.call("_add_apparatus", "gas_jar", Vector2(265, -35), false)
			await get_tree().process_frame
			var gns2: Array = []
			for n in gc2.get_nodes():
				gns2.append(n)
			if gns2.size() >= 5:
				gp2.call("_apply_prop", gns2[0], "content", "h2so4_zn")
				gp2.call("_apply_prop", gns2[1], "content", "gas:H₂")
				gp2.call("_apply_prop", gns2[1], "gas_fill", 68.0)
				gp2.call("_apply_prop", gns2[1], "inverted", true)
				gp2.call("_apply_prop", gns2[2], "content", "gas:CO₂")
				gp2.call("_apply_prop", gns2[2], "gas_fill", 58.0)
				gp2.call("_apply_prop", gns2[3], "content", "water")
				gp2.call("_apply_prop", gns2[4], "content", "gas:H₂")
				gp2.call("_apply_prop", gns2[4], "gas_fill", 100.0)
				gp2.call("_apply_prop", gns2[4], "inverted", true)
			gp2.call("_ensure_running")
			await get_tree().process_frame
			gc2.call("_select", null)
			gc2.fit_view()
			await _frames(12)
			gp2.set("_sandbox_tick", -60.0)
			gp2.set("_sandbox_pair", {})
			gc2.set_pour_hint({})
			var gbar2: Control = gp2.get("_sandbox_bar")
			if gbar2 != null:
				gbar2.visible = false
			await _frames(30)

	if shot.begins_with("lab_chem_c3_") and host != null and host.get_child_count() > 0:
		# v0.29.0（C3 批次 1）：金属活动性四试管 / 复分解四种沉淀颜色 / 指示剂家族六试管 + pH 试纸
		var c3p: Node = host.get_child(0)
		var c3c: LabCanvas = c3p.get("canvas")
		if c3c != null:
			var c3_presets := {
				"lab_chem_c3_metal": ["hcl_mg", "hcl_zn", "fe_hcl", "mix:cu+hcl"],
				"lab_chem_c3_precip": ["agno3_nacl", "agno3_na2co3", "fecl3_naoh", "naoh_cuso4"],
				"lab_chem_c3_indicator": ["hcl_litmus", "hcl_methylorange", "hcl_phen", "naoh_litmus", "methylorange_naoh", "naoh_phen"],
			}
			var c3_sts: Array = c3_presets.get(shot, [])
			var c3_nodes: Array = []
			for n in c3c.get_nodes():
				if n is ApparatusNode and n.props.has("content"):
					c3_nodes.append(n)
			for i in mini(c3_sts.size(), c3_nodes.size()):
				c3p.call("_apply_prop", c3_nodes[i], "content", str(c3_sts[i]))
			if shot == "lab_chem_c3_indicator":
				c3p.call("_add_apparatus", "ph_paper", Vector2(0, 180), false)
				await get_tree().process_frame
				var c3paper = c3c.get_selected()
				if c3paper is ApparatusNode:
					c3p.call("_apply_prop", c3paper, "ph", 1.0)
					c3p.call("_apply_prop", c3paper, "dipped", true)
			c3p.call("_ensure_running")
			await get_tree().create_timer(1.1).timeout
			c3c.call("_select", null)
			c3c.fit_view()
			await _frames(12)
			c3p.set("_sandbox_tick", -60.0)
			c3p.set("_sandbox_pair", {})
			c3c.set_pour_hint({})
			var c3bar: Control = c3p.get("_sandbox_bar")
			if c3bar != null:
				c3bar.visible = false
			await _frames(25)

	if host != null and host.get_child_count() > 0 and shot in ["lab_chem_c3_salt", "lab_chem_c3_prepare", "lab_chem_c3_neutral", "lab_chem_c3_sandbox", "lab_chem_solid_tools"]:
		# v0.30.0（C3 批次 2）：粗盐提纯（过滤 + 蒸发结晶）/ 溶液配制（天平 + 量筒）/ 中和反应综合 / 化学自由沙盘
		var b2p: Node = host.get_child(0)
		var b2c: LabCanvas = b2p.get("canvas")
		if b2c != null:
			var b2_nodes: Array = []
			for n in b2c.get_nodes():
				if n is ApparatusNode:
					b2_nodes.append(n)
			if shot == "lab_chem_c3_salt":
				b2p.call("_add_apparatus", "glass_rod", Vector2(-212, 96), false)
				await get_tree().process_frame
				var rod1 = b2c.get_selected()
				if rod1 is ApparatusNode:
					b2p.call("_apply_prop", rod1, "stirred", true)
				for n in b2c.get_nodes():
					if n is ApparatusNode:
						var nd1 := n as ApparatusNode
						if nd1.def_id == "beaker" and nd1.position.x < -200.0:
							b2p.call("_apply_prop", nd1, "content", "")
						elif nd1.def_id == "beaker" and nd1.position.x < 0.0 and nd1.position.y > 100.0:
							b2p.call("_apply_prop", nd1, "content", "mix:caco3+nacl+water")
						elif nd1.def_id == "beaker" and nd1.position.y > 140.0:
							b2p.call("_apply_prop", nd1, "content", "mix:nacl+water")
						elif nd1.def_id == "funnel":
							b2p.call("_apply_prop", nd1, "content", "caco3")
						elif nd1.def_id == "evaporating_dish":
							b2p.call("_apply_prop", nd1, "content", "nacl")
							b2p.call("_apply_prop", nd1, "evaporated", 100.0)
						elif nd1.def_id == "alcohol_lamp":
							b2p.call("_apply_prop", nd1, "lit", true)
				b2p.call("_ensure_running")
			elif shot == "lab_chem_c3_prepare":
				b2p.call("_add_apparatus", "glass_rod", Vector2(208, 32), false)
				await get_tree().process_frame
				var rod2 = b2c.get_selected()
				if rod2 is ApparatusNode:
					b2p.call("_apply_prop", rod2, "stirred", true)
				for n in b2_nodes:
					var nd2 := n as ApparatusNode
					if nd2.def_id == "balance":
						b2p.call("_apply_prop", nd2, "load", 5.0)
					elif nd2.def_id == "measuring_cylinder":
						b2p.call("_apply_prop", nd2, "content", "water")
						b2p.call("_apply_prop", nd2, "reading", 45.0)
					elif nd2.def_id == "beaker":
						b2c.move_node_to(nd2, b2c.snap(Vector2(48, 152)))
						b2p.call("_apply_prop", nd2, "content", "mix:nacl+water")
				b2p.call("_ensure_running")
			elif shot == "lab_chem_c3_neutral":
				b2p.call("_ensure_running")
				await get_tree().process_frame
				for n in b2_nodes:
					var nd3 := n as ApparatusNode
					if nd3.def_id == "beaker":
						b2p.call("_apply_prop", nd3, "content", "naoh_phen")
					elif nd3.def_id == "burette":
						b2p.call("_apply_prop", nd3, "volume", 20.0)
					elif str(nd3.def.get("tool_kind", "")) == "ph_paper":
						b2p.call("_apply_prop", nd3, "ph", 7.0)
						b2p.call("_apply_prop", nd3, "dipped", true)
				await get_tree().create_timer(0.6).timeout
			elif shot == "lab_chem_c3_sandbox":
				for n in b2_nodes:
					var nd4 := n as ApparatusNode
					if nd4.def_id == "test_tube":
						b2p.call("_apply_prop", nd4, "content", "caco3_hcl")
					elif nd4.def_id == "beaker":
						b2p.call("_apply_prop", nd4, "content", "naoh_cuso4")
					elif nd4.def_id == "gas_jar":
						b2p.call("_apply_prop", nd4, "content", "gas:CO₂")
						b2p.call("_apply_prop", nd4, "gas_fill", 46.0)
					elif str(nd4.def.get("tool_kind", "")) == "ph_paper":
						b2p.call("_apply_prop", nd4, "ph", 7.0)
						b2p.call("_apply_prop", nd4, "dipped", true)
				b2p.call("_ensure_running")
			elif shot == "lab_chem_solid_tools":
				# v0.32.0：药匙取碳酸钙加入稀盐酸（气泡）+ 镊子夹锌粒放入稀盐酸（气泡）
				for n in b2_nodes:
					var nd5 := n as ApparatusNode
					if nd5.def_id == "beaker":
						b2p.call("_apply_prop", nd5, "content", "caco3_hcl")
					elif nd5.def_id == "test_tube":
						b2p.call("_apply_prop", nd5, "content", "hcl")
					elif str(nd5.def.get("tool_kind", "")) == "scoop":
						b2p.call("_apply_prop", nd5, "state", "caco3")
					elif str(nd5.def.get("tool_kind", "")) == "tweezers":
						b2p.call("_apply_prop", nd5, "state", "zn")
						b2p.call("_apply_prop", nd5, "used", true)
				b2p.call("_ensure_running")
			b2c.call("_select", null)
			b2c.fit_view()
			await _frames(12)
			b2p.set("_sandbox_tick", -60.0)
			b2p.set("_sandbox_pair", {})
			b2c.set_pour_hint({})
			var b2bar: Control = b2p.get("_sandbox_bar")
			if b2bar != null:
				b2bar.visible = false
			await _frames(30)

	if shot == "lab_chem_c1_aux" and host != null and host.get_child_count() > 0:
		# v0.31.0（C1 批次 3）：点滴板 6 孔显色 + 表面皿 + 试管架 + 胶头滴管
		var axp: Node = host.get_child(0)
		axp.call("_add_apparatus", "spot_plate", Vector2(-90, -110), false)
		axp.call("_add_apparatus", "watch_glass", Vector2(160, -180), false)
		axp.call("_add_apparatus", "test_tube_rack", Vector2(300, 130), false)
		axp.call("_add_apparatus", "dropper", Vector2(-300, 40), false)
		await get_tree().process_frame
		var axc: LabCanvas = axp.get("canvas")
		if axc != null:
			for n in axc.get_nodes():
				if n is ApparatusNode:
					var nd := n as ApparatusNode
					if nd.def_id == "test_tube":
						axc.move_node_to(nd, axc.snap(Vector2(-50, 110)))
					elif nd.def_id == "alcohol_lamp":
						axc.move_node_to(nd, axc.snap(Vector2(-220, 130)))
					elif nd.def_id == "thermometer":
						axc.move_node_to(nd, axc.snap(Vector2(210, 120)))
			for n in axc.get_nodes():
				if n is ApparatusNode:
					var nd := n as ApparatusNode
					if nd.def_id == "spot_plate":
						axp.call("_apply_prop", nd, "wells", "spot::hcl_litmus|naoh_phen|naoh_cuso4|fecl3_naoh|kmno4|")
					elif nd.def_id == "watch_glass":
						axp.call("_apply_prop", nd, "content", "cuso4")
					elif nd.def_id == "test_tube":
						axp.call("_apply_prop", nd, "content", "caco3_hcl")
					elif str(nd.def.get("tool_kind", "")) == "dropper":
						axp.call("_apply_prop", nd, "state", "naoh")
					elif nd.def_id == "alcohol_lamp":
						axp.call("_apply_prop", nd, "lit", true)
			axc.call("_select", null)
			axc.fit_view()
			await _frames(18)
	if (shot == "lab_chem" or shot == "lab_chem_reagents" or shot == "lab_chem_records") and host != null and host.get_child_count() > 0:
		var chem_page: Node = host.get_child(0)
		var cc: LabCanvas = chem_page.get("canvas")
		if (shot == "lab_chem" or shot == "lab_chem_records") and cc != null:
			var tube: ApparatusNode = null
			var lamp: ApparatusNode = null
			for n in cc.get_nodes():
				if n.def_id == "test_tube":
					tube = n
				elif n.def_id == "alcohol_lamp":
					lamp = n
			if tube != null:
				cc.select_node(tube)
				chem_page.call("_on_reagent_clicked", "caco3")
				chem_page.call("_on_reagent_clicked", "hcl")
			if lamp != null:
				chem_page.call("_apply_prop", lamp, "lit", true)
			chem_page.call("_ensure_running")
			if shot == "lab_chem_records":
				await _frames(90)
				chem_page.set("_right_tab", "records")
				chem_page.call("_refresh_panel")
				await _frames(20)
			else:
				await _frames(40)
				if tube != null:
					cc.select_node(tube)
				await _frames(10)
		elif shot == "lab_chem_reagents" and cc != null:
			chem_page.set("_left_mode", "reagents")
			chem_page.call("_refresh_left_mode")
			chem_page.call("_refresh_apparatus_grid")
			var beakers: Array = []
			for n in cc.get_nodes():
				if n.def_id == "beaker":
					beakers.append(n)
			if beakers.size() >= 2:
				cc.select_node(beakers[0])
				chem_page.call("_on_reagent_clicked", "litmus")
				chem_page.call("_on_reagent_clicked", "hcl")
				cc.select_node(beakers[1])
				chem_page.call("_on_reagent_clicked", "phenolphthalein")
				chem_page.call("_on_reagent_clicked", "naoh")
			chem_page.call("_ensure_running")
			await _frames(30)
	if shot == "lab_steps" and host != null and host.get_child_count() > 0:
		# 光学步骤页：运行并移动光源 / 光屏记录 3 种情形，展示自动判定进度
		var stp: Node = host.get_child(0)
		var stc: LabCanvas = stp.get("canvas")
		if stc != null:
			var ssrc: ApparatusNode = null
			var sscr: ApparatusNode = null
			for n in stc.get_nodes():
				if n.def_id == "light_source":
					ssrc = n
				elif n.def_id == "screen":
					sscr = n
			stp.call("_ensure_running")
			await get_tree().create_timer(0.6).timeout
			if ssrc != null:
				ssrc.position = Vector2(-160, 40)
			if sscr != null:
				sscr.position = Vector2(160, 40)
			await get_tree().create_timer(0.65).timeout
			if ssrc != null:
				ssrc.position = Vector2(-120, 40)
			if sscr != null:
				sscr.position = Vector2(240, 40)
			await get_tree().create_timer(0.65).timeout
			stp.call("_ensure_running")
			stp.set("_right_tab", "steps")
			stp.call("_refresh_panel")
			await _frames(15)
	if shot == "lab_steps_chem" and host != null and host.get_child_count() > 0:
		# 化学步骤页：加药 + 点燃酒精灯 + 运行，展示自动判定进度
		var cstp: Node = host.get_child(0)
		var cstc: LabCanvas = cstp.get("canvas")
		if cstc != null:
			var stube: ApparatusNode = null
			var slamp: ApparatusNode = null
			for n in cstc.get_nodes():
				if n.def_id == "test_tube":
					stube = n
				elif n.def_id == "alcohol_lamp":
					slamp = n
			cstp.set("_left_mode", "reagents")
			cstp.call("_refresh_left_mode")
			cstp.call("_refresh_apparatus_grid")
			if stube != null:
				cstc.select_node(stube)
				cstp.call("_on_reagent_clicked", "caco3")
				cstp.call("_on_reagent_clicked", "hcl")
			if slamp != null:
				cstp.call("_apply_prop", slamp, "lit", true)
				cstc.move_node_to(slamp, Vector2(-90, 40))
			cstp.call("_preview_overlay")
			cstp.call("_ensure_running")
			await get_tree().create_timer(1.2).timeout
			cstp.call("_ensure_running")
			cstp.set("_right_tab", "steps")
			cstp.call("_refresh_panel")
			await _frames(15)
	if shot.begins_with("lab_optics") and host != null and host.get_child_count() > 0:
		var op_page: Node = host.get_child(0)
		var occ: LabCanvas = op_page.get("canvas")
		if occ != null:
			var osrc: ApparatusNode = null
			var olens: ApparatusNode = null
			var oscr: ApparatusNode = null
			var omirror: ApparatusNode = null
			var olaser: ApparatusNode = null
			for n in occ.get_nodes():
				if n.def_id == "light_source":
					osrc = n
				elif n.def_id == "convex_lens" or n.def_id == "concave_lens":
					olens = n
				elif n.def_id == "screen":
					oscr = n
				elif n.def_id == "plane_mirror":
					omirror = n
				elif n.def_id == "laser_pen":
					olaser = n
			if shot == "lab_optics_reflection":
				# v0.16.0：光的反射定律——入射角 i = 50°，运行后选中激光笔展示属性（入射角 / 光路可逆）
				if olaser != null:
					op_page.call("_apply_prop", olaser, "angle", 50.0)
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.7).timeout
				if olaser != null:
					occ.select_node(olaser)
				await _frames(10)
			elif shot == "lab_optics_reverse":
				# v0.16.0：光路可逆——先 40° 再调到 20°，打开「光路可逆」，切记录页看 i–r 图像
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.65).timeout
				if olaser != null:
					op_page.call("_apply_prop", olaser, "angle", 20.0)
				await get_tree().create_timer(0.65).timeout
				if olaser != null:
					op_page.call("_apply_prop", olaser, "reverse", true)
				await get_tree().create_timer(0.55).timeout
				if omirror != null:
					occ.select_node(omirror)
				op_page.set("_right_tab", "records")
				op_page.call("_refresh_panel")
				await _frames(15)
			elif shot == "lab_optics_concave":
				# v0.14.0：凹透镜发散作图——f = 15 cm、u = 30 cm 时成正立缩小虚像（v = −10.0 cm）
				if olens != null:
					op_page.call("_apply_prop", olens, "focal", 15.0)
				op_page.call("_preview_overlay")
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.7).timeout
				if olens != null:
					occ.select_node(olens)
				await _frames(10)
			elif shot == "lab_optics_mirror":
				# v0.14.0：平面镜成像——u = 20 cm，镜后成正立等大虚像，光屏承接不到
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.7).timeout
				if omirror != null:
					occ.select_node(omirror)
				await _frames(10)
			elif shot == "lab_optics_records":
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.65).timeout
				if osrc != null:
					osrc.position = Vector2(-160, 40)
				await get_tree().create_timer(0.65).timeout
				if osrc != null:
					osrc.position = Vector2(-120, 40)
				await get_tree().create_timer(0.65).timeout
				op_page.set("_right_tab", "records")
				op_page.call("_refresh_panel")
				await _frames(15)
			elif shot == "lab_optics_virtual":
				if osrc != null:
					osrc.position = Vector2(-40, 40)
				op_page.call("_preview_overlay")
				await _frames(15)
				if olens != null:
					occ.select_node(olens)
				await _frames(10)
			elif shot == "lab_optics_measure":
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.5).timeout
				if oscr != null:
					occ.select_node(oscr)
				await _frames(10)
			else:
				op_page.call("_ensure_running")
				await get_tree().create_timer(0.7).timeout
				if olens != null:
					occ.select_node(olens)
				await _frames(10)
	if shot.begins_with("lab_thermal") and host != null and host.get_child_count() > 0:
		var tp: Node = host.get_child(0)
		var tc: LabCanvas = tp.get("canvas")
		if tc != null:
			var tlamp: ApparatusNode = null
			var ttube: ApparatusNode = null
			var tice: ApparatusNode = null
			for n in tc.get_nodes():
				if n.def_id == "alcohol_lamp":
					tlamp = n
				elif n.def_id == "hypo_tube":
					ttube = n
				elif n.def_id == "ice_tube":
					tice = n
			if shot == "lab_thermal_flame":
				# v0.33.0：烧杯拖到酒精灯外焰上——吸附对准、外焰加热中、功率 ×1.2
				var tbeaker: ApparatusNode = null
				for n in tc.get_nodes():
					if n.def_id == "water_beaker":
						tbeaker = n
				if tlamp != null and tbeaker != null:
					tp.call("_apply_prop", tlamp, "lit", true)
					tc.move_node_to(tbeaker, SandboxRules.snap_heat_pos(tlamp, tbeaker))
					tp.call("_ensure_running")
					await get_tree().create_timer(1.6).timeout
					tp.call("_ensure_running")
					tc.select_node(tlamp)
				await _frames(15)
			elif shot == "lab_thermal_ice":
				# v0.13.0：水浴法冰熔化——运行到熔化中段（0 ℃ 平台），选中试管（冰）看读数与熔化进度
				tp.call("_ensure_running")
				await get_tree().create_timer(5.2).timeout
				tp.call("_ensure_running")
				if tice != null:
					tc.select_node(tice)
				await _frames(15)
			elif shot == "lab_thermal_bath":
				# v0.13.0：酒精灯水浴加热冰——熔化中段切到记录页看水与冰两条曲线
				if tlamp != null:
					tp.call("_apply_prop", tlamp, "lit", true)
				tp.call("_ensure_running")
				await get_tree().create_timer(3.4).timeout
				tp.call("_ensure_running")
				tp.set("_right_tab", "records")
				tp.call("_refresh_panel")
				await _frames(15)
			elif shot == "lab_thermal_compare":
				tp.call("_ensure_running")
				await get_tree().create_timer(5.4).timeout
				var th: ApparatusNode = null
				for n in tc.get_nodes():
					if n.def_id == "heater" and th == null:
						th = n
				if th != null:
					tc.select_node(th)
				tp.set("_right_tab", "records")
				tp.call("_refresh_panel")
				await _frames(15)
			elif shot == "lab_thermal_melt":
				if tlamp != null:
					tp.call("_apply_prop", tlamp, "lit", true)
				tp.call("_ensure_running")
				await get_tree().create_timer(4.2).timeout
				tp.call("_ensure_running")
				if ttube != null:
					tc.select_node(ttube)
				await _frames(15)
			else:
				if tlamp != null:
					tp.call("_apply_prop", tlamp, "lit", true)
				tp.call("_ensure_running")
				await get_tree().create_timer(10.2).timeout
				tp.call("_ensure_running")
				tp.set("_right_tab", "records")
				tp.call("_refresh_panel")
				await _frames(15)
	if shot.begins_with("lab_acoustics") and host != null and host.get_child_count() > 0:
		var ap: Node = host.get_child(0)
		var ac: LabCanvas = ap.get("canvas")
		if ac != null:
			var afork: ApparatusNode = null
			var abell: ApparatusNode = null
			var apump: ApparatusNode = null
			var awall: ApparatusNode = null
			var anoisy: ApparatusNode = null
			var ameter: ApparatusNode = null
			var abarrier: ApparatusNode = null
			for n in ac.get_nodes():
				if n.def_id == "tuning_fork":
					afork = n
				elif n.def_id == "bell_jar":
					abell = n
				elif n.def_id == "air_pump":
					apump = n
				elif n.def_id == "echo_wall":
					awall = n
				elif n.def_id == "noise_source":
					anoisy = n
				elif n.def_id == "sound_meter":
					ameter = n
				elif n.def_id == "sound_barrier":
					abarrier = n
			if shot == "lab_acoustics_echo":
				# v0.15.0：回声测距——音叉发声、回声墙在 80 m 处，选中回声墙看 0.47 s 读数与距离滑块
				if afork != null:
					ap.call("_apply_prop", afork, "striking", true)
				if awall != null:
					ap.call("_apply_prop", awall, "distance", 80.0)
				ap.call("_ensure_running")
				await get_tree().create_timer(1.1).timeout
				if awall != null:
					ac.select_node(awall)
				await _frames(15)
			elif shot == "lab_acoustics_noise":
				# v0.15.0：噪声防治——噪声源 90 dB 开启，隔音板移到声级计附近，选中声级计看 65 dB · 一般 · 降 25 dB
				if anoisy != null:
					ap.call("_apply_prop", anoisy, "on", true)
				ap.call("_ensure_running")
				await get_tree().create_timer(0.7).timeout
				if abarrier != null:
					ac.move_node_to(abarrier, Vector2(205, 0))
				await get_tree().create_timer(0.8).timeout
				if ameter != null:
					ac.select_node(ameter)
				await _frames(15)
			elif shot == "lab_acoustics_vacuum":
				ap.call("_ensure_running")
				await get_tree().create_timer(0.6).timeout
				if apump != null:
					ap.call("_apply_prop", apump, "running", true)
				await get_tree().create_timer(4.05).timeout
				if abell != null:
					ac.select_node(abell)
				await _frames(15)
			elif shot == "lab_acoustics_records":
				if afork != null:
					ap.call("_apply_prop", afork, "striking", true)
				ap.call("_ensure_running")
				await get_tree().create_timer(0.8).timeout
				if afork != null:
					ap.call("_apply_prop", afork, "freq", 660.0)
				await get_tree().create_timer(0.8).timeout
				if afork != null:
					ap.call("_apply_prop", afork, "amp", 90.0)
				await get_tree().create_timer(0.8).timeout
				ap.set("_right_tab", "records")
				ap.call("_refresh_panel")
				await _frames(15)
			else:
				if afork != null:
					ap.call("_apply_prop", afork, "striking", true)
				ap.call("_ensure_running")
				await get_tree().create_timer(1.0).timeout
				if afork != null:
					ac.select_node(afork)
				await _frames(15)
	if shot == "library_textbook" and host != null and host.get_child_count() > 0:
		var libp: Node = host.get_child(0)
		libp.set("_view", "textbook")
		libp.call("_refresh")
		await _frames(10)
	if shot == "library_progress" and host != null and host.get_child_count() > 0:
		var libp2: Node = host.get_child(0)
		libp2.call("_on_chip_pressed", libp2.get("_progress_chips"), "进行中")
		await _frames(10)
	await _frames(40)
	await RenderingServer.frame_post_draw
	var img: Image = get_viewport().get_texture().get_image()
	var dir_abs := ProjectSettings.globalize_path("res://.godot/qa")
	DirAccess.make_dir_recursive_absolute(dir_abs)
	var path := dir_abs + "/" + shot + ".png"
	var err := img.save_png(path)
	print("QA_SHOT ", path, " err=", err)
	if shot in ["home", "library_textbook", "library_progress", "library_continue"]:
		AppState.clear_progress()
	get_tree().quit()


## v0.11.0：为截图预置一组示例学习进度（6 个板块各 1 个：已完成 / 进行中混合）。
## v0.12.0：同时设置「上次实验」（热学 · 水沸腾），让主页显示「继续上次实验」按钮。
func _seed_progress() -> void:
	AppState.clear_progress()
	_seed_one("physics", "intro_mechanics", 1.0)
	_seed_one("circuits", "ohm_law", 1.0)
	_seed_one("chemistry", "ca_co3_hcl", 1.0)
	_seed_one("optics", "convex_lens_imaging", 0.6)
	_seed_one("thermal", "boil_water", 0.5)
	_seed_one("acoustics", "pitch_loudness", 0.4)
	AppState.set_last_experiment("thermal", "boil_water")


func _seed_one(module_id: String, exp_id: String, ratio: float) -> void:
	var m := AppState.get_module(module_id)
	if m == null:
		return
	for exp in m.experiments:
		if str(exp.get("id", "")) != exp_id:
			continue
		var total: int = (exp.get("steps", []) as Array).size()
		if total > 0:
			AppState.record_progress(module_id, exp_id, clampi(int(round(float(total) * ratio)), 1, total), total)
		return


func _frames(n: int) -> void:
	for i in n:
		await get_tree().process_frame
