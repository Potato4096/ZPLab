class_name ChemWater
extends "res://modules/chemistry/chem_reagent.gd"
## 水（溶剂）：不参与反应规则的「核心物质」，只作稀释与溶解介质。


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "水"
	if kind == "":
		kind = "liquid"


func chem_type() -> String:
	return "water"
