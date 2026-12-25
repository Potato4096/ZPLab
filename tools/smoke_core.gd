extends Node
## 核心层自检（T03）：验证 Autoload、模块注册表、路由、撤销栈与存档设置。

class Box:
	var x: int = 0

func _ready() -> void:
	var ok := true
	var mods: Array = AppState.get_modules()
	print("CORE modules=", mods.size(), " order=", AppState.module_order)
	var physics: LabModule = AppState.get_module("physics")
	var circuits: LabModule = AppState.get_module("circuits")
	var chemistry: LabModule = AppState.get_module("chemistry")
	var optics: LabModule = AppState.get_module("optics")
	var thermal: LabModule = AppState.get_module("thermal")
	var acoustics: LabModule = AppState.get_module("acoustics")
	ok = ok and physics != null and circuits != null and chemistry != null and optics != null and thermal != null and acoustics != null and mods.size() == 6
	if acoustics != null:
		print("CORE acoustics apparatus=", acoustics.apparatus.size(), " experiments=", acoustics.experiments.size(), " accent=", acoustics.accent.to_html(false), " available=", acoustics.is_available())
		ok = ok and acoustics.is_available() and acoustics.apparatus.size() == 8 and acoustics.experiments.size() >= 5
		ok = ok and acoustics.default_props(acoustics.find_apparatus("bell_jar")).has("air")
		ok = ok and acoustics.default_props(acoustics.find_apparatus("echo_wall")).has("distance")
		ok = ok and acoustics.default_props(acoustics.find_apparatus("noise_source")).has("level")
		ok = ok and acoustics.find_experiment("sound_needs_medium").get("title", "") == "探究声音的传播需要介质"
		ok = ok and acoustics.find_experiment("echo_ranging").get("title", "") == "回声测距与声音的反射"
		ok = ok and acoustics.find_experiment("noise_control").get("title", "") == "探究噪声的强弱与防治"
		ok = ok and acoustics.chapter_order().size() == 4
		ok = ok and ResourceLoader.exists(acoustics.icon) and ResourceLoader.exists("res://assets/apparatus/oscilloscope.svg")
		ok = ok and ResourceLoader.exists("res://assets/apparatus/echo_wall.svg") and ResourceLoader.exists("res://assets/apparatus/sound_meter.svg")
		ok = ok and ResourceLoader.exists("res://assets/apparatus/noise_source.svg") and ResourceLoader.exists("res://assets/apparatus/sound_barrier.svg")
	if thermal != null:
		print("CORE thermal apparatus=", thermal.apparatus.size(), " experiments=", thermal.experiments.size(), " accent=", thermal.accent.to_html(false), " available=", thermal.is_available())
		ok = ok and thermal.is_available() and thermal.apparatus.size() == 8 and thermal.experiments.size() >= 6
		var water_def: Dictionary = thermal.find_apparatus("water_beaker")
		ok = ok and thermal.default_props(water_def).has("mass") and str(water_def.get("vessel", "")) == "beaker"
		ok = ok and thermal.find_experiment("boil_water").get("title", "") == "探究水沸腾时温度变化的特点"
		ok = ok and thermal.find_experiment("melt_ice").get("title", "") == "探究冰熔化时温度的变化规律"
		ok = ok and thermal.find_experiment("bath_water").get("title", "") == "用水浴法加热冰并认识热传递"
		ok = ok and ResourceLoader.exists(thermal.icon) and ResourceLoader.exists("res://assets/apparatus/heater.svg")
	if optics != null:
		print("CORE optics apparatus=", optics.apparatus.size(), " experiments=", optics.experiments.size(), " accent=", optics.accent.to_html(false), " available=", optics.is_available())
		ok = ok and optics.is_available() and optics.apparatus.size() == 8 and optics.experiments.size() >= 6
		var lens_def: Dictionary = optics.find_apparatus("convex_lens")
		ok = ok and not lens_def.is_empty() and optics.default_props(lens_def).has("focal") and optics.find_experiment("convex_lens_imaging").get("title", "") == "探究凸透镜成像的规律"
		var cdef: Dictionary = optics.find_apparatus("concave_lens")
		ok = ok and not cdef.is_empty() and optics.default_props(cdef).has("focal") and not optics.find_apparatus("plane_mirror").is_empty()
		ok = ok and optics.find_experiment("concave_lens_imaging").get("title", "") == "探究凹透镜成像的规律"
		ok = ok and optics.find_experiment("plane_mirror_imaging").get("title", "") == "探究平面镜成像的特点"
		ok = ok and ResourceLoader.exists("res://assets/apparatus/concave_lens.svg") and ResourceLoader.exists("res://assets/apparatus/plane_mirror.svg")
	if physics != null:
		print("CORE physics apparatus=", physics.apparatus.size(), " experiments=", physics.experiments.size(), " available=", physics.is_available())
		ok = ok and physics.apparatus.size() == 3 and physics.experiments.size() >= 2
		ok = ok and physics.categories == ["力学"]
		var def: Dictionary = physics.find_apparatus("inclined_plane")
		ok = ok and not def.is_empty()
		var props: Dictionary = physics.default_props(def)
		ok = ok and props.has("angle") and props.has("friction")
		ok = ok and not physics.find_apparatus("spring_scale").is_empty() and physics.find_experiment("hooke_law").get("title", "") != ""
		ok = ok and physics.find_apparatus("battery").is_empty() and physics.find_experiment("ohm_law").is_empty()
		print("CORE apparatus_in 力学=", physics.apparatus_in("力学").size())
	if circuits != null:
		print("CORE circuits apparatus=", circuits.apparatus.size(), " experiments=", circuits.experiments.size(), " accent=", circuits.accent.to_html(false), " available=", circuits.is_available())
		ok = ok and circuits.is_available() and circuits.categories == ["电学"] and circuits.apparatus.size() == 14 and circuits.experiments.size() >= 3
		ok = ok and not circuits.find_apparatus("battery").is_empty() and circuits.default_props(circuits.find_apparatus("bulb")).has("rated_power")
		for new_id in ["power_supply", "bulb_small", "resistor", "rheostat", "switch_dpdt", "led", "bell", "motor", "fuse"]:
			var nd: Dictionary = circuits.find_apparatus(new_id)
			ok = ok and not nd.is_empty() and ResourceLoader.exists(str(nd.get("icon", "")))
			ok = ok and not (nd.get("terminals", []) as Array).is_empty()
		ok = ok and (circuits.find_apparatus("rheostat").get("terminals", []) as Array).size() == 4
		ok = ok and (circuits.find_apparatus("switch_dpdt").get("terminals", []) as Array).size() == 3
		ok = ok and circuits.find_experiment("intro_circuit").get("title", "") == "认识电学实验器材"
		ok = ok and circuits.find_experiment("ohm_law").get("title", "") == "探究电流与电压、电阻的关系"
		ok = ok and circuits.find_experiment("series_parallel").get("title", "") != ""
		ok = ok and ResourceLoader.exists(circuits.icon) and ResourceLoader.exists("res://assets/icons/circuit.svg")
		ok = ok and ResourceLoader.exists("res://assets/apparatus/battery.svg") and ResourceLoader.exists("res://assets/apparatus/ammeter.svg")
	if chemistry != null:
		print("CORE chemistry apparatus=", chemistry.apparatus.size(), " experiments=", chemistry.experiments.size(), " reagents=", chemistry.reagents.size(), " available=", chemistry.is_available())
		ok = ok and chemistry.is_available() and chemistry.apparatus.size() >= 12 and chemistry.categories.size() == 3 and chemistry.experiments.size() >= 4 and chemistry.reagents.size() >= 8
		var beaker: Dictionary = chemistry.find_apparatus("beaker")
		ok = ok and beaker.has("props") and chemistry.find_reagent("hcl").get("name", "") == "稀盐酸"
		ok = ok and chemistry.default_props(chemistry.find_apparatus("burette")).has("volume")
		ok = ok and not chemistry.find_apparatus("ph_meter").is_empty()
		ok = ok and chemistry.find_experiment("neutralization_titration").get("title", "") == "用 pH 传感器探究酸碱中和反应"
		ok = ok and ResourceLoader.exists("res://assets/apparatus/burette.svg") and ResourceLoader.exists("res://assets/apparatus/ph_meter.svg")

	var h := ZPHistory.new()
	# 注意：GDScript lambda 按值捕获局部变量（含字典/数组的副本），
	# 撤销/重做命令必须操作对象引用（Node/RefCounted 实例）而不是靠捕获的原始变量。
	var box := Box.new()
	h.record("加一", func() -> void: box.x += 1, func() -> void: box.x -= 1)
	(box) # 保持引用
	h.undo()
	h.redo()
	h.undo()
	ok = ok and box.x == 0 and h.can_redo()
	h.redo()
	ok = ok and box.x == 1
	print("CORE history x=", box.x, " undo=", h.undo_label())

	var got: Array = []
	Router.route_changed.connect(func(route: String, params: Dictionary) -> void: got.append([route, params]))
	Router.navigate("library", {"q": "力学"})
	ok = ok and Router.current_route == "library" and got.size() == 1
	print("CORE route=", Router.current_route)

	var before: Variant = AppState.get_setting("show_grid")
	AppState.set_setting("show_grid", not bool(before))
	var after: Variant = AppState.get_setting("show_grid")
	ok = ok and after == (not bool(before))
	AppState.set_setting("show_grid", before)
	ok = ok and AppState.get_setting("show_grid") == before
	print("CORE settings persisted=", FileAccess.file_exists("user://settings.cfg"))

	print("CORE_RESULT ", "OK" if ok else "FAIL")
	get_tree().quit(0 if ok else 1)
