extends Node
## P4 化学自检：反应规则引擎（变色 / 气泡 / 沉淀 / 置换 / 无现象混合）+ ChemistrySolver（加热 / 温度 / CO₂ 体积 / 记录 / 曲线）+ 实验台药品交互与存档。

var _fails: Array[String] = []
var _mod: ChemistryModule


func _check(cond: bool, what: String) -> void:
	if cond:
		print("CHEM ok   ", what)
	else:
		_fails.append(what)
		print("CHEM FAIL ", what)


func _make_node(def_id: String, props: Dictionary = {}) -> ApparatusNode:
	var def: Dictionary = _mod.find_apparatus(def_id)
	var n := ApparatusNode.new()
	n.setup(def, props)
	return n


func _ready() -> void:
	get_tree().create_timer(150.0).timeout.connect(func() -> void:
		print("CHEM_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = ChemistryModule.new()
	_test_rules()
	_test_oo()
	_test_solver()
	_test_titration()
	_test_hydrogen_gas()
	_test_order()
	await _test_page_integration()
	await _test_titration_page()
	await _test_order_page()
	await _test_hydrogen_page()
	await _test_sandbox()
	await _test_tools()
	await _test_bottles()
	await _test_glassware()
	await _test_processes()
	_finish()


func _test_rules() -> void:
	_check(_mod.status == "available" and _mod.is_available(), "化学板块状态为 available")
	_check(_mod.reagents.size() == 11, "药品库 11 种药品")
	_check(_mod.apparatus.size() == 23 and _mod.experiments.size() == 6, "23 件器材 / 6 个可运行实验")
	_check(_mod.categories == ["常用仪器", "测量与加热", "道具"], "分类：常用仪器 / 测量与加热 / 道具")
	for e in _mod.experiments:
		_check(not (e.get("layout", []) as Array).is_empty(), "实验「%s」带初始布局" % str(e.get("title", "")))

	var r1: Dictionary = ReactionEngine.mix("", "caco3")
	_check(str(r1.state) == "caco3" and r1.effect == "solid", "空容器加入碳酸钙 → 白色固体")
	var r2: Dictionary = ReactionEngine.mix("caco3", "hcl")
	_check(str(r2.state) == "caco3_hcl" and r2.effect == "bubbles" and str(r2.note).contains("CO₂"), "碳酸钙 + 稀盐酸 → 产生 CO₂ 气泡")
	var r2b: Dictionary = ReactionEngine.mix("hcl", "caco3")
	_check(str(r2b.state) == "caco3_hcl", "先加稀盐酸再加碳酸钙同样反应（与顺序无关）")
	var r3: Dictionary = ReactionEngine.mix("naoh", "cuso4")
	_check(str(r3.state) == "naoh_cuso4" and r3.effect == "precipitate", "氢氧化钠 + 硫酸铜 → 蓝色沉淀")
	var r4: Dictionary = ReactionEngine.mix("fe", "cuso4")
	_check(str(r4.state) == "fe_cuso4" and r4.effect == "copper", "铁钉 + 硫酸铜 → 析出铜")
	var r5: Dictionary = ReactionEngine.mix("litmus", "hcl")
	_check(str(r5.state) == "hcl_litmus" and ReactionEngine.state_info(r5.state).color == Color("#EF4444"), "石蕊遇酸变红")
	var r6: Dictionary = ReactionEngine.mix(r5.state, "naoh")
	_check(str(r6.state) == "naoh_litmus" and ReactionEngine.state_info(r6.state).color == Color("#3B82F6"), "红色石蕊遇碱变蓝")
	var r7: Dictionary = ReactionEngine.mix("phenolphthalein", "naoh")
	_check(str(r7.state) == "naoh_phen", "酚酞遇碱变红")
	var r8: Dictionary = ReactionEngine.mix(r7.state, "hcl")
	_check(str(r8.state) == "hcl_phen", "红色酚酞遇酸褪色")
	var r9: Dictionary = ReactionEngine.mix("hcl", "naoh")
	_check(str(r9.state) == "hcl_naoh" and str(r9.note).contains("中和"), "盐酸 + 氢氧化钠 → 中和反应")
	var r10: Dictionary = ReactionEngine.mix("hcl", "cuso4")
	_check(str(r10.state) == "mix:cuso4+hcl" and r10.effect == "" and str(r10.note).contains("未观察到明显现象"), "无现象组合记为混合液")
	var r11: Dictionary = ReactionEngine.mix(r10.state, "water")
	_check(str(r11.state) == "mix:cuso4+hcl+water", "混合液可继续加入药品")
	var r12: Dictionary = ReactionEngine.mix("hcl", "hcl")
	_check(not r12.changed and str(r12.note).contains("已在"), "重复加入同种药品不变化")
	_check(ReactionEngine.state_info("mix:cuso4+hcl").name.contains("硫酸铜溶液") and ReactionEngine.state_info("").name == "空容器", "状态名称解析正确")
	# 参数化规则引擎：只靠 CATIONS / ANIONS 参数与通用规则推导新药品的反应（v0.18.0）
	var z1: Dictionary = ReactionEngine.mix("zn", "h2so4")
	var z1_info: Dictionary = ReactionEngine.state_info(str(z1.state))
	_check(str(z1.state) == "h2so4_zn" and str(z1.effect) == "bubbles" and str(z1_info.get("gas_name", "")) == "H₂"
		and str(z1.note).contains("Zn + H₂SO₄ → ZnSO₄ + H₂↑") and absf(float(z1_info.get("gas_rate", 0.0)) - 2.8) < 0.001,
		"锌 + 稀硫酸 → 自动推导 H₂（Zn + H₂SO₄ → ZnSO₄ + H₂↑，速率 2.8）")
	_check(str(ReactionEngine.mix("h2so4", "zn").state) == "h2so4_zn", "锌 + 稀硫酸与滴加顺序无关")
	var z2: Dictionary = ReactionEngine.mix("zn", "hcl")
	_check(str(z2.state) == "hcl_zn" and str(z2.effect) == "bubbles" and str(z2.note).contains("Zn + 2HCl → ZnCl₂ + H₂↑"),
		"锌 + 稀盐酸 → 自动配平 Zn + 2HCl → ZnCl₂ + H₂↑")
	var z3: Dictionary = ReactionEngine.mix("fe", "h2so4")
	var z3_info: Dictionary = ReactionEngine.state_info(str(z3.state))
	_check(str(z3.state) == "fe_h2so4" and str(z3.effect) == "bubbles" and str(z3.note).contains("Fe + H₂SO₄ → FeSO₄ + H₂↑")
		and absf(float(z3_info.get("gas_rate", 0.0)) - 1.2) < 0.001 and (z3_info.color as Color) == Color("#86EFAC"),
		"铁 + 稀硫酸 → FeSO₄ + H₂↑（速率 1.2，溶液浅绿色）")
	var z4: Dictionary = ReactionEngine.mix("zn", "cuso4")
	var z4_info: Dictionary = ReactionEngine.state_info(str(z4.state))
	_check(str(z4.state) == "cuso4_zn" and str(z4.effect) == "copper" and str(z4.note).contains("Zn + CuSO₄ → ZnSO₄ + Cu")
		and (z4_info.color as Color) == Color("#E0F2FE") and (z4_info.precip_color as Color) == Color("#B45309"),
		"锌 + 硫酸铜 → 置换析出铜（溶液褪为无色，析出红色铜）")
	var z5: Dictionary = ReactionEngine.mix("zn", "naoh")
	_check(str(z5.state).begins_with("mix:") and str(z5.effect) == "", "锌 + 氢氧化钠不反应（金属 + 碱不满足规则）")
	var z6: Dictionary = ReactionEngine.mix("h2so4", "naoh")
	_check(str(z6.state) == "h2so4_naoh" and str(z6.note).contains("H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O"), "稀硫酸 + 氢氧化钠 → H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O")
	var z7: Dictionary = ReactionEngine.mix("h2so4", "caco3")
	var z7_info: Dictionary = ReactionEngine.state_info(str(z7.state))
	_check(str(z7.state) == "caco3_h2so4" and str(z7.effect) == "bubbles" and str(z7.note).contains("CaCO₃ + H₂SO₄ → CaSO₄ + H₂O + CO₂↑")
		and str(z7.note).contains("微溶") and absf(float(z7_info.get("gas_rate", 0.0)) - 1.56) < 0.001,
		"碳酸钙 + 稀硫酸 → 冒气泡但硫酸钙微溶钝化（速率 ×0.65 = 1.56）")
	_check(str(ReactionEngine.mix("h2so4", "litmus").state) == "h2so4_litmus"
		and ReactionEngine.state_info("h2so4_litmus").color == Color("#EF4444"), "稀硫酸 + 石蕊 → 变红")
	var hp: Dictionary = ReactionEngine.mix("h2so4", "phenolphthalein")
	var hp_info: Dictionary = ReactionEngine.state_info(str(hp.state))
	_check(str(hp_info.get("name", "")) == "酚酞遇酸不变色" and (hp_info.get("color", Color.BLACK) as Color) == Color("#F8FAFC")
		and ReactionEngine.state_info("h2so4_phen").color == Color("#F8FAFC"),
		"稀硫酸 + 酚酞 → 不变色（同一规则自动推广到任意酸）")
	# 用量与滴加顺序：碳酸钠溶液逐滴加盐酸先无明显现象（NaHCO₃），过量才放出 CO₂；反滴立即产生气泡
	var o1: Dictionary = ReactionEngine.mix("na2co3", "hcl")
	var o1_info: Dictionary = ReactionEngine.state_info(str(o1.state))
	_check(str(o1.state) == "hcl_na2co3_1" and str(o1.effect) == "" and absf(float(o1_info.get("gas_rate", 0.0))) < 0.001
		and str(o1.note).contains("Na₂CO₃ + HCl → NaHCO₃ + NaCl") and str(o1.note).contains("无明显现象"),
		"碳酸钠 + 少量盐酸 → 碳酸氢钠中间体（无明显现象、不产气）")
	var o2: Dictionary = ReactionEngine.mix(str(o1.state), "hcl")
	var o2_info: Dictionary = ReactionEngine.state_info(str(o2.state))
	_check(str(o2.state) == "hcl_na2co3" and str(o2.effect) == "bubbles" and str(o2_info.get("gas_name", "")) == "CO₂"
		and str(o2.note).contains("Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑") and str(o2.note).contains("过量"),
		"继续加盐酸至过量 → 产生 CO₂（Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑）")
	var o3: Dictionary = ReactionEngine.mix("hcl", "na2co3")
	_check(str(o3.state) == "hcl_na2co3" and str(o3.effect) == "bubbles" and bool(o3.changed),
		"反滴：碳酸钠溶液滴入稀盐酸 → 立即产生气泡（同一净反应 hcl_na2co3）")
	var o4: Dictionary = ReactionEngine.mix("na2co3", "h2so4")
	var o4_info: Dictionary = ReactionEngine.state_info(str(o4.state))
	_check(str(o4.state) == "h2so4_na2co3_1" and str(o4.effect) == "" and str(o4.note).contains("Na₂CO₃ + H₂SO₄ → NaHCO₃ + NaHSO₄"),
		"碳酸钠 + 少量稀硫酸 → NaHCO₃ + NaHSO₄（规则自动推广到二元酸）")
	var o5: Dictionary = ReactionEngine.mix(str(o4.state), "h2so4")
	_check(str(o5.state) == "h2so4_na2co3" and str(o5.effect) == "bubbles" and str(o5.note).contains("Na₂SO₄ + H₂O + CO₂↑"),
		"继续加稀硫酸至过量 → Na₂CO₃ + H₂SO₄ → Na₂SO₄ + H₂O + CO₂↑")
	var o6: Dictionary = ReactionEngine.mix("na2co3", "phenolphthalein")
	_check(str(o6.state) == "na2co3_phenolphthalein" and str(o6.note).contains("酚酞遇碱变红")
		and ReactionEngine.state_info(str(o6.state)).color == Color("#F472B6"),
		"碳酸钠溶液显碱性（参数 nature=base）→ 酚酞遇碱变红")
	var o7: Dictionary = ReactionEngine.mix("na2co3", "cuso4")
	var o7_info: Dictionary = ReactionEngine.state_info(str(o7.state))
	_check(str(o7.state) == "cuso4_na2co3" and str(o7.effect) == "precipitate"
		and (o7_info.precip_color as Color) == Color("#2563EB") and str(o7.note).contains("Na₂CO₃ + CuSO₄ → Na₂SO₄ + CuCO₃↓"),
		"碳酸钠 + 硫酸铜 → 蓝色碳酸铜沉淀（Na₂CO₃ + CuSO₄ → Na₂SO₄ + CuCO₃↓）")
	_check(str(ReactionEngine.state_info("naoh_phen").name) == "酚酞遇碱变红"
		and ReactionEngine.state_info("naoh_cuso4").color == Color("#E0F2FE"),
		"历史状态 id（naoh_phen / naoh_cuso4）在新引擎下解析一致")


func _test_oo() -> void:
	# 独立试剂类：试剂是对象而非字典表，自身带现实属性
	var hcl := ChemLibrary.get_reagent("hcl")
	var naoh := ChemLibrary.get_reagent("naoh")
	var cuso4 := ChemLibrary.get_reagent("cuso4")
	var zn := ChemLibrary.get_reagent("zn")
	var caco3 := ChemLibrary.get_reagent("caco3")
	var na2co3 := ChemLibrary.get_reagent("na2co3")
	var litmus := ChemLibrary.get_reagent("litmus")
	var water := ChemLibrary.get_reagent("water")
	_check(hcl is ChemAcid and naoh is ChemBase and cuso4 is ChemSalt and zn is ChemMetal
		and caco3 is ChemSalt and na2co3 is ChemSalt and litmus is ChemIndicator and water is ChemWater,
		"药品是独立类的对象（ChemAcid / ChemBase / ChemSalt / ChemMetal / ChemIndicator / ChemWater）")
	_check(hcl.cation() != null and hcl.cation().symbol == "H⁺" and hcl.anion().key == "cl"
		and (cuso4 as ChemSalt).cation().symbol == "Cu²⁺" and (cuso4 as ChemSalt).anion().key == "so4",
		"酸 / 盐对象自带离子组成（HCl → H⁺ + Cl⁻，CuSO₄ → Cu²⁺ + SO₄²⁻）")
	_check(zn.cation().activity > hcl.cation().activity and hcl.cation().activity == 2.0,
		"金属活动性写在离子参数里（H 为基准 2.0，Zn 更活泼）")
	_check(na2co3.nature() == "base" and cuso4.nature() == "neutral" and caco3.is_soluble() == false
		and na2co3.is_soluble() == true,
		"盐溶液的酸碱性 / 溶解性由离子与水解规则得出（Na₂CO₃ 显碱性、CuSO₄ 中性、CaCO₃ 不溶）")
	# 动态推导：只填参数的新试剂（K₂CO₃ 溶液 / 稀硝酸 / CuCl₂ / CaCl₂），不写任何反应对
	var k2co3 := ChemSalt.new({"id": "k2co3", "name": "碳酸钾溶液", "formula": "K₂CO₃",
		"cation": "k", "anion": "co3", "soluble": true, "gas_rate": 3.0})
	var hno3 := ChemAcid.new({"id": "hno3", "name": "稀硝酸", "formula": "HNO₃", "anion": "no3"})
	var rxn1: ChemReaction = ChemRules.acid_and_base(hno3, naoh)
	_check(rxn1 != null and rxn1.equation == "HNO₃ + NaOH → NaNO₃ + H₂O" and rxn1.kind == "neutral",
		"新酸（HNO₃）+ 氢氧化钠按中和规则自动配平：HNO₃ + NaOH → NaNO₃ + H₂O")
	var rxn2: ChemReaction = ChemRules.metal_and_acid(zn, hno3)
	_check(rxn2 != null and rxn2.equation == "Zn + 2HNO₃ → Zn(NO₃)₂ + H₂↑" and rxn2.gas_name == "H₂"
		and absf(rxn2.gas_rate - 2.8) < 0.001,
		"同一金属与从未定义过的新酸自动生成盐与 H₂：Zn + 2HNO₃ → Zn(NO₃)₂ + H₂↑")
	var rxn3: ChemReaction = ChemRules.carbonate_and_acid(k2co3, hno3, 1)
	_check(rxn3 != null and rxn3.kind == "stage1" and rxn3.effect == ""
		and rxn3.equation == "K₂CO₃ + HNO₃ → KHCO₃ + KNO₃",
		"新碳酸盐 + 少量新酸 → 碳酸氢盐中间体：K₂CO₃ + HNO₃ → KHCO₃ + KNO₃（无气泡）")
	var rxn4: ChemReaction = ChemRules.carbonate_and_acid(k2co3, hno3, 0)
	_check(rxn4 != null and rxn4.effect == "bubbles" and rxn4.gas_name == "CO₂"
		and rxn4.equation == "K₂CO₃ + 2HNO₃ → 2KNO₃ + H₂O + CO₂↑",
		"新碳酸盐 + 足量新酸自动生成 CO₂：K₂CO₃ + 2HNO₃ → 2KNO₃ + H₂O + CO₂↑")
	var cucl2 := ChemSalt.new({"id": "cucl2", "name": "氯化铜溶液", "formula": "CuCl₂",
		"cation": "cu", "anion": "cl", "soluble": true})
	var rxn5: ChemReaction = ChemRules.base_and_salt(naoh, cucl2)
	_check(rxn5 != null and rxn5.effect == "precipitate" and rxn5.name == "蓝色絮状沉淀"
		and rxn5.equation == "2NaOH + CuCl₂ → 2NaCl + Cu(OH)₂↓",
		"新盐（CuCl₂）+ 碱按溶解性表自动生成 Cu(OH)₂ 蓝色沉淀并配平")
	var cacl2 := ChemSalt.new({"id": "cacl2", "name": "氯化钙溶液", "formula": "CaCl₂",
		"cation": "ca", "anion": "cl", "soluble": true})
	var rxn6: ChemReaction = ChemRules.carbonate_and_salt(na2co3, cacl2)
	_check(rxn6 != null and rxn6.effect == "precipitate" and rxn6.precip_color == Color("#F8FAFC")
		and rxn6.equation == "Na₂CO₃ + CaCl₂ → 2NaCl + CaCO₃↓",
		"新盐（CaCl₂）+ 碳酸钠按溶解性表自动生成 CaCO₃ 白色沉淀")
	var rxn7: ChemReaction = ChemRules.metal_and_salt(zn, cuso4)
	_check(rxn7 != null and rxn7.equation == "Zn + CuSO₄ → ZnSO₄ + Cu" and rxn7.effect == "copper",
		"置换规则按活动性自动判断：Zn + CuSO₄ → ZnSO₄ + Cu")
	_check(ChemRules.nature_of([k2co3]) == "base" and ChemRules.nature_of([naoh, hcl]) == "neutral",
		"共存体系酸碱性由各试剂性质叠加判断（K₂CO₃ 显碱性、酸与碱共存视为中和）")


func _test_solver() -> void:
	var tube := _make_node("test_tube", {"content": "caco3_hcl"})
	var lamp := _make_node("alcohol_lamp", {"lit": true})
	var therm := _make_node("thermometer", {})
	lamp.position = Vector2(-100, 40)
	therm.position = Vector2(100, 0)
	var empty := _make_node("beaker", {"content": ""})
	empty.position = Vector2(300, 0)
	var nodes := [tube, lamp, therm, empty]
	var exp: Dictionary = _mod.find_experiment("ca_co3_hcl")
	var s: ChemistrySolver = _mod.create_solver(exp, nodes) as ChemistrySolver
	_check(s != null, "化学模块创建 ChemistrySolver")
	if s == null:
		return
	s.setup(_mod, exp, nodes)
	var ov: Dictionary = s.overlay_for(tube)
	print("  tube overlay: ", ov)
	_check(str(ov.get("chem", {}).get("effect", "")) == "bubbles" and str(ov.readout).contains("冒气泡"), "容器叠加层显示气泡现象")
	_check(str(ov.get("warning", "")).contains("加热"), "靠近点燃酒精灯时提示加热中")
	var ol: Dictionary = s.overlay_for(lamp)
	_check(float(ol.get("flame", 0.0)) > 0.5 and str(ol.get("readout", "")) == "加热中", "酒精灯叠加层显示火焰与加热中")
	_check(str(s.overlay_for(therm).get("readout", "")) == "25.0 ℃", "温度计初始读数 25.0 ℃")
	_check(s.overlay_for(empty).is_empty(), "空容器无现象叠加层")
	_check(s.live_props(), "化学求解器声明实时读取属性")
	s.start()
	for i in 20:
		s.step(0.05)
	print("  readings n=", s.readings().size(), " time=", s.time)
	var temp_val := -1.0
	var gas_val := -1.0
	for r in s.readings():
		if str(r.get("item", "")) == "试管温度":
			temp_val = float(r.get("value", 0.0))
		if str(r.get("item", "")).contains("CO₂"):
			gas_val = float(r.get("value", 0.0))
	_check(absf(temp_val - 31.0) < 0.05, "加热 1 s 后温度 ≈ 31.0 ℃（实际 %.2f）" % temp_val)
	_check(absf(gas_val - 4.32) < 0.05, "加热 1 s 生成 CO₂ ≈ 4.32 mL（实际 %.2f）" % gas_val)
	_check(str(s.overlay_for(therm).get("readout", "")) == "31.0 ℃", "温度计读数随加热上升到 31.0 ℃")
	var ser: Dictionary = s.series()
	_check((ser.get("points", []) as Array).size() >= 2 and str(ser.get("unit", "")) == "℃", "温度–时间曲线有数据点")
	# 熄灯冷却
	lamp.set_prop("lit", false)
	for i in 10:
		s.step(0.05)
	print("  cooling temp overlay: ", s.overlay_for(therm))
	_check(str(s.overlay_for(therm).get("readout", "")) == "30.6 ℃", "熄灯 0.5 s 后温度下降到 30.6 ℃")
	_check(s.overlay_for(lamp).is_empty(), "熄灭后酒精灯无火焰叠加层")
	_check(str(s.start_message()).contains("采样"), "start_message 提示采样记录")


func _test_titration() -> void:
	var b_def: Dictionary = _mod.find_apparatus("burette")
	var m_def: Dictionary = _mod.find_apparatus("ph_meter")
	_check(not b_def.is_empty() and _mod.default_props(b_def).has("volume"), "新增滴定管（滴加体积 0–25 mL）")
	_check(not m_def.is_empty() and ResourceLoader.exists(str(b_def.get("icon", ""))) and ResourceLoader.exists(str(m_def.get("icon", ""))), "滴定管 / pH 计自绘插画存在")
	var exp: Dictionary = _mod.find_experiment("neutralization_titration")
	_check(not exp.is_empty() and (exp.get("steps", []) as Array).size() == 5 and (exp.get("layout", []) as Array).size() == 3,
		"中和滴定实验 5 步 / 3 件器材布局")
	if exp.is_empty():
		return
	var beaker := _make_node("beaker", {"content": "naoh"})
	beaker.position = Vector2(10, 70)
	var burette := _make_node("burette", {"volume": 0.0})
	burette.position = Vector2(-95, -75)
	var meter := _make_node("ph_meter", {})
	meter.position = Vector2(135, 70)
	var nodes := [beaker, burette, meter]
	var s: ChemistrySolver = _mod.create_solver(exp, nodes) as ChemistrySolver
	_check(s != null, "化学模块为滴定装置创建 ChemistrySolver")
	if s == null:
		return
	s.setup(_mod, exp, nodes)
	var ov0: Dictionary = s.overlay_for(burette)
	_check(str(ov0.get("readout", "")) == "已滴加 0.0 mL", "滴定管读数 已滴加 0.0 mL")
	var ov_b: Dictionary = s.overlay_for(beaker)
	_check(str(ov_b.get("readout", "")).contains("碱性") and (ov_b.get("chem", {}).get("color", Color.BLACK) as Color) == Color("#BAE6FD"),
		"NaOH 溶液未加指示剂时显示碱性")
	var m0: Dictionary = s.overlay_for(meter)
	_check(str(m0.get("readout", "")) == "pH 13.00 · 碱性", "pH 计 0 mL 时读数为 pH 13.00 · 碱性")
	# 加无色酚酞 → 红色
	var mixr: Dictionary = _mod.mix_content("naoh", "phenolphthalein")
	beaker.set_prop("content", str(mixr.get("state", "")))
	var ov_red: Dictionary = s.overlay_for(beaker)
	_check(str(beaker.get_prop("content", "")) == "naoh_phen" and str(ov_red.get("readout", "")).contains("酚酞变红")
		and (ov_red.get("chem", {}).get("color", Color.BLACK) as Color) == Color("#F472B6"), "加入无色酚酞后溶液变红")
	var ctx := {"nodes": nodes, "solver": s, "readings": s.readings(), "left_mode": "reagents"}
	var c0: Array = _mod.step_checks(exp, ctx)
	_check(bool(c0[0].done) and not bool(c0[1].done) and not bool(c0[2].done) and not bool(c0[3].done) and not bool(c0[4].done),
		"滴定初始：仅第 1 步（加酚酞）自动达成 1 / 5")
	s.start()
	for i in 6:
		s.step(0.05)
	var has_ph := false
	var has_vol := false
	for r in s.readings():
		if str(r.get("item", "")) == "溶液 pH" and absf(float(r.get("value", 0.0)) - 13.0) < 0.01:
			has_ph = true
		if str(r.get("item", "")) == "滴加 HCl 体积":
			has_vol = true
	_check(has_ph and has_vol, "运行后记录 溶液 pH 与 滴加 HCl 体积")
	# 19.5 mL → pH 11.10（仍在酚酞变色区以上，红色）
	burette.set_prop("volume", 19.5)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 11.10 · 碱性", "滴加 19.5 mL：pH 11.10 · 碱性")
	_check(str(s.overlay_for(beaker).get("readout", "")).contains("酚酞变红"), "pH 11.10 时酚酞仍为红色")
	var c1: Array = _mod.step_checks(exp, ctx)
	_check(not bool(c1[1].done) and not bool(c1[2].done), "19.5 mL 时褪色 / 恰好完全反应步骤尚未达成")
	# 20.0 mL → pH 7.00 恰好完全反应，酚酞褪为无色
	burette.set_prop("volume", 20.0)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 7.00 · 中性", "滴加 20.0 mL：pH 7.00 · 中性（恰好完全反应）")
	var ov_fade: Dictionary = s.overlay_for(beaker)
	_check(str(ov_fade.get("readout", "")).contains("酚酞褪色") and (ov_fade.get("chem", {}).get("color", Color.BLACK) as Color) == Color("#E0F2FE"),
		"pH ≤ 8.2 时酚酞由红色褪为无色")
	var c2: Array = _mod.step_checks(exp, ctx)
	_check(bool(c2[1].done) and bool(c2[2].done) and not bool(c2[3].done), "20.0 mL 时褪色与恰好完全反应两步达成，酸性突跃未达成")
	# 20.5 mL → pH 2.91（过量 0.05 mmol HCl）
	burette.set_prop("volume", 20.5)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 2.91 · 酸性", "滴加 20.5 mL：pH 突跃到 2.91 · 酸性")
	_check(str(s.overlay_for(beaker).get("readout", "")).contains("酸性"), "过量盐酸时酚酞无色、溶液显酸性")
	var c3: Array = _mod.step_checks(exp, ctx)
	_check(bool(c3[3].done) and not bool(c3[4].done), "pH 突跃后第 4 步达成，数据组数仍不足 5 组")
	# 21.0 mL → pH 2.61；不同体积 0 / 19.5 / 20.0 / 20.5 / 21.0 共 5 组
	burette.set_prop("volume", 21.0)
	s.step(0.05)
	_check(str(s.overlay_for(meter).get("readout", "")) == "pH 2.61 · 酸性", "滴加 21.0 mL：pH 2.61 · 酸性")
	var ser: Dictionary = s.series()
	var pts: Array = ser.get("points", [])
	_check(str(ser.get("title", "")) == "溶液 pH–滴加体积图像" and str(ser.get("x_label", "")) == "V(HCl)"
		and str(ser.get("x_unit", "")) == "mL" and str(ser.get("y_label", "")) == "pH" and str(ser.get("unit", "")) == "",
		"series() 返回 pH–滴加体积图像与轴标签（无单位无量纲）")
	var seen_v := {}
	for p in pts:
		seen_v[snappedf((p as Vector2).x, 0.05)] = true
	_check(pts.size() >= 5 and seen_v.size() >= 5, "曲线包含 5 组不同滴加体积（实际 %d 点 / %d 组）" % [pts.size(), seen_v.size()])
	var p20 := false
	for p in pts:
		if absf((p as Vector2).x - 20.0) < 0.01 and absf((p as Vector2).y - 7.0) < 0.01:
			p20 = true
	_check(p20, "曲线在 V(HCl) = 20.0 mL 处取 pH = 7（突跃中点）")
	# 突跃幅度：19.5 → 20.5 pH 从 11.10 降到 2.91
	var has_basic_pt := false
	var has_acid_pt := false
	for p in pts:
		if (p as Vector2).y >= 10.0:
			has_basic_pt = true
		if (p as Vector2).y <= 4.0:
			has_acid_pt = true
	_check(has_basic_pt and has_acid_pt, "曲线上同时有 pH ≥ 10 与 pH ≤ 4 的数据点（S 形突跃）")
	var c4: Array = _mod.step_checks(exp, ctx)
	_check(_all_done(c4), "滴定实验 5 / 5 步全部自动达成")


func _test_hydrogen_gas() -> void:
	var tube := _make_node("test_tube", {"content": "h2so4_zn"})
	var lamp := _make_node("alcohol_lamp", {"lit": true})
	var therm := _make_node("thermometer", {})
	lamp.position = Vector2(-90, 40)
	therm.position = Vector2(100, 0)
	var nodes := [tube, lamp, therm]
	var exp: Dictionary = _mod.find_experiment("zn_h2so4_hydrogen")
	_check(not exp.is_empty() and (exp.get("steps", []) as Array).size() == 4 and (exp.get("layout", []) as Array).size() == 3,
		"锌与稀硫酸实验 4 步 / 3 件器材布局")
	if exp.is_empty():
		return
	var s: ChemistrySolver = _mod.create_solver(exp, nodes) as ChemistrySolver
	_check(s != null, "化学模块为锌与稀硫酸实验创建 ChemistrySolver")
	if s == null:
		return
	s.setup(_mod, exp, nodes)
	var ov: Dictionary = s.overlay_for(tube)
	_check(str(ov.get("readout", "")).contains("冒气泡") and str(ov.get("readout", "")).contains("H₂")
		and str(ov.get("chem", {}).get("effect", "")) == "bubbles", "锌与稀硫酸叠加层：冒气泡 · H₂")
	_check(str(ov.get("warning", "")).contains("加热"), "稀硫酸与锌加热时提示加热中")
	s.start()
	for i in 20:
		s.step(0.05)
	var gas_val := -1.0
	var has_co2 := false
	for r in s.readings():
		if str(r.get("item", "")) == "生成 H₂ 体积":
			gas_val = float(r.get("value", 0.0))
		if str(r.get("item", "")).contains("CO₂"):
			has_co2 = true
	_check(absf(gas_val - 5.04) < 0.05 and not has_co2,
		"加热 1 s 生成 H₂ ≈ 5.04 mL（2.8 × 1.8），不出现 CO₂ 读数（实际 %.2f）" % gas_val)
	var ser: Dictionary = s.series()
	_check((ser.get("points", []) as Array).size() >= 2 and str(ser.get("unit", "")) == "℃", "锌与稀硫酸实验仍有温度–时间曲线")


func _test_order() -> void:
	var b0 := _make_node("beaker", {"content": "na2co3"})
	var b1 := _make_node("beaker", {"content": "hcl"})
	b0.position = Vector2(-140, 40)
	b1.position = Vector2(70, 40)
	var nodes := [b0, b1]
	var exp: Dictionary = _mod.find_experiment("na2co3_hcl_order")
	_check(not exp.is_empty() and (exp.get("steps", []) as Array).size() == 5 and (exp.get("layout", []) as Array).size() == 2,
		"碳酸钠用量与滴加顺序实验 5 步 / 2 只烧杯布局")
	if exp.is_empty():
		return
	var s: ChemistrySolver = _mod.create_solver(exp, nodes) as ChemistrySolver
	_check(s != null, "化学模块为用量与顺序实验创建 ChemistrySolver")
	if s == null:
		return
	s.setup(_mod, exp, nodes)
	var ctx := {"nodes": nodes, "solver": s, "readings": s.readings(), "left_mode": "reagents"}
	var c0: Array = _mod.step_checks(exp, ctx)
	_check(_count_done(c0) == 0, "用量与顺序实验初始 0 / 5 步达成")
	# 左烧杯：碳酸钠溶液 + 少量稀盐酸 → 无明显现象中间体
	var m1: Dictionary = _mod.mix_content("na2co3", "hcl")
	b0.set_prop("content", str(m1.state))
	var ov1: Dictionary = s.overlay_for(b0)
	_check(str(m1.state) == "hcl_na2co3_1" and str(ov1.get("readout", "")).contains("无明显现象")
		and str(ov1.get("chem", {}).get("effect", "")) == "", "加少量稀盐酸：无明显现象，不冒气泡")
	var c1: Array = _mod.step_checks(exp, ctx)
	_check(bool(c1[0].get("done", false)) and not bool(c1[1].get("done", false)) and not bool(c1[2].get("done", false)),
		"盐酸不足：第 1 步达成，过量产气与反滴未达成")
	# 继续加稀盐酸至过量 → 冒气泡
	var m2: Dictionary = _mod.mix_content(str(m1.state), "hcl")
	b0.set_prop("content", str(m2.state))
	var ov2: Dictionary = s.overlay_for(b0)
	_check(str(m2.state) == "hcl_na2co3" and str(ov2.get("readout", "")).contains("冒气泡")
		and str(ov2.get("chem", {}).get("effect", "")) == "bubbles", "继续加稀盐酸至过量：产生大量气泡（CO₂）")
	var c2: Array = _mod.step_checks(exp, ctx)
	_check(bool(c2[1].get("done", false)) and not bool(c2[2].get("done", false)) and not bool(c2[3].get("done", false)),
		"盐酸过量：第 2 步达成，反滴与运行记录未达成")
	# 右烧杯：稀盐酸 + 碳酸钠溶液 → 反滴立即冒气泡
	var m3: Dictionary = _mod.mix_content("hcl", "na2co3")
	b1.set_prop("content", str(m3.state))
	var ov3: Dictionary = s.overlay_for(b1)
	_check(str(m3.state) == "hcl_na2co3" and str(m3.effect) == "bubbles"
		and str(ov3.get("readout", "")).contains("冒气泡"), "反滴：碳酸钠溶液滴入稀盐酸立即产生气泡")
	var c3: Array = _mod.step_checks(exp, ctx)
	_check(bool(c3[2].get("done", false)) and not bool(c3[3].get("done", false)), "反滴后第 3 步达成，待运行记录")
	# 运行 → 记录生成 CO₂ 体积
	s.start()
	for i in 20:
		s.step(0.05)
	ctx["readings"] = s.readings()
	var has_gas := false
	for r in s.readings():
		if str(r.get("item", "")) == "生成 CO₂ 体积" and float(r.get("value", 0.0)) > 0.0:
			has_gas = true
	_check(has_gas, "运行后记录「生成 CO₂ 体积」")
	var c4: Array = _mod.step_checks(exp, ctx)
	_check(_count_done(c4) == 4 and not bool(c4[4].get("done", false)) and str(c4[4].get("hint", "")).contains("手动"),
		"运行记录后 4 / 5 自动达成，方程式书写保持手动")
	var osum: Dictionary = s.order_summary()
	_check(bool(osum.get("saw_low_acid", false)) and bool(osum.get("saw_excess_co2", false)) and bool(osum.get("saw_reverse_drop", false)),
		"求解器记录完整迁移历史（少量酸 → 过量 CO₂ → 反滴）")


func _count_done(arr: Array) -> int:
	var c := 0
	for a in arr:
		if bool(a.get("done", false)):
			c += 1
	return c


func _all_done(arr: Array) -> bool:
	if arr.size() < 5:
		return false
	for a in arr:
		if not bool(a.get("done", false)):
			return false
	return true


func _test_page_integration() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var lab: Control = host.get_child(0)
	var canvas: LabCanvas = lab.get("canvas")
	_check(lab.get("module") is ChemistryModule, "实验台加载化学模块")
	_check(canvas != null and canvas.get_nodes().size() == 3, "碳酸钙实验初始 3 件器材")
	if canvas == null:
		return
	var tube: ApparatusNode = null
	var lamp: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			tube = n
		elif n.def_id == "alcohol_lamp":
			lamp = n
	_check(tube != null and lamp != null, "找到试管与酒精灯")
	if tube == null or lamp == null:
		return
	# 左侧模式切换：药品页签
	var mode_row: Control = lab.get("_left_mode_row")
	_check(mode_row != null and mode_row.visible, "化学板块显示 器材 / 药品 切换")
	var btns: Dictionary = lab.get("_reagent_mode_btns")
	_check(btns.has("apparatus") and btns.has("reagents"), "模式切换包含器材与药品两个按钮")
	(btns["reagents"] as Button).button_pressed = true
	(btns["reagents"] as Button).pressed.emit()
	await get_tree().process_frame
	var grid: GridContainer = lab.get("_apparatus_grid")
	_check(grid != null and grid.get_child_count() == 11 and grid.get_child(0) is ReagentCard, "药品页签显示 11 张药品卡片")
	# v0.22.0：未选中容器时点击药品 → 在画布放置该药品的试剂瓶（A5 自由摆放），不加入容器
	var before_n := canvas.get_nodes().size()
	canvas.select_node(null)
	lab.call("_on_reagent_clicked", "hcl")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "" and canvas.get_nodes().size() == before_n + 1, "未选中容器时点击药品：放入试剂瓶而非加入容器")
	var bottle0: ApparatusNode = canvas.get_selected()
	_check(bottle0 != null and bottle0.def_id == "bottle_hcl" and str(bottle0.get_prop("content", "")) == "hcl",
		"放置的试剂瓶为稀盐酸试剂瓶（bottle_hcl）")
	_check(str(bottle0.solver_overlay.get("readout", "")) == "稀盐酸", "试剂瓶头顶读数显示瓶内药品名")
	lab.call("_delete_selected")
	await get_tree().process_frame
	canvas.select_node(null)
	# 选中试管后加药品
	canvas.select_node(tube)
	lab.call("_on_reagent_clicked", "caco3")
	_check(str(tube.get_prop("content", "")) == "caco3", "加入碳酸钙 → 容器状态 caco3")
	lab.call("_on_reagent_clicked", "hcl")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "caco3_hcl", "再加入稀盐酸 → 容器状态 caco3_hcl")
	print("  tube overlay after add: ", tube.solver_overlay)
	_check(str(tube.solver_overlay.get("chem", {}).get("effect", "")) == "bubbles", "未运行也能预览气泡现象")
	_check(lab.get("solver") is ChemistrySolver, "未运行时预创建 ChemistrySolver 用于预览")
	# 撤销 / 重做
	lab.call("_do_undo")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "caco3", "撤销后回到 caco3")
	_check(str(tube.solver_overlay.get("chem", {}).get("effect", "")) == "solid", "撤销后预览固体状态")
	lab.call("_do_redo")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "caco3_hcl", "重做后回到 caco3_hcl")
	# 属性面板显示容器内容
	lab.set("_right_tab", "props")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	# 点燃酒精灯 → 火焰；运行 → 采样
	canvas.select_node(lamp)
	lab.call("_apply_prop", lamp, "lit", true)
	await get_tree().process_frame
	_check(float(lamp.solver_overlay.get("flame", 0.0)) > 0.5, "点燃酒精灯后显示火焰")
	# v0.20.0：实验台加载时已自动实时运算，无需再点「运行」
	_check(bool(lab.get("_running")) and lab.get("solver") != null, "实验台进入即处于实时运行状态")
	lab.call("_ensure_running")
	var solver: ChemistrySolver = lab.get("solver") as ChemistrySolver
	_check(solver != null, "实验台使用 ChemistrySolver")
	if solver != null:
		for i in 20:
			lab.call("_process", 0.05)
		var has_gas := false
		for r in solver.readings():
			if str(r.get("item", "")).contains("CO₂") and float(r.get("value", 0.0)) > 4.0:
				has_gas = true
		_check(has_gas, "实验台运行产生 CO₂ 体积记录")
		_check(str(tube.solver_overlay.get("warning", "")).contains("加热"), "运行中加热提示显示在容器上")
	lab.set("_right_tab", "records")
	lab.call("_refresh_panel")
	await get_tree().process_frame
	_check(lab.get("_panel_body") != null and (lab.get("_panel_body") as Control).get_child_count() > 0, "记录页渲染成功")
	lab.call("_toggle_run")
	_check(not bool(lab.get("_running")), "再次点击暂停")
	# 清空容器（容器属性行按钮对应逻辑）
	lab.call("_apply_prop", tube, "content", "")
	_check(str(tube.get_prop("content", "")) == "" and tube.solver_overlay.is_empty(), "清空容器后叠加层消失")
	lab.call("_apply_prop", tube, "content", "fe_cuso4")
	_check(str(tube.get_prop("content", "")) == "fe_cuso4", "直接设置混合状态 fe_cuso4")
	# 保存 → 清空 → 打开恢复内容
	lab.call("_save_experiment")
	var save_path := "user://experiments/碳酸钙与稀盐酸的反应.zplab"
	var saved_txt := ""
	if FileAccess.file_exists(save_path):
		var f := FileAccess.open(save_path, FileAccess.READ)
		saved_txt = f.get_as_text()
		f.close()
	_check(saved_txt.contains("\"content\"") and saved_txt.contains("fe_cuso4"), "存档 JSON 含容器 content 状态")
	canvas.clear()
	_check(canvas.get_nodes().is_empty(), "清空画布")
	lab.call("_load_save", save_path)
	await get_tree().process_frame
	await get_tree().process_frame
	var restored: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			restored = n
	_check(canvas.get_nodes().size() == 3 and restored != null and str(restored.get_prop("content", "")) == "fe_cuso4", "打开存档恢复容器内容与 3 件器材")
	lab.call("_reset_to_initial")
	await get_tree().process_frame
	var reset_tube: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			reset_tube = n
	_check(reset_tube != null and str(reset_tube.get_prop("content", "")) == "", "重置后容器恢复为空")
	# 切换到铁与硫酸铜实验
	Router.navigate("lab", {"module": "chemistry", "experiment": "iron_cuso4"})
	await get_tree().process_frame
	await get_tree().process_frame
	var lab2: Control = host.get_child(0)
	var canvas2: LabCanvas = lab2.get("canvas")
	_check(canvas2 != null and canvas2.get_nodes().size() == 2, "铁与硫酸铜实验初始 2 件器材")
	if canvas2 != null:
		var beaker: ApparatusNode = null
		for n in canvas2.get_nodes():
			if n.def_id == "beaker":
				beaker = n
		if beaker != null:
			canvas2.select_node(beaker)
			lab2.set("_left_mode", "reagents")
			lab2.call("_refresh_apparatus_grid")
			lab2.call("_on_reagent_clicked", "fe")
			lab2.call("_on_reagent_clicked", "cuso4")
			await get_tree().process_frame
			_check(str(beaker.get_prop("content", "")) == "fe_cuso4" and str(beaker.solver_overlay.get("chem", {}).get("effect", "")) == "copper", "烧杯中加入铁钉与硫酸铜 → 析出铜现象")


