extends Node
## 应用状态（Autoload AppState）：设置持久化与学科模块注册表。

const SETTINGS_PATH := "user://settings.cfg"
# v0.11.0：学习进度独立存档（不写入 settings.cfg），键为 "module_id/experiment_id"
const PROGRESS_PATH := "user://progress.cfg"
const APP_VERSION := "0.34.0"
# 学科模块脚本路径：桌面/编辑器直接从本地加载；Web 导出主包不含这些脚本，按需挂载模块 PCK 后加载（D-071）
const MODULE_SCRIPT_PATHS := {
	"physics": "res://modules/physics/physics_module.gd",
	"circuits": "res://modules/circuits/circuits_module.gd",
	"chemistry": "res://modules/chemistry/chemistry_module.gd",
	"optics": "res://modules/optics/optics_module.gd",
	"thermal": "res://modules/thermal/thermal_module.gd",
	"acoustics": "res://modules/acoustics/acoustics_module.gd",
}
const MODULE_LOAD_ORDER: Array[String] = ["physics", "circuits", "chemistry", "optics", "thermal", "acoustics"]

const DEFAULTS := {
	"show_grid": true,
	"snap_to_grid": true,
	"animations": true,
	# v0.8.0：实验报告抬头信息（学校 / 班级 / 姓名），留空时报告显示「—」
	"school": "",
	"student_class": "",
	"student_name": "",
	# v0.19.0：实验报告「实验日期」留空时取报告生成当天，填写后按填写值显示（如 2026-12-24）
	"experiment_date": "",
}

var settings: Dictionary = {}
var modules: Dictionary = {}
var module_order: Array[String] = []
## 学习进度：module_id/experiment_id → {steps, total, completed, updated_at}
var progress: Dictionary = {}
## 上次进入的实验（v0.12.0，「继续上次实验」）：{module, experiment, at}，与进度同存 progress.cfg
var last_experiment: Dictionary = {}
var _pack_loader: Node = null


func _ready() -> void:
	reload_settings()
	reload_progress()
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
	_pack_loader = preload("res://app/core/pack_loader.gd").new()
	_pack_loader.name = "PackLoader"
	add_child(_pack_loader)
	for mid in MODULE_LOAD_ORDER:
		if _register_module_script(mid):
			continue
		# 学科脚本不在本地（Web 分包）：先用内置元数据目录注册展示桩，不立即下载任何学科 PCK。
		# 只有真正进入某板块实验（ensure_module_ready）时才按需拉取并挂载对应模块包。
		_register_catalog_stub(mid)


func _register_module_script(module_id: String) -> bool:
	if not MODULE_SCRIPT_PATHS.has(module_id):
		return false
	if modules.has(module_id) and not (modules[module_id] as LabModule).is_catalog_stub:
		return true
	var path: String = MODULE_SCRIPT_PATHS[module_id]
	if not ResourceLoader.exists(path):
		return false
	var script := load(path)
	if script == null or not script.can_instantiate():
		return false
	var m: Variant = script.new()
	if m is LabModule and (m as LabModule).id != "":
		register_module(m)
		return true
	return false


func _register_catalog_stub(module_id: String) -> void:
	if modules.has(module_id) and not (modules[module_id] as LabModule).is_catalog_stub:
		return
	for entry in ModuleCatalogData.MODULES:
		if not (entry is Dictionary) or str(entry.get("id", "")) != module_id:
			continue
		var stub := LabModule.new()
		stub.id = module_id
		stub.name = str(entry.get("name", module_id))
		stub.short_name = str(entry.get("short_name", module_id))
		stub.tagline = str(entry.get("tagline", ""))
		stub.description = str(entry.get("description", ""))
		stub.icon = str(entry.get("icon", ""))
		stub.accent = Color(str(entry.get("accent", "2563eb")))
		stub.status = str(entry.get("status", "available"))
		stub.categories.clear()
		stub.categories.assign(entry.get("categories", []))
		stub.apparatus.clear()
		stub.apparatus.assign(entry.get("apparatus", []))
		stub.experiments.clear()
		stub.experiments.assign(entry.get("experiments", []))
		stub.catalog_chapters = (entry.get("chapters", []) as Array).duplicate()
		stub.is_catalog_stub = true
		modules[module_id] = stub
		if not module_order.has(module_id):
			module_order.append(module_id)
		EventBus.module_registered.emit(stub)
		return


