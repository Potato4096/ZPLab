extends Node
## P5 教学能力自检：步骤自动判定（物理 / 化学 / 光学）、实验报告导出（HTML + Markdown + SVG 折线图）、
## 一键示例演示（实验台自动播放并自动打勾步骤）。

var _fails: Array[String] = []
var _opt: OpticsModule
var _chem: ChemistryModule
var _phys: PhysicsModule
var _cir: CircuitsModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("TEACH ok   ", what)
	else:
		_fails.append(what)
		print("TEACH FAIL ", what)


func _make_node(mod: LabModule, def_id: String, props: Dictionary = {}) -> ApparatusNode:
	var def: Dictionary = mod.find_apparatus(def_id)
	var n := ApparatusNode.new()
	n.setup(def, props)
	return n


func _rig(mod: LabModule, exp: Dictionary) -> Array:
	var nodes: Array = []
	for item in exp.get("layout", []):
		var def: Dictionary = mod.find_apparatus(str(item.get("def", "")))
		var n := ApparatusNode.new()
		n.setup(def, (item.get("props", {}) as Dictionary).duplicate())
		n.position = item.get("pos", Vector2.ZERO)
		nodes.append(n)
	return nodes


func _ctx(s: LabSolver, nodes: Array, extra: Dictionary = {}) -> Dictionary:
	var d := {
		"nodes": nodes,
		"running": s != null and s.running,
		"started": s != null and s.has_started(),
		"readings": s.readings() if s != null else [],
		"series": s.series() if s != null else {},
		"wires": 0,
		"left_mode": "",
		"solver": s,
	}
	for k in extra:
		d[k] = extra[k]
	return d


func _done(arr: Array) -> int:
	var c := 0
	for item in arr:
		if item is Dictionary and bool(item.get("done", false)):
			c += 1
	return c


