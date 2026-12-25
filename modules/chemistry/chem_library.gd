class_name ChemLibrary
extends RefCounted
const ChemAcid = preload("res://modules/chemistry/chem_acid.gd")
const ChemBase = preload("res://modules/chemistry/chem_base.gd")
const ChemIndicator = preload("res://modules/chemistry/chem_indicator.gd")
const ChemMetal = preload("res://modules/chemistry/chem_metal.gd")
const ChemReagent = preload("res://modules/chemistry/chem_reagent.gd")
const ChemSalt = preload("res://modules/chemistry/chem_salt.gd")
const ChemWater = preload("res://modules/chemistry/chem_water.gd")
## 药品库：所有试剂都是独立对象（ChemAcid / ChemBase / ChemSalt / ChemMetal / ChemIndicator / ChemWater）。
##
## 新增一种药品：实例化对应类别的对象并填好现实参数即可（组成离子、溶解性、颜色、指示剂变色表 …），
## 不需要为它与其它药品写任何反应对——ChemRules 会按规则自动推导与它的全部反应。

static var _items: Array = []
static var _map: Dictionary = {}
static var _built := false


static func _ensure() -> void:
	if _built:
		return
	_built = true
	_add(ChemAcid.new({
		"id": "hcl", "name": "稀盐酸", "formula": "HCl", "kind": "liquid", "color": Color("#93C5FD"),
		"desc": "无色酸性溶液，能使紫色石蕊变红，与碳酸钙反应放出二氧化碳。",
		"note": "酸的通性：使石蕊变红、与活泼金属 / 碳酸盐反应。",
		"anion": "cl", "ph": 1.0}))
	_add(ChemAcid.new({
		"id": "h2so4", "name": "稀硫酸", "formula": "H₂SO₄", "kind": "liquid", "color": Color("#BFDBFE"),
		"desc": "无色酸性溶液，能使石蕊变红、酚酞不变色；与锌反应放出氢气，与碳酸钠反应放出二氧化碳。",
		"note": "酸的通性：与活泼金属反应放出氢气、与碳酸盐反应放出二氧化碳。",
		"anion": "so4", "ph": 1.0}))
	_add(ChemBase.new({
		"id": "naoh", "name": "氢氧化钠溶液", "formula": "NaOH", "kind": "liquid", "color": Color("#BAE6FD"),
		"desc": "无色强碱溶液（俗称烧碱、火碱），能使石蕊变蓝、酚酞变红。",
		"note": "碱的通性：使石蕊变蓝、酚酞变红，与硫酸铜生成蓝色沉淀。",
		"state_name": "氢氧化钠溶液（碱性溶液）", "cation": "na", "ph": 13.0}))
	_add(ChemSalt.new({
		"id": "cuso4", "name": "硫酸铜溶液", "formula": "CuSO₄", "kind": "liquid", "color": Color("#38BDF8"),
		"desc": "蓝色溶液，与氢氧化钠反应生成蓝色沉淀，与铁反应析出铜。",
		"note": "蓝色溶液是 Cu²⁺ 的特征颜色。",
		"state_name": "硫酸铜溶液（蓝色）", "cation": "cu", "anion": "so4", "soluble": true, "ph": 4.5, "solubility": 20.0, "solid_name": "硫酸铜晶体"}))
	_add(ChemSalt.new({
		"id": "caco3", "name": "碳酸钙", "formula": "CaCO₃", "kind": "solid", "color": Color("#F1F5F9"),
		"desc": "白色固体（大理石 / 石灰石主要成分），与稀盐酸反应放出二氧化碳。",
		"note": "实验室制取 CO₂ 的常用药品。",
		"state_name": "白色碳酸钙固体", "cation": "ca", "anion": "co3", "soluble": false, "gas_rate": 2.4, "solubility": 0.0014, "solid_name": "碳酸钙固体"}))
	_add(ChemSalt.new({
		"id": "na2co3", "name": "碳酸钠溶液", "formula": "Na₂CO₃", "kind": "liquid", "color": Color("#DBEAFE"),
		"desc": "无色溶液（俗称纯碱、苏打）。向其中逐滴加入稀盐酸，酸不足时无明显现象，酸过量才放出二氧化碳。",
		"note": "滴加顺序不同，现象不同：盐酸不足生成 NaHCO₃，过量才放出 CO₂；碳酸钠溶液显碱性。",
		"cation": "na", "anion": "co3", "soluble": true, "gas_rate": 3.0, "ph": 11.0, "solubility": 21.5, "solid_name": "碳酸钠晶体（纯碱）"}))
	_add(ChemMetal.new({
		"id": "fe", "name": "铁钉", "formula": "Fe", "kind": "solid", "color": Color("#94A3B8"),
		"desc": "银灰色金属固体，能置换出硫酸铜溶液中的铜。",
		"note": "活动性比铜强：Fe + CuSO₄ → FeSO₄ + Cu。",
		"state_name": "银灰色铁钉", "metal": "fe"}))
	_add(ChemMetal.new({
		"id": "zn", "name": "锌粒", "formula": "Zn", "kind": "solid", "color": Color("#CBD5E1"),
		"desc": "银白色金属颗粒，活动性比铁强，能与稀硫酸、稀盐酸反应放出氢气，也能置换出硫酸铜中的铜。",
		"note": "实验室制取氢气的常用金属：Zn + H₂SO₄ → ZnSO₄ + H₂↑。",
		"metal": "zn"}))
	_add(ChemWater.new({
		"id": "water", "name": "蒸馏水", "formula": "H₂O", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "纯净的水，用于溶解固体或稀释溶液。",
		"note": "稀释溶液时通常先加水再缓慢加入试剂。"}))
	_add(ChemIndicator.new({
		"id": "litmus", "name": "紫色石蕊试液", "formula": "石蕊", "kind": "liquid", "color": Color("#8B5CF6"),
		"desc": "酸碱指示剂：遇酸变红，遇碱变蓝，遇中性溶液不变色。",
		"note": "可检验溶液的酸碱性。",
		"effects": {
			"acid": {"name": "石蕊遇酸变红", "color": Color("#EF4444"), "note": "紫色石蕊试液遇酸变红"},
			"neutral": {"name": "石蕊呈紫色", "color": Color("#8B5CF6"), "note": "紫色石蕊试液在中性溶液中呈紫色"},
			"base": {"name": "石蕊遇碱变蓝", "color": Color("#3B82F6"), "note": "紫色石蕊试液遇碱变蓝"},
		}}))
	_add(ChemIndicator.new({
		"id": "phenolphthalein", "name": "无色酚酞试液", "formula": "酚酞", "kind": "liquid", "color": Color("#F1F5F9"),
		"desc": "酸碱指示剂：遇碱变红，遇酸或中性溶液不变色（无色）。",
		"note": "检验碱性溶液常用酚酞。",
		"effects": {
			"base": {"name": "酚酞遇碱变红", "color": Color("#F472B6"), "note": "无色酚酞遇碱变红"},
			"acid": {"name": "酚酞遇酸不变色", "color": Color("#F8FAFC"), "note": "无色酚酞遇酸仍为无色"},
			"neutral": {"name": "酚酞不变色", "color": Color("#F8FAFC"), "note": "无色酚酞在中性溶液中为无色"},
		}}))


static func _add(item: ChemReagent) -> void:
	_items.append(item)
	_map[item.id] = item


## 全部药品对象（按药品库展示顺序）。
static func all() -> Array:
	_ensure()
	return _items.duplicate()


static func get_reagent(reagent_id: String) -> ChemReagent:
	_ensure()
	if _map.has(reagent_id):
		return _map[reagent_id] as ChemReagent
	return null


static func has_reagent(reagent_id: String) -> bool:
	_ensure()
	return _map.has(reagent_id)