func _test_titration_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "neutralization_titration"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 3, "滴定实验台载入 3 件器材（烧杯 / 滴定管 / pH 计）")
	if canvas == null:
		return
	var beaker: ApparatusNode = null
	var burette: ApparatusNode = null
	var meter: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "beaker":
			beaker = n
		elif n.def_id == "burette":
			burette = n
		elif n.def_id == "ph_meter":
			meter = n
	_check(beaker != null and burette != null and meter != null, "找到烧杯 / 滴定管 / pH 计")
	if beaker == null or burette == null or meter == null:
		return
	_check(str(beaker.solver_overlay.get("readout", "")).contains("碱性") and str(meter.solver_overlay.get("readout", "")) == "pH 13.00 · 碱性",
		"预览：烧杯显碱性、pH 计读数 pH 13.00 · 碱性")
	_check(str(burette.solver_overlay.get("readout", "")) == "已滴加 0.0 mL", "预览：滴定管读数 已滴加 0.0 mL")
	canvas.select_node(beaker)
	page.set("_left_mode", "reagents")
	page.call("_on_reagent_clicked", "phenolphthalein")
	await get_tree().process_frame
	_check(str(beaker.get_prop("content", "")) == "naoh_phen" and str(beaker.solver_overlay.get("readout", "")).contains("酚酞变红"),
		"加酚酞后预览立即变红（未运行）")
	page.call("_toggle_demo")
	var waited := 0.0
	while bool(page.get("_demo_active")) and waited < 30.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(page.get("_demo_active")), "滴定一键演示自动播放完毕（%.1f s）" % waited)
	page.call("_eval_steps")
	var auto: Array = page.get("_auto_steps")
	_check(auto.size() == 5 and _all_done(auto), "演示完成后 5 / 5 步自动判定达成")
	_check(not bool(page.get("_running")), "演示结束时已自动暂停模拟")
	# 演示开始前会重置到初始布局并重建节点，重新取得当前节点引用
	beaker = null
	burette = null
	meter = null
	for n in canvas.get_nodes():
		if n.def_id == "beaker":
			beaker = n
		elif n.def_id == "burette":
			burette = n
		elif n.def_id == "ph_meter":
			meter = n
	if beaker == null or burette == null or meter == null:
		_check(false, "演示后重新取得烧杯 / 滴定管 / pH 计节点")
		return
	var solver: ChemistrySolver = page.get("solver") as ChemistrySolver
	_check(solver != null, "化学实验台使用 ChemistrySolver")
	if solver != null:
		var ser: Dictionary = solver.series()
		var pts: Array = ser.get("points", [])
		var seen_v := {}
		for p in pts:
			seen_v[snappedf((p as Vector2).x, 0.05)] = true
		_check(str(ser.get("title", "")).contains("pH") and seen_v.size() >= 5,
			"演示生成 pH–滴加体积曲线（%d 个数据点 / %d 组体积）" % [pts.size(), seen_v.size()])
	_check(str(meter.solver_overlay.get("readout", "")) == "pH 2.61 · 酸性", "演示结束 pH 计显示 pH 2.61 · 酸性（实际 %s）" % str(meter.solver_overlay.get("readout", "")))
	_check(str(beaker.solver_overlay.get("readout", "")).contains("酚酞褪色") and str(beaker.solver_overlay.get("readout", "")).contains("酸性"),
		"演示结束烧杯为酚酞褪色 · 酸性")
	_check(str(burette.solver_overlay.get("readout", "")) == "已滴加 21.0 mL", "演示结束滴定管读数 已滴加 21.0 mL")


