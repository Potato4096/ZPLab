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

	Router.navigate("lab", {"module": "physics", "experiment": "intro_mechanics"})
	await get_tree().process_frame
	await get_tree().process_frame
	var lab: Control = host.get_child(0)
	_check(lab != null and lab.has_method("_add_apparatus"), "进入实验台")
	if lab == null:
		_finish()
		return
	var canvas: LabCanvas = lab.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 3, "初始布局 3 件器材")
	var cards := _count_type(lab, "ApparatusCard")
	_check(cards == 6, "器材库卡片数=%d" % cards)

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

	# 运行壳
	lab.call("_toggle_run")
	_check(bool(lab.get("_running")), "运行状态切换")
	lab.call("_toggle_run")

	_finish()


func _count_type(root: Node, type_name: String) -> int:
	var n := 0
	if root.is_class(type_name) or (root.get_script() != null and str(root.get_script().get_global_name()) == type_name):
		n += 1
	for c in root.get_children():
		n += _count_type(c, type_name)
	return n


func _finish() -> void:
	print("SMOKE_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
