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
	if acid.oxidizing != "":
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
	# 碱的阳离子与盐的阴离子也会沉淀时（如 Ba(OH)₂ + CuSO₄），交给通用复分解规则同时写出两种沉淀
	if not cat1.precipitate_with(str(an.key)).is_empty():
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
	if not cat2.displaceable or cat2.metal_name == "" or cat2.activity <= 0.0:
		return null
	if cat1.element == cat2.element:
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


## 规则 0：氧化性酸 + 金属 → 盐 + 水 + 氮氧化物（浓酸放 NO₂、稀酸放 NO），不放出 H₂。
## 是否氧化性酸只看酸对象自身的 oxidizing 属性，是否反应只看金属活动性（activity > 0.1），不写具体金属对。
static func oxidizing_acid_and_metal(metal: ChemReagent, acid: ChemReagent) -> ChemReaction:
	var cat := metal.cation()
	var an := acid.anion()
	if cat == null or an == null or acid.oxidizing == "":
		return null
	if cat.activity <= 0.1:
		return null
	var is_conc: bool = str(acid.oxidizing) == "conc"
	var gas := "NO₂" if is_conc else "NO"
	# 氧化性酸把金属氧化到更高价态（如 Fe → Fe³⁺，由离子自身 higher_ion 属性决定）
	var out_cat := cat
	if cat.higher_ion != "" and ChemIon.has_ion(cat.higher_ion):
		out_cat = ChemIon.cation(cat.higher_ion)
	var eq := ChemFormula.eq_metal_oxidizing(out_cat, acid, an, is_conc)
	if eq == "":
		return null
	var rxn := ChemReaction.new()
	rxn.name = "%s与%s（冒气泡 · %s）" % [metal.name, acid.name, gas]
	rxn.color = out_cat.solution_color
	rxn.effect = "bubbles"
	rxn.gas_rate = 3.0
	rxn.gas_name = gas
	if is_conc:
		rxn.note = "%s与浓%s反应不放出 H₂，生成红棕色有刺激性气味的 %s 气体：%s" % [metal.name, acid.name, gas, eq]
	else:
		rxn.note = "%s与稀%s反应不放出 H₂，生成无色 %s 气体（遇空气变红棕色）：%s" % [metal.name, acid.name, gas, eq]
	rxn.kind = "bubbles"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 1b：酸式碳酸盐（HCO₃⁻）+ 酸 → 正盐 + H₂O + CO₂↑（碳酸氢盐遇酸立即放出 CO₂）。
static func bicarbonate_and_acid(bicarb: ChemReagent, acid: ChemReagent) -> ChemReaction:
	var cat := bicarb.cation()
	var an := acid.anion()
	if cat == null or an == null:
		return null
	var eq := ChemFormula.eq_bicarbonate_acid(bicarb, cat, acid, an)
	if eq == "":
		return null
	var rxn := ChemReaction.new()
	rxn.name = "%s与%s（冒气泡 · CO₂）" % [bicarb.name, acid.name]
	rxn.color = Color("#BFDBFE")
	rxn.effect = "bubbles"
	rxn.gas_rate = bicarb.gas_rate if bicarb.gas_rate > 0.0 else 2.6
	rxn.gas_name = GAS_CO2
	rxn.note = "碳酸氢盐遇酸立即产生大量气泡（CO₂）：%s" % eq
	rxn.kind = "bubbles"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 1c：亚硫酸盐（SO₃²⁻）+ 酸 → 正盐 + H₂O + SO₂↑（生成有刺激性气味的 SO₂）。
static func sulfite_and_acid(sulf: ChemReagent, acid: ChemReagent) -> ChemReaction:
	var cat := sulf.cation()
	var an := acid.anion()
	if cat == null or an == null:
		return null
	var eq := ChemFormula.eq_sulfite_acid(sulf, cat, acid, an)
	if eq == "":
		return null
	var rxn := ChemReaction.new()
	rxn.name = "%s与%s（冒气泡 · SO₂）" % [sulf.name, acid.name]
	rxn.color = Color("#E0F2FE")
	rxn.effect = "bubbles"
	rxn.gas_rate = sulf.gas_rate if sulf.gas_rate > 0.0 else 2.4
	rxn.gas_name = "SO₂"
	rxn.note = "产生有刺激性气味的气体（SO₂）：%s" % eq
	rxn.kind = "bubbles"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 规则 4b：铵盐 + 碱 → 盐 + NH₃↑ + H₂O（NH₄⁺ 与 OH⁻ 的通用规则，共热放出刺激性气味氨气）。
