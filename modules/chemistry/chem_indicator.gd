class_name ChemIndicator
extends "res://modules/chemistry/chem_reagent.gd"
## 酸碱指示剂：自带「酸 / 中性 / 碱」三种显色表，按溶液酸碱性查表变色。
## v0.28.0：可另填 ranges 多区间 pH 变色表（如石蕊 pH<5 红 / 5–8 紫 / >8 蓝、甲基橙 <3.1 红 / 3.1–4.4 橙 / >4.4 黄），
## 有 ranges 时优先按溶液 pH 查色（look_ph），否则按酸碱性查表（look）。

var effects: Dictionary = {}   # nature → {"name", "color", "note"}
var ranges: Array = []         # [{max_ph, name, color, note}]，按 max_ph 升序


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "指示剂"
	if kind == "":
		kind = "liquid"
	var ef: Dictionary = cfg.get("effects", {})
	for k in ef:
		var d: Dictionary = ef[k] as Dictionary
		effects[str(k)] = {
			"name": str(d.get("name", name)),
			"color": d.get("color", color),
			"note": str(d.get("note", "")),
		}
	var rgs: Array = cfg.get("ranges", [])
	for r in rgs:
		var rd: Dictionary = r as Dictionary
		ranges.append({
			"max_ph": float(rd.get("max_ph", 14.0)),
			"name": str(rd.get("name", name)),
			"color": rd.get("color", color),
			"note": str(rd.get("note", "")),
		})


func chem_type() -> String:
	return "indicator"


func has_ranges() -> bool:
	return not ranges.is_empty()


## 在指定酸碱性的溶液中呈现的现象（名称 / 颜色 / 说明）。
func look(nature_key: String) -> Dictionary:
	if effects.has(nature_key):
		return (effects[nature_key] as Dictionary).duplicate()
	if effects.has("neutral"):
		return (effects["neutral"] as Dictionary).duplicate()
	return {"name": name, "color": color, "note": note}


## 按溶液 pH 查多区间变色表（未配置 ranges 时退回按酸碱性查表）。
func look_ph(ph: float) -> Dictionary:
	if ranges.is_empty():
		var nk := "acid"
		if ph > 7.2:
			nk = "base"
		elif ph >= 6.8:
			nk = "neutral"
		return look(nk)
	for r in ranges:
		var rd: Dictionary = r as Dictionary
		if ph <= float(rd.get("max_ph", 14.0)):
			return {"name": str(rd.get("name", name)), "color": rd.get("color", color),
				"note": str(rd.get("note", ""))}
	var last: Dictionary = ranges[ranges.size() - 1] as Dictionary
	return {"name": str(last.get("name", name)), "color": last.get("color", color),
		"note": str(last.get("note", ""))}
