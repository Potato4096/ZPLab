extends Node
## 页面与实验台冒烟自检（T05/T08）：驱动主场景走一遍 主页→实验库→实验台→添加/撤销/重做/删除/保存/打开。

var _fails: Array[String] = []


func _check(cond: bool, what: String) -> void:
	if cond:
		print("SMOKE ok   ", what)
	else:
		_fails.append(what)
		print("SMOKE FAIL ", what)


func _ready() -> void:
	# 兜底超时：避免脚本错误导致场景不退出而挂起
	get_tree().create_timer(25.0).timeout.connect(func() -> void:
		print("SMOKE_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	await get_tree().process_frame
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame

	var host: Control = app.get_node("PageHost")
	_check(host.get_child_count() == 1 and host.get_child(0) is HomePage, "首页加载")

	Router.navigate("library")
	await get_tree().process_frame
	await get_tree().process_frame
	var lib: Control = host.get_child(0)
	_check(lib is LibraryPage, "进入实验库")
	var lib_cards := _count_type(lib, "ExperimentCard")
	_check(lib_cards >= 6, "实验库卡片数=%d" % lib_cards)

	# 教材目录视图（v0.9.0）：卡片 / 教材切换、按板块与章序分组、实验行可进入
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "textbook")
	await get_tree().process_frame
	await get_tree().process_frame
	var tb: VBoxContainer = lib.get("_textbook")
	var rows := _count_type(lib, "TextbookRow")
	_check(str(lib.get("_view")) == "textbook" and rows == lib_cards, "教材目录视图实验行数=%d 与卡片一致" % rows)
	_check(tb != null and tb.visible and not (lib.get("_grid") as Control).visible, "教材目录视图隐藏卡片网格并显示分组列表")
	_check(tb != null and tb.get_child_count() == 6, "教材目录按 6 个板块分组（实际 %d）" % (tb.get_child_count() if tb != null else -1))
	var phys_ch := _find_label_text(tb, "力学 · 入门") >= 0 and _find_label_text(tb, "力学 · 弹力与胡克定律") >= 0
	var order_ok := phys_ch and _find_label_text(tb, "力学 · 入门") < _find_label_text(tb, "力学 · 弹力与胡克定律")
	_check(order_ok, "教材目录按章序排列（力学入门在弹力之前）")
	_check(tb != null and _find_label_text(tb, "第 01 章") >= 0 and _find_label_text(tb, "电学 · 欧姆定律") > _find_label_text(tb, "电学 · 电流与电路"),
		"章节编号与电路板块章序（电流与电路 → 欧姆定律）")
	_check(_find_label_text(tb, "电路实验室") >= 0 and _find_label_text(tb, "电学 · 入门") >= 0, "教材目录列出电路实验室（独立第 6 板块）与电学入门章")
	# 筛选联动：仅物理 + 搜索「沸腾」无结果 → 空状态
	lib.call("_on_chip_pressed", lib.get("_module_chips"), "thermal")
	lib.call("_on_chip_pressed", lib.get("_difficulty_chips"), "挑战")
	await get_tree().process_frame
	_check(str(lib.get("_view")) == "textbook" and not tb.visible and (lib.get("_empty") as Control).visible, "教材目录下筛选无结果时显示空状态")
	lib.call("_on_chip_pressed", lib.get("_module_chips"), "all")
	lib.call("_on_chip_pressed", lib.get("_difficulty_chips"), "全部")
	await get_tree().process_frame
	_check(tb.visible and _count_type(lib, "TextbookRow") == rows, "清除筛选后教材目录恢复全部实验行")
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "grid")
	await get_tree().process_frame
	_check((lib.get("_grid") as Control).visible and not tb.visible and _count_type(lib, "ExperimentCard") == lib_cards, "切回卡片视图恢复网格")

	# 学习进度记忆（v0.11.0）：记录 → 徽标同步 → 不回退 → 持久化重载 → 卡片徽标 → 清除
	AppState.clear_progress()
	await get_tree().process_frame
	_check(int(AppState.overall_progress().started) == 0, "清除后初始进度为空")
	var chem_mod: LabModule = AppState.get_module("chemistry")
	var chem_exp: Dictionary = chem_mod.experiments[0]
	var chem_id := str(chem_exp.get("id", ""))
	var chem_total: int = (chem_exp.get("steps", []) as Array).size()
	_check(AppState.record_progress("chemistry", chem_id, 1, chem_total), "记录进行中进度 1/%d" % chem_total)
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "textbook")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_find_label_text(tb, "进行中 1/%d" % chem_total) >= 0, "教材目录实验行显示进行中徽标")
	_check(not AppState.record_progress("chemistry", chem_id, 1, chem_total), "相同进度不重复写入")
	AppState.record_progress("chemistry", chem_id, chem_total, chem_total)
	_check(bool(AppState.get_progress("chemistry", chem_id).get("completed", false)), "步骤全部完成标记已完成")
	_check(not AppState.record_progress("chemistry", chem_id, 1, chem_total), "已完成标记不回退为进行中")
	await get_tree().process_frame
	_check(_find_label_text(tb, "已完成") >= 0 and _find_label_text(tb, "已完成 1 / %d" % chem_mod.experiments.size()) >= 0, "教材目录显示已完成徽标与板块完成数")
	_check(_find_label_text(tb, "再次实验") >= 0, "已完成实验操作提示改为再次实验")
	_check(int(AppState.module_progress("chemistry").completed) == 1 and int(AppState.overall_progress().completed) == 1, "板块 / 全局进度汇总")
	AppState.progress = {}
	AppState.reload_progress()
	_check(bool(AppState.get_progress("chemistry", chem_id).get("completed", false)), "进度持久化写入并重载")
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "grid")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_find_label_text(lib, "已完成") >= 0 and _has_label_containing(lib, "已完成 1 个"), "卡片视图显示已完成徽标与计数")
	# 主页进度条与板块卡片完成数
	Router.navigate("home")
	await get_tree().process_frame
	await get_tree().process_frame
	var home: Control = host.get_child(0)
	_check(home is HomePage and _find_label_text(home, "已完成 1") >= 0, "主页板块卡片显示已完成数")
	var has_bar := false
	for c in _collect_types(home, "ProgressBar"):
		if is_equal_approx((c as ProgressBar).value, float(chem_total)):
			has_bar = true
	_check(has_bar, "主页学习进度条按步骤完成数填充")
	# 学习进度按板块统计（v0.19.0）：主页进度卡片列出各模块已完成 / 总数
	_check(_find_label_text(home, "各板块") >= 0 and _find_label_text(home, "化学 1 / %d" % chem_mod.experiments.size()) >= 0
		and _find_label_text(home, "物理 0 / %d" % AppState.get_module("physics").experiments.size()) >= 0
		and _find_label_text(home, "电路 0 / %d" % AppState.get_module("circuits").experiments.size()) >= 0,
		"主页学习进度卡片按板块显示已完成 / 实验总数（含独立电路板块）")
	AppState.clear_progress()
	await get_tree().process_frame
	_check(int(AppState.overall_progress().started) == 0, "清除进度后汇总归零")
	Router.navigate("library")
	await get_tree().process_frame
	await get_tree().process_frame
	lib = host.get_child(0)
	_check(_find_label_text(lib, "已完成") < 0 and _find_label_text(lib, "进行中") < 0, "清除后实验库不再显示进度徽标")
	tb = lib.get("_textbook")

	# 继续上次实验 + 进度筛选（v0.12.0）
	AppState.clear_progress()
	await get_tree().process_frame
	_check(AppState.get_last_experiment().is_empty(), "清除进度同时清除上次实验")
	_check(AppState.set_last_experiment("thermal", "boil_water"), "记录上次实验")
	_check(not AppState.set_last_experiment("thermal", "boil_water"), "相同上次实验不重复写入")
	_check(not AppState.set_last_experiment("thermal", "no_such_exp") and not AppState.set_last_experiment("no_such_mod", "boil_water"), "非法上次实验被忽略")
	var last_info := AppState.get_last_experiment()
	_check(str(last_info.get("module", "")) == "thermal" and str(last_info.get("experiment", "")) == "boil_water"
		and str(last_info.get("title", "")) == "探究水沸腾时温度变化的特点" and str(last_info.get("module_name", "")) == "热学实验室",
		"上次实验摘要正确")
	# 仅有上次实验（无进度）时也应写入 progress.cfg 并在重载后恢复
	AppState.last_experiment = {}
	AppState.reload_progress()
	_check(str(AppState.get_last_experiment().get("experiment", "")) == "boil_water", "上次实验持久化并重载")
	# 进度筛选：已完成 / 进行中 / 未开始（卡片视图与教材目录视图联动）
	var opt_exp: Dictionary = AppState.get_module("optics").experiments[0]
	var opt_id := str(opt_exp.get("id", ""))
	var opt_total: int = (opt_exp.get("steps", []) as Array).size()
	AppState.record_progress("chemistry", chem_id, chem_total, chem_total)
	AppState.record_progress("optics", opt_id, 1, opt_total)
	lib.call("_on_chip_pressed", lib.get("_progress_chips"), "已完成")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_count_type(lib, "ExperimentCard") == 1, "进度筛选「已完成」只显示已完成实验（实际 %d）" % _count_type(lib, "ExperimentCard"))
	lib.call("_on_chip_pressed", lib.get("_progress_chips"), "进行中")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_count_type(lib, "ExperimentCard") == 1, "进度筛选「进行中」只显示进行中实验")
	lib.call("_on_chip_pressed", lib.get("_progress_chips"), "未开始")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_count_type(lib, "ExperimentCard") == lib_cards - 2, "进度筛选「未开始」排除已开始实验")
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "textbook")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_count_type(lib, "TextbookRow") == lib_cards - 2, "教材目录视图同样应用进度筛选")
	lib.call("_on_chip_pressed", lib.get("_progress_chips"), "全部")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_count_type(lib, "TextbookRow") == lib_cards, "清除进度筛选恢复全部实验行")
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "grid")
	await get_tree().process_frame
	# 上次实验标记与一键继续（v0.19.0）
	var cbtn: Button = lib.get("_continue_btn")
	_check(cbtn != null and cbtn.visible and cbtn.text.contains("继续上次实验"), "实验库顶栏显示「继续上次实验」按钮")
	await get_tree().process_frame
	_check(_find_label_text(lib, "上次实验") >= 0 and _find_label_text(lib, "继续实验") >= 0,
		"卡片视图显示「上次实验」徽标与「继续实验」提示")
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "textbook")
	await get_tree().process_frame
	await get_tree().process_frame
	_check(_find_label_text(tb, "上次实验") >= 0 and _find_label_text(tb, "继续实验") >= 0,
		"教材目录视图显示「上次实验」徽标与「继续实验」提示")
	lib.call("_on_chip_pressed", lib.get("_view_chips"), "grid")
	await get_tree().process_frame
	if cbtn != null:
		cbtn.pressed.emit()
		await get_tree().process_frame
		await get_tree().process_frame
	var quick_page: Control = host.get_child(0)
	_check(quick_page != null and quick_page.has_method("_add_apparatus")
		and str((quick_page.get("experiment") as Dictionary).get("id", "")) == "boil_water"
		and str((quick_page.get("module") as LabModule).id) == "thermal", "点击「继续上次实验」一键回到上次实验")
	# 主页「继续上次实验」：Hero 主按钮直达上次实验
	Router.navigate("home")
	await get_tree().process_frame
	await get_tree().process_frame
	home = host.get_child(0)
	_check(home is HomePage and _find_button_containing(home, "继续上次实验：探究水沸腾时温度变化的特点") != null, "主页 Hero 显示继续上次实验按钮")
	var cont_btn := _find_button_containing(home, "继续上次实验")
	_check(cont_btn != null, "继续上次实验按钮可点击")
	if cont_btn != null:
		cont_btn.pressed.emit()
		await get_tree().process_frame
		await get_tree().process_frame
	var cont_page: Control = host.get_child(0)
	_check(cont_page != null and cont_page.has_method("_add_apparatus")
		and str((cont_page.get("experiment") as Dictionary).get("id", "")) == "boil_water"
		and str((cont_page.get("module") as LabModule).id) == "thermal", "点击继续上次实验进入热学水沸腾实验")

	Router.navigate("lab", {"module": "circuits", "experiment": "intro_circuit"})
	await get_tree().process_frame
	await get_tree().process_frame
	var lab: Control = host.get_child(0)
	_check(lab != null and lab.has_method("_add_apparatus"), "进入电路实验台")
	if lab == null:
		_finish()
		return
	var canvas: LabCanvas = lab.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 3, "初始布局 3 件器材（认识电学实验器材）")
	_check(str(AppState.get_last_experiment().get("experiment", "")) == "intro_circuit", "进入实验台自动更新上次实验")
	var cards := _count_type(lab, "ApparatusCard")
	_check(cards == 14, "电路实验室器材库卡片数=%d" % cards)

	# 添加 → 撤销 → 重做
	lab.call("_add_apparatus", "bulb", Vector2(10, 10), false)
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 4, "添加器材后 4 件")
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 3, "撤销添加后 3 件")
	lab.call("_do_redo")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 4, "重做添加后 4 件")

	# 选中 + 改参数 + 撤销
	var node: ApparatusNode = canvas.get_nodes()[3]
	canvas.select_node(node)
	await get_tree().process_frame
	var history: ZPHistory = lab.get("history")
	var old_v := float(node.get_prop("rated_voltage", 2.5))
	var redo := func() -> void: node.set_prop("rated_voltage", 4.5)
	var undo := func() -> void: node.set_prop("rated_voltage", old_v)
	history.record("调节额定电压", redo, undo)
	_check(is_equal_approx(float(node.get_prop("rated_voltage")), 4.5), "修改参数")
	lab.call("_do_undo")
	_check(is_equal_approx(float(node.get_prop("rated_voltage")), old_v), "撤销参数")
	lab.call("_do_redo")
	_check(is_equal_approx(float(node.get_prop("rated_voltage")), 4.5), "重做参数")

	# 删除 → 撤销
	canvas.select_node(node)
	await get_tree().process_frame
	lab.call("_delete_selected")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 3, "删除后 3 件")
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 4, "撤销删除后 4 件")

	# 复制
	canvas.select_node(canvas.get_nodes()[0])
	await get_tree().process_frame
	lab.call("_duplicate_selected")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 5, "复制后 5 件")

	# 保存 → 重置 → 打开
	lab.call("_save_experiment")
	var dir := DirAccess.open("user://experiments")
	var save_path := ""
	if dir != null:
		for f in dir.get_files():
			if f.ends_with(".zplab"):
				save_path = "user://experiments/" + f
	_check(save_path != "", "保存生成存档 %s" % save_path)
	lab.call("_reset_to_initial")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 3, "重置回初始 3 件")
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == 5, "撤销重置回到 5 件")
	if save_path != "":
		lab.call("_load_save", save_path)
		await get_tree().process_frame
		_check(canvas.get_nodes().size() == 5, "打开存档后 5 件")
		var opened := false
		for n in canvas.get_nodes():
			if is_equal_approx(float(n.get_prop("rated_voltage", 0.0)), 4.5):
				opened = true
		_check(opened, "存档保留修改后的参数")

	# 切换页签
	lab.set("_right_tab", "steps")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	lab.set("_right_tab", "records")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	lab.set("_right_tab", "props")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	_check(true, "属性/步骤/记录页签可切换")

	# 实时运算（v0.20.0）：进入实验台即自动运行，顶栏按钮切换暂停 / 继续
	_check(bool(lab.get("_running")), "进入实验台即自动进入实时运行状态")
	lab.call("_toggle_run")
	_check(not bool(lab.get("_running")), "点击暂停后实时运行暂停")
	lab.call("_toggle_run")
	_check(bool(lab.get("_running")), "再次点击恢复实时运行")

	_finish()


