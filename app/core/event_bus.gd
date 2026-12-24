extends Node
## 全局事件总线（Autoload EventBus）：跨层解耦的信号通道。

signal toast_requested(text: String)
signal setting_changed(key: String, value: Variant)
signal module_registered(module: LabModule)
signal route_ready(route: String)


func toast(text: String) -> void:
	toast_requested.emit(text)
