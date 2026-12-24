extends Node
## 应用状态（Autoload AppState）：设置持久化与学科模块注册表。

const SETTINGS_PATH := "user://settings.cfg"
const APP_VERSION := "0.10.0"

const DEFAULTS := {
	"show_grid": true,
	"snap_to_grid": true,
	"animations": true,
	# v0.8.0：实验报告抬头信息（学校 / 班级 / 姓名），留空时报告显示「—」
	"school": "",
	"student_class": "",
	"student_name": "",
}

var settings: Dictionary = {}
var modules: Dictionary = {}
var module_order: Array[String] = []


func _ready() -> void:
	reload_settings()
	_register_builtin()


func reload_settings() -> void:
	settings = DEFAULTS.duplicate()
	var cfg := ConfigFile.new()
	if cfg.load(SETTINGS_PATH) == OK:
		for key in DEFAULTS.keys():
			settings[key] = cfg.get_value("ui", key, DEFAULTS[key])


func get_setting(key: String, fallback: Variant = null) -> Variant:
	return settings.get(key, fallback)


func set_setting(key: String, value: Variant) -> void:
	settings[key] = value
	var cfg := ConfigFile.new()
	cfg.load(SETTINGS_PATH)
	for k in settings.keys():
		cfg.set_value("ui", k, settings[k])
	cfg.save(SETTINGS_PATH)
	EventBus.setting_changed.emit(key, value)


func _register_builtin() -> void:
	register_module(PhysicsModule.new())
	register_module(ChemistryModule.new())
	register_module(OpticsModule.new())
	register_module(ThermalModule.new())
	register_module(AcousticsModule.new())


func register_module(m: LabModule) -> void:
	if m == null or m.id == "":
		return
	modules[m.id] = m
	if not module_order.has(m.id):
		module_order.append(m.id)
	EventBus.module_registered.emit(m)


func get_module(id: String) -> LabModule:
	return modules.get(id, null)


func get_modules() -> Array[LabModule]:
	var out: Array[LabModule] = []
	for id in module_order:
		var m: LabModule = modules.get(id, null)
		if m != null:
			out.append(m)
	return out


func available_modules() -> Array[LabModule]:
	var out: Array[LabModule] = []
	for m in get_modules():
		if m.is_available():
			out.append(m)
	return out
