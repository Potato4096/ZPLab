class_name ChemIndicator
extends "res://modules/chemistry/chem_reagent.gd"
## 酸碱指示剂：自带「酸 / 中性 / 碱」三种显色表，按溶液酸碱性查表变色。

var effects: Dictionary = {}   # nature → {"name", "color", "note"}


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


func chem_type() -> String:
	return "indicator"


## 在指定酸碱性的溶液中呈现的现象（名称 / 颜色 / 说明）。
func look(nature_key: String) -> Dictionary:
	if effects.has(nature_key):
		return (effects[nature_key] as Dictionary).duplicate()
	if effects.has("neutral"):
		return (effects["neutral"] as Dictionary).duplicate()
	return {"name": name, "color": color, "note": note}