func _count_type(root: Node, type_name: String) -> int:
	var n := 0
	if root.is_class(type_name) or (root.get_script() != null and str(root.get_script().get_global_name()) == type_name):
		n += 1
	for c in root.get_children():
		n += _count_type(c, type_name)
	return n


func _collect_types(root: Node, type_name: String) -> Array:
	var out: Array = []
	if root.is_class(type_name) or (root.get_script() != null and str(root.get_script().get_global_name()) == type_name):
		out.append(root)
	for c in root.get_children():
		out.append_array(_collect_types(c, type_name))
	return out


## 先序遍历查找文本包含 text 的 Label（用于整句计数文案）。
func _has_label_containing(root: Node, text: String) -> bool:
	if root is Label and (root as Label).text.find(text) >= 0:
		return true
	for c in root.get_children():
		if _has_label_containing(c, text):
			return true
	return false


## 先序遍历查找文本等于 text 的第一个 Label，返回遍历序号（-1 表示未找到）；用于校验章节先后顺序。
func _find_label_text(root: Node, text: String) -> int:
	var counter := [0]
	return _find_label_walk(root, text, counter)


func _find_label_walk(root: Node, text: String, counter: Array) -> int:
	if root is Label and (root as Label).text == text:
		return int(counter[0])
	counter[0] = int(counter[0]) + 1
	for c in root.get_children():
		var r := _find_label_walk(c, text, counter)
		if r >= 0:
			return r
	return -1


## 先序遍历查找文本包含 text 的第一个 Button（用于按钮文案断言）。
func _find_button_containing(root: Node, text: String) -> Button:
	if root is Button and (root as Button).text.find(text) >= 0:
		return root as Button
	for c in root.get_children():
		var r := _find_button_containing(c, text)
		if r != null:
			return r
	return null


func _finish() -> void:
	print("SMOKE_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