func _test_order_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 2, "用量与顺序实验台载入 2 只烧杯（碳酸钠溶液 / 稀盐酸）")
	if canvas == null:
		return
	var beakers: Array = []
	for n in canvas.get_nodes():
		if n.def_id == "beaker":
			beakers.append(n)
	_check(beakers.size() == 2 and str(beakers[0].get_prop("content", "")) == "na2co3" and str(beakers[1].get_prop("content", "")) == "hcl",
		"初始左杯碳酸钠溶液、右杯稀盐酸")
	if beakers.size() < 2:
		return
	_check(str(beakers[0].solver_overlay.get("readout", "")).contains("碳酸钠溶液"), "预览：左杯显示碳酸钠溶液")
	# 手动操作左杯：第一次加盐酸无明显现象，第二次冒气泡
	page.set("_left_mode", "reagents")
	page.call("_refresh_left_mode")
	page.call("_refresh_apparatus_grid")
	canvas.select_node(beakers[0])
	page.call("_on_reagent_clicked", "hcl")
	await get_tree().process_frame
	_check(str(beakers[0].get_prop("content", "")) == "hcl_na2co3_1" and str(beakers[0].solver_overlay.get("readout", "")).contains("无明显现象"),
		"左杯第 1 次加盐酸：状态 hcl_na2co3_1 且读数无明显现象")
	page.call("_on_reagent_clicked", "hcl")
	await get_tree().process_frame
	_check(str(beakers[0].get_prop("content", "")) == "hcl_na2co3" and str(beakers[0].solver_overlay.get("readout", "")).contains("冒气泡"),
		"左杯第 2 次加盐酸：状态 hcl_na2co3 且冒气泡")
	# 撤销 / 重做保持用量步骤
	page.call("_do_undo")
	await get_tree().process_frame
	_check(str(beakers[0].get_prop("content", "")) == "hcl_na2co3_1", "撤销后回到无明显现象中间体")
	page.call("_do_redo")
	await get_tree().process_frame
	_check(str(beakers[0].get_prop("content", "")) == "hcl_na2co3", "重做后回到盐酸过量状态")
	# 一键演示：自动走完 4 / 5 自动步骤，方程式步骤保持手动
	page.call("_toggle_demo")
	var waited := 0.0
	while bool(page.get("_demo_active")) and waited < 45.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(page.get("_demo_active")), "用量与顺序一键演示自动播放完毕（%.1f s）" % waited)
	page.call("_eval_steps")
	var auto: Array = page.get("_auto_steps")
	_check(auto.size() == 5 and _count_done(auto) == 4 and not bool(auto[4].get("done", false)),
		"演示完成后 4 / 5 自动判定达成，方程式书写为手动")
	_check(not bool(page.get("_running")), "演示结束时已自动暂停模拟")
	var b0: ApparatusNode = null
	var b1: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "beaker":
			if b0 == null:
				b0 = n
			else:
				b1 = n
	if b0 == null or b1 == null:
		_check(false, "演示后重新取得两只烧杯节点")
		return
	_check(str(b0.get_prop("content", "")) == "hcl_na2co3" and str(b1.get_prop("content", "")) == "hcl_na2co3",
		"演示结束左杯（先少量后过量）与右杯（反滴）均为 hcl_na2co3")
	_check(str(b0.solver_overlay.get("readout", "")).contains("冒气泡") and str(b1.solver_overlay.get("readout", "")).contains("冒气泡"),
		"演示结束两只烧杯读数均为冒气泡 · CO₂")
	var solver: ChemistrySolver = page.get("solver") as ChemistrySolver
	if solver != null:
		var has_co2 := false
		for r in solver.readings():
			if str(r.get("item", "")) == "生成 CO₂ 体积":
				has_co2 = true
		_check(has_co2, "演示运行记录生成 CO₂ 体积")


