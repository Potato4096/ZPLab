class_name ChemAcid
extends "res://modules/chemistry/chem_reagent.gd"
## 酸：电离出 H⁺ 与酸根阴离子（酸根电荷即元数），水溶液显酸性。
## v0.28.0：强酸 / 弱酸由 pKa 参数区分——弱酸按 0.5·(pKa − lg c) 估算 pH（如醋酸 pH ≈ 2.9，不同于同浓度盐酸）；
## oxidizing 属性标记氧化性酸（"dilute" 稀硝酸放 NO，"conc" 浓硝酸放 NO₂），与金属反应不放出 H₂。

var acid_anion_key := ""
var oxidizing := ""       # "" 无氧化性 / "dilute" 稀氧化性酸 / "conc" 浓氧化性酸
var weak := false         # 弱酸（部分电离）
var pka := 0.0            # 弱酸 pKa；> 0 时按 0.5·(pKa − lg c) 计算 ph


func _init(cfg: Dictionary) -> void:
	super(cfg)
	if role == "":
		role = "酸"
	if kind == "":
		kind = "liquid"
	acid_anion_key = str(cfg.get("anion", ""))
	oxidizing = str(cfg.get("oxidizing", ""))
	pka = float(cfg.get("pka", 0.0))
	if pka > 0.0:
		weak = true
		var c := float(cfg.get("conc", 0.1))
		# 弱酸电离平衡近似：[H⁺] = √(Ka·c) → pH = 0.5·(pKa − lg c)
		ph = 0.5 * (pka - log(c) / log(10.0))


func chem_type() -> String:
	return "acid"


func nature() -> String:
	return "acid"


func cation() -> ChemIon:
	return ChemIon.cation("h")


func anion() -> ChemIon:
	return ChemIon.anion(acid_anion_key)