## 按需确保页面 PCK 已挂载（Web 分包：home / library / lab；桌面与编辑器本地直接存在立即返回）。
func ensure_page_ready(page_id: String, script_path: String) -> bool:
	if ResourceLoader.exists(script_path):
		return true
	if _pack_loader == null:
		return false
	return await _pack_loader.ensure_script_available(page_id, script_path)


## 确保指定模块的真实脚本已加载注册（目录桩或尚未挂载时会拉取对应 PCK 资源包并原地替换）。
## 跨包依赖顺序：学科模块脚本类型引用了实验台包（lab.pck）中的 ApparatusNode / LabCanvas / SandboxRules，
## 而 lab.pck 本身只依赖主包，因此必须先挂载 lab.pck 再加载学科模块脚本（v0.34.0，D-088）。
func ensure_module_ready(module_id: String) -> bool:
	if modules.has(module_id) and not (modules[module_id] as LabModule).is_catalog_stub:
		return true
	if _pack_loader == null or not MODULE_SCRIPT_PATHS.has(module_id):
		return false
	if not ResourceLoader.exists("res://ui/pages/lab_page.gd"):
		if not await ensure_page_ready("lab", "res://ui/pages/lab_page.gd"):
			return false
	var path: String = MODULE_SCRIPT_PATHS[module_id]
	if await _pack_loader.ensure_script_available(module_id, path):
		_register_module_script(module_id)
	return modules.has(module_id) and not (modules[module_id] as LabModule).is_catalog_stub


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


# --------------------------------------------------------------------------
# 学习进度记忆（v0.11.0）：仅记录步骤完成数与「已完成」标记，持久化到 user://progress.cfg
# --------------------------------------------------------------------------

func reload_progress() -> void:
	progress = {}
	last_experiment = {}
	var cfg := ConfigFile.new()
	if cfg.load(PROGRESS_PATH) != OK:
		return
	for key in (cfg.get_section_keys("progress") if cfg.has_section("progress") else []):
		var val: Variant = cfg.get_value("progress", key)
		if val is Dictionary:
			progress[str(key)] = (val as Dictionary).duplicate()
	# v0.12.0：上次进入的实验（meta 段）
	if cfg.has_section("meta"):
		var lm := str(cfg.get_value("meta", "last_module", ""))
		var le := str(cfg.get_value("meta", "last_experiment", ""))
		var la := str(cfg.get_value("meta", "last_at", ""))
		if lm != "" and le != "":
			last_experiment = {"module": lm, "experiment": le, "at": la}


func _save_progress() -> void:
	if progress.is_empty() and last_experiment.is_empty():
		if FileAccess.file_exists(PROGRESS_PATH):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(PROGRESS_PATH))
		return
	var cfg := ConfigFile.new()
	for k in progress.keys():
		cfg.set_value("progress", str(k), progress[k])
	if not last_experiment.is_empty():
		cfg.set_value("meta", "last_module", str(last_experiment.get("module", "")))
		cfg.set_value("meta", "last_experiment", str(last_experiment.get("experiment", "")))
		cfg.set_value("meta", "last_at", str(last_experiment.get("at", "")))
	cfg.save(PROGRESS_PATH)


func progress_key(module_id: String, experiment_id: String) -> String:
	return "%s/%s" % [module_id, experiment_id]


func get_progress(module_id: String, experiment_id: String) -> Dictionary:
	return progress.get(progress_key(module_id, experiment_id), {})


func has_progress(module_id: String, experiment_id: String) -> bool:
	return progress.has(progress_key(module_id, experiment_id))


## 记录某实验的步骤完成情况；返回进度是否有变化。
## 规则：已完成标记一旦达成即保留；步骤数取历史最大值；仅当步骤数为 0 时不建档。
func record_progress(module_id: String, experiment_id: String, steps_done: int, total: int) -> bool:
	if module_id == "" or experiment_id == "" or total <= 0:
		return false
	var key := progress_key(module_id, experiment_id)
	var old: Dictionary = progress.get(key, {})
	var was_completed := bool(old.get("completed", false))
	var old_total := int(old.get("total", 0))
	var old_steps := int(old.get("steps", 0))
	var done := clampi(steps_done, 0, total)
	if old_total != total and old_total > 0:
		# 实验步骤定义更新：完成标记保留，步骤数按新定义重算
		old_steps = total if was_completed else 0
	var completed := was_completed or done >= total
	var steps := total if completed else maxi(old_steps, mini(done, total))
	if steps <= 0:
		return false
	if old_total == total and old_steps == steps and was_completed == completed:
		return false
	progress[key] = {
		"steps": steps,
		"total": total,
		"completed": completed,
		"updated_at": Time.get_datetime_string_from_system(false, true),
	}
	_save_progress()
	EventBus.progress_changed.emit(module_id, experiment_id)
	return true


