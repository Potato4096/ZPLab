class_name ChemBase
extends "res://modules/chemistry/chem_reagent.gd"
## 碱：电离出金属阳离子（或 NH₄⁺）与 OH⁻，水溶液显碱性；氢氧化物难溶的碱在水中不溶。
## v0.28.0：弱碱（如氨水）由 pKb 参数按 14 − 0.5·(pKb − lg c) 估算 pH；澄清石灰水等可按饱和浓度直接填 ph。

var base_cation_key := ""
var weak := false         # 弱碱（部分电离）
var pkb := 0.0            # 弱碱 pKb；> 0 时按 14 − 0.5·(pKb − lg c) 计算 ph


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "碱"
	if kind == "":
		kind = "liquid"
	base_cation_key = str(cfg.get("cation", ""))
	pkb = float(cfg.get("pkb", 0.0))
	if pkb > 0.0:
		weak = true
		var c := float(cfg.get("conc", 0.1))
		# 弱碱电离平衡近似：[OH⁻] = √(Kb·c) → pOH = 0.5·(pKb − lg c)，pH = 14 − pOH
		ph = 14.0 - 0.5 * (pkb - log(c) / log(10.0))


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
