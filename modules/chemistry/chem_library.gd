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
## v0.28.0（C2）：新增硝酸（稀 / 浓，oxidizing 属性）、醋酸（pKa 弱酸）、KOH / 石灰水 / Ba(OH)₂ / 氨水（pKb 弱碱）、
## 11 种盐溶液、镁 / 铝 / 铜 / 银 4 种金属与甲基橙指示剂（共 35 种药品）。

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
	_add(ChemAcid.new({
		"id": "hno3", "name": "稀硝酸", "formula": "HNO₃", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色酸性溶液，具有氧化性：与金属反应不放出氢气，而是生成一氧化氮（NO）气体。",
		"note": "氧化性酸：稀硝酸与金属生成 NO（遇空气变红棕色），浓硝酸生成红棕色 NO₂。",
		"anion": "no3", "ph": 1.0, "oxidizing": "dilute"}))
	_add(ChemAcid.new({
		"id": "hno3conc", "name": "浓硝酸", "formula": "HNO₃", "kind": "liquid", "color": Color("#FDE68A"),
		"desc": "淡黄色浓溶液，氧化性更强：与金属反应放出红棕色有刺激性气味的二氧化氮（NO₂）气体。",
		"note": "强氧化性酸，见光易分解，需避光保存。",
		"anion": "no3", "ph": 0.5, "oxidizing": "conc"}))
	_add(ChemAcid.new({
		"id": "ch3cooh", "name": "醋酸", "formula": "CH₃COOH", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色有刺激性酸味的弱酸（乙酸），只部分电离，同浓度下酸性比盐酸弱得多（pH ≈ 2.9）。",
		"note": "弱酸：电离平衡参数 pKa ≈ 4.76，pH 由 0.5·(pKa − lg c) 估算。",
		"anion": "ch3coo", "pka": 4.76}))
	_add(ChemBase.new({
		"id": "naoh", "name": "氢氧化钠溶液", "formula": "NaOH", "kind": "liquid", "color": Color("#BAE6FD"),
		"desc": "无色强碱溶液（俗称烧碱、火碱），能使石蕊变蓝、酚酞变红。",
		"note": "碱的通性：使石蕊变蓝、酚酞变红，与硫酸铜生成蓝色沉淀。",
		"state_name": "氢氧化钠溶液（碱性溶液）", "cation": "na", "ph": 13.0}))
	_add(ChemBase.new({
		"id": "koh", "name": "氢氧化钾溶液", "formula": "KOH", "kind": "liquid", "color": Color("#BAE6FD"),
		"desc": "无色强碱溶液，性质与氢氧化钠相似：使石蕊变蓝、酚酞变红。",
		"note": "强碱，含 K⁺ 与 OH⁻。",
		"cation": "k", "ph": 13.0}))
	_add(ChemBase.new({
		"id": "caoh2", "name": "澄清石灰水", "formula": "Ca(OH)₂", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "氢氧化钙的饱和稀溶液，显碱性；通入二氧化碳会变浑浊（生成白色碳酸钙沉淀）。",
		"note": "常用来检验二氧化碳；Ca(OH)₂ 微溶，饱和溶液 pH ≈ 12.4。",
		"state_name": "澄清石灰水（氢氧化钙溶液）", "cation": "ca", "ph": 12.4}))
	_add(ChemBase.new({
		"id": "baoh2", "name": "氢氧化钡溶液", "formula": "Ba(OH)₂", "kind": "liquid", "color": Color("#BAE6FD"),
		"desc": "无色强碱溶液，与硫酸根、碳酸根都生成白色沉淀。",
		"note": "强碱，含 Ba²⁺ 与 OH⁻；与可溶性硫酸盐生成不溶于酸的 BaSO₄ 白色沉淀。",
		"cation": "ba", "ph": 13.0}))
	_add(ChemBase.new({
		"id": "nh3h2o", "name": "氨水", "formula": "NH₃·H₂O", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色有刺激性气味的弱碱溶液（氨气的水溶液），部分电离，pH ≈ 11.1。",
		"note": "弱碱：电离平衡参数 pKb ≈ 4.75，pH 由 14 − 0.5·(pKb − lg c) 估算。",
		"state_name": "氨水（弱碱性）", "cation": "nh4", "pkb": 4.75}))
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
	_add(ChemSalt.new({
		"id": "nahco3", "name": "碳酸氢钠溶液", "formula": "NaHCO₃", "kind": "liquid", "color": Color("#DBEAFE"),
		"desc": "无色溶液（俗称小苏打），显弱碱性；与盐酸立即反应放出二氧化碳，比同浓度碳酸钠更剧烈。",
		"note": "HCO₃⁻ 遇酸直接放出 CO₂；受热易分解。",
		"cation": "na", "anion": "hco3", "soluble": true, "gas_rate": 2.8, "ph": 8.3, "solubility": 9.6, "solid_name": "碳酸氢钠晶体（小苏打）"}))
	_add(ChemSalt.new({
		"id": "nacl", "name": "氯化钠溶液", "formula": "NaCl", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色中性溶液（食盐溶液），与硝酸银反应生成白色 AgCl 沉淀。",
		"note": "粗盐提纯的最终产物；溶解度随温度变化不大。",
		"cation": "na", "anion": "cl", "soluble": true, "ph": 7.0, "solubility": 36.0, "solid_name": "氯化钠晶体（食盐）"}))
	_add(ChemSalt.new({
		"id": "kcl", "name": "氯化钾溶液", "formula": "KCl", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色中性溶液，与硝酸银反应生成白色 AgCl 沉淀。",
		"note": "可溶盐，含 K⁺ 与 Cl⁻。",
		"cation": "k", "anion": "cl", "soluble": true, "ph": 7.0, "solubility": 34.0, "solid_name": "氯化钾晶体"}))
	_add(ChemSalt.new({
		"id": "agno3", "name": "硝酸银溶液", "formula": "AgNO₃", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色溶液，见光易分解；与含 Cl⁻ / Br⁻ / I⁻ 的溶液分别生成白色、淡黄色、黄色沉淀。",
		"note": "Ag⁺ 与卤素离子、碳酸根生成难溶沉淀（沉淀颜色由沉淀对象自身属性决定）。",
		"cation": "ag", "anion": "no3", "soluble": true, "ph": 7.0, "solubility": 222.0, "solid_name": "硝酸银晶体"}))
	_add(ChemSalt.new({
		"id": "bacl2", "name": "氯化钡溶液", "formula": "BaCl₂", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色溶液，与可溶性硫酸盐生成不溶于酸的白色 BaSO₄ 沉淀，常用于检验 SO₄²⁻。",
		"note": "含 Ba²⁺ 与 Cl⁻；BaSO₄ 既不溶于水也不溶于酸。",
		"cation": "ba", "anion": "cl", "soluble": true, "ph": 7.0, "solubility": 36.0, "solid_name": "氯化钡晶体"}))
	_add(ChemSalt.new({
		"id": "na2so4", "name": "硫酸钠溶液", "formula": "Na₂SO₄", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色中性溶液，与氯化钡或氢氧化钡反应生成白色 BaSO₄ 沉淀。",
		"note": "可溶硫酸盐，含 Na⁺ 与 SO₄²⁻。",
		"cation": "na", "anion": "so4", "soluble": true, "ph": 7.0, "solubility": 19.5, "solid_name": "硫酸钠晶体"}))
	_add(ChemSalt.new({
		"id": "na2so3", "name": "亚硫酸钠溶液", "formula": "Na₂SO₃", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色溶液，显弱碱性；与稀盐酸反应放出有刺激性气味的二氧化硫（SO₂）气体。",
		"note": "SO₃²⁻ 遇酸分解生成 SO₂；与 Ba²⁺ 生成白色 BaSO₃ 沉淀。",
		"cation": "na", "anion": "so3", "soluble": true, "gas_rate": 2.4, "ph": 9.0, "solubility": 20.0, "solid_name": "亚硫酸钠晶体"}))
	_add(ChemSalt.new({
		"id": "fecl3", "name": "氯化铁溶液", "formula": "FeCl₃", "kind": "liquid", "color": Color("#FBBF24"),
		"desc": "黄色溶液（含 Fe³⁺），与氢氧化钠反应生成红褐色 Fe(OH)₃ 沉淀。",
		"note": "Fe³⁺ 的溶液呈黄色；水解显弱酸性（pH ≈ 2.2），能使紫色石蕊变红。",
		"state_name": "氯化铁溶液（黄色）", "cation": "fe3", "anion": "cl", "soluble": true, "ph": 2.2, "solubility": 92.0, "solid_name": "氯化铁晶体"}))
	_add(ChemSalt.new({
		"id": "feso4", "name": "硫酸亚铁溶液", "formula": "FeSO₄", "kind": "liquid", "color": Color("#86EFAC"),
		"desc": "浅绿色溶液（含 Fe²⁺），与氢氧化钠反应生成白色沉淀（迅速变为灰绿色），与锌反应析出铁。",
		"note": "Fe²⁺ 的溶液呈浅绿色。",
		"state_name": "硫酸亚铁溶液（浅绿色）", "cation": "fe", "anion": "so4", "soluble": true, "ph": 4.5, "solubility": 26.5, "solid_name": "硫酸亚铁晶体"}))
	_add(ChemSalt.new({
		"id": "mgcl2", "name": "氯化镁溶液", "formula": "MgCl₂", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色溶液，与氢氧化钠反应生成白色 Mg(OH)₂ 沉淀。",
		"note": "含 Mg²⁺ 与 Cl⁻。",
		"cation": "mg", "anion": "cl", "soluble": true, "ph": 7.0, "solubility": 55.0, "solid_name": "氯化镁晶体"}))
	_add(ChemSalt.new({
		"id": "nh4so4", "name": "硫酸铵溶液", "formula": "(NH₄)₂SO₄", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "无色溶液（氮肥），与氢氧化钠等碱共热放出有刺激性气味的氨气（NH₃）。",
		"note": "含 NH₄⁺ 与 SO₄²⁻；铵盐与碱反应生成 NH₃·H₂O，受热放出 NH₃。",
		"cation": "nh4", "anion": "so4", "soluble": true, "ph": 5.2, "solubility": 75.0, "solid_name": "硫酸铵晶体"}))
	_add(ChemSalt.new({
		"id": "kmno4", "name": "高锰酸钾溶液", "formula": "KMnO₄", "kind": "liquid", "color": Color("#9333EA"),
		"desc": "紫红色溶液（含 MnO₄⁻），是常见强氧化剂与消毒剂。",
		"note": "MnO₄⁻ 的溶液呈紫红色。",
		"state_name": "高锰酸钾溶液（紫红色）", "cation": "k", "anion": "mno4", "soluble": true, "ph": 7.0, "solubility": 6.4, "solid_name": "高锰酸钾晶体"}))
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
	_add(ChemMetal.new({
		"id": "mg", "name": "镁条", "formula": "Mg", "kind": "solid", "color": Color("#E2E8F0"),
		"desc": "银白色金属，活动性很强，与稀盐酸、稀硫酸剧烈反应放出大量氢气。",
		"note": "活动性顺序：K Ca Na Mg Al Zn Fe (H) Cu Ag；镁在氢前，反应比锌、铁更剧烈。",
		"metal": "mg"}))
	_add(ChemMetal.new({
		"id": "al", "name": "铝片", "formula": "Al", "kind": "solid", "color": Color("#CBD5E1"),
		"desc": "银白色金属片，活动性比锌强，与稀酸反应放出氢气（表面氧化膜会使反应起初较慢）。",
		"note": "在金属活动性顺序中位于镁与锌之间。",
		"metal": "al"}))
	_add(ChemMetal.new({
		"id": "cu", "name": "铜片", "formula": "Cu", "kind": "solid", "color": Color("#D97706"),
		"desc": "紫红色金属片，活动性比氢弱，不与稀盐酸、稀硫酸反应放出氢气；但能与硝酸等氧化性酸反应。",
		"note": "在氢之后，不能置换酸中的氢；能与硝酸反应生成氮氧化物。",
		"metal": "cu"}))
	_add(ChemMetal.new({
		"id": "ag", "name": "银片", "formula": "Ag", "kind": "solid", "color": Color("#E2E8F0"),
		"desc": "银白色金属，活动性很弱，不能与稀盐酸、稀硫酸反应；能与硝酸反应。",
		"note": "在金属活动性顺序中位于铜之后。",
		"metal": "ag"}))
	_add(ChemWater.new({
		"id": "water", "name": "蒸馏水", "formula": "H₂O", "kind": "liquid", "color": Color("#E0F2FE"),
		"desc": "纯净的水，用于溶解固体或稀释溶液。",
		"note": "稀释溶液时通常先加水再缓慢加入试剂。"}))
	_add(ChemIndicator.new({
		"id": "litmus", "name": "紫色石蕊试液", "formula": "石蕊", "kind": "liquid", "color": Color("#8B5CF6"),
		"desc": "酸碱指示剂：遇酸变红，遇中性溶液仍为紫色，遇碱变蓝。",
		"note": "可检验溶液的酸碱性；多区间变色：pH < 5 红、5–8 紫、> 8 蓝。",
		"effects": {
			"acid": {"name": "石蕊遇酸变红", "color": Color("#EF4444"), "note": "紫色石蕊试液遇酸变红"},
			"neutral": {"name": "石蕊呈紫色", "color": Color("#8B5CF6"), "note": "紫色石蕊试液在中性溶液中呈紫色"},
			"base": {"name": "石蕊遇碱变蓝", "color": Color("#3B82F6"), "note": "紫色石蕊试液遇碱变蓝"},
		},
		"ranges": [
			{"max_ph": 5.0, "name": "石蕊遇酸变红", "color": Color("#EF4444"), "note": "pH < 5 时紫色石蕊变红"},
			{"max_ph": 8.0, "name": "石蕊呈紫色", "color": Color("#8B5CF6"), "note": "pH 5–8 时石蕊呈紫色"},
			{"max_ph": 14.0, "name": "石蕊遇碱变蓝", "color": Color("#3B82F6"), "note": "pH > 8 时紫色石蕊变蓝"},
		]}))
	_add(ChemIndicator.new({
		"id": "phenolphthalein", "name": "无色酚酞试液", "formula": "酚酞", "kind": "liquid", "color": Color("#F1F5F9"),
		"desc": "酸碱指示剂：遇碱变红，遇酸或中性溶液不变色（无色）。",
		"note": "检验碱性溶液常用酚酞。",
		"effects": {
			"base": {"name": "酚酞遇碱变红", "color": Color("#F472B6"), "note": "无色酚酞遇碱变红"},
			"acid": {"name": "酚酞遇酸不变色", "color": Color("#F8FAFC"), "note": "无色酚酞遇酸仍为无色"},
			"neutral": {"name": "酚酞不变色", "color": Color("#F8FAFC"), "note": "无色酚酞在中性溶液中为无色"},
		}}))
	_add(ChemIndicator.new({
		"id": "methylorange", "name": "甲基橙试液", "formula": "甲基橙", "kind": "liquid", "color": Color("#F97316"),
		"desc": "酸碱指示剂：pH < 3.1 呈红色，3.1–4.4 呈橙色，pH > 4.4 呈黄色。",
		"note": "变色范围 3.1–4.4，适合区分强酸与中性 / 碱性溶液。",
		"effects": {
			"acid": {"name": "甲基橙遇酸变红", "color": Color("#EF4444"), "note": "pH < 3.1 时甲基橙呈红色"},
			"neutral": {"name": "甲基橙呈黄色", "color": Color("#FACC15"), "note": "中性溶液中甲基橙呈黄色"},
			"base": {"name": "甲基橙遇碱变黄", "color": Color("#FACC15"), "note": "pH > 4.4 时甲基橙呈黄色"},
		},
		"ranges": [
			{"max_ph": 3.1, "name": "甲基橙遇酸变红", "color": Color("#EF4444"), "note": "pH < 3.1 甲基橙呈红色"},
			{"max_ph": 4.4, "name": "甲基橙呈橙色", "color": Color("#F97316"), "note": "pH 3.1–4.4 甲基橙呈橙色"},
			{"max_ph": 14.0, "name": "甲基橙呈黄色", "color": Color("#FACC15"), "note": "pH > 4.4 甲基橙呈黄色"},
		]}))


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