func _test_hydrogen_page() -> void:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "zn_h2so4_hydrogen"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	_check(canvas != null and canvas.get_nodes().size() == 3, "锌与稀硫酸实验台载入 3 件器材（试管 / 酒精灯 / 温度计）")
	if canvas == null:
		return
	var tube: ApparatusNode = null
	var lamp: ApparatusNode = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			tube = n
		elif n.def_id == "alcohol_lamp":
			lamp = n
	if tube == null or lamp == null:
		_check(false, "找到试管与酒精灯")
		return
	page.set("_left_mode", "reagents")
	page.call("_refresh_left_mode")
	page.call("_refresh_apparatus_grid")
	canvas.select_node(tube)
	page.call("_on_reagent_clicked", "zn")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "zn" and str(tube.solver_overlay.get("chem", {}).get("effect", "")) == "metal",
		"试管加入锌粒：显示金属固体")
	page.call("_on_reagent_clicked", "h2so4")
	await get_tree().process_frame
	_check(str(tube.get_prop("content", "")) == "h2so4_zn" and str(tube.solver_overlay.get("readout", "")).contains("H₂")
		and str(tube.solver_overlay.get("chem", {}).get("effect", "")) == "bubbles", "加稀硫酸后预览冒气泡 · H₂")
	page.call("_toggle_demo")
	var waited := 0.0
	while bool(page.get("_demo_active")) and waited < 35.0:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	_check(not bool(page.get("_demo_active")), "锌与稀硫酸一键演示自动播放完毕（%.1f s）" % waited)
	page.call("_eval_steps")
	var auto: Array = page.get("_auto_steps")
	_check(auto.size() == 4 and _count_done(auto) == 4, "演示完成后 4 / 4 步自动判定达成")
	_check(not bool(page.get("_running")), "演示结束时已自动暂停模拟")
	tube = null
	lamp = null
	for n in canvas.get_nodes():
		if n.def_id == "test_tube":
			tube = n
		elif n.def_id == "alcohol_lamp":
			lamp = n
	if tube == null or lamp == null:
		_check(false, "演示后重新取得试管与酒精灯节点")
		return
	_check(str(tube.get_prop("content", "")) == "h2so4_zn" and str(tube.solver_overlay.get("readout", "")).contains("H₂"),
		"演示结束试管为锌与稀硫酸（冒气泡 · H₂）")
	_check(bool(lamp.get_prop("lit", false)) and lamp.position.distance_to(tube.position) <= 240.0, "演示结束酒精灯已点燃并靠近试管")
	var solver: ChemistrySolver = page.get("solver") as ChemistrySolver
	if solver != null:
		var has_h2 := false
		var has_co2 := false
		for r in solver.readings():
			if str(r.get("item", "")) == "生成 H₂ 体积":
				has_h2 = true
			if str(r.get("item", "")).contains("CO₂"):
				has_co2 = true
		_check(has_h2 and not has_co2, "演示运行记录生成 H₂ 体积且不出现 CO₂ 读数")


