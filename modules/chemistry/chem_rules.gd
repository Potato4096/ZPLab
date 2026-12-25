class_name ChemRules
extends RefCounted
const ChemFormula = preload("res://modules/chemistry/chem_formula.gd")
const ChemIon = preload("res://modules/chemistry/chem_ion.gd")
const ChemReaction = preload("res://modules/chemistry/chem_reaction.gd")
const ChemReagent = preload("res://modules/chemistry/chem_reagent.gd")
## 通用化学反应规则：输入试剂对象，按现实化学规律动态推导反应、现象与方程式。
##
## 规则（按优先级）：
##   1. 金属 + 酸 → 盐 + H₂（金属活动性 > H 且有析氢速率）
##   2. 酸 + 碳酸盐 → CO₂（可溶一元碳酸盐逐滴加酸分两步：酸不足 → 碳酸氢盐、无明显现象；过量才放气）
##   3. 酸 + 碱 → 盐 + 水（中和）
##   4. 碱 + 盐 → 氢氧化物难溶才沉淀
##   5. 金属 + 盐 → 活动性强的金属置换出弱的金属
##   6. 碳酸盐 + 盐 → 碳酸盐难溶才沉淀
## 不针对任何具体药品写分支；新试剂只要填好对象属性即自动参与这些规则。

const GAS_CO2 := "CO₂"
const GAS_H2 := "H₂"


## 规则 1：金属 + 酸。
static func metal_and_acid(metal: ChemReagent, acid: ChemReagent) -> ChemReaction:
	var cat := metal.cation()
	var an := acid.anion()
	if cat == null or an == null:
		return null
	var hydrogen = ChemIon.cation("h")
	if hydrogen == null or cat.activity <= hydrogen.activity or cat.h2_rate <= 0.0:
		return null
	var eq := ChemFormula.eq_metal_acid(cat, acid, an)
	var rxn := ChemReaction.new()
	rxn.name = "%s与%s（冒气泡 · H₂）" % [metal.name, acid.name]
	rxn.color = cat.solution_color
	rxn.effect = "bubbles"
	rxn.gas_rate = cat.h2_rate
	rxn.gas_name = GAS_H2
	rxn.note = "%s表面产生大量气泡，气体为 H₂：%s" % [metal.name, eq]
	rxn.kind = "bubbles"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 2：酸 + 碳酸盐（stage = 1 表示可溶一元碳酸盐遇到少量酸，先生成碳酸氢盐）。
static func carbonate_and_acid(carb: ChemReagent, acid: ChemReagent, stage: int) -> ChemReaction:
	var cat := carb.cation()
	var an := acid.anion()
	if cat == null or an == null:
		return null
	var soluble := carb.is_soluble()
	if soluble and stage == 1 and cat.charge == 1:
		var eq1 := ChemFormula.eq_carbonate_stage1(carb, cat, acid, an)
		var r1 := ChemReaction.new()
		r1.name = "%s与少量%s（无明显现象）" % [carb.name, acid.name]
		r1.color = Color("#E0F2FE")
		r1.effect = ""
		r1.gas_rate = 0.0
		r1.gas_name = GAS_CO2
		r1.note = "酸的量不足：%s，暂时无明显现象；继续加酸才会产生气泡" % eq1
		r1.kind = "stage1"
		r1.reacted = true
		r1.equation = eq1
		return r1
	var factor := cat.slightly_soluble_factor(an.key)
	var eq := ChemFormula.eq_carbonate_acid(carb, cat, acid, an)
	var r2 := ChemReaction.new()
	r2.name = "%s与%s（冒气泡 · CO₂）" % [carb.name, acid.name]
	r2.color = Color("#BFDBFE")
	r2.effect = "bubbles"
	r2.gas_rate = carb.gas_rate * factor
	r2.gas_name = GAS_CO2
	var note := ""
	if soluble:
		note = "酸的量已足量（过量），产生大量气泡（CO₂）：%s" % eq
	else:
		note = "产生大量气泡，气体为 CO₂（使澄清石灰水变浑浊）：%s" % eq
		if factor < 1.0:
			note += "；生成的%s微溶，会覆盖在%s表面使反应逐渐变慢，故实验室不用%s与%s反应制取 CO₂" % [
				ChemFormula.salt_formula(cat, an), carb.name, acid.name, carb.name]
	r2.note = note
	r2.kind = "bubbles"
	r2.reacted = true
	r2.equation = eq
	return r2


