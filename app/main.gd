extends Control
## 应用入口：应用主题、挂载全局 Modal/Toast 层、监听路由并切换页面。
## v0.34.0（D-088）多 PCK 拆包：主页（home.pck）、实验库（library.pck）、实验台（lab.pck）
## 均不放进 Web 主包。主包只含轻量启动壳与通用框架；进入页面前按需挂载对应页面 PCK。

const ROUTES := {
	"home": "res://ui/pages/home_page.gd",
	"library": "res://ui/pages/library_page.gd",
	"lab": "res://ui/pages/lab_page.gd",
}
const PAGE_LABELS := {
	"home": "主页",
	"library": "实验库",
	"lab": "实验台",
}

@onready var page_host: Control = $PageHost
@onready var modal_layer: CanvasLayer = $ModalLayer
@onready var toast_layer: CanvasLayer = $ToastLayer

var _pages: Dictionary = {}
var _current_route := ""
var _route_seq := 0
var _toast_wrap: CenterContainer
var _toast_panel: PanelContainer

var _splash: Control = null
var _splash_label: Label = null
var _splash_retry: Button = null
var _splash_target: Array = []


func _ready() -> void:
	theme = ZpTheme.build()
	Modal.attach(modal_layer)
	_build_toast_host()
	EventBus.toast_requested.connect(_show_toast)
	Router.route_changed.connect(_on_route_changed)
	_show_splash("正在加载主页资源…")
	Router.navigate("home")
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--zp-shot=") and ResourceLoader.exists("res://tools/qa_shot.gd"):
			var qa = load("res://tools/qa_shot.gd").new()
			qa.name = "QaShot"
			add_child(qa)
			break


func _build_toast_host() -> void:
	_toast_wrap = CenterContainer.new()
	_toast_wrap.theme = theme
	_toast_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_toast_wrap.anchor_right = 1.0
	_toast_wrap.anchor_top = 1.0
	_toast_wrap.anchor_bottom = 1.0
	_toast_wrap.offset_top = -78
	_toast_wrap.offset_bottom = -22
	toast_layer.add_child(_toast_wrap)


## 轻量启动画面（纯通用层组件，不依赖任何页面 PCK；网络异常时给出明确重试入口）。
func _show_splash(status_text: String) -> void:
	if _splash != null and is_instance_valid(_splash):
		_splash_label.text = status_text
		_splash_retry.visible = false
		return
	_splash = Control.new()
	_splash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	page_host.add_child(_splash)
	var bg := ColorRect.new()
	bg.color = ZPPalette.BG
	_splash.add_child(bg)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var center := CenterContainer.new()
	_splash.add_child(center)
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var col := UiKit.vbox(14)
	center.add_child(col)
	var logo_wrap := CenterContainer.new()
	col.add_child(logo_wrap)
	var logo := TextureRect.new()
	logo.texture = UiKit.tex("res://assets/brand/logo.svg")
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	logo.custom_minimum_size = Vector2(64, 64)
	logo_wrap.add_child(logo)
	var title := UiKit.label("扎啤实验室", "H1")
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(title)
	_splash_label = UiKit.label(status_text, "Caption")
	_splash_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(_splash_label)
	_splash_retry = UiKit.btn("重新加载", "play", "Primary")
	_splash_retry.visible = false
	_splash_retry.pressed.connect(func() -> void:
		_splash_retry.visible = false
		_splash_label.text = "正在重新加载…"
		if _splash_target.size() == 2:
			Router.navigate(str(_splash_target[0]), _splash_target[1] as Dictionary)
	)
	col.add_child(_splash_retry)


func _fail_splash(message: String, route: String, params: Dictionary) -> void:
	_splash_target = [route, params]
	if _splash == null or not is_instance_valid(_splash):
		_show_splash(message)
	_splash_label.text = message
	_splash_retry.visible = true


func _clear_splash() -> void:
	if _splash != null and is_instance_valid(_splash):
		if _splash.get_parent() != null:
			_splash.get_parent().remove_child(_splash)
		_splash.queue_free()
	_splash = null
	_splash_label = null
	_splash_retry = null


func _need_module(module_id: String) -> bool:
	var m := AppState.get_module(module_id)
	return m == null or m.is_catalog_stub