## 自由沙盘（v0.22.0）：容器靠近倾倒守恒转移与反应、拖到酒精灯吸附加热、倾倒操作条与撤销。
func _test_sandbox() -> void:
	# --- 状态级：整份倾倒走通用反应规则 ---
	var a1: Dictionary = ReactionEngine.mix_states("", "hcl")
	_check(bool(a1.get("changed", false)) and str(a1.get("state", "")) == "hcl", "倾倒：空容器倒入稀盐酸 → 盛装 hcl")
	var a2: Dictionary = ReactionEngine.mix_states("hcl", "na2co3")
	_check(bool(a2.get("changed", false)) and str(a2.get("state", "")) != "hcl" and str(a2.get("effect", "")) == "bubbles",
		"倾倒：盐酸中倒入碳酸钠溶液 → 立即产生气泡")
	var a3: Dictionary = ReactionEngine.mix_states("naoh", "naoh")
	_check(not bool(a3.get("changed", true)), "倾倒：相同溶液并入无变化")
	var a4: Dictionary = ReactionEngine.mix_states("hcl", "")
	_check(not bool(a4.get("changed", true)), "倾倒：来源为空不转移")
	# --- 空间关系 ---
	var b1 := _make_node("beaker", {"content": "hcl"})
	var b2 := _make_node("beaker", {"content": ""})
	b1.position = Vector2(-70, 40)
	b2.position = Vector2(70, 40)
	_check(SandboxRules.pour_score(b1, b2) > 0.0, "两烧杯靠近（口部约 140 px）满足倾倒关系")
	b2.position = Vector2(420, 40)
	_check(SandboxRules.pour_score(b1, b2) < 0.0, "相距过远不判定倾倒")
	b2.position = Vector2(70, 40)
	var pair := SandboxRules.nearest_pour_pair([b1, b2], b2)
	_check(pair.get("source") == b1 and pair.get("target") == b2, "倾倒配对：选中空烧杯时由旁边盛液烧杯倒入")
	var lamp := _make_node("alcohol_lamp", {"lit": true})
	var tube := _make_node("test_tube", {"content": "h2o"})
	lamp.position = Vector2(0, 120)
	tube.position = Vector2(-260, 120)
	_check(SandboxRules.nearest_lit_lamp([lamp, tube], tube, Vector2(20, 10)) == lamp, "试管拖到点燃的酒精灯附近可吸附")
	tube.position = SandboxRules.snap_heat_pos(lamp, tube)
	_check(bool(SandboxRules.heat_alignment(lamp, tube).get("aligned", false)), "吸附后容器底部位于外焰中部（aligned）")
	tube.position = Vector2(260, 120)
	_check(not bool(SandboxRules.heat_alignment(lamp, tube).get("aligned", true)), "远离火焰时不判定对准外焰")
	# --- 实验台：倾倒操作条 → 转移 → 撤销 ---
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	if canvas == null or canvas.get_nodes().size() != 2:
		_check(false, "载入碳酸钠与稀盐酸实验台（2 个烧杯）")
		return
	var left: ApparatusNode = canvas.get_nodes()[0]
	var right: ApparatusNode = canvas.get_nodes()[1]
	_check(str(left.get_prop("content", "")) == "na2co3" and str(right.get_prop("content", "")) == "hcl",
		"初始两烧杯分别为碳酸钠溶液与稀盐酸")
	canvas.move_node_to(left, Vector2(-60, 40))
	canvas.move_node_to(right, Vector2(60, 40))
	canvas.select_node(left)
	page.set("_sandbox_tick", 0.0)
	page.call("_tick_sandbox", 0.1)
	var bar: Control = page.get("_sandbox_bar")
	var sbtn: Button = page.get("_sandbox_btn")
	_check(bar != null and bar.visible and sbtn != null and sbtn.text == "把烧杯倒入烧杯", "两容器靠近时浮出「倾倒」操作条")
	_check(not canvas.pour_hint.is_empty() and canvas.pour_hint.get("source") == left, "画布显示倾倒口部连线提示")
	page.call("_on_pour_pressed")
	await get_tree().process_frame
	_check(str(left.get_prop("content", "")) == "" and str(right.get_prop("content", "")) != "hcl",
		"倾倒后源容器清空、目标容器得到生成物")
	_check(str(right.solver_overlay.get("chem", {}).get("effect", "")) == "bubbles", "倾倒混合后目标容器预览冒气泡")
	_check(not bar.visible and canvas.pour_hint.is_empty(), "倾倒完成后操作条与提示消失")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(str(left.get_prop("content", "")) == "na2co3" and str(right.get_prop("content", "")) == "hcl",
		"撤销倾倒：两容器恢复原状态（物质守恒）")
	# --- 实验台：拖到点燃的酒精灯上吸附加热 ---
	page.call("_add_apparatus", "alcohol_lamp", Vector2(320, 140), false)
	await get_tree().process_frame
	var lamp2: ApparatusNode = canvas.get_selected()
	_check(lamp2 != null and lamp2.def_id == "alcohol_lamp", "添加酒精灯用于加热吸附测试")
	if lamp2 != null:
		page.call("_apply_prop", lamp2, "lit", true)
		page.call("_add_apparatus", "test_tube", Vector2(-320, 0), false)
		await get_tree().process_frame
		var tube2: ApparatusNode = canvas.get_selected()
		_check(tube2 != null and tube2.def_id == "test_tube", "添加试管用于加热吸附测试")
		if tube2 != null:
			page.call("_apply_prop", tube2, "content", "h2so4_zn")
			var drop := lamp2.position + Vector2(20, -40)
			page.call("_on_drag_finished", tube2, tube2.position, drop)
			await get_tree().process_frame
			var snapped := SandboxRules.snap_heat_pos(lamp2, tube2)
			_check(tube2.position.distance_to(snapped) < 1.0, "试管松手在酒精灯附近 → 吸附到外焰上方")
			_check(bool(SandboxRules.heat_alignment(lamp2, tube2).get("aligned", false)), "吸附后容器对准外焰")
			_check(str(tube2.solver_overlay.get("warning", "")).contains("外焰"), "对准外焰加热时容器显示「外焰加热中」")
			_check(str(lamp2.solver_overlay.get("readout", "")) == "外焰加热中", "酒精灯读数显示「外焰加热中」")
			page.call("_do_undo")
			await get_tree().process_frame
			_check(tube2.position.distance_to(Vector2(-320, 0)) < 1.0, "撤销移动后试管回到原位置")


## 自由沙盘道具（v0.22.0 / A4）：点火器、灯帽、胶头滴管、玻璃棒。
func _test_tools() -> void:
	var lamp_u := _make_node("alcohol_lamp", {"lit": false})
	var ign_u := _make_node("igniter")
	_check(str(ign_u.def.get("tool_kind", "")) == "igniter", "点火器带道具标记 tool_kind")
	var r1: Dictionary = _mod.use_tool("igniter", lamp_u, ign_u)
	_check(bool(r1.get("ok", false)) and (r1.get("changes", []) as Array).size() == 1 and str(r1.changes[0].key) == "lit" and bool(r1.changes[0].value),
		"点火器作用于酒精灯 → 变更 lit=true")
	var cap_u := _make_node("lamp_cap")
	var r2: Dictionary = _mod.use_tool("lamp_cap", lamp_u, cap_u)
	_check(not bool(r2.get("ok", true)) and str(r2.get("message", "")).contains("没有点燃"), "灯帽对未点燃的酒精灯无效")
	lamp_u.set_prop("lit", true)
	var r3: Dictionary = _mod.use_tool("lamp_cap", lamp_u, cap_u)
	_check(bool(r3.get("ok", false)) and not bool(r3.changes[0].value), "灯帽作用于点燃的酒精灯 → 变更 lit=false")
	var drop_u := _make_node("dropper")
	var bk_u := _make_node("beaker", {"content": "hcl"})
	var r4: Dictionary = _mod.use_tool("dropper", bk_u, drop_u)
	_check(bool(r4.get("ok", false)) and str(r4.changes[0].node) == "tool" and str(r4.changes[0].value) == "hcl", "空滴管拖到稀盐酸烧杯 → 吸取 hcl")
	drop_u.set_prop("state", "hcl")
	var bk2_u := _make_node("beaker", {"content": "na2co3"})
	var r5: Dictionary = _mod.use_tool("dropper", bk2_u, drop_u)
	_check(bool(r5.get("ok", false)) and str(r5.changes[0].node) == "target" and str(r5.changes[0].value) != "na2co3", "吸有稀盐酸的滴管滴入碳酸钠溶液 → 目标容器生成新状态")
	var rod_u := _make_node("glass_rod")
	var r6: Dictionary = _mod.use_tool("glass_rod", _make_node("beaker", {"content": ""}), rod_u)
	_check(not bool(r6.get("ok", true)) and str(r6.get("message", "")).contains("空的"), "玻璃棒搅拌空容器给出提示")
	var r7: Dictionary = _mod.use_tool("glass_rod", bk2_u, rod_u)
	_check(bool(r7.get("ok", false)) and (r7.get("changes", []) as Array).is_empty(), "玻璃棒搅拌盛液容器：提示但不改变化学状态")
	# --- 页面级：拖道具到目标物品上直接操控（自动回位 + 撤销） ---
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	if canvas == null or canvas.get_nodes().size() != 2:
		_check(false, "载入实验台用于道具拖放测试")
		return
	var left: ApparatusNode = canvas.get_nodes()[0]
	var right: ApparatusNode = canvas.get_nodes()[1]
	page.call("_add_apparatus", "alcohol_lamp", Vector2(300, 150), false)
	await get_tree().process_frame
	var lamp: ApparatusNode = canvas.get_selected()
	page.call("_add_apparatus", "lamp_cap", Vector2(240, -160), false)
	await get_tree().process_frame
	var cap: ApparatusNode = canvas.get_selected()
	page.call("_apply_prop", lamp, "lit", true)
	var cap_home := cap.position
	page.call("_on_drag_finished", cap, cap_home, lamp.position + Vector2(0, -30))
	await get_tree().process_frame
	_check(not bool(lamp.get_prop("lit", false)), "把灯帽拖到点燃的酒精灯上 → 盖灭火焰")
	_check(cap.position.distance_to(cap_home) < 1.0, "使用后灯帽自动回到原位")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(bool(lamp.get_prop("lit", false)), "撤销盖灭操作后酒精灯重新点燃")
	page.call("_add_apparatus", "igniter", Vector2(300, -200), false)
	await get_tree().process_frame
	var ign: ApparatusNode = canvas.get_selected()
	page.call("_apply_prop", lamp, "lit", false)
	var ign_home := ign.position
	page.call("_on_drag_finished", ign, ign_home, lamp.position + Vector2(12, -30))
	await get_tree().process_frame
	_check(bool(lamp.get_prop("lit", false)), "把点火器拖到酒精灯上 → 点燃酒精灯")
	_check(ign.position.distance_to(ign_home) < 1.0, "使用后点火器自动回到原位")
	page.call("_add_apparatus", "dropper", Vector2(-80, -220), false)
	await get_tree().process_frame
	var drop: ApparatusNode = canvas.get_selected()
	var drop_home := drop.position
	page.call("_on_drag_finished", drop, drop_home, right.position)
	await get_tree().process_frame
	_check(str(drop.get_prop("state", "")) == "hcl" and str(drop.solver_overlay.get("readout", "")).contains("稀盐酸"),
		"把胶头滴管拖到稀盐酸烧杯上 → 吸取液体并显示读数")
	page.call("_on_drag_finished", drop, drop_home, left.position)
	await get_tree().process_frame
	_check(str(left.get_prop("content", "")) != "na2co3", "再拖到碳酸钠溶液上 → 滴加反应")
	_check(drop.position.distance_to(drop_home) < 1.0, "滴加后滴管自动回到原位")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(str(left.get_prop("content", "")) == "na2co3", "撤销滴加后碳酸钠溶液恢复")
	page.call("_add_apparatus", "glass_rod", Vector2(-260, -120), false)
	await get_tree().process_frame
	var rod: ApparatusNode = canvas.get_selected()
	var rod_home := rod.position
	page.call("_on_drag_finished", rod, rod_home, Vector2(600, 400))
	await get_tree().process_frame
	_check(rod.position.distance_to(rod_home) < 1.0 and str(left.get_prop("content", "")) == "na2co3", "道具拖到空白处：回到原位且不影响容器")