## 规则 3：酸 + 碱 → 盐 + 水。
static func acid_and_base(acid: ChemReagent, base: ChemReagent) -> ChemReaction:
	var an := acid.anion()
	var cat := base.cation()
	if an == null or cat == null:
		return null
	var eq := ChemFormula.eq_neutralize(acid, an, base, cat)
	if eq == "":
		return null
	var rxn := ChemReaction.new()
	rxn.name = "%s与%s（中和反应）" % [acid.name, base.name]
	rxn.color = Color("#E0F2FE")
	rxn.effect = ""
	rxn.gas_rate = 0.0
	rxn.gas_name = GAS_CO2
	rxn.note = "发生中和反应：%s" % eq
	rxn.kind = "neutral"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 4：碱 + 盐 → 难溶氢氧化物沉淀。
static func base_and_salt(base: ChemReagent, salt: ChemReagent) -> ChemReaction:
	var cat1 := base.cation()
	var cat2 := salt.cation()
	var an := salt.anion()
	if cat1 == null or cat2 == null or an == null:
		return null
	var precip := cat2.hydroxide_precipitate()
	if precip.is_empty():
		return null
	var eq := ChemFormula.eq_base_salt(base, cat1, salt, cat2, an)
	if eq == "":
		return null
	var pname := str(precip.get("name", "沉淀"))
	var rxn := ChemReaction.new()
	rxn.name = pname
	rxn.color = Color("#E0F2FE")
	rxn.effect = "precipitate"
	rxn.precip_color = precip.get("color", Color("#2563EB"))
	rxn.gas_rate = 0.0
	rxn.gas_name = GAS_CO2
	rxn.note = "生成%s：%s" % [pname, eq]
	rxn.kind = "precipitate"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 5：金属 + 盐溶液 → 置换反应。
static func metal_and_salt(metal: ChemReagent, salt: ChemReagent) -> ChemReaction:
	var cat1 := metal.cation()
	var cat2 := salt.cation()
	var an := salt.anion()
	if cat1 == null or cat2 == null or an == null:
		return null
	if cat1.key == cat2.key:
		return null
	if not salt.is_soluble():
		return null
	if cat1.activity <= cat2.activity:
		return null
	var eq := ChemFormula.eq_displacement(cat1, salt, cat2, an)
	if eq == "":
		return null
	var rxn := ChemReaction.new()
	rxn.name = "%s表面析出%s" % [cat1.metal_name, cat2.metal_name]
	rxn.color = cat1.solution_color
	rxn.effect = "copper"
	rxn.precip_color = cat2.deposit_color
	rxn.gas_rate = 0.0
	rxn.gas_name = GAS_CO2
	rxn.note = "%s表面覆盖%s：%s" % [metal.name, cat2.deposit_name, eq]
	rxn.kind = "copper"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 6：碳酸盐 + 盐 → 难溶碳酸盐沉淀。
static func carbonate_and_salt(carb: ChemReagent, salt: ChemReagent) -> ChemReaction:
	var cat1 := carb.cation()
	var cat2 := salt.cation()
	var an := salt.anion()
	if cat1 == null or cat2 == null or an == null:
		return null
	var precip := cat2.carbonate_precipitate()
	if precip.is_empty():
		return null
	var eq := ChemFormula.eq_carbonate_salt(carb, cat1, salt, cat2, an)
	if eq == "":
		return null
	var pname := str(precip.get("name", "沉淀"))
	var rxn := ChemReaction.new()
	rxn.name = pname
	rxn.color = Color("#E0F2FE")
	rxn.effect = "precipitate"
	rxn.precip_color = precip.get("color", Color("#2563EB"))
	rxn.gas_rate = 0.0
	rxn.gas_name = GAS_CO2
	rxn.note = "生成%s：%s" % [pname, eq]
	rxn.kind = "precipitate"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 对一组共存试剂（去掉水与指示剂）按规则优先级寻找可发生的反应；都不满足返回 null。
