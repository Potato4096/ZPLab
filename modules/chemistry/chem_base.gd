class_name ChemBase
extends "res://modules/chemistry/chem_reagent.gd"
## 碱：电离出金属阳离子与 OH⁻，水溶液显碱性；氢氧化物难溶的碱在水中不溶。

var base_cation_key := ""


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "碱"
	if kind == "":
		kind = "liquid"
	base_cation_key = str(cfg.get("cation", ""))


func chem_type() -> String:
	return "base"


func nature() -> String:
	return "base"


func cation() -> ChemIon:
	return ChemIon.cation(base_cation_key)


func anion() -> ChemIon:
	return ChemIon.anion("oh")


func is_soluble() -> bool:
	var cat := cation()
	if cat == null:
		return false
	return cat.hydroxide_precipitate().is_empty()
