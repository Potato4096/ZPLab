class_name ChemMetal
extends "res://modules/chemistry/chem_reagent.gd"
## 金属单质：活动性、析氢速率等取对应金属阳离子的参数（ChemIon.activity / h2_rate）。

var metal_key := ""


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "金属"
	if kind == "":
		kind = "solid"
	if state_name == "":
		state_name = name
	metal_key = str(cfg.get("metal", ""))


func chem_type() -> String:
	return "metal"


func cation() -> ChemIon:
	return ChemIon.cation(metal_key)


## 金属单质不溶于水（过滤时被滤纸截留）。
func is_soluble() -> bool:
	return false
