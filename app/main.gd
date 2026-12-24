extends Control
## 应用入口：应用主题、挂载全局 Modal/Toast 层、监听路由并切换页面。

const ROUTES := {
	"home": "res://ui/pages/home_page.gd",
	"library": "res://ui/pages/library_page.gd",
	"lab": "res://ui/pages/lab_page.gd",
}

@onready var page_host: Control = $PageHost
@onready var modal_layer: CanvasLayer = $ModalLayer
@onready var toast_layer: CanvasLayer = $ToastLayer

var _pages: Dictionary = {}
var _current_route := ""
var _route_seq := 0
var _toast_wrap: CenterContainer
var _toast_panel: PanelContainer


func _ready() -> void:
	theme = ZpTheme.build()
	Modal.attach(modal_layer)
	_build_toast_host()
	EventBus.toast_requested.connect(_show_toast)
	Router.route_changed.connect(_on_route_changed)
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


func _on_route_changed(route: String, params: Dictionary) -> void:
	if not ROUTES.has(route):
		return
	_route_seq += 1
	var my_seq := _route_seq
	var target_module := str(params.get("module", ""))
	if target_module != "" and AppState.get_module(target_module) == null:
		var ok: bool = await AppState.ensure_module_ready(target_module)
		if my_seq != _route_seq:
			return
		if not ok or AppState.get_module(target_module) == null:
			EventBus.toast("学科资源包加载失败，请检查网络后重试")
			return
	if route == "lab" and not ResourceLoader.exists(ROUTES[route]):
		EventBus.toast("实验台正在搭建中，稍后开放")
		return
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