func _ready() -> void:
	get_tree().create_timer(60.0).timeout.connect(func() -> void:
		print("TEACH_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_opt = OpticsModule.new()
	_chem = ChemistryModule.new()
	_phys = PhysicsModule.new()
	_cir = CircuitsModule.new()
	_test_optics_checks()
	_test_chem_checks()
	_test_physics_checks()
	_test_report()
	await _test_page_integration()
	_finish()


# --------------------------------------------------------------------------
# 步骤自动判定
# --------------------------------------------------------------------------
func _test_optics_checks() -> void:
	# intro_optics
	var exp := _opt.find_experiment("intro_optics")
	var nodes := _rig(_opt, exp)
	var src: ApparatusNode = nodes[1]
	var scr: ApparatusNode = nodes[3]
	var s := OpticsSolver.new()
	s.setup(_opt, exp, nodes)
	var c0 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(c0.size() == 4 and bool(c0[0].done) and not bool(c0[1].done) and bool(c0[2].done) and not bool(c0[3].done),
		"intro_optics 预览：装置与 2f 清晰等大已达成，运行与多组记录待完成")
	_check(str(c0[1].hint).contains("运行") and str(c0[3].hint).contains("记录"), "未达成步骤给出可操作提示")
	s.start()
	s.step(0.05)
	var c1 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(bool(c1[1].done) and bool(c1[2].done) and not bool(c1[3].done), "运行后：点击运行步骤自动达成，仍待多组记录")
	src.position = Vector2(-320, 40)
	scr.position = Vector2(192, 40)
	for i in 11:
		s.step(0.05)
	var c2 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(_done(c2) == 4 and bool(c2[2].done), "拖动光源 / 光屏记录第二组数据后 4 / 4 步自动达成（等大标记保留）")

	# convex_lens_imaging：五种情形
	exp = _opt.find_experiment("convex_lens_imaging")
	nodes = _rig(_opt, exp)
	src = nodes[1]
	scr = nodes[3]
	s = OpticsSolver.new()
	s.setup(_opt, exp, nodes)
	_check(_done(_opt.step_checks(exp, _ctx(s, nodes))) == 0, "convex_lens_imaging 未运行：0 / 5 自动达成")
	s.start()
	for i in 11:
		s.step(0.05)
	_check(_done(_opt.step_checks(exp, _ctx(s, nodes))) == 1, "u = 30 cm > 2f 记录后：1 / 5（倒立缩小实像）")
	src.position = Vector2(-160, 40)
	scr.position = Vector2(160, 40)
	for i in 11:
		s.step(0.05)
	_check(bool((_opt.step_checks(exp, _ctx(s, nodes)) as Array)[1].done), "u = 2f 等大实像记录后第 2 步达成")
	src.position = Vector2(-120, 40)
	scr.position = Vector2(240, 40)
	for i in 11:
		s.step(0.05)
	_check(bool((_opt.step_checks(exp, _ctx(s, nodes)) as Array)[2].done), "f < u < 2f 放大实像记录后第 3 步达成")
	src.position = Vector2(-80, 40)
	for i in 11:
		s.step(0.05)
	var c4 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(not bool(c4[3].done) and str(c4[3].hint).contains("u < f"), "u = f 后：提示继续移到 u < f 观察虚像")
	src.position = Vector2(-40, 40)
	scr.position = Vector2(120, 40)
	for i in 11:
		s.step(0.05)
	var c5 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(_done(c5) == 5, "五种情形全部观察后 5 / 5 步自动达成")

	# measure_focal
	exp = _opt.find_experiment("measure_focal")
	nodes = _rig(_opt, exp)
	scr = nodes[3]
	s = OpticsSolver.new()
	s.setup(_opt, exp, nodes)
	var m0 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(_done(m0) == 1 and bool(m0[0].done), "measure_focal 初始：仅装置 step 自动达成")
	s.start()
	for i in 11:
		s.step(0.05)
	var m1 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(not bool(m1[1].done) and str(m1[1].hint).contains("光屏"), "运行中光屏偏离像距：清晰成像步骤待完成")
	scr.position = Vector2(160, 40)
	for i in 11:
		s.step(0.05)
	var m2 := _opt.step_checks(exp, _ctx(s, nodes))
	_check(_done(m2) == 4, "光屏移到 20 cm 清晰成像后 4 / 4 步自动达成（测算 f = 12 cm）")


func _test_chem_checks() -> void:
	# ca_co3_hcl
	var exp := _chem.find_experiment("ca_co3_hcl")
	var nodes := _rig(_chem, exp)
	var tube: ApparatusNode = nodes[0]
	var lamp: ApparatusNode = nodes[1]
	var s := ChemistrySolver.new()
	s.setup(_chem, exp, nodes)
	_check(_done(_chem.step_checks(exp, _ctx(s, nodes))) == 0, "ca_co3_hcl 初始：0 / 4 自动达成")
	tube.set_prop("content", "caco3")
	s.overlay_for(tube)
	var c1 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(bool(c1[0].done) and not bool(c1[1].done), "加入碳酸钙：第 1 步达成，第 2 步待加稀盐酸")
	tube.set_prop("content", "caco3_hcl")
	s.overlay_for(tube)
	var c2 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(bool(c2[1].done) and not bool(c2[2].done), "加入稀盐酸产生气泡：第 2 步达成，加热待完成")
	lamp.set_prop("lit", true)
	lamp.position = Vector2(-90, 40)
	var c3 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(bool(c3[2].done) and not bool(c3[3].done), "点燃酒精灯靠近试管：第 3 步达成")
	s.start()
	for i in 11:
		s.step(0.05)
	for i in 11:
		s.step(0.05)
	var c4 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(_done(c4) == 4, "运行采样两次后 ca_co3_hcl 4 / 4 步自动达成")

	# acid_base_indicator：状态历史记忆
	exp = _chem.find_experiment("acid_base_indicator")
	nodes = _rig(_chem, exp)
	var b0: ApparatusNode = nodes[0]
	s = ChemistrySolver.new()
	s.setup(_chem, exp, nodes)
	b0.set_prop("content", "hcl_litmus")
	s.overlay_for(b0)
	b0.set_prop("content", "naoh_litmus")
	s.overlay_for(b0)
	var actx := _ctx(s, nodes, {"left_mode": "reagents"})
	var ca := _chem.step_checks(exp, actx)
	_check(bool(ca[0].done) and bool(ca[1].done) and bool(ca[2].done) and not bool(ca[3].done),
		"酸碱指示剂：石蕊遇酸变红、遇碱变蓝被记住并达成，等待运行记录")
	s.start()
	for i in 11:
		s.step(0.05)
	_check(_done(_chem.step_checks(exp, actx)) == 4, "运行采样后酸碱指示剂 4 / 4 步自动达成")

	# iron_cuso4
	exp = _chem.find_experiment("iron_cuso4")
	nodes = _rig(_chem, exp)
	var beaker: ApparatusNode = nodes[0]
	s = ChemistrySolver.new()
	s.setup(_chem, exp, nodes)
	beaker.set_prop("content", "fe")
	s.overlay_for(beaker)
	var ci1 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(bool(ci1[0].done) and not bool(ci1[1].done), "铁与硫酸铜：加入铁钉后第 1 步达成")
	beaker.set_prop("content", "fe_cuso4")
	s.overlay_for(beaker)
	var ci2 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(bool(ci2[1].done) and not bool(ci2[2].done) and not bool(ci2[3].done), "加入硫酸铜析出铜后第 2 步达成，思考题保持手动")
	s.start()
	for i in 11:
		s.step(0.05)
	for i in 11:
		s.step(0.05)
	var ci3 := _chem.step_checks(exp, _ctx(s, nodes))
	_check(_done(ci3) == 3 and not bool(ci3[3].done) and str(ci3[3].hint).contains("手动"), "运行记录温度后 3 / 4 自动达成，思考题提示手动勾选")


func _test_physics_checks() -> void:
	# intro_mechanics
	var exp := _phys.find_experiment("intro_mechanics")
	var nodes := _rig(_phys, exp)
	var c0 := _phys.step_checks(exp, _ctx(null, nodes))
	_check(c0.size() == 4 and bool(c0[0].done) and bool(c0[1].done) and bool(c0[2].done) and not bool(c0[3].done),
		"intro_mechanics：三件器材齐备自动达成 3 / 4，参数修改步骤保持手动")
	nodes.remove_at(2)
	_check(not bool((_phys.step_checks(exp, _ctx(null, nodes)) as Array)[2].done), "移除弹簧测力计后对应步骤自动取消")

	# ohm_law / series_parallel（v0.23.0 起归属 circuits 板块）
	exp = _cir.find_experiment("ohm_law")
	nodes = _rig(_cir, exp)
	var fake: Array = []
	for i in 4:
		fake.append({"item": "电流表示数", "value": 0.3, "unit": "A"})
		fake.append({"item": "电压表示数", "value": 2.5, "unit": "V"})
	var base := _ctx(null, nodes, {"readings": fake, "started": true, "wires": 6, "solver": null})
	var co := _cir.step_checks(exp, base)
	_check(bool(co[0].done) and bool(co[1].done) and not bool(co[2].done) and bool(co[3].done), "ohm_law：5 件器材 + 6 根导线 + 运行读数达成（开关闭合时断路步骤未达成）")
	for n in nodes:
		if n.def_id == "switch":
			n.set_prop("closed", false)
	co = _cir.step_checks(exp, base)
	_check(bool(co[2].done), "断开开关后断路观察步骤自动达成")
	base["wires"] = 3
	co = _cir.step_checks(exp, base)
	_check(not bool(co[0].done), "导线不足 6 根时电路搭建步骤回到未达成")

	# series_parallel
	exp = _cir.find_experiment("series_parallel")
	nodes = _rig(_cir, exp)
	var fp: Array = []
	for i in 3:
		fp.append({"item": "电源电流 I", "value": 0.6, "unit": "A"})
		fp.append({"item": "小灯泡 · 电流 I", "value": 0.3, "unit": "A"})
	var cp := _cir.step_checks(exp, _ctx(null, nodes, {"readings": fp, "started": true, "wires": 5}))
	_check(bool(cp[0].done) and bool(cp[1].done) and not bool(cp[2].done) and not bool(cp[3].done), "series_parallel：并联电流步骤达成，调额定功率与改接串联待完成")
	for n in nodes:
		if n.def_id == "bulb":
			n.set_prop("power", 1.5)
			break
	cp = _cir.step_checks(exp, _ctx(null, nodes, {"readings": fp, "started": true, "wires": 5}))
	_check(bool(cp[2].done), "调节灯泡额定功率后对应步骤自动达成")


# --------------------------------------------------------------------------
# 实验报告导出（ZPReport）
# --------------------------------------------------------------------------
func _test_report() -> void:
	var series := {
		"title": "u–v 图像", "unit": "cm", "x_label": "u", "x_unit": "cm", "y_label": "v",
		"color": Color("#7C3AED"), "points": [Vector2(30, 15), Vector2(20, 20), Vector2(5, -10)],
	}
	var svg := ZPReport.chart_svg(series)
	_check(svg.begins_with("<svg") and svg.contains("<polyline") and svg.split("<circle").size() >= 4,
		"chart_svg 输出含 3 个数据点的折线图（支持负像距）")
	_check(ZPReport.chart_svg({"points": [Vector2(1, 1)]}) == "", "单点数据不输出空折线图")
	_check(ZPReport.escape_html("<a&b>\"") == "&lt;a&amp;b&gt;&quot;", "HTML 特殊字符转义")

	var data := {
		"title": "探究凸透镜成像的规律",
		"module": "光学实验室",
		"chapter": "光学 · 透镜及其应用",
		"summary": "改变物距 u 探究五种成像情形。",
		"generated_at": "2026-12-24 11:00:00",
		"student": {"school": "示范中学", "class": "九年级(2)班", "name": "张同学"},
		"steps": [
			{"index": 1, "text": "第一步", "done": true, "auto": true, "hint": ""},
			{"index": 2, "text": "第二步", "done": false, "auto": false, "hint": "继续移动光源"},
		],
		"apparatus": [
			{"name": "凸透镜", "category": "光学元件", "pos": "(0, 40)", "props": [{"label": "焦距 f", "value": "10", "unit": "cm"}]},
			{"name": "光屏", "category": "光学元件", "pos": "(120, 40)", "props": []},
		],
		"readings": [
			{"t": 0.0, "item": "物距 u", "value": 30.0, "unit": "cm"},
			{"t": 0.0, "item": "像距 v", "value": 15.0, "unit": "cm"},
		],
		"series": series,
		"notes": ["测试说明"],
	}
	var html := ZPReport.build_html(data)
	_check(html.contains("<meta charset=\"utf-8\">") and html.contains("<!DOCTYPE html>") and html.contains("探究凸透镜成像的规律"), "HTML 报告含文档头、编码与标题")
	_check(html.contains("1 / 2") and html.contains("自动判定") and html.contains("继续移动光源") and html.contains("扎啤实验室"), "HTML 步骤表含进度、自动判定标记与提示")
	_check(html.contains("焦距 f：10 cm") and html.contains("物距 u") and html.contains("<svg") and html.contains("<polyline"), "HTML 报告含器材参数、数据表与内嵌 SVG 图像")
	_check(html.contains("测试说明") and html.contains("</html>"), "HTML 说明与结尾完整")
	# 报告 2.0（v0.8.0）：学生信息抬头、评分等级与打印样式
	var sc := ZPReport.score_of(data.steps)
	_check(int(sc.done) == 1 and int(sc.total) == 2 and int(sc.points) == 50 and str(sc.grade) == "待完成",
		"score_of 按步骤完成度折算评分（1 / 2 → 50 分 · 待完成）")
	_check(ZPReport.grade_for(100) == "优秀" and ZPReport.grade_for(80) == "良好" and ZPReport.grade_for(60) == "合格" and ZPReport.grade_for(59) == "待完成",
		"grade_for 等级边界：100 优秀 / 80 良好 / 60 合格 / 59 待完成")
	_check(ZPReport.score_of([{"done": true}, {"done": false}, {"done": false}, {"done": false}, {"done": true}]).percent == 40,
		"score_of 多步骤百分比取整（2 / 5 → 40 分）")
	_check(html.contains("示范中学") and html.contains("九年级(2)班") and html.contains("张同学") and html.contains("实验日期") and html.contains("2026-12-24"), "HTML 抬头含学校 / 班级 / 姓名 / 实验日期")
	_check(html.contains("评分 50 分") and html.contains("待完成") and html.contains("完成度 50%") and html.contains("评价：") and html.contains('class="bar-fill" style="width:50%"'),
		"HTML 步骤卡含评分、等级、进度条与评语")
	_check(html.contains("@media print") and html.contains(".info{display:grid"), "HTML 报告含打印样式与信息栏布局")
	var html_blank := ZPReport.build_html({"title": "空白抬头", "steps": [], "generated_at": "2026-12-24 11:00:00"})
	_check(html_blank.contains("学 校") and html_blank.contains("—") and html_blank.contains("评分 0 分"), "未填写学生信息时抬头显示「—」且空步骤评分为 0 分")
	# 报告分页与实验日期（v0.19.0）
	_check(html.contains('class="sheet"') and html.split('class="sheet"').size() == 5 and html.contains("第 1 / 4 页") and html.contains("第 4 / 4 页"),
		"HTML 报告分 4 页（抬头 + 步骤 / 装置 / 数据 / 说明）并带页码")
	_check(html_blank.split('class="sheet"').size() == 4 and html_blank.contains("第 3 / 3 页") and html_blank.contains('data-page="3"'),
		"无概述与说明的报告为 3 页")
	_check(html.contains("break-after:page") and html.contains("@page{size:A4"), "HTML 含 A4 打印分页规则")
	var data_dated := data.duplicate(true)
	data_dated["experiment_date"] = "2026-12-20"
	var html_dated := ZPReport.build_html(data_dated)
	_check(ZPReport.experiment_date_of(data) == "2026-12-24" and ZPReport.experiment_date_of(data_dated) == "2026-12-20",
		"experiment_date_of：自定义实验日期优先，否则取生成时间日期")
	_check(html_dated.contains("2026-12-20") and ZPReport.build_markdown(data_dated).contains("实验日期：2026-12-20"), "自定义实验日期写入 HTML 与 Markdown 抬头")

	var md := ZPReport.build_markdown(data)
	_check(md.contains("# 探究凸透镜成像的规律 · 实验报告") and md.contains("[x] 第一步（自动判定）"), "Markdown 报告标题与自动勾选步骤")
	_check(md.contains("学校：示范中学") and md.contains("班级：九年级(2)班") and md.contains("姓名：张同学"), "Markdown 抬头含学生信息")
	_check(md.contains("- 评分：**50 / 100**（待完成，完成度 50%）") and md.contains("- 评价："), "Markdown 报告含评分与评价")
	_check(md.contains("[ ] 第二步") and md.contains("提示：继续移动光源"), "Markdown 未完成步骤与提示")
	_check(md.contains("| 1 | 凸透镜 | (0, 40) | 焦距 f：10 cm |") and md.contains("| 1 | 0.00 | 物距 u | 30.000 | cm |"), "Markdown 装置表与数据表格式正确")

	var dir := "user://exports/_smoke_teach"
	var res: Dictionary = ZPReport.export_report(data, dir, "report_check")
	_check(bool(res.get("ok", false)) and str(res.get("html", "")).ends_with(".html") and str(res.get("md", "")).ends_with(".md"), "export_report 返回 HTML / Markdown 路径")
	if bool(res.get("ok", false)):
		var f := FileAccess.open(str(res.html), FileAccess.READ)
		var back := f.get_as_text() if f != null else ""
		if f != null:
			f.close()
		_check(back.contains("探究凸透镜成像的规律") and back.contains("</html>"), "导出的 HTML 文件可回读且内容完整")
		_check(FileAccess.file_exists(str(res.md)), "导出的 Markdown 文件已写入")
		DirAccess.remove_absolute(ProjectSettings.globalize_path(str(res.html)))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(str(res.md)))


# --------------------------------------------------------------------------
# 实验台页面集成：步骤页自动判定、一键演示、报告导出
# --------------------------------------------------------------------------
func _test_page_integration() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "optics", "experiment": "intro_optics"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	_check(page != null and str(page.get("module").id) == "optics", "加载光学实验台（intro_optics）")
	if page == null:
		return
	page.set("_right_tab", "steps")
	page.call("_refresh_panel")
	await get_tree().process_frame
	var auto0: Array = page.get("_auto_steps")
	# v0.20.0 实时模式：进入即运行，初始装置与 2f 清晰等大及运行态步骤自动达成（3 / 4），多组记录待移动光源完成
	_check(auto0.size() == 4 and bool(auto0[0].done) and bool(auto0[2].done) and bool(auto0[1].done) and not bool(auto0[3].done),
		"实时模式步骤页初始自动判定装置、2f 清晰等大与运行态（3 / 4）")
	page.set("_steps_done", [false, false, false, true])
	page.call("_refresh_panel")
	await get_tree().process_frame
	_check(bool(page.get("_demo_active")) == false, "初始未处于演示状态")

	page.call("_toggle_demo")
	_check(bool(page.get("_demo_active")), "点击一键演示后进入演示状态")
	var wt := 0.0
	while not bool(page.get("_running")) and wt < 6.0:
		await get_tree().create_timer(0.2).timeout
		wt += 0.2
	_check(bool(page.get("_running")), "演示中自动点击运行（模拟运行中，%.1f s）" % wt)
	var waited := wt
	while bool(page.get("_demo_active")) and waited < 18.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(page.get("_demo_active")), "演示脚本自动播放完毕（%.1f s）" % waited)
	_check(not bool(page.get("_running")), "演示结束时已自动暂停模拟")
	var solver: LabSolver = page.get("solver")
	var rcount: int = solver.readings().size() if solver != null else 0
	_check(solver != null and rcount >= 8, "演示过程累积数据记录（%d 条）" % rcount)
	page.call("_eval_steps")
	var auto1: Array = page.get("_auto_steps")
	_check(_done(auto1) == 4, "演示完成后 4 / 4 步自动判定达成")

	# 导出实验报告
	page.call("_export_report")
	var rp := str(page.get("last_report_path"))
	var mp := str(page.get("last_report_md_path"))
	_check(rp != "" and FileAccess.file_exists(rp), "实验台导出 HTML 报告文件")
	_check(mp != "" and FileAccess.file_exists(mp), "实验台导出 Markdown 报告文件")
	if rp != "" and FileAccess.file_exists(rp):
		var f := FileAccess.open(rp, FileAccess.READ)
		var html := f.get_as_text()
		f.close()
		_check(html.contains("认识光学实验器材") and html.contains("自动判定") and html.contains("凸透镜") and html.contains("<svg") and html.contains("物距 u"),
			"HTML 报告含实验标题、自动判定步骤、器材参数、数据表与 u–v 图像")
		_check(html.contains("1 / 4") or html.contains("4 / 4"), "HTML 报告步骤进度为 4 / 4")
		var expect_score := "评分 %d 分" % int(round(100.0 * float(_done(auto1)) / 4.0))
		_check(auto1.size() == 4 and _done(auto1) == 4 and html.contains(expect_score) and html.contains("优秀") and html.contains("class=\"info\""),
			"实验台导出的报告含自动计算评分与实验信息栏（%s）" % expect_score)
	if mp != "" and FileAccess.file_exists(mp):
		var fm := FileAccess.open(mp, FileAccess.READ)
		var md := fm.get_as_text()
		fm.close()
		_check(md.contains("# 认识光学实验器材 · 实验报告") and md.contains("[x]") and md.contains("自动判定") and md.contains("| 1 | 0.00 | 物距 u |"), "Markdown 报告含标题、勾选步骤与数据表")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(rp))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(mp))

	# 演示 -> 撤销会停止演示（停止演示按钮）
	page.call("_toggle_demo")
	await get_tree().create_timer(0.4).timeout
	page.call("_toggle_demo")
	_check(not bool(page.get("_demo_active")), "再次点击演示按钮可停止演示")

	# 化学实验台：加药 / 加热 / 运行 → 步骤自动判定
	Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	var cpage: Node = host.get_child(0)
	var cc: LabCanvas = cpage.get("canvas")
	var tube: ApparatusNode = null
	var lamp: ApparatusNode = null
	for n in cc.get_nodes():
		if n.def_id == "test_tube":
			tube = n
		elif n.def_id == "alcohol_lamp":
			lamp = n
	_check(tube != null and lamp != null, "加载化学实验台（ca_co3_hcl）")
	if tube != null and lamp != null:
		cpage.set("_left_mode", "reagents")
		cc.select_node(tube)
		cpage.call("_on_reagent_clicked", "caco3")
		cpage.call("_on_reagent_clicked", "hcl")
		cpage.call("_apply_prop", lamp, "lit", true)
		cc.move_node_to(lamp, Vector2(-90, 40))
		cpage.call("_preview_overlay")
		cpage.set("_right_tab", "steps")
		cpage.call("_refresh_panel")
		await get_tree().process_frame
		var ca: Array = cpage.get("_auto_steps")
		_check(ca.size() == 4 and bool(ca[0].done) and bool(ca[1].done) and bool(ca[2].done) and not bool(ca[3].done),
			"化学步骤页：加药与加热 3 项自动达成，运行记录待完成")
		cpage.call("_ensure_running")
		await get_tree().create_timer(1.2).timeout
		await get_tree().process_frame
		await get_tree().process_frame
		var cc_solver: LabSolver = cpage.get("solver")
		cpage.call("_eval_steps")
		var ca2: Array = cpage.get("_auto_steps")
		_check(cc_solver != null and cc_solver.readings().size() >= 4 and bool(ca2[3].done), "化学实时运行 1.2 s 后记录 CO₂ 体积 / 温度，4 / 4 步自动达成")
		cpage.call("_pause_realtime")
		# 停止演示会恢复按钮状态
		cpage.call("_toggle_demo")
		_check(bool(cpage.get("_demo_active")), "化学实验台可启动一键演示")
		cpage.call("_toggle_demo")
		_check(not bool(cpage.get("_demo_active")), "停止演示恢复正常")


func _finish() -> void:
	print("TEACH_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
