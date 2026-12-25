extends SceneTree
## 生成学科模块的轻量元数据目录（app/core/module_catalog_data.gd），供 Web 未下载学科 PCK 时
## 立即渲染主页与实验库（v0.34.0，D-088）。只抽取展示与进度统计所需字段，不含器材完整参数表 / 求解器代码。
## 运行：godot --headless --path . -s res://tools/gen_module_catalog.gd

const SCRIPTS := {
	"physics": "res://modules/physics/physics_module.gd",
	"circuits": "res://modules/circuits/circuits_module.gd",
	"chemistry": "res://modules/chemistry/chemistry_module.gd",
	"optics": "res://modules/optics/optics_module.gd",
	"thermal": "res://modules/thermal/thermal_module.gd",
	"acoustics": "res://modules/acoustics/acoustics_module.gd",
}
const ORDER: Array[String] = ["physics", "circuits", "chemistry", "optics", "thermal", "acoustics"]
const EXP_KEYS := ["id", "title", "chapter", "difficulty", "minutes", "tags", "summary", "steps"]
const APP_KEYS := ["id", "name", "category", "icon"]


func _plain(v: Variant) -> Variant:
	# 转为无类型纯 Array / Dictionary，避免 var_to_str 输出 Array[String](...) 构造调用导致 const 解析失败
	if v is Array:
		var out: Array = []
		for item in v:
			out.append(_plain(item))
		return out
	if v is Dictionary:
		var out_d: Dictionary = {}
		for k in v.keys():
			out_d[k] = _plain(v[k])
		return out_d
	return v


func _initialize() -> void:
	var entries: Array = []
	for mid in ORDER:
		var script = load(SCRIPTS[mid])
		if script == null:
			push_error("无法加载模块脚本：" + SCRIPTS[mid])
			quit(1)
			return
		var m: LabModule = script.new()
		var exps: Array = []
		for e in m.experiments:
			var ed: Dictionary = {}
			for k in EXP_KEYS:
				if e.has(k):
					ed[k] = e[k].duplicate() if e[k] is Array or e[k] is Dictionary else e[k]
			exps.append(ed)
		var apps: Array = []
		for a in m.apparatus:
			var ad: Dictionary = {}
			for k in APP_KEYS:
				if a.has(k):
					ad[k] = a[k]
			apps.append(ad)
		entries.append({
			"id": m.id,
			"name": m.name,
			"short_name": m.short_name,
			"tagline": m.tagline,
			"description": m.description,
			"icon": m.icon,
			"accent": m.accent.to_html(false),
			"status": m.status,
			"categories": _plain(m.categories),
			"chapters": _plain(m.chapter_order()),
			"apparatus": _plain(apps),
			"experiments": _plain(exps),
		})
	var body := "class_name ModuleCatalogData\nextends RefCounted\n## 自动生成的学科模块元数据目录（tools/gen_module_catalog.gd），请勿手改。\n## 首页与实验库在 Web 分包未挂载前据此零网络渲染卡片与进度；模块 PCK 挂载后替换为真实实例。\n\nconst MODULES: Array = %s\n" % var_to_str(entries)
	var f := FileAccess.open("res://app/core/module_catalog_data.gd", FileAccess.WRITE)
	if f == null:
		push_error("写入 module_catalog_data.gd 失败")
		quit(1)
		return
	f.store_string(body)
	f.close()
	print("CATALOG_OK modules=%d bytes=%d" % [entries.size(), body.length()])
	quit(0)