static func react_core(core: Array, stage: int) -> ChemReaction:
	var acids: Array = []
	var bases: Array = []
	var metals: Array = []
	var carbonates: Array = []
	var salts: Array = []
	for item in core:
		var r := item as ChemReagent
		if r == null:
			continue
		match r.chem_type():
			"acid":
				acids.append(r)
			"base":
				bases.append(r)
			"metal":
				metals.append(r)
			"salt":
				var an := r.anion()
				if an != null and an.key == "co3":
					carbonates.append(r)
				else:
					salts.append(r)
	if not acids.is_empty() and not metals.is_empty():
		for m in metals:
			for a in acids:
				var r1 := metal_and_acid(m as ChemReagent, a as ChemReagent)
				if r1 != null:
					return r1
	if not acids.is_empty() and not carbonates.is_empty():
		return carbonate_and_acid(carbonates[0] as ChemReagent, acids[0] as ChemReagent, stage)
	if not acids.is_empty() and not bases.is_empty():
		return acid_and_base(acids[0] as ChemReagent, bases[0] as ChemReagent)
	if not bases.is_empty() and not salts.is_empty():
		for b in bases:
			for s in salts:
				var r4 := base_and_salt(b as ChemReagent, s as ChemReagent)
				if r4 != null:
					return r4
	if not metals.is_empty() and not salts.is_empty():
		for m2 in metals:
			for s2 in salts:
				var r5 := metal_and_salt(m2 as ChemReagent, s2 as ChemReagent)
				if r5 != null:
					return r5
	if not carbonates.is_empty() and not salts.is_empty():
		for c1 in carbonates:
			for s3 in salts:
				var r6 := carbonate_and_salt(c1 as ChemReagent, s3 as ChemReagent)
				if r6 != null:
					return r6
	return null


## 多种物质共存时溶液最终显酸性 / 碱性 / 中性（按各试剂自身给出的性质，酸与碱共存视为中和）。
static func nature_of(core: Array) -> String:
	var has_acid := false
	var has_base := false
	for item in core:
		var r := item as ChemReagent
		if r == null:
			continue
		var n := r.nature()
		if n == "acid":
			has_acid = true
		elif n == "base":
			has_base = true
	if has_acid and has_base:
		return "neutral"
	if has_acid:
		return "acid"
	if has_base:
		return "base"
	return "neutral"


## --------------------------------------------------------------------------
## 气体属性（v0.27.0 C1 批次 2）：密度（相对空气 = 1）与水溶性，收集方法由通用规则推导，
## 不为「哪种药品制的气体用哪种方法」写死；新增气体只需在 GAS_PROPS 登记参数。
## --------------------------------------------------------------------------
const GAS_PROPS := {
	"CO₂": {"name": "二氧化碳", "formula": "CO₂", "density": 1.53, "water_soluble": 1.0,
		"color": Color("#CBD5E1"), "note": "密度比空气大，能溶于水，用向上排空气法收集"},
	"H₂": {"name": "氢气", "formula": "H₂", "density": 0.09, "water_soluble": 0.02,
		"color": Color("#E0F2FE"), "note": "密度比空气小，难溶于水，用向下排空气法或排水法收集"},
}


## 气体属性查询（未知气体按密度与空气相近、难溶的默认属性处理）。
static func gas_props(gas_name: String) -> Dictionary:
	var base := {"name": gas_name, "formula": gas_name, "density": 1.0, "water_soluble": 0.0,
		"color": Color("#E2E8F0"), "note": ""}
	if not GAS_PROPS.has(gas_name):
		return base
	var d: Dictionary = GAS_PROPS[gas_name] as Dictionary
	for k in d:
		base[k] = d[k]
	return base


## 集气方法通用判定：按气体密度（相对空气）与水溶性决定向上排空气 / 向下排空气 / 排水法。
## inverted = 集气瓶倒放；near_water = 集气瓶放在盛水水槽旁（排水法装置）。
## 返回 {"method": 方法名, "ok": 该装置是否适合收集此气体, "note": 说明}。
static func collect_method(gas_name: String, inverted: bool, near_water: bool) -> Dictionary:
	var gp := gas_props(gas_name)
	var sym := str(gp.get("formula", gas_name))
	var density := float(gp.get("density", 1.0))
	var soluble := float(gp.get("water_soluble", 0.0))
	if near_water:
		if soluble <= 0.3:
			return {"method": "排水法", "ok": true, "note": "%s 难溶于水，可用排水法收集" % sym}
		return {"method": "排水法", "ok": false, "note": "%s 能溶于水，不宜用排水法收集" % sym}
	if inverted:
		if density < 1.0:
			return {"method": "向下排空气法", "ok": true, "note": "%s 密度比空气小，倒放（向下排空气法）收集" % sym}
		return {"method": "向下排空气法", "ok": false, "note": "%s 密度比空气大，应正放（向上排空气法）" % sym}
	if density > 1.0:
		return {"method": "向上排空气法", "ok": true, "note": "%s 密度比空气大，正放（向上排空气法）收集" % sym}
	if density < 1.0:
		return {"method": "向上排空气法", "ok": false, "note": "%s 密度比空气小，应倒放或改用排水法" % sym}
	return {"method": "排空气法", "ok": true, "note": "%s 密度与空气相近，可用排空气法收集" % sym}
