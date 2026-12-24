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
	var host: Node = get_parent().get_node_or_null("PageHost")
	match shot:
		"home":
			Router.navigate("home")
		"library":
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
			Router.navigate("lab", {"module": "physics", "experiment": "ohm_law"})
		"lab_open":
			Router.navigate("lab", {"module": "physics", "experiment": "intro_circuit"})
		"lab_parallel":
			Router.navigate("lab", {"module": "physics", "experiment": "series_parallel"})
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
			page.call("_toggle_run")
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
	await _frames(40)
	await RenderingServer.frame_post_draw
	var img: Image = get_viewport().get_texture().get_image()
	var dir_abs := ProjectSettings.globalize_path("res://.godot/qa")
	DirAccess.make_dir_recursive_absolute(dir_abs)
	var path := dir_abs + "/" + shot + ".png"
	var err := img.save_png(path)
	print("QA_SHOT ", path, " err=", err)
	get_tree().quit()


func _frames(n: int) -> void:
	for i in n:
		await get_tree().process_frame