## 自由沙盘（v0.22.0 / A5）：药品瓶实体自由摆放、拖到容器倾倒（瓶内药品不减少）与拖放接收。
func _test_bottles() -> void:
	var bdef: Dictionary = _mod.bottle_def("cuso4")
	_check(str(bdef.get("id", "")) == "bottle_cuso4" and bool(bdef.get("reusable_source", false))
		and not bool(bdef.get("heatable", true)) and not bool(bdef.get("can_receive", true)), "试剂瓶定义：可倾倒 / 不减少 / 不可加热 / 不可作为倾倒目标")
	_check(str(_mod.find_apparatus("bottle_cuso4").get("name", "")) == "硫酸铜溶液试剂瓶", "find_apparatus 能解析动态试剂瓶定义")
	_check(_mod.find_apparatus("no_such").is_empty(), "未知器材 id 仍返回空")
	var bnode := _make_node("bottle_cuso4", {})
	_check(str(bnode.get_prop("content", "")) == "cuso4" and str(bnode.solver_overlay.get("readout", "")) == "",
		"试剂瓶节点默认盛装对应药品")
	var canvas0 := LabCanvas.new()
	_check(canvas0._can_drop_data(Vector2.ZERO, {"kind": "reagent", "id": "hcl"}), "画布接受药品卡片拖放（kind=reagent）")
	_check(not canvas0._can_drop_data(Vector2.ZERO, {"kind": "other"}), "画布拒绝未知拖放类型")
	canvas0.free()
	# --- 页面级：点击药品放瓶 → 拖到烧杯倾倒 → 撤销 / 重做 ---
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "na2co3_hcl_order"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	if canvas == null or canvas.get_nodes().size() != 2:
		_check(false, "载入实验台用于试剂瓶测试")
		return
	var left: ApparatusNode = canvas.get_nodes()[0]
	var right: ApparatusNode = canvas.get_nodes()[1]
	canvas.select_node(null)
	page.call("_on_reagent_clicked", "na2co3")
	await get_tree().process_frame
	var bottle: ApparatusNode = canvas.get_selected()
	_check(bottle != null and bottle.def_id == "bottle_na2co3" and canvas.get_nodes().size() == 3, "未选中容器点击碳酸钠溶液 → 放置碳酸钠溶液试剂瓶")
	if bottle == null:
		return
	_check(SandboxRules.is_pour_source(bottle) and not SandboxRules.is_pour_target(bottle) and not SandboxRules.is_heatable(bottle),
		"空间规则：试剂瓶可作倾倒源、不可作目标、不可加热吸附")
	canvas.move_node_to(right, Vector2(90, 40))
	canvas.move_node_to(bottle, Vector2(-40, 40))
	page.set("_sandbox_tick", 0.0)
	page.call("_tick_sandbox", 0.1)
	var bar: Control = page.get("_sandbox_bar")
	var sbtn: Button = page.get("_sandbox_btn")
	_check(bar != null and bar.visible and sbtn != null and sbtn.text == "把碳酸钠溶液倒入烧杯", "试剂瓶靠近盛液烧杯：浮出「把碳酸钠溶液倒入烧杯」")
	page.call("_on_pour_pressed")
	await get_tree().process_frame
	_check(str(right.get_prop("content", "")) != "hcl" and str(right.solver_overlay.get("chem", {}).get("effect", "")) == "bubbles",
		"把碳酸钠溶液试剂瓶倒入稀盐酸 → 立即产生气泡")
	_check(str(bottle.get_prop("content", "")) == "na2co3", "倾倒后试剂瓶内药品不减少（仍为 na2co3）")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(str(right.get_prop("content", "")) == "hcl" and str(bottle.get_prop("content", "")) == "na2co3",
		"撤销倾倒：稀盐酸恢复、试剂瓶不变")
	page.call("_do_redo")
	await get_tree().process_frame
	_check(str(right.get_prop("content", "")) != "hcl" and str(bottle.get_prop("content", "")) == "na2co3",
		"重做倾倒：再次生成产物且试剂瓶仍不减少")
	_check(str(left.get_prop("content", "")) == "na2co3", "另一烧杯不受影响")
	# 拖放药品卡片到画布：在落点放置试剂瓶（可撤销）
	var before := canvas.get_nodes().size()
	page.call("_on_reagent_dropped", "cuso4", Vector2(220, -60))
	await get_tree().process_frame
	var bottle2: ApparatusNode = canvas.get_selected()
	_check(canvas.get_nodes().size() == before + 1 and bottle2 != null and bottle2.def_id == "bottle_cuso4"
		and str(bottle2.get_prop("content", "")) == "cuso4", "把硫酸铜溶液卡片拖到画布 → 在落点放置试剂瓶")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(canvas.get_nodes().size() == before, "撤销放置试剂瓶后画布节点数恢复")


## 化学容器与量取器材（v0.26.0 C1 批次 1）：10 件新器材定义 / vessel 几何 / 可加热与倾倒规则 / 量筒读数 / 实验台集成。
func _test_glassware() -> void:
	_check(_mod.apparatus.size() == 23, "化学器材 23 件（新增 10 件容器量取器材 + pH 试纸）")
	var new_ids := ["wide_mouth_bottle", "narrow_mouth_bottle", "conical_flask", "round_flask",
		"measuring_cylinder", "gas_jar", "water_trough", "evaporating_dish", "funnel", "wire_gauze"]
	for id in new_ids:
		var d: Dictionary = _mod.find_apparatus(id)
		_check(not d.is_empty() and ResourceLoader.exists(str(d.get("icon", ""))), "器材 %s：定义与自绘 SVG 存在" % id)
	var presets: Dictionary = ApparatusNode.ChemLayer.VESSEL_PRESETS
	for id in ["wide_mouth_bottle", "narrow_mouth_bottle", "conical_flask", "round_flask",
			"measuring_cylinder", "gas_jar", "water_trough", "evaporating_dish", "funnel"]:
		var d2: Dictionary = _mod.find_apparatus(id)
		var vk := str(d2.get("vessel", ""))
		_check(vk != "" and presets.has(vk), "器材 %s 的 vessel 几何已登记（%s）" % [id, vk])
	# 可加热 / 可倾倒 / 接收规则
	var flask := _make_node("conical_flask", {"content": "hcl"})
	var cyl := _make_node("measuring_cylinder", {"content": "na2co3", "reading": 12.5})
	var dish := _make_node("evaporating_dish", {"content": "water"})
	var funnel := _make_node("funnel", {"content": ""})
	var gc := _make_node("gas_jar", {"content": ""})
	_check(SandboxRules.is_heatable(flask) and SandboxRules.is_heatable(dish), "锥形瓶 / 蒸发皿可拖到酒精灯上直接加热")
	_check(not SandboxRules.is_heatable(cyl) and not SandboxRules.is_heatable(funnel) and not SandboxRules.is_heatable(gc),
		"量筒 / 漏斗 / 集气瓶不可直接加热")
	_check(not SandboxRules.is_pour_source(funnel) and SandboxRules.is_pour_target(funnel), "漏斗只能接收倾倒（不作倾倒源）")
	_check(SandboxRules.is_pour_source(flask) and SandboxRules.is_pour_target(flask), "锥形瓶可倾倒也可接收")
	# 量筒精确读数胶囊
	var s := ChemistrySolver.new()
	s.setup(_mod, {}, [flask, cyl, dish, funnel])
	_check(str(s.overlay_for(cyl).get("readout", "")) == "碳酸钠溶液 · 12.5 mL", "量筒读数胶囊：药品名 · 读数 mL")
	cyl.set_prop("reading", 30.0)
	_check(str(s.overlay_for(cyl).get("readout", "")) == "碳酸钠溶液 · 30.0 mL", "调整液面读数后量筒读数同步更新")
	cyl.set_prop("content", "")
	_check(str(s.overlay_for(cyl).get("readout", "")) == "量筒读数 30.0 mL", "空量筒也显示液面读数")
	var ov_f: Dictionary = s.overlay_for(flask)
	_check(str(ov_f.get("chem", {}).get("effect", "")) == "" and str(ov_f.get("readout", "")) == "稀盐酸",
		"锥形瓶叠加层：无现象时报出药品名")
	# 蒸发皿对准外焰加热（空间规则）
	var lamp := _make_node("alcohol_lamp", {"lit": true})
	lamp.position = Vector2(0, 120)
	dish.position = SandboxRules.snap_heat_pos(lamp, dish)
	_check(bool(SandboxRules.heat_alignment(lamp, dish).get("aligned", false)), "蒸发皿吸附后对准酒精灯外焰")
	var s2 := ChemistrySolver.new()
	s2.setup(_mod, {}, [lamp, dish])
	_check(str(s2.overlay_for(lamp).get("readout", "")) == "外焰加热中", "外焰对准蒸发皿时酒精灯显示「外焰加热中」")
	# 页面级：添加锥形瓶与量筒 → 量筒靠近锥形瓶倾倒 → 反应 → 撤销恢复
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	if canvas == null:
		_check(false, "载入化学实验台用于容器器材测试")
		return
	# 把实验自带试管移到一边，避免成为量筒最近倾倒目标
	for en in canvas.get_nodes():
		if en is ApparatusNode and (en as ApparatusNode).def_id == "test_tube":
			canvas.move_node_to(en as ApparatusNode, Vector2(520, 380))
	page.call("_add_apparatus", "conical_flask", Vector2(-90, 80), false)
	await get_tree().process_frame
	var pf: ApparatusNode = canvas.get_selected()
	page.call("_apply_prop", pf, "content", "hcl")
	page.call("_add_apparatus", "measuring_cylinder", Vector2(40, 80), false)
	await get_tree().process_frame
	var pc: ApparatusNode = canvas.get_selected()
	page.call("_apply_prop", pc, "content", "na2co3")
	page.call("_apply_prop", pc, "reading", 15.0)
	_check(pf != null and pf.def_id == "conical_flask" and str(pf.solver_overlay.get("readout", "")) == "稀盐酸",
		"实验台添加锥形瓶并显示叠加层读数")
	_check(pc != null and pc.def_id == "measuring_cylinder"
		and str(pc.solver_overlay.get("readout", "")) == "碳酸钠溶液 · 15.0 mL", "实验台添加量筒并显示精确读数")
	if pf == null or pc == null:
		return
	canvas.select_node(pc)
	page.set("_sandbox_tick", 0.0)
	page.call("_tick_sandbox", 0.1)
	var bar: Control = page.get("_sandbox_bar")
	var sbtn: Button = page.get("_sandbox_btn")
	_check(bar != null and bar.visible and sbtn != null and sbtn.text == "把量筒倒入锥形瓶", "量筒靠近锥形瓶：浮出「把量筒倒入锥形瓶」")
	page.call("_on_pour_pressed")
	await get_tree().process_frame
	_check(str(pc.get_prop("content", "")) == "" and str(pf.get_prop("content", "")) != "hcl",
		"倾倒后量筒倒空、锥形瓶得到生成物")
	_check(str(pf.solver_overlay.get("chem", {}).get("effect", "")) == "bubbles", "锥形瓶内混合后产生气泡现象")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(str(pc.get_prop("content", "")) == "na2co3" and str(pf.get_prop("content", "")) == "hcl",
		"撤销倾倒：量筒与锥形瓶恢复原状态（守恒）")
	page.call("_add_apparatus", "funnel", Vector2(300, -160), false)
	await get_tree().process_frame
	var pfunnel: ApparatusNode = canvas.get_selected()
	_check(pfunnel != null and pfunnel.def_id == "funnel" and not SandboxRules.is_heatable(pfunnel), "实验台添加漏斗：不可直接加热")
	page.call("_add_apparatus", "wire_gauze", Vector2(-240, 200), false)
	await get_tree().process_frame
	var pgauze: ApparatusNode = canvas.get_selected()
	_check(pgauze != null and pgauze.def_id == "wire_gauze" and not pgauze.props.has("content"), "实验台添加陶土网：非容器支撑器材")