## 某板块的进度汇总：completed / started / total（实验数）、steps / total_steps（步骤数）。
func module_progress(module_id: String) -> Dictionary:
	var out := {"completed": 0, "started": 0, "total": 0, "steps": 0, "total_steps": 0}
	var m := get_module(module_id)
	if m == null:
		return out
	for exp in m.experiments:
		var exp_id := str(exp.get("id", ""))
		out.total_steps += (exp.get("steps", []) as Array).size()
		out.total += 1
		var p := get_progress(module_id, exp_id)
		if p.is_empty():
			continue
		out.started += 1
		out.steps += int(p.get("steps", 0))
		if bool(p.get("completed", false)):
			out.completed += 1
	return out


## 全部已开放板块的进度汇总：completed / started / total、steps / total_steps、modules_completed / modules。
func overall_progress() -> Dictionary:
	var out := {
		"completed": 0, "started": 0, "total": 0,
		"steps": 0, "total_steps": 0,
		"modules_completed": 0, "modules": 0,
	}
	for m in available_modules():
		var mp := module_progress(m.id)
		out.modules += 1
		out.completed += int(mp.completed)
		out.started += int(mp.started)
		out.total += int(mp.total)
		out.steps += int(mp.steps)
		out.total_steps += int(mp.total_steps)
		if int(mp.total) > 0 and int(mp.completed) >= int(mp.total):
			out.modules_completed += 1
	return out


## 清除全部学习进度（设置弹窗按钮与测试使用）。
func clear_progress() -> void:
	var had := not progress.is_empty() or not last_experiment.is_empty()
	progress = {}
	last_experiment = {}
	if FileAccess.file_exists(PROGRESS_PATH):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(PROGRESS_PATH))
	if had:
		EventBus.progress_changed.emit("", "")


# --------------------------------------------------------------------------
# 继续上次实验（v0.12.0）：记录最近进入的实验，与进度同存 progress.cfg 的 [meta] 段
# --------------------------------------------------------------------------

## 记录上次进入的实验（仅当模块与实验存在且已开放）；返回是否有变化。
func set_last_experiment(module_id: String, experiment_id: String) -> bool:
	if module_id == "" or experiment_id == "":
		return false
	var m := get_module(module_id)
	if m == null or not m.is_available() or m.find_experiment(experiment_id).is_empty():
		return false
	if str(last_experiment.get("module", "")) == module_id and str(last_experiment.get("experiment", "")) == experiment_id:
		return false
	last_experiment = {
		"module": module_id,
		"experiment": experiment_id,
		"at": Time.get_datetime_string_from_system(false, true),
	}
	_save_progress()
	EventBus.progress_changed.emit(module_id, experiment_id)
	return true


## 上次实验摘要（供主页「继续上次实验」使用）；模块 / 实验已不存在或未开放时返回空字典。
## 返回 {module, experiment, at, title, module_name, module_short, steps, total, completed}。
func get_last_experiment() -> Dictionary:
	if last_experiment.is_empty():
		return {}
	var mid := str(last_experiment.get("module", ""))
	var eid := str(last_experiment.get("experiment", ""))
	var m := get_module(mid)
	if m == null or not m.is_available():
		return {}
	var exp := m.find_experiment(eid)
	if exp.is_empty():
		return {}
	var p := get_progress(mid, eid)
	return {
		"module": mid,
		"experiment": eid,
		"at": str(last_experiment.get("at", "")),
		"title": str(exp.get("title", "")),
		"module_name": m.name,
		"module_short": m.short_name,
		"steps": int(p.get("steps", 0)),
		"total": (exp.get("steps", []) as Array).size(),
		"completed": bool(p.get("completed", false)),
	}
