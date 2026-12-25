extends Node
## 开发辅助挂载守卫（v0.34.0，D-088）：替代直接挂载 godot_ai 插件的 game_helper autoload。
## 本地 / 编辑器调试时存在插件脚本则挂载子节点照常提供 MCP 调试能力；
## Web 导出排除 addons/* 后不报错、零开销跳过，避免 1.6 MB 编辑器插件脚本混入主包。


func _ready() -> void:
	var path := "res://addons/godot_ai/runtime/game_helper.gd"
	if not ResourceLoader.exists(path):
		return
	var scr = load(path)
	if scr != null and scr is Script and (scr as Script).can_instantiate():
		var node: Node = scr.new()
		node.name = "GameHelper"
		add_child(node)
