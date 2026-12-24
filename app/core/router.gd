extends Node
## 页面路由（Autoload Router）：页面之间只通过路由名与参数字典通信。

signal route_changed(route: String, params: Dictionary)

var current_route: String = ""
var params: Dictionary = {}


func navigate(route: String, new_params: Dictionary = {}) -> void:
	current_route = route
	params = new_params
	route_changed.emit(route, params)


func is_route(route: String) -> bool:
	return current_route == route
