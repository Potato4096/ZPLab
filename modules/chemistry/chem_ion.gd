class_name ChemIon
extends RefCounted
## 化学离子（阳离子 / 阴离子）独立模型。
##
## 现实规则参数化：电荷、元素式、金属活动性（H = 2.0 为基准）、析氢速率、溶液 / 沉淀颜色、
## 难溶物表（氢氧化物 / 碳酸盐 …）、微溶阴离子（如 Ca²⁺ 与 SO₄²⁻ 生成微溶的 CaSO₄）都作为离子自身的属性。
## 添加新离子只需在 ION_DEFS 里登记参数，反应规则（ChemRules）会自动适用于所有含该离子的试剂。

const ION_DEFS := {
	"cations": {
		"h": {"name": "氢", "formula": "H", "symbol": "H⁺", "charge": 1, "activity": 2, "h2_rate": 0.0,
			"metal_name": "氢气", "solution_color": Color("#E0F2FE"), "deposit_color": Color("#E2E8F0"),
			"deposit_name": ""},
		"na": {"name": "钠", "formula": "Na", "symbol": "Na⁺", "charge": 1, "activity": 6, "h2_rate": 0.0,
			"metal_name": "钠", "solution_color": Color("#E0F2FE"), "deposit_color": Color("#CBD5E1"),
			"deposit_name": "银白色物质"},
		"k": {"name": "钾", "formula": "K", "symbol": "K⁺", "charge": 1, "activity": 6.5, "h2_rate": 0.0,
			"metal_name": "钾", "solution_color": Color("#E0F2FE"), "deposit_color": Color("#CBD5E1"),
			"deposit_name": "银白色物质"},
		"ca": {"name": "钙", "formula": "Ca", "symbol": "Ca²⁺", "charge": 2, "activity": 5, "h2_rate": 0.0,
			"metal_name": "钙", "solution_color": Color("#E0F2FE"), "deposit_color": Color("#E2E8F0"),
			"deposit_name": "银白色物质",
			"precipitates": {"co3": {"name": "白色沉淀", "color": Color("#F8FAFC")}},
			"slightly_soluble": {"so4": 0.65}},
		"cu": {"name": "铜", "formula": "Cu", "symbol": "Cu²⁺", "charge": 2, "activity": 1, "h2_rate": 0.0,
			"metal_name": "铜", "solution_color": Color("#38BDF8"), "deposit_color": Color("#B45309"),
			"deposit_name": "红色物质",
			"precipitates": {
				"oh": {"name": "蓝色絮状沉淀", "color": Color("#2563EB")},
				"co3": {"name": "蓝色沉淀", "color": Color("#2563EB")}}},
		"fe": {"name": "亚铁", "formula": "Fe", "symbol": "Fe²⁺", "charge": 2, "activity": 3, "h2_rate": 1.2,
			"metal_name": "铁", "solution_color": Color("#86EFAC"), "deposit_color": Color("#94A3B8"),
			"deposit_name": "银白色物质",
			"precipitates": {
				"oh": {"name": "白色沉淀（迅速变为灰绿色）", "color": Color("#CBD5E1")},
				"co3": {"name": "白色沉淀", "color": Color("#94A3B8")}}},
		"zn": {"name": "锌", "formula": "Zn", "symbol": "Zn²⁺", "charge": 2, "activity": 4, "h2_rate": 2.8,
			"metal_name": "锌", "solution_color": Color("#E0F2FE"), "deposit_color": Color("#CBD5E1"),
			"deposit_name": "银白色物质",
			"precipitates": {
				"oh": {"name": "白色沉淀", "color": Color("#F8FAFC")},
				"co3": {"name": "白色沉淀", "color": Color("#F8FAFC")}}},
	},
	"anions": {
		"oh": {"name": "氢氧根离子", "formula": "OH", "symbol": "OH⁻", "charge": 1, "polyatomic": true},
		"cl": {"name": "氯离子", "formula": "Cl", "symbol": "Cl⁻", "charge": 1},
		"no3": {"name": "硝酸根离子", "formula": "NO₃", "symbol": "NO₃⁻", "charge": 1, "polyatomic": true},
		"so4": {"name": "硫酸根离子", "formula": "SO₄", "symbol": "SO₄²⁻", "charge": 2, "polyatomic": true},
		"co3": {"name": "碳酸根离子", "formula": "CO₃", "symbol": "CO₃²⁻", "charge": 2, "weak_acid_root": true, "polyatomic": true},
	},
}

