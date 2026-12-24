class_name ChemAcid
extends "res://modules/chemistry/chem_reagent.gd"
## 酸：电离出 H⁺ 与酸根阴离子（酸根电荷即元数），水溶液显酸性。

var acid_anion_key := ""


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "酸"
	if kind == "":
		kind = "liquid"
	acid_anion_key = str(cfg.get("anion", ""))


func chem_type() -> String:
	return "acid"


func nature() -> String:
	return "acid"


func cation() -> ChemIon:
	return ChemIon.cation("h")


func anion() -> ChemIon:
	return ChemIon.anion(acid_anion_key)
