extends Node
## 全局事件总线（Autoload EventBus）：跨层解耦的信号通道。

signal toast_requested(text: String)
signal setting_changed(key: String, value: Variant)
signal module_registered(module: LabModule)
signal route_ready(route: String)
# v0.11.0：学习进度变化（module_id / experiment_id 为空表示整体清除）
signal progress_changed(module_id: String, experiment_id: String)


func toast(text: String) -> void:
	toast_requested.emit(text)