static func ammonium_and_base(salt: ChemReagent, base: ChemReagent) -> ChemReaction:
	var cat := salt.cation()
	var an := salt.anion()
	var bcat := base.cation()
	if cat == null or an == null or bcat == null:
		return null
	if not cat.ammonium or bcat.ammonium:
		return null
	var eq := ChemFormula.eq_ammonium_base(base, bcat, salt, an)
	if eq == "":
		return null
	var rxn := ChemReaction.new()
	rxn.name = "%s与%s（放出刺激性气味的 NH₃）" % [salt.name, base.name]
	rxn.color = Color("#E0F2FE")
	rxn.effect = "bubbles"
	rxn.gas_rate = 2.5
	rxn.gas_name = "NH₃"
	rxn.note = "铵盐与碱共热放出有刺激性气味的氨气（NH₃，能使湿润的红色石蕊试纸变蓝）：%s" % eq
	rxn.kind = "bubbles"
	rxn.reacted = true
	rxn.equation = eq
	return rxn


## 两种离子共存时溶液的颜色：取溶液颜色更鲜明（饱和度更高）的离子，否则无色。
static func solution_color(cat: ChemIon, an: ChemIon) -> Color:
	var best := Color("#E0F2FE")
	var best_sat := 0.18
	for ion in [cat, an]:
		var ion_obj := ion as ChemIon
		if ion_obj == null:
			continue
		var c: Color = ion_obj.solution_color
		if c.s > best_sat:
			best_sat = c.s
			best = c
	return best