func _fetch_module_async(module_id: String, state: Dictionary) -> void:
	state["ok"] = await AppState.ensure_module_ready(module_id)
	state["done"] = true


func _on_route_changed(route: String, params: Dictionary) -> void:
	if not ROUTES.has(route):
		return
	_route_seq += 1
	var my_seq := _route_seq
	# 并行拉取：目标页面 PCK 与目标学科模块 PCK 互不依赖，同时下载减少总等待时间。
	var target_module := str(params.get("module", ""))
	var mod_state := {"done": true, "ok": true}
	if target_module != "" and _need_module(target_module):
		mod_state["done"] = false
		mod_state["ok"] = false
		_fetch_module_async(target_module, mod_state)

	if not ResourceLoader.exists(ROUTES[route]):
		if _current_route == "" or _splash != null:
			_show_splash("正在加载%s资源…" % str(PAGE_LABELS.get(route, "")))
		else:
			EventBus.toast("正在加载%s资源包…" % str(PAGE_LABELS.get(route, "")))
		var ok: bool = await AppState.ensure_page_ready(route, ROUTES[route])
		if my_seq != _route_seq:
			return
		if not ok or not ResourceLoader.exists(ROUTES[route]):
			if _current_route == "" or _splash != null:
				_fail_splash("%s资源包下载失败，请检查网络后点击重试" % str(PAGE_LABELS.get(route, "")), route, params)
			else:
				EventBus.toast("%s资源包加载失败，请检查网络后重试" % str(PAGE_LABELS.get(route, "")))
			return

	# 页面就绪后等学科模块就绪（若该路由指定了学科模块）
	var waited := 0.0
	while not bool(mod_state.get("done", true)) and waited < 70.0:
		await get_tree().process_frame
		waited += get_process_delta_time()
	if my_seq != _route_seq:
		return
	if not bool(mod_state.get("ok", true)):
		if _current_route == "" or _splash != null:
			_fail_splash("学科资源包加载失败，请检查网络后点击重试", route, params)
		else:
			EventBus.toast("学科资源包加载失败，请检查网络后重试")
		return
	if route == "lab" and not ResourceLoader.exists(ROUTES[route]):
		EventBus.toast("实验台正在搭建中，稍后开放")
		return
	_clear_splash()
	_current_route = route
	var page: Control = _pages.get(route, null)
	var reused := page != null
	if page == null:
		var script = load(ROUTES[route])
		if script == null:
			return
		page = script.new()
		_pages[route] = page
	_show_page(page, params)
	# 页面缓存复用（v0.11.0）：再次进入时通知页面刷新动态内容（如主页 / 实验库的学习进度）
	if reused and page.has_method("on_shown"):
		page.call("on_shown")


func _show_page(page: Control, params: Dictionary) -> void:
	for c in page_host.get_children():
		if c != page:
			page_host.remove_child(c)
	if not page_host.get_children().has(page):
		page_host.add_child(page)
	page.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if page.has_method("setup"):
		page.call("setup", params)
	if AppState.get_setting("animations", true):
		page.modulate = Color(1, 1, 1, 0)
		create_tween().tween_property(page, "modulate:a", 1.0, 0.16)
	else:
		page.modulate = Color.WHITE
	page.mouse_filter = Control.MOUSE_FILTER_STOP


func _show_toast(text: String) -> void:
	if text == "":
		return
	if _toast_panel != null and is_instance_valid(_toast_panel):
		_toast_panel.queue_free()
		_toast_panel = null
	var panel := PanelContainer.new()
	panel.theme_type_variation = "Toast"
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var row := UiKit.hbox(8)
	panel.add_child(row)
	row.add_child(UiKit.icon("info", ZPPalette.AMBER_LIGHT, 16))
	row.add_child(UiKit.label(text, "OnDark"))
	_toast_wrap.add_child(panel)
	_toast_panel = panel
	if AppState.get_setting("animations", true):
		panel.modulate = Color(1, 1, 1, 0)
		var tw := create_tween()
		tw.tween_property(panel, "modulate:a", 1.0, 0.15)
		tw.tween_interval(1.9)
		tw.tween_property(panel, "modulate:a", 0.0, 0.25)
		tw.tween_callback(panel.queue_free)
	else:
		get_tree().create_timer(2.1).timeout.connect(panel.queue_free)