var key := ""
var name := ""
var element := ""         # 元素或原子团式（不带电荷）：H、Na、SO₄ …
var symbol := ""          # 离子符号：H⁺、SO₄²⁻ …
var charge := 1
var is_cation := false

# ---- 阳离子属性（现实参数）----
var activity := 0.0       # 金属活动性（H = 2.0 为基准，越大越活泼）
var h2_rate := 0.0        # 与酸反应放出 H₂ 的速率系数（0 = 不与酸反应放氢气）
var metal_name := ""      # 对应金属单质名称
var solution_color := Color("#E0F2FE")
var deposit_color := Color("#E2E8F0")
var deposit_name := ""    # 被置换析出单质的外观名称
var precipitates: Dictionary = {}          # 难溶物：阴离子 key → {"name": 沉淀名, "color": 颜色}
var slightly_soluble_anions: Dictionary = {}   # 微溶盐：阴离子 key → 反应速率系数（如 CaSO₄ 覆盖钝化）

# ---- 阴离子属性 ----
var weak_acid_root := false   # 弱酸根：其可溶盐溶液水解显碱性
var polyatomic := false       # 多原子离子：在化学式中个数 > 1 时需要括号

static var _registry: Dictionary = {}


static func _ensure() -> void:
	if not _registry.is_empty():
		return
	var cs: Dictionary = ION_DEFS["cations"]
	for k in cs:
		_registry[str(k)] = _build(str(k), true, cs[k] as Dictionary)
	var an: Dictionary = ION_DEFS["anions"]
	for k2 in an:
		_registry[str(k2)] = _build(str(k2), false, an[k2] as Dictionary)


static func _build(ion_key: String, cation: bool, d: Dictionary) -> ChemIon:
	var ion := ChemIon.new()
	ion.key = ion_key
	ion.is_cation = cation
	ion.name = str(d.get("name", ""))
	ion.element = str(d.get("formula", ""))
	ion.symbol = str(d.get("symbol", ""))
	ion.charge = int(d.get("charge", 1))
	ion.activity = float(d.get("activity", 0.0))
	ion.h2_rate = float(d.get("h2_rate", 0.0))
	ion.metal_name = str(d.get("metal_name", ""))
	ion.solution_color = d.get("solution_color", Color("#E0F2FE"))
	ion.deposit_color = d.get("deposit_color", Color("#E2E8F0"))
	ion.deposit_name = str(d.get("deposit_name", ""))
	ion.weak_acid_root = bool(d.get("weak_acid_root", false))
	ion.polyatomic = bool(d.get("polyatomic", false))
	var ps: Dictionary = d.get("precipitates", {})
	for pk in ps:
		var p: Dictionary = ps[pk] as Dictionary
		ion.precipitates[str(pk)] = {"name": str(p.get("name", "沉淀")),
			"color": p.get("color", Color("#2563EB"))}
	var ss: Dictionary = d.get("slightly_soluble", {})
	for sk in ss:
		ion.slightly_soluble_anions[str(sk)] = float(ss[sk])
	return ion


static func get_ion(ion_key: String) -> ChemIon:
	_ensure()
	if _registry.has(ion_key):
		return _registry[ion_key] as ChemIon
	return null


static func cation(ion_key: String) -> ChemIon:
	return get_ion(ion_key)


static func anion(ion_key: String) -> ChemIon:
	return get_ion(ion_key)


static func has_ion(ion_key: String) -> bool:
	_ensure()
	return _registry.has(ion_key)


## 该阳离子与某阴离子形成的难溶物（空字典 = 可溶）。
func precipitate_with(anion_key: String) -> Dictionary:
	if precipitates.has(anion_key):
		return precipitates[anion_key] as Dictionary
	return {}


func hydroxide_precipitate() -> Dictionary:
	return precipitate_with("oh")


func carbonate_precipitate() -> Dictionary:
	return precipitate_with("co3")


## 该阳离子与某阴离子生成的盐是否微溶（微溶则返回速率系数 < 1，否则 1.0）。
func slightly_soluble_factor(anion_key: String) -> float:
	if slightly_soluble_anions.has(anion_key):
		return float(slightly_soluble_anions[anion_key])
	return 1.0
