class_name ChemSalt
extends "res://modules/chemistry/chem_reagent.gd"
## 盐：由阳离子与酸根阴离子构成。溶解性由自身参数给出；可溶性弱酸强碱盐（如 Na₂CO₃）
## 按水解规则显碱性，不需要为每种盐单独标注。

var salt_cation_key := ""
var salt_anion_key := ""
var soluble := true


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "盐"
	salt_cation_key = str(cfg.get("cation", ""))
	salt_anion_key = str(cfg.get("anion", ""))
	soluble = bool(cfg.get("soluble", true))
	if kind == "":
		kind = "liquid" if soluble else "solid"


func chem_type() -> String:
	return "salt"


func is_soluble() -> bool:
	return soluble


func cation() -> ChemIon:
	return ChemIon.cation(salt_cation_key)


func anion() -> ChemIon:
	return ChemIon.anion(salt_anion_key)


## 酸碱性规则：可溶 + 弱酸根 + 强碱阳离子（其氢氧化物可溶）→ 水解显碱性；否则中性。
func nature() -> String:
	if not soluble:
		return "neutral"
	var an := anion()
	var cat := cation()
	if an == null or cat == null:
		return "neutral"
	if an.weak_acid_root and cat.hydroxide_precipitate().is_empty():
		return "base"
	return "neutral"