## 规则 7：通用复分解反应（酸 + 盐 / 盐 + 盐 / 碱 + 盐 / 碱 + 碳酸盐 …）——
## 两种化合物交换成分，只要有一种产物是难溶物（由阳离子的沉淀表判定）就发生反应；不写任何具体药品对。
static func double_displacement(r1: ChemReagent, r2: ChemReagent) -> ChemReaction:
	var c1 := r1.cation()
	var a1 := r1.anion()
	var c2 := r2.cation()
	var a2 := r2.anion()
	if c1 == null or a1 == null or c2 == null or a2 == null:
		return null
	if c1.key == c2.key or a1.key == a2.key:
		return null
	if r1.is_metal() or r2.is_metal() or r1.is_indicator() or r2.is_indicator():
		return null
	# 酸 + 酸 / 碱 + 碱 不交换成分；反应物须可溶（酸总是可溶）
	if r1.chem_type() == r2.chem_type() and not r1.is_salt():
		return null
	if not (r1.is_acid() or r1.is_soluble()) or not (r2.is_acid() or r2.is_soluble()):
		return null
	# H⁺ + OH⁻ → H₂O 交给中和规则；H⁺ + 挥发性弱酸根 → 气体交给专门规则
	if (c1.key == "h" and a2.key == "oh") or (c2.key == "h" and a1.key == "oh"):
		return null
	for a in [a1, a2]:
		var ak := str((a as ChemIon).key)
		if ak == "co3" or ak == "hco3" or ak == "so3":
			var other_c := c2 if a == a1 else c1
			if other_c != null and str(other_c.key) == "h":
				return null
	var p12 := c1.precipitate_with(str(a2.key))
	var p21 := c2.precipitate_with(str(a1.key))
	if p12.is_empty() and p21.is_empty():
		return null
	var eq := ChemFormula.eq_metathesis(r1, c1, a1, r2, c2, a2, not p12.is_empty(), not p21.is_empty())
	if eq == "":
		return null
	var pname := ""
	var pcolor := Color("#2563EB")
	if not p12.is_empty() and not p21.is_empty():
		pname = "%s和%s" % [str(p12.get("name", "沉淀")), str(p21.get("name", "沉淀"))]
		pcolor = p12.get("color", pcolor)
	elif not p12.is_empty():
		pname = str(p12.get("name", "沉淀"))
		pcolor = p12.get("color", pcolor)
	else:
		pname = str(p21.get("name", "沉淀"))
		pcolor = p21.get("color", pcolor)
	var rxn := ChemReaction.new()
	rxn.name = pname
	rxn.color = Color("#E0F2FE")
	if p12.is_empty() and not p21.is_empty():
		rxn.color = solution_color(c1, a2)
	elif p21.is_empty() and not p12.is_empty():
		rxn.color = solution_color(c2, a1)
	rxn.effect = "precipitate"
	rxn.precip_color = pcolor
	rxn.gas_rate = 0.0
	rxn.gas_name = GAS_CO2
	rxn.note = "复分解反应生成%s：%s" % [pname, eq]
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
	var bicarbonates: Array = []
	var sulfites: Array = []
	var ammonium_salts: Array = []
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
				elif an != null and an.key == "hco3":
					bicarbonates.append(r)
				elif an != null and an.key == "so3":
					sulfites.append(r)
				else:
					salts.append(r)
				var cat := r.cation()
				if cat != null and cat.ammonium:
					ammonium_salts.append(r)
	# 0) 氧化性酸与金属：不放出 H₂，生成氮氧化物
	if not acids.is_empty() and not metals.is_empty():
		for a0 in acids:
			if (a0 as ChemReagent).oxidizing == "":
				continue
			for m0 in metals:
				var r0 := oxidizing_acid_and_metal(m0 as ChemReagent, a0 as ChemReagent)
				if r0 != null:
					return r0
	# 1) 金属 + 非氧化性酸 → 盐 + H₂
	if not acids.is_empty() and not metals.is_empty():
		for m in metals:
			for a in acids:
				var r1 := metal_and_acid(m as ChemReagent, a as ChemReagent)
				if r1 != null:
					return r1
	# 2) 碳酸盐 / 碳酸氢盐 / 亚硫酸盐 + 酸 → 盐 + 水 + 气体
	if not acids.is_empty() and not carbonates.is_empty():
		return carbonate_and_acid(carbonates[0] as ChemReagent, acids[0] as ChemReagent, stage)
	if not acids.is_empty() and not bicarbonates.is_empty():
		for b in bicarbonates:
			for a1 in acids:
				var rb := bicarbonate_and_acid(b as ChemReagent, a1 as ChemReagent)
				if rb != null:
					return rb
	if not acids.is_empty() and not sulfites.is_empty():
		for sf in sulfites:
			for a2 in acids:
				var rs := sulfite_and_acid(sf as ChemReagent, a2 as ChemReagent)
				if rs != null:
					return rs
	# 3) 酸 + 碱 → 盐 + 水（中和）
	if not acids.is_empty() and not bases.is_empty():
		return acid_and_base(acids[0] as ChemReagent, bases[0] as ChemReagent)
	# 4) 碱 + 铵盐 → 盐 + NH₃↑ + H₂O
	if not bases.is_empty() and not ammonium_salts.is_empty():
		for b1 in bases:
			for am in ammonium_salts:
				var ra := ammonium_and_base(am as ChemReagent, b1 as ChemReagent)
				if ra != null:
					return ra
	# 5) 碱 + 盐 → 难溶氢氧化物沉淀（保留既有规则与历史状态 id）
	if not bases.is_empty() and not salts.is_empty():
		for b in bases:
			for s in salts:
				var r4 := base_and_salt(b as ChemReagent, s as ChemReagent)
				if r4 != null:
					return r4
	# 6) 金属 + 盐溶液 → 置换
	if not metals.is_empty() and not salts.is_empty():
		for m2 in metals:
			for s2 in salts:
				var r5 := metal_and_salt(m2 as ChemReagent, s2 as ChemReagent)
				if r5 != null:
					return r5
	# 7) 碳酸盐 + 盐 → 难溶碳酸盐沉淀（保留既有规则与历史状态 id）
	if not carbonates.is_empty() and not salts.is_empty():
		for c1 in carbonates:
			for s3 in salts:
				var r6 := carbonate_and_salt(c1 as ChemReagent, s3 as ChemReagent)
				if r6 != null:
					return r6
	# 8) 通用复分解：酸 + 盐（AgNO₃ + HCl）、盐 + 盐（AgNO₃ + NaCl / BaCl₂ + Na₂SO₄）、
	#    碱 + 盐 / 碳酸盐 / 亚硫酸盐 / 酸式碳酸盐（Ca(OH)₂ + Na₂CO₃、Ba(OH)₂ + Na₂SO₄）——
	#    交换离子后只要生成难溶物即反应，全部由离子的沉淀表决定。
	var left_side: Array = []
	left_side.append_array(acids)
	left_side.append_array(bases)
	left_side.append_array(salts)
	var right_side: Array = []
	right_side.append_array(salts)
	right_side.append_array(carbonates)
	right_side.append_array(bicarbonates)
	right_side.append_array(sulfites)
	for l in left_side:
		for rr in right_side:
			if l == rr:
				continue
			var r7 := double_displacement(l as ChemReagent, rr as ChemReagent)
			if r7 != null:
				return r7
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
	"NO₂": {"name": "二氧化氮", "formula": "NO₂", "density": 1.59, "water_soluble": 5.0,
		"color": Color("#B45309"), "note": "红棕色有刺激性气味，密度比空气大、能溶于水并与水反应，用向上排空气法收集"},
	"NO": {"name": "一氧化氮", "formula": "NO", "density": 1.04, "water_soluble": 0.07,
		"color": Color("#E2E8F0"), "note": "无色气体，难溶于水，遇空气被氧化为红棕色 NO₂；用排水法收集"},
	"NH₃": {"name": "氨气", "formula": "NH₃", "density": 0.77, "water_soluble": 700.0,
		"color": Color("#E0F2FE"), "note": "无色有刺激性气味，密度比空气小、极易溶于水，用向下排空气法收集"},
	"SO₂": {"name": "二氧化硫", "formula": "SO₂", "density": 2.26, "water_soluble": 40.0,
		"color": Color("#E0F2FE"), "note": "无色有刺激性气味，密度比空气大、能溶于水，用向上排空气法收集"},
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