## 通用物性过程（v0.27.0 C1 批次 2）：pH 试纸 / 过滤 / 蒸发结晶 / 气体收集。
func _test_processes() -> void:
	# ===== A. pH 通用估算与 pH 试纸道具 =====
	_check(absf(ReactionEngine.state_ph("hcl") - 1.0) < 0.01, "pH：稀盐酸 pH 1.0")
	_check(absf(ReactionEngine.state_ph("h2so4") - 1.0) < 0.01, "pH：稀硫酸 pH 1.0")
	_check(absf(ReactionEngine.state_ph("naoh") - 13.0) < 0.01, "pH：氢氧化钠溶液 pH 13.0")
	_check(absf(ReactionEngine.state_ph("na2co3") - 11.0) < 0.01, "pH：碳酸钠溶液（弱酸根水解显碱性）pH 11.0")
	_check(absf(ReactionEngine.state_ph("cuso4") - 4.5) < 0.01, "pH：硫酸铜溶液取自身 ph 参数 4.5")
	_check(absf(ReactionEngine.state_ph("water") - 7.0) < 0.01, "pH：水 pH 7.0")
	_check(absf(ReactionEngine.state_ph("naoh_phen") - 13.0) < 0.01 and absf(ReactionEngine.state_ph("hcl_litmus") - 1.0) < 0.01, "pH：含指示剂的酸碱溶液按溶质估算")
	_check(absf(ReactionEngine.state_ph("naoh_cuso4") - 7.0) < 0.01, "pH：中和 / 沉淀后的盐溶液按中性处理")
	_check(absf(ReactionEngine.state_ph("hcl_na2co3_1") - 8.0) < 0.01 and absf(ReactionEngine.state_ph("hcl_na2co3") - 1.0) < 0.01, "pH：碳酸氢盐中间体弱碱性、酸过量强酸性")
	_check(ReactionEngine.ph_kind(1.0) == "酸性" and ReactionEngine.ph_kind(7.0) == "中性" and ReactionEngine.ph_kind(12.0) == "碱性", "pH 酸碱性文案")
	var paper_def: Dictionary = _mod.find_apparatus("ph_paper")
	_check(str(paper_def.get("tool_kind", "")) == "ph_paper" and ResourceLoader.exists(str(paper_def.get("icon", ""))), "pH 试纸器材定义与自绘 SVG 存在")
	var p_paper := _make_node("ph_paper")
	var p_hcl := _make_node("beaker", {"content": "hcl"})
	var p_naoh := _make_node("beaker", {"content": "naoh"})
	var p_caco3 := _make_node("beaker", {"content": "caco3"})
	var p_empty := _make_node("beaker", {"content": ""})
	var pr1: Dictionary = _mod.use_tool("ph_paper", p_hcl, p_paper)
	_check(bool(pr1.get("ok", false)) and absf(float(pr1.changes[0].value) - 1.0) < 0.01 and str(pr1.changes[0].key) == "ph" and bool(pr1.changes[1].value), "pH 试纸蘸取稀盐酸 → ph=1.0、已蘸取")
	_check(str(pr1.get("message", "")).contains("酸性"), "pH 试纸提示酸性")
	var pr2: Dictionary = _mod.use_tool("ph_paper", p_naoh, p_paper)
	_check(bool(pr2.get("ok", false)) and absf(float(pr2.changes[0].value) - 13.0) < 0.01 and str(pr2.get("message", "")).contains("碱性"), "pH 试纸蘸取氢氧化钠溶液 → ph=13.0 碱性")
	var pr3: Dictionary = _mod.use_tool("ph_paper", p_caco3, p_paper)
	_check(not bool(pr3.get("ok", true)) and str(pr3.get("message", "")).contains("固体"), "pH 试纸不能测固体")
	var pr4: Dictionary = _mod.use_tool("ph_paper", p_empty, p_paper)
	_check(not bool(pr4.get("ok", true)), "pH 试纸不能蘸取空容器")
	p_paper.set_prop("ph", 1.0)
	p_paper.set_prop("dipped", true)
	var ps_paper := ChemistrySolver.new()
	ps_paper.setup(_mod, {}, [p_paper, p_hcl, p_naoh])
	var ovp: Dictionary = ps_paper.overlay_for(p_paper)
	_check(str(ovp.get("readout", "")) == "pH 试纸：pH 1.0 · 酸性" and (ovp.get("swatch", {}) as Dictionary).has("color"), "pH 试纸叠加层读出 pH 与色块")
	var sw1: Color = (ovp.get("swatch", {}) as Dictionary).get("color", Color.WHITE)
	p_paper.set_prop("ph", 13.0)
	var sw13: Color = (ps_paper.overlay_for(p_paper).get("swatch", {}) as Dictionary).get("color", Color.WHITE)
	_check(sw1.r > sw1.b and sw13.b > sw13.r, "pH 试纸颜色随 pH 变化：酸偏红、碱偏蓝")
	# ===== B. 过滤（通用溶解性拆分） =====
	var sp1: Dictionary = ReactionEngine.filter_split("mix:caco3+water")
	_check(bool(sp1.ok) and sp1.retained == ["caco3"] and sp1.filtrate == ["water"] and sp1.retained_state == "caco3" and sp1.filtrate_state == "water", "过滤拆分：CaCO₃ 不溶截留、水穿透")
	var sp2: Dictionary = ReactionEngine.filter_split("mix:fe+water")
	_check(bool(sp2.has_solid) and sp2.retained_state == "fe" and bool(sp2.has_liquid) and sp2.filtrate_state == "water", "过滤拆分：金属单质不溶截留（kind=solid 且不溶）")
	var sp3: Dictionary = ReactionEngine.filter_split("na2co3")
	_check(bool(sp3.ok) and not bool(sp3.has_solid) and sp3.filtrate_state == "na2co3", "过滤拆分：可溶盐溶液全部穿透")
	var sp4: Dictionary = ReactionEngine.filter_split("caco3")
	_check(bool(sp4.has_solid) and not bool(sp4.has_liquid) and sp4.retained_state == "caco3", "过滤拆分：纯固体全部截留、无滤液")
	var fl_funnel := _make_node("funnel", {"content": "mix:caco3+water"})
	var fl_recv := _make_node("beaker", {"content": ""})
	fl_funnel.position = Vector2(0, 0)
	fl_recv.position = Vector2(0, 160)
	var fs := ChemistrySolver.new()
	fs.setup(_mod, {}, [fl_funnel, fl_recv])
	fs.start()
	_check(str(fs.overlay_for(fl_funnel).get("readout", "")) == "过滤中 · 滤液下滴", "漏斗下方有承接容器：显示过滤中 · 滤液下滴")
	fs.step_once(0.1)
	fs.step_once(0.1)
	_check(str(fl_funnel.get_prop("content", "")) == "mix:caco3+water", "下滴延时未到前滤液尚未转移")
	for i in 4:
		fs.step_once(0.1)
	_check(str(fl_funnel.get_prop("content", "")) == "caco3" and str(fl_recv.get_prop("content", "")) == "water", "过滤：0.45 s 后滤液全部流入承接烧杯、固体截留（守恒）")
	_check(str(fs.overlay_for(fl_funnel).get("readout", "")).contains("滤纸上"), "过滤完成后漏斗读数显示滤纸上固体")
	_check(bool(fs.process_summary().get("filtered", false)), "过滤过程摘要：filtered=true")
	var fl_funnel2 := _make_node("funnel", {"content": "mix:caco3+water"})
	var fl_far := _make_node("beaker", {"content": ""})
	fl_funnel2.position = Vector2(0, 0)
	fl_far.position = Vector2(320, 160)
	var fs2 := ChemistrySolver.new()
	fs2.setup(_mod, {}, [fl_funnel2, fl_far])
	fs2.start()
	for i in 6:
		fs2.step_once(0.1)
	_check(str(fl_funnel2.get_prop("content", "")) == "mix:caco3+water" and str(fl_far.get_prop("content", "")) == "", "漏斗下方未对准承接容器：滤液不转移")
	_check(str(fs2.overlay_for(fl_funnel2).get("warning", "")).contains("承接容器"), "漏斗下方无承接容器时给出洒出提示")
	var fl_funnel3 := _make_node("funnel", {"content": "mix:caco3+water"})
	var fl_recv3 := _make_node("beaker", {"content": "hcl"})
	fl_funnel3.position = Vector2(0, 0)
	fl_recv3.position = Vector2(20, 150)
	var fs3 := ChemistrySolver.new()
	fs3.setup(_mod, {}, [fl_funnel3, fl_recv3])
	fs3.start()
	for i in 6:
		fs3.step_once(0.1)
	var rparts: Array = ReactionEngine.state_parts(str(fl_recv3.get_prop("content", "")))
	_check(str(fl_funnel3.get_prop("content", "")) == "caco3" and rparts.has("water") and rparts.has("hcl"), "滤液水倒入盛稀盐酸的承接烧杯 → 两者共存（混合状态）")
	# ===== C. 蒸发结晶（通用溶解度参数） =====
	var ev1: Dictionary = ReactionEngine.evap_info("mix:cuso4+water")
	_check(bool(ev1.ok) and bool(ev1.has_water) and str(ev1.dry_state) == "cuso4" and str(ev1.crystal_name) == "硫酸铜晶体", "蒸发信息：硫酸铜溶液干态为硫酸铜晶体")
	_check(absf(float(ev1.crystal_onset) - ((1.0 - 20.0 / 30.0) * 100.0)) < 0.05, "蒸发结晶起始百分比由溶解度参数 20 推导（约 33.3%）")
	_check(not bool(ReactionEngine.evap_info("cuso4").has_water), "无水的硫酸铜状态不参与蒸发")
	var ev_na: Dictionary = ReactionEngine.evap_info("mix:na2co3+water")
	_check(float(ev_na.crystal_onset) < float(ev1.crystal_onset) and str(ev_na.dry_state) == "na2co3", "溶解度更大的 Na₂CO₃ 更早析晶（按溶解度参数）")
	var dish := _make_node("evaporating_dish", {"content": "mix:cuso4+water"})
	var lamp_e := _make_node("alcohol_lamp", {"lit": true})
	lamp_e.position = Vector2(0, 220)
	dish.position = SandboxRules.snap_heat_pos(lamp_e, dish)
	var es := ChemistrySolver.new()
	es.setup(_mod, {}, [lamp_e, dish])
	es.start()
	var ov0: Dictionary = es.overlay_for(dish)
	_check(str(ov0.get("readout", "")).contains("已蒸发 0%") and float((ov0.get("chem", {}) as Dictionary).get("crystals", 0.0)) < 0.001, "蒸发皿初始读数已蒸发 0%、无晶体")
	for i in 10:
		es.step_once(0.1)
	var ev_after := float(dish.get_prop("evaporated", 0.0))
	_check(ev_after > 20.0 and ev_after < 32.0, "对准外焰加热 1 s：蒸发约 26%%（实际 %.1f）" % ev_after)
	_check(float((es.overlay_for(dish).get("chem", {}) as Dictionary).get("crystals", 0.0)) < 0.001, "未达到结晶起始百分比时无晶体析出")
	for i in 10:
		es.step_once(0.1)
	var ov_mid: Dictionary = es.overlay_for(dish)
	var chem_mid: Dictionary = ov_mid.get("chem", {})
	_check(float(chem_mid.get("crystals", 0.0)) > 0.2 and str(ov_mid.get("readout", "")).contains("析出晶体"), "蒸发达到结晶起始百分比后开始析出硫酸铜晶体")
	_check(float(chem_mid.get("fill", 1.0)) > 0.03 and float(chem_mid.get("fill", 1.0)) < 0.55, "蒸发过程中液面随蒸发比例下降")
	for i in 30:
		es.step_once(0.1)
	_check(str(dish.get_prop("content", "")) == "cuso4" and float(dish.get_prop("evaporated", 0.0)) >= 99.5, "蒸干：水分全部蒸发，内容物变为干燥溶质 cuso4")
	var ov_dry: Dictionary = es.overlay_for(dish)
	_check(str(ov_dry.get("readout", "")).contains("已蒸干") and str((ov_dry.get("chem", {}) as Dictionary).get("effect", "")) == "crystals", "蒸干后显现晶体堆（effect=crystals）")
	_check(bool(es.process_summary().get("crystals", false)), "蒸发结晶过程摘要：crystals=true")
	var dish2 := _make_node("evaporating_dish", {"content": "mix:cuso4+water"})
	dish2.position = Vector2(400, 400)
	var es2 := ChemistrySolver.new()
	es2.setup(_mod, {}, [dish2])
	es2.start()
	for i in 10:
		es2.step_once(0.1)
	_check(absf(float(dish2.get_prop("evaporated", 0.0))) < 0.001, "未受热时蒸发皿不蒸发")
	var lamp_off := _make_node("alcohol_lamp", {"lit": false})
	lamp_off.position = Vector2(0, 220)
	dish2.position = SandboxRules.snap_heat_pos(lamp_off, dish2)
	for i in 10:
		es2.step_once(0.1)
	_check(absf(float(dish2.get_prop("evaporated", 0.0))) < 0.001, "酒精灯未点燃时不蒸发")
	var dish3 := _make_node("evaporating_dish", {"content": "mix:cuso4+water"})
	var lamp3 := _make_node("alcohol_lamp", {"lit": true})
	lamp3.position = Vector2(0, 220)
	dish3.position = Vector2(180, 110)
	var es3 := ChemistrySolver.new()
	es3.setup(_mod, {}, [lamp3, dish3])
	es3.start()
	for i in 10:
		es3.step_once(0.1)
	var ev_off := float(dish3.get_prop("evaporated", 0.0))
	_check(ev_off > 8.0 and ev_off < 20.0, "偏离外焰（未对准）蒸发较慢（%.1f%% < 对准的 %.1f%%）" % [ev_off, ev_after])
	var dish4 := _make_node("evaporating_dish", {"content": "water"})
	var lamp4 := _make_node("alcohol_lamp", {"lit": true})
	lamp4.position = Vector2(0, 220)
	dish4.position = SandboxRules.snap_heat_pos(lamp4, dish4)
	var es4 := ChemistrySolver.new()
	es4.setup(_mod, {}, [lamp4, dish4])
	es4.start()
	for i in 45:
		es4.step_once(0.1)
	_check(str(dish4.get_prop("content", "")) == "", "纯水在蒸发皿中蒸干后变为空容器")
	dish4.set_prop("content", "mix:cuso4+water")
	es4.step_once(0.1)
	_check(float(dish4.get_prop("evaporated", 0.0)) > 0.0 and float(dish4.get_prop("evaporated", 0.0)) < 10.0, "向蒸干的蒸发皿重新加入溶液后从 0 重新蒸发")
	# ===== D. 气体收集（密度 / 水溶性通用判定） =====
	var gp_co2: Dictionary = ChemRules.gas_props("CO₂")
	var gp_h2: Dictionary = ChemRules.gas_props("H₂")
	_check(float(gp_co2.density) > 1.0 and float(gp_h2.density) < 1.0, "气体属性：CO₂ 密度比空气大、H₂ 比空气小")
	_check(float(gp_co2.water_soluble) > 0.3 and float(gp_h2.water_soluble) <= 0.3, "气体属性：CO₂ 能溶于水、H₂ 难溶于水")
	var cm1: Dictionary = ChemRules.collect_method("CO₂", false, false)
	var cm2: Dictionary = ChemRules.collect_method("CO₂", true, false)
	var cm3: Dictionary = ChemRules.collect_method("H₂", false, false)
	var cm4: Dictionary = ChemRules.collect_method("H₂", true, false)
	var cm5: Dictionary = ChemRules.collect_method("H₂", false, true)
	var cm6: Dictionary = ChemRules.collect_method("CO₂", false, true)
	_check(str(cm1.method) == "向上排空气法" and bool(cm1.ok), "CO₂ 正放集气瓶 → 向上排空气法")
	_check(str(cm2.method) == "向下排空气法" and not bool(cm2.ok) and str(cm2.note).contains("正放"), "CO₂ 集气瓶倒放 → 提示应正放（向上排空气法）")
	_check(str(cm3.method) == "向上排空气法" and not bool(cm3.ok) and str(cm3.note).contains("倒放"), "H₂ 正放 → 提示应倒放（向下排空气法）")
	_check(str(cm4.method) == "向下排空气法" and bool(cm4.ok), "H₂ 倒放集气瓶 → 向下排空气法")
	_check(str(cm5.method) == "排水法" and bool(cm5.ok), "H₂ 在盛水水槽旁 → 排水法")
	_check(str(cm6.method) == "排水法" and not bool(cm6.ok) and str(cm6.note).contains("不宜用排水法"), "CO₂ 在盛水水槽旁 → 提示能溶于水不宜排水法")
	var gi: Dictionary = ReactionEngine.state_info(ReactionEngine.gas_state("CO₂"))
	_check(str(gi.get("name", "")) == "二氧化碳" and str(gi.get("effect", "")) == "gas", "气体状态 gas:CO₂ 解析为二氧化碳")
	var src_co2 := _make_node("test_tube", {"content": "caco3_hcl"})
	var jar_c := _make_node("gas_jar", {"content": ""})
	src_co2.position = Vector2(0, 0)
	jar_c.position = Vector2(120, 0)
	var gs := ChemistrySolver.new()
	gs.setup(_mod, {}, [src_co2, jar_c])
	gs.start()
	_check(str(gs.overlay_for(jar_c).get("readout", "")).contains("集气准备"), "空集气瓶靠近产气试管 → 显示集气准备与方法")
	for i in 10:
		gs.step_once(0.1)
	_check(str(jar_c.get_prop("content", "")) == "gas:CO₂" and float(jar_c.get_prop("gas_fill", 0.0)) > 15.0, "CO₂ 正放集气瓶靠近 caco3+hcl 试管 → 向上排空气法集气")
	var ov_co2: Dictionary = gs.overlay_for(jar_c)
	_check(str(ov_co2.get("readout", "")).contains("二氧化碳") and str(ov_co2.get("readout", "")).contains("向上排空气法") and not ov_co2.has("warning"), "CO₂ 集气读数：二氧化碳 · 进度%（向上排空气法）")
	var src_h2 := _make_node("test_tube", {"content": "h2so4_zn"})
	var jar_u := _make_node("gas_jar", {"content": ""})
	var jar_i := _make_node("gas_jar", {"content": "", "inverted": true})
	src_h2.position = Vector2(0, 0)
	jar_u.position = Vector2(100, 0)
	jar_i.position = Vector2(-100, 30)
	var gs2 := ChemistrySolver.new()
	gs2.setup(_mod, {}, [src_h2, jar_u, jar_i])
	gs2.start()
	for i in 10:
		gs2.step_once(0.1)
	var ovu: Dictionary = gs2.overlay_for(jar_u)
	var ovi: Dictionary = gs2.overlay_for(jar_i)
	_check(absf(float(jar_u.get_prop("gas_fill", 0.0))) < 0.001 and str(jar_u.get_prop("content", "")) == "", "H₂ 用正放集气瓶收集：不收集（密度比空气小）")
	_check(str(ovu.get("warning", "")).contains("倒放"), "H₂ 正放集气瓶给出倒放提示")
	_check(str(jar_i.get_prop("content", "")) == "gas:H₂" and float(jar_i.get_prop("gas_fill", 0.0)) > 15.0, "H₂ 用倒放集气瓶（向下排空气法）正常收集")
	_check(str(ovi.get("readout", "")).contains("向下排空气法") and str(ovi.get("readout", "")).contains("氢气"), "倒放集气瓶读数：氢气 · 进度%（向下排空气法）")
	var src_h2b := _make_node("test_tube", {"content": "h2so4_zn"})
	var trough := _make_node("water_trough", {"content": "water"})
	var jar_w := _make_node("gas_jar", {"content": ""})
	src_h2b.position = Vector2(0, 0)
	jar_w.position = Vector2(90, 40)
	trough.position = Vector2(220, 80)
	var gs3 := ChemistrySolver.new()
	gs3.setup(_mod, {}, [src_h2b, trough, jar_w])
	gs3.start()
	for i in 10:
		gs3.step_once(0.1)
	_check(str(jar_w.get_prop("content", "")) == "gas:H₂" and float(jar_w.get_prop("gas_fill", 0.0)) > 15.0, "H₂ + 盛水水槽旁的集气瓶 → 排水法收集")
	_check(str(gs3.overlay_for(jar_w).get("readout", "")).contains("排水法"), "排水法收集读数标注排水法")
	var src_co2b := _make_node("test_tube", {"content": "caco3_hcl"})
	var trough2 := _make_node("water_trough", {"content": "water"})
	var jar_w2 := _make_node("gas_jar", {"content": ""})
	src_co2b.position = Vector2(0, 0)
	jar_w2.position = Vector2(90, 40)
	trough2.position = Vector2(220, 80)
	var gs4 := ChemistrySolver.new()
	gs4.setup(_mod, {}, [src_co2b, trough2, jar_w2])
	gs4.start()
	for i in 10:
		gs4.step_once(0.1)
	_check(str(jar_w2.get_prop("content", "")) == "" and float(jar_w2.get_prop("gas_fill", 0.0)) < 0.001, "CO₂ + 水槽旁：按溶解性不采用排水法、不集气")
	_check(str(gs4.overlay_for(jar_w2).get("warning", "")).contains("不宜用排水法"), "CO₂ 排水法提示能溶于水")
	var jar_far := _make_node("gas_jar", {"content": ""})
	jar_far.position = Vector2(500, 0)
	var gs5 := ChemistrySolver.new()
	gs5.setup(_mod, {}, [src_co2, jar_far])
	gs5.start()
	for i in 10:
		gs5.step_once(0.1)
	_check(float(jar_far.get_prop("gas_fill", 0.0)) < 0.001, "集气瓶离产气容器过远（>210 px）不收集")
	jar_c.set_prop("gas_fill", 99.0)
	var gs6 := ChemistrySolver.new()
	gs6.setup(_mod, {}, [src_co2, jar_c])
	gs6.start()
	for i in 10:
		gs6.step_once(0.1)
	_check(absf(float(jar_c.get_prop("gas_fill", 0.0)) - 100.0) < 0.01 and str(gs6.overlay_for(jar_c).get("readout", "")).contains("已集满"), "集气进度封顶 100% 并显示已集满")
	_check(not SandboxRules.is_pour_source(jar_c), "集气瓶内气体不参与倾倒转移")
	var gsum: Dictionary = gs6.process_summary()
	_check(bool(gsum.get("gas_any", false)) and int((gsum.get("gas", {}) as Dictionary).get("CO₂", 0.0)) == 100, "气体收集过程摘要：CO₂ 100%")
	# ===== E. 页面级：混合物倒入漏斗即时过滤（一次撤销恢复三者）+ pH 试纸拖放 =====
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "ca_co3_hcl"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	if canvas == null:
		_check(false, "载入化学实验台用于过滤 / pH 试纸页面测试")
		return
	canvas.clear()
	await get_tree().process_frame
	page.call("_add_apparatus", "beaker", Vector2(-190, -20), false)
	await get_tree().process_frame
	var src_beaker: ApparatusNode = canvas.get_selected()
	page.call("_apply_prop", src_beaker, "content", "mix:caco3+water")
	page.call("_add_apparatus", "funnel", Vector2(0, -20), false)
	await get_tree().process_frame
	var pfunnel: ApparatusNode = canvas.get_selected()
	page.call("_add_apparatus", "beaker", Vector2(0, 160), false)
	await get_tree().process_frame
	var recv_beaker: ApparatusNode = canvas.get_selected()
	if src_beaker == null or pfunnel == null or recv_beaker == null:
		_check(false, "添加烧杯 / 漏斗 / 承接烧杯")
		return
	_check(str(pfunnel.get_prop("content", "")) == "" and str(recv_beaker.get_prop("content", "")) == "", "初始漏斗与承接烧杯为空")
	canvas.select_node(src_beaker)
	page.set("_sandbox_tick", 0.0)
	page.call("_tick_sandbox", 0.1)
	var bar: Control = page.get("_sandbox_bar")
	var sbtn: Button = page.get("_sandbox_btn")
	_check(bar != null and bar.visible and sbtn != null and sbtn.text == "把烧杯倒入漏斗", "固液混合物烧杯靠近漏斗：浮出「把烧杯倒入漏斗」")
	page.call("_on_pour_pressed")
	await get_tree().process_frame
	_check(str(src_beaker.get_prop("content", "")) == "", "倒入漏斗后源烧杯倒空")
	_check(str(pfunnel.get_prop("content", "")) == "caco3", "过滤：不溶固体截留在漏斗滤纸上（caco3）")
	_check(str(recv_beaker.get_prop("content", "")) == "water", "过滤：滤液水进入下方承接烧杯")
	_check(str(pfunnel.solver_overlay.get("readout", "")).contains("滤纸上"), "漏斗读数显示滤纸上截留固体")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(str(src_beaker.get_prop("content", "")) == "mix:caco3+water" and str(pfunnel.get_prop("content", "")) == "" and str(recv_beaker.get_prop("content", "")) == "", "撤销过滤：源烧杯 / 漏斗 / 承接烧杯三者状态恢复（守恒）")
	page.call("_do_redo")
	await get_tree().process_frame
	_check(str(pfunnel.get_prop("content", "")) == "caco3" and str(recv_beaker.get_prop("content", "")) == "water", "重做过滤：再次截留与滤液承接")
	page.call("_add_apparatus", "ph_paper", Vector2(220, -150), false)
	await get_tree().process_frame
	var paper: ApparatusNode = canvas.get_selected()
	if paper == null:
		_check(false, "添加 pH 试纸道具")
		return
	var paper_home := paper.position
	_check(paper.def_id == "ph_paper" and str(paper.def.get("tool_kind", "")) == "ph_paper", "添加 pH 试纸道具")
	_check(str(paper.solver_overlay.get("readout", "")) == "pH 试纸（未蘸取）", "未蘸取的 pH 试纸显示待用读数")
	page.call("_on_drag_finished", paper, paper_home, recv_beaker.position)
	await get_tree().process_frame
	_check(bool(paper.get_prop("dipped", false)) and absf(float(paper.get_prop("ph", 0.0)) - 7.0) < 0.01, "pH 试纸蘸取水 → pH 7.0")
	_check(str(paper.solver_overlay.get("readout", "")).contains("中性") and not (paper.solver_overlay.get("swatch", {}) as Dictionary).is_empty(), "pH 试纸读数与显色色块显示中性")
	_check(paper.position.distance_to(paper_home) < 1.0, "使用后 pH 试纸自动回到原位")
	page.call("_do_undo")
	await get_tree().process_frame
	_check(not bool(paper.get_prop("dipped", true)), "撤销蘸取后 pH 试纸恢复未蘸取")


func _finish() -> void:
	print("CHEM_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)
