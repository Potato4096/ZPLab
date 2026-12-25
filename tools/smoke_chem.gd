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
	get_tree().create_timer(400.0).timeout.connect(func() -> void:
		print("CHEM_RESULT FAIL: timeout")
		get_tree().quit(1)
	)
	_mod = ChemistryModule.new()
	_test_rules()
	_test_oo()
	_test_ions_c2()
	_test_c3_batch1()
	_test_c3_batch2()
	_test_c1_batch3()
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
	await _test_solid_tools()
	await _test_bottles()
	await _test_glassware()
	await _test_processes()
	await _test_c3_page()
	_finish()


func _test_rules() -> void:
	_check(_mod.status == "available" and _mod.is_available(), "化学板块状态为 available")
	_check(_mod.reagents.size() == 35, "药品库 35 种药品")
	_check(_mod.apparatus.size() == 28 and _mod.experiments.size() == 14, "28 件器材 / 14 个可运行实验（含 C1 批次 3 三件辅助器材与 v0.32.0 药匙 / 镊子）")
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


## C2（v0.28.0）：离子表扩充（沉淀颜色对象化）、弱酸弱碱电离、氧化性酸、铵盐 + 碱、酸式盐 / 亚硫酸盐、
## 通用复分解（不写成对反应）、35 种药品与多区间指示剂。
func _test_ions_c2() -> void:
	# --- 离子与沉淀对象属性 ---
	var ba = ChemIon.cation("ba")
	var ag = ChemIon.cation("ag")
	var mg = ChemIon.cation("mg")
	var al = ChemIon.cation("al")
	var fe3 = ChemIon.cation("fe3")
	var fe2 = ChemIon.cation("fe2")
	var nh4 = ChemIon.cation("nh4")
	_check(ba != null and ba.symbol == "Ba²⁺" and ag.symbol == "Ag⁺" and mg.symbol == "Mg²⁺" and al.symbol == "Al³⁺"
		and fe3.symbol == "Fe³⁺" and fe2 != null and fe2.symbol == "Fe²⁺" and nh4 != null and nh4.ammonium,
		"新增阳离子 Ba²⁺ / Ag⁺ / Mg²⁺ / Al³⁺ / Fe³⁺ / Fe²⁺（别名 fe）/ NH₄⁺ 登记齐全")
	_check(ChemIon.has_ion("br") and ChemIon.has_ion("i") and ChemIon.has_ion("hco3") and ChemIon.has_ion("so3")
		and ChemIon.has_ion("mno4") and ChemIon.has_ion("ch3coo"), "新增阴离子 Br⁻ / I⁻ / HCO₃⁻ / SO₃²⁻ / MnO₄⁻ / CH₃COO⁻ 登记齐全")
	_check((ba.precipitate_with("so4").get("color", Color.BLACK) as Color) == Color("#F8FAFC")
		and str(ag.precipitate_with("cl").get("name", "")).contains("AgCl")
		and (ag.precipitate_with("cl").get("color", Color.BLACK) as Color) == Color("#F8FAFC")
		and (ag.precipitate_with("br").get("color", Color.BLACK) as Color) == Color("#FDE68A")
		and (ag.precipitate_with("i").get("color", Color.BLACK) as Color) == Color("#FACC15")
		and (fe3.precipitate_with("oh").get("color", Color.BLACK) as Color) == Color("#B45309")
		and (mg.precipitate_with("oh").get("color", Color.BLACK) as Color) == Color("#F8FAFC")
		and (al.precipitate_with("oh").get("color", Color.BLACK) as Color) == Color("#F8FAFC"),
		"沉淀颜色由离子自身沉淀表驱动（AgCl 白 / AgBr 淡黄 / AgI 黄 / Fe(OH)₃ 红褐 / Mg(OH)₂ 白 / BaSO₄ 白）")
	_check(ba.activity < ChemIon.cation("ca").activity and mg.activity < ba.activity and mg.activity > al.activity
		and al.activity > ChemIon.cation("zn").activity and ChemIon.cation("zn").activity > ChemIon.cation("fe").activity
		and fe3.activity < ChemIon.cation("fe").activity and ChemIon.cation("cu").activity > ag.activity
		and ChemIon.cation("cu").h2_rate == 0.0 and ag.activity > 0.0 and ag.activity < ChemIon.cation("cu").activity,
		"金属活动性顺序补全：K > Na > Ca > Ba > Mg > Al > Zn > Fe > H > Cu > Ag（Cu / Ag 析氢速率为 0）")
	_check(not fe3.displaceable and ag.displaceable and str(nh4.metal_name) == "", "变价离子 Fe³⁺ 不参与简单置换、NH₄⁺ 不是金属阳离子")

	# --- 35 种药品与对象参数 ---
	var lib := ChemLibrary.all()
	_check(lib.size() == 35, "药品库扩充到 35 种药品（只填参数，无成对反应定义）")
	var new_ids := ["hno3", "hno3conc", "ch3cooh", "koh", "caoh2", "baoh2", "nh3h2o",
		"nacl", "kcl", "agno3", "bacl2", "na2so4", "na2so3", "nahco3", "fecl3", "feso4", "mgcl2", "nh4so4", "kmno4",
		"mg", "al", "cu", "ag", "methylorange"]
	var missing: Array = []
	for nid in new_ids:
		if ChemLibrary.get_reagent(nid) == null:
			missing.append(nid)
	_check(missing.is_empty(), "新增药品全部实例化成功（缺失：%s）" % str(missing))
	var ch3cooh := ChemLibrary.get_reagent("ch3cooh")
	var nh3h2o := ChemLibrary.get_reagent("nh3h2o")
	_check(ch3cooh is ChemAcid and ch3cooh.weak and absf(ch3cooh.ph - 2.88) < 0.06 and absf(ch3cooh.ph - 1.0) > 1.0
		and (ChemLibrary.get_reagent("hcl") as ChemAcid).weak == false,
		"弱酸电离参数：醋酸 pKa 4.76 → pH ≈ 2.9（同浓度盐酸 pH 1.0）")
	_check(nh3h2o is ChemBase and nh3h2o.weak and absf(nh3h2o.ph - 11.13) < 0.08,
		"弱碱电离参数：氨水 pKb 4.75 → pH ≈ 11.1")
	_check(absf(ReactionEngine.state_ph("ch3cooh") - 2.88) < 0.06 and absf(ReactionEngine.state_ph("hcl") - 1.0) < 0.01
		and absf(ReactionEngine.state_ph("nh3h2o") - 11.13) < 0.08 and absf(ReactionEngine.state_ph("caoh2") - 12.4) < 0.02
		and absf(ReactionEngine.state_ph("nahco3") - 8.3) < 0.02,
		"通用 pH 估算读取对象自身 ph / 弱电解质参数（醋酸 2.9、氨水 11.1、石灰水 12.4、小苏打 8.3）")
	var hno3 := ChemLibrary.get_reagent("hno3")
	var hno3c := ChemLibrary.get_reagent("hno3conc")
	_check(hno3.oxidizing == "dilute" and hno3c.oxidizing == "conc" and (ChemLibrary.get_reagent("hcl") as ChemAcid).oxidizing == "",
		"氧化性酸参数：稀硝酸 oxidizing=dilute、浓硝酸 oxidizing=conc，普通酸为空")
	var kmno4 := ChemLibrary.get_reagent("kmno4")
	var fecl3 := ChemLibrary.get_reagent("fecl3")
	var feso4 := ChemLibrary.get_reagent("feso4")
	_check(kmno4.color == Color("#9333EA") and kmno4.anion().key == "mno4" and fecl3.color == Color("#FBBF24")
		and fe3.solution_color == Color("#FBBF24") and feso4.color == Color("#86EFAC")
		and (ChemSalt.new({"id": "ki", "name": "碘化钾", "formula": "KI", "cation": "k", "anion": "i"})).anion().symbol == "I⁻",
		"高锰酸钾紫红 / 氯化铁黄色 / 硫酸亚铁浅绿等溶液颜色写在药品与离子属性里")

	# --- 通用规则：金属 + 酸（活动性差异、氧化性酸不放 H₂） ---
	var m1: Dictionary = ReactionEngine.mix("mg", "hcl")
	_check(str(m1.state) == "hcl_mg" and str(m1.effect) == "bubbles"
		and str(m1.note).contains("Mg + 2HCl → MgCl₂ + H₂↑") and absf(float(ReactionEngine.state_info(str(m1.state)).get("gas_rate", 0.0)) - 5.0) < 0.001,
		"镁条 + 稀盐酸 → 剧烈放出 H₂（Mg + 2HCl → MgCl₂ + H₂↑，速率 5.0）")
	var m2: Dictionary = ReactionEngine.mix("al", "h2so4")
	_check(str(m2.state) == "al_h2so4" and str(m2.note).contains("2Al + 3H₂SO₄ → Al₂(SO₄)₃ + 3H₂↑")
		and absf(float(ReactionEngine.state_info(str(m2.state)).get("gas_rate", 0.0)) - 3.2) < 0.001,
		"铝片 + 稀硫酸 → 2Al + 3H₂SO₄ → Al₂(SO₄)₃ + 3H₂↑（速率 3.2，弱于镁强于锌）")
	var m3: Dictionary = ReactionEngine.mix("cu", "hcl")
	_check(str(m3.state).begins_with("mix:") and str(m3.effect) == "", "铜片 + 稀盐酸 → 不反应（活动性在氢之后）")
	var m4: Dictionary = ReactionEngine.mix("ag", "h2so4")
	_check(str(m4.state).begins_with("mix:") and str(m4.effect) == "", "银片 + 稀硫酸 → 不反应")
	var m5: Dictionary = ReactionEngine.mix("cu", "hno3")
	_check(str(m5.state) == "cu_hno3" and str(m5.effect) == "bubbles"
		and str(ReactionEngine.state_info(str(m5.state)).get("gas_name", "")) == "NO"
		and str(m5.note).contains("3Cu + 8HNO₃ → 3Cu(NO₃)₂ + 2NO↑ + 4H₂O") and str(m5.note).contains("不放出 H₂")
		and str(m5.note).contains("铜片与稀硝酸反应") and not str(m5.note).contains("稀稀"),
		"铜片 + 稀硝酸 → 不放 H₂，生成 NO：3Cu + 8HNO₃ → 3Cu(NO₃)₂ + 2NO↑ + 4H₂O")
	var m6: Dictionary = ReactionEngine.mix("cu", "hno3conc")
	_check(str(m6.state) == "cu_hno3conc" and str(ReactionEngine.state_info(str(m6.state)).get("gas_name", "")) == "NO₂"
		and str(m6.note).contains("Cu + 4HNO₃ → Cu(NO₃)₂ + 2NO₂↑ + 2H₂O"),
		"铜片 + 浓硝酸 → 生成红棕色 NO₂：Cu + 4HNO₃ → Cu(NO₃)₂ + 2NO₂↑ + 2H₂O")
	_check(str(m6.note).contains("铜片与浓硝酸反应") and not str(m6.note).contains("浓浓"),
		"氧化性酸说明不重复「稀 / 浓」字样（药名已自带浓度）")
	var m7: Dictionary = ReactionEngine.mix("ag", "hno3")
	_check(str(m7.note).contains("3Ag + 4HNO₃ → 3AgNO₃ + NO↑ + 2H₂O"), "银片 + 稀硝酸 → 3Ag + 4HNO₃ → 3AgNO₃ + NO↑ + 2H₂O")
	var m8: Dictionary = ReactionEngine.mix("fe", "hno3")
	_check(str(m8.note).contains("Fe + 4HNO₃ → Fe(NO₃)₃ + NO↑ + 2H₂O"), "铁钉 + 稀硝酸 → 约分后 Fe + 4HNO₃ → Fe(NO₃)₃ + NO↑ + 2H₂O")
	var m9: Dictionary = ReactionEngine.mix("zn", "ch3cooh")
	_check(str(m9.state) == "ch3cooh_zn" and str(m9.effect) == "bubbles"
		and str(m9.note).contains("Zn + 2CH₃COOH → Zn(CH₃COO)₂ + H₂↑"),
		"锌粒 + 醋酸 → 弱酸同样按通式放出 H₂：Zn + 2CH₃COOH → Zn(CH₃COO)₂ + H₂↑")
	var m10: Dictionary = ReactionEngine.mix("ch3cooh", "naoh")
	_check(str(m10.state) == "ch3cooh_naoh" and str(m10.note).contains("CH₃COOH + NaOH → CH₃COONa + H₂O"),
		"醋酸 + 氢氧化钠 → 中和：CH₃COOH + NaOH → CH₃COONa + H₂O")
	var m11: Dictionary = ReactionEngine.mix("koh", "h2so4")
	_check(str(m11.state) == "h2so4_koh" and str(m11.note).contains("H₂SO₄ + 2KOH → K₂SO₄ + 2H₂O"),
		"稀硫酸 + 氢氧化钾 → H₂SO₄ + 2KOH → K₂SO₄ + 2H₂O（碱规则自动推广）")
	var m12: Dictionary = ReactionEngine.mix("hcl", "nh3h2o")
	_check(str(m12.state) == "hcl_nh3h2o" and str(m12.note).contains("NH₄Cl"), "稀盐酸 + 氨水 → NH₄Cl + H₂O（弱碱按中和规则推导）")

	# --- 通用复分解：沉淀颜色全部由离子沉淀表驱动 ---
	var p1: Dictionary = ReactionEngine.mix("agno3", "nacl")
	var p1_info: Dictionary = ReactionEngine.state_info(str(p1.state))
	_check(str(p1.state) == "agno3_nacl" and str(p1.effect) == "precipitate"
		and str(p1.note).contains("AgNO₃ + NaCl → AgCl↓ + NaNO₃")
		and (p1_info.precip_color as Color) == Color("#F8FAFC") and str(p1.note).contains("AgCl"),
		"硝酸银 + 氯化钠 → 白色 AgCl 沉淀：AgNO₃ + NaCl → AgCl↓ + NaNO₃")
	var p2: Dictionary = ReactionEngine.mix("agno3", "na2co3")
	_check(str(p2.state) == "agno3_na2co3" and str(p2.note).contains("Na₂CO₃ + 2AgNO₃ → 2NaNO₃ + Ag₂CO₃↓")
		and (ReactionEngine.state_info(str(p2.state)).precip_color as Color) == Color("#FDE68A"),
		"硝酸银 + 碳酸钠 → 淡黄色 Ag₂CO₃ 沉淀")
	var kbr := ChemSalt.new({"id": "kbr", "name": "溴化钾溶液", "formula": "KBr", "cation": "k", "anion": "br", "soluble": true})
	var ki := ChemSalt.new({"id": "ki", "name": "碘化钾溶液", "formula": "KI", "cation": "k", "anion": "i", "soluble": true})
	var r_br: ChemReaction = ChemRules.double_displacement(ChemLibrary.get_reagent("agno3"), kbr)
	var r_i: ChemReaction = ChemRules.double_displacement(ChemLibrary.get_reagent("agno3"), ki)
	_check(r_br != null and r_br.equation == "AgNO₃ + KBr → AgBr↓ + KNO₃" and r_br.precip_color == Color("#FDE68A")
		and r_i != null and r_i.equation == "AgNO₃ + KI → AgI↓ + KNO₃" and r_i.precip_color == Color("#FACC15"),
		"同一 AgNO₃ 与不同卤化物按沉淀表自动给出不同沉淀颜色（AgBr 淡黄 / AgI 黄），不写成对反应")
	var p3: Dictionary = ReactionEngine.mix("bacl2", "na2so4")
	_check(str(p3.state) == "bacl2_na2so4" and str(p3.note).contains("BaCl₂ + Na₂SO₄ → BaSO₄↓ + 2NaCl")
		and (ReactionEngine.state_info(str(p3.state)).precip_color as Color) == Color("#F8FAFC"),
		"氯化钡 + 硫酸钠 → 白色 BaSO₄ 沉淀：BaCl₂ + Na₂SO₄ → BaSO₄↓ + 2NaCl")
	var p4: Dictionary = ReactionEngine.mix("bacl2", "na2so3")
	_check(str(p4.state) == "bacl2_na2so3" and str(p4.note).contains("BaCl₂ + Na₂SO₃ → BaSO₃↓ + 2NaCl"),
		"氯化钡 + 亚硫酸钠 → 白色 BaSO₃ 沉淀（通用复分解同样适用于亚硫酸盐）")
	var p5: Dictionary = ReactionEngine.mix("fecl3", "naoh")
	_check(str(p5.state) == "fecl3_naoh" and str(p5.effect) == "precipitate"
		and (ReactionEngine.state_info(str(p5.state)).precip_color as Color) == Color("#B45309")
		and str(p5.note).contains("3NaOH + FeCl₃ → 3NaCl + Fe(OH)₃↓"),
		"氯化铁 + 氢氧化钠 → 红褐色 Fe(OH)₃ 沉淀：3NaOH + FeCl₃ → 3NaCl + Fe(OH)₃↓")
	var p6: Dictionary = ReactionEngine.mix("mgcl2", "naoh")
	_check(str(p6.state) == "mgcl2_naoh" and str(p6.note).contains("2NaOH + MgCl₂ → 2NaCl + Mg(OH)₂↓")
		and (ReactionEngine.state_info(str(p6.state)).precip_color as Color) == Color("#F8FAFC"),
		"氯化镁 + 氢氧化钠 → 白色 Mg(OH)₂ 沉淀")
	var p7: Dictionary = ReactionEngine.mix("baoh2", "cuso4")
	_check(str(p7.state) == "baoh2_cuso4" and str(p7.note).contains("Ba(OH)₂ + CuSO₄ → BaSO₄↓ + Cu(OH)₂↓")
		and str(p7.note).contains("BaSO₄") and str(p7.note).contains("Cu(OH)₂"),
		"氢氧化钡 + 硫酸铜 → 两种沉淀：Ba(OH)₂ + CuSO₄ → BaSO₄↓ + Cu(OH)₂↓")
	var p8: Dictionary = ReactionEngine.mix("caoh2", "na2co3")
	_check(str(p8.state) == "caoh2_na2co3" and str(p8.note).contains("Ca(OH)₂ + Na₂CO₃ → CaCO₃↓ + 2NaOH")
		and (ReactionEngine.state_info(str(p8.state)).precip_color as Color) == Color("#F8FAFC"),
		"澄清石灰水 + 碳酸钠 → 变浑浊（CaCO₃ 白色沉淀）：Ca(OH)₂ + Na₂CO₃ → CaCO₃↓ + 2NaOH")

	# --- 铵盐 + 碱、酸式碳酸盐 + 酸、亚硫酸盐 + 酸 ---
	var a1: Dictionary = ReactionEngine.mix("nh4so4", "naoh")
	_check(str(a1.state) == "naoh_nh4so4" and str(a1.effect) == "bubbles"
		and str(ReactionEngine.state_info(str(a1.state)).get("gas_name", "")) == "NH₃"
		and str(a1.note).contains("(NH₄)₂SO₄ + 2NaOH → Na₂SO₄ + 2NH₃↑ + 2H₂O"),
		"硫酸铵 + 氢氧化钠 → 放出刺激性气味 NH₃：(NH₄)₂SO₄ + 2NaOH → Na₂SO₄ + 2NH₃↑ + 2H₂O")
	var a2: Dictionary = ReactionEngine.mix("nh4so4", "caoh2")
	_check(str(a2.effect) == "bubbles" and str(ReactionEngine.state_info(str(a2.state)).get("gas_name", "")) == "NH₃",
		"铵盐 + 碱规则不限于 NaOH（石灰水同样放出 NH₃）")
	var b1: Dictionary = ReactionEngine.mix("nahco3", "hcl")
	_check(str(b1.state) == "hcl_nahco3" and str(b1.effect) == "bubbles"
		and str(ReactionEngine.state_info(str(b1.state)).get("gas_name", "")) == "CO₂"
		and str(b1.note).contains("NaHCO₃ + HCl → NaCl + H₂O + CO₂↑"),
		"碳酸氢钠 + 稀盐酸 → 立即放出 CO₂：NaHCO₃ + HCl → NaCl + H₂O + CO₂↑")
	var b2: Dictionary = ReactionEngine.mix("na2co3", "hcl")
	var b3: Dictionary = ReactionEngine.mix("nahco3", "hcl")
	_check(float(ReactionEngine.state_info(str(b2.state)).get("gas_rate", 0.0)) == 0.0
		and float(ReactionEngine.state_info(str(b3.state)).get("gas_rate", 0.0)) > 2.0,
		"碳酸钠逐滴加酸先生成 NaHCO₃ 不产气，而碳酸氢钠直接加入立即产气（性质对比由对象自身规则得出）")
	var s1: Dictionary = ReactionEngine.mix("na2so3", "hcl")
	_check(str(s1.state) == "hcl_na2so3" and str(s1.effect) == "bubbles"
		and str(ReactionEngine.state_info(str(s1.state)).get("gas_name", "")) == "SO₂"
		and str(s1.note).contains("Na₂SO₃ + 2HCl → 2NaCl + H₂O + SO₂↑"),
		"亚硫酸钠 + 稀盐酸 → 放出刺激性气味 SO₂：Na₂SO₃ + 2HCl → 2NaCl + H₂O + SO₂↑")

	# --- 多区间指示剂（按 pH 查色） ---
	var lit := ChemLibrary.get_reagent("litmus") as ChemIndicator
	var mo := ChemLibrary.get_reagent("methylorange") as ChemIndicator
	_check(lit.has_ranges() and mo.has_ranges() and mo.look_ph(1.0).color == Color("#EF4444")
		and mo.look_ph(4.0).color == Color("#F97316") and mo.look_ph(7.0).color == Color("#FACC15")
		and mo.look_ph(13.0).color == Color("#FACC15") and lit.look_ph(3.0).color == Color("#EF4444")
		and lit.look_ph(7.0).color == Color("#8B5CF6") and lit.look_ph(11.0).color == Color("#3B82F6"),
		"指示剂多区间变色表：石蕊 pH<5 红 / 5–8 紫 / >8 蓝；甲基橙 <3.1 红 / 3.1–4.4 橙 / >4.4 黄")
	var i1: Dictionary = ReactionEngine.mix("ch3cooh", "methylorange")
	var i2: Dictionary = ReactionEngine.mix("water", "methylorange")
	var i3: Dictionary = ReactionEngine.mix("fecl3", "litmus")
	_check((ReactionEngine.state_info(str(i1.state)).color as Color) == Color("#EF4444")
		and (ReactionEngine.state_info(str(i2.state)).color as Color) == Color("#FACC15")
		and (ReactionEngine.state_info(str(i3.state)).color as Color) == Color("#EF4444")
		and str(ReactionEngine.state_info(str(i3.state)).name).contains("变红"),
		"指示剂按溶液 pH 显色：醋酸遇甲基橙变红、水中甲基橙呈黄、FeCl₃ 水解显酸性使石蕊变红（不写具体药品对）")
	var n1: Dictionary = ReactionEngine.mix("nh3h2o", "phenolphthalein")
	_check(str(n1.state) == "nh3h2o_phenolphthalein" and (ReactionEngine.state_info(str(n1.state)).color as Color) == Color("#F472B6"),
		"氨水显碱性使酚酞变红（弱碱同样按通用显色规则）")
	var k1: Dictionary = ReactionEngine.mix("kmno4", "naoh")
	_check(str(k1.state).begins_with("mix:") or str(k1.state).begins_with("kmno4"), "高锰酸钾 + 氢氧化钠不满足沉淀 / 复分解规则（保持混合液）")

	# --- 新气体的收集方法（按密度与水溶性通用判定） ---
	var c_nh3: Dictionary = ChemRules.collect_method("NH₃", true, false)
	var c_nh3w: Dictionary = ChemRules.collect_method("NH₃", false, true)
	var c_no2: Dictionary = ChemRules.collect_method("NO₂", false, false)
	var c_no2w: Dictionary = ChemRules.collect_method("NO₂", false, true)
	var c_so2: Dictionary = ChemRules.collect_method("SO₂", false, false)
	var c_no: Dictionary = ChemRules.collect_method("NO", false, true)
	_check(c_nh3.method == "向下排空气法" and bool(c_nh3.ok) and not bool(c_nh3w.ok)
		and c_no2.method == "向上排空气法" and bool(c_no2.ok) and not bool(c_no2w.ok)
		and c_so2.method == "向上排空气法" and bool(c_so2.ok) and bool(c_no.ok),
		"新气体收集方法由密度 / 水溶性属性自动判定（NH₃ 向下排空气、NO₂ / SO₂ 向上排空气、NO 可排水法）")

	# --- 新药品与通用过程（过滤 / 蒸发） ---
	var f1: Dictionary = ReactionEngine.filter_split(ReactionEngine.compose_state(["caco3", "water"]))
	_check(bool(f1.has_solid) and (f1.retained as Array).has("caco3") and (f1.filtrate as Array).has("water"), "过滤：难溶 CaCO₃ 截留、水穿透")
	var ev: Dictionary = ReactionEngine.evap_info(ReactionEngine.compose_state(["nahco3", "water"]))
	_check(bool(ev.has_water) and bool(ev.has_solute) and absf(float(ev.crystal_onset) - 51.0) < 0.5
		and str(ev.crystal_name).contains("碳酸氢钠"),
		"蒸发结晶按溶解度参数推导：NaHCO₃（9.6 g）比 NaCl（36 g）更早析出（onset ≈ 51%）")

	# --- 页面级：新药品可在药品页签找到且密度不破坏现有布局 ---
	var bottle := _mod.find_apparatus("bottle_agno3")
	_check(not bottle.is_empty() and str(bottle.get("bottle_of", "")) == "agno3", "每种新药品都可生成实体试剂瓶（bottle_agno3）")


## C1 批次 3（v0.31.0）：点滴板显色（通用规则）、表面皿 vessel、试管架。
func _apply_use_changes(target: Variant, tool: Variant, res: Dictionary) -> void:
	for ch in res.get("changes", []):
		var nd: Variant = tool if str(ch.get("node", "")) == "tool" else target
		if nd is ApparatusNode:
			(nd as ApparatusNode).set_prop(str(ch.get("key", "")), ch.get("value"))


func _test_c1_batch3() -> void:
	var new_ids := ["spot_plate", "watch_glass", "test_tube_rack"]
	for id in new_ids:
		var d: Dictionary = _mod.find_apparatus(id)
		_check(not d.is_empty() and ResourceLoader.exists(str(d.get("icon", ""))), "器材 %s：定义与自绘 SVG 存在" % id)
	var presets: Dictionary = ApparatusNode.ChemLayer.VESSEL_PRESETS
	_check(presets.has("spot_plate") and presets.has("watch_glass"), "点滴板 / 表面皿的 vessel 几何已登记")
	var plate := _make_node("spot_plate")
	var wg := _make_node("watch_glass", {"content": "hcl"})
	var rack := _make_node("test_tube_rack")
	_check(not SandboxRules.is_heatable(plate) and not SandboxRules.is_pour_source(plate) and not SandboxRules.is_pour_target(plate),
		"点滴板不可加热、不可倾倒也不接收整杯倾倒")
	_check(SandboxRules.is_heatable(wg) and SandboxRules.is_pour_source(wg) and SandboxRules.is_pour_target(wg),
		"表面皿可加热、可倾倒、可接收倾倒")
	_check(rack.props.is_empty(), "试管架为无参数摆放辅助件")
	var dropper := _make_node("dropper")
	var r0 := _mod.use_tool("dropper", plate, dropper, {})
	_check(not bool(r0.get("ok", false)), "空滴管滴到点滴板被拒绝并提示先吸取液体")
	# 孔穴 1：滴入稀盐酸；孔穴 2：滴入氢氧化钠溶液
	dropper.set_prop("state", "hcl")
	var r1 := _mod.use_tool("dropper", plate, dropper, {})
	_apply_use_changes(plate, dropper, r1)
	_check(bool(r1.get("ok", false)) and str(plate.get_prop("wells", "")).begins_with("spot::hcl|"), "滴管滴入稀盐酸 → 第 1 孔为稀盐酸")
	dropper.set_prop("state", "naoh")
	var r2 := _mod.use_tool("dropper", plate, dropper, {})
	_apply_use_changes(plate, dropper, r2)
	var slots_raw := str(plate.get_prop("wells", "")).trim_prefix("spot::")
	var slots := slots_raw.split("|", true)
	_check(bool(r2.get("ok", false)) and slots.size() == 6 and str(slots[0]) == "hcl" and str(slots[1]) == "naoh",
		"滴入新药品 → 自动进入第 2 个空孔（6 孔编码完整）")
	# 指示剂滴入最近一次样品孔（第 2 孔 NaOH）→ 通用规则显色 naoh_phen
	dropper.set_prop("state", "phenolphthalein")
	var r3 := _mod.use_tool("dropper", plate, dropper, {})
	_apply_use_changes(plate, dropper, r3)
	slots = str(plate.get_prop("wells", "")).trim_prefix("spot::").split("|", true)
	_check(bool(r3.get("ok", false)) and str(slots[1]) == "naoh_phen" and str(slots[0]) == "hcl",
		"指示剂滴入最近一次样品孔：NaOH + 酚酞 → naoh_phen，另一孔不受影响")
	_check(str(r3.get("message", "")).contains("第 2 孔"), "滴加提示报出孔穴编号与显色结果")
	_check(str(_mod.describe_content(str(plate.get_prop("wells", ""))).get("name", "")) == "2 孔已滴加",
		"属性面板 / 报告可读描述点滴板孔穴样品")
	# 求解器叠加：孔穴色由通用 state_info 颜色驱动
	var s := ChemistrySolver.new()
	s.setup(_mod, {}, [plate])
	var ov := s.overlay_for(plate)
	var wells: Array = ov.get("chem", {}).get("wells", [])
	_check(wells.size() == 2 and str(ov.get("readout", "")).contains("2 孔"), "点滴板叠加层输出 2 个显色孔穴与读数胶囊")
	_check((wells[1].get("color") as Color) == ReactionEngine.state_info("naoh_phen").color,
		"第 2 孔颜色由通用状态 naoh_phen 的 color 属性驱动（酚酞红）")
	# 石蕊遇酸变红（通用规则另一路径）
	var plate2 := _make_node("spot_plate")
	dropper.set_prop("state", "hcl")
	_apply_use_changes(plate2, dropper, _mod.use_tool("dropper", plate2, dropper, {}))
	dropper.set_prop("state", "litmus")
	_apply_use_changes(plate2, dropper, _mod.use_tool("dropper", plate2, dropper, {}))
	var s2 := ChemistrySolver.new()
	s2.setup(_mod, {}, [plate2])
	var w2: Array = s2.overlay_for(plate2).get("chem", {}).get("wells", [])
	_check(w2.size() == 1 and (w2[0].get("color") as Color) == Color("#EF4444"), "稀盐酸 + 石蕊 → 第 1 孔变红（#EF4444）")
	# 6 孔容积上限
	var plate3 := _make_node("spot_plate")
	dropper.set_prop("state", "nacl")
	for i in 6:
		_apply_use_changes(plate3, dropper, _mod.use_tool("dropper", plate3, dropper, {}))
	var r7 := _mod.use_tool("dropper", plate3, dropper, {})
	_check(not bool(r7.get("ok", false)) and str(r7.get("message", "")).contains("6"), "6 个孔穴滴满后拒绝继续滴加并提示清空")
	# 表面皿作为通用容器参与反应与叠加
	var wg2 := _make_node("watch_glass", {"content": "hcl"})
	var mx := ReactionEngine.mix_states(str(wg2.get_prop("content", "")), "agno3")
	wg2.set_prop("content", str(mx.get("state", "")))
	var s3 := ChemistrySolver.new()
	s3.setup(_mod, {}, [wg2])
	var ov3 := s3.overlay_for(wg2)
	_check(str(mx.get("state", "")) == "agno3_hcl" and str(ov3.get("chem", {}).get("effect", "")) == "precipitate",
		"表面皿走通用容器管线：HCl + AgNO₃ → 白色沉淀")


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
	_check(grid != null and grid.get_child_count() == 35 and grid.get_child(0) is ReagentCard, "药品页签显示 35 张药品卡片")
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
	_check(bool(r7.get("ok", false)) and str(bk2_u.get_prop("content", "")) == "na2co3"
		and (r7.get("changes", []) as Array).size() == 1 and str(r7.changes[0].key) == "stirred" and bool(r7.changes[0].value),
		"玻璃棒搅拌盛液容器：不改变化学状态，仅记录「已搅拌」标记（v0.30.0）")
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
	_check(_mod.apparatus.size() == 28, "化学器材 28 件（新增 10 件容器量取器材 + pH 试纸 + 点滴板 / 表面皿 / 试管架 + 药匙 / 镊子）")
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


func _c3_rig(exp: Dictionary) -> Array:
	var nodes: Array = []
	for item in exp.get("layout", []):
		var n := _make_node(str(item.get("def", "")), (item.get("props", {}) as Dictionary).duplicate())
		n.position = item.get("pos", Vector2.ZERO)
		nodes.append(n)
	return nodes


## v0.29.0（C3 批次 1）：4 个新化学实验的判定逻辑自检（全部走 ChemRules 通用规则推导出的状态）。
func _test_c3_batch1() -> void:
	_check(_mod.experiments.size() == 14, "化学 14 个可运行实验（新增金属活动性 / 沉淀颜色 / Na₂CO₃·NaHCO₃ 对比 / 指示剂家族）")
	for eid in ["metal_activity_order", "precipitate_colors", "na2co3_nahco3_compare", "indicator_family"]:
		var e: Dictionary = _mod.find_experiment(eid)
		var checks: Array = _mod.step_checks(e, {"nodes": [], "readings": [], "solver": null})
		var layout_ok := true
		for item in e.get("layout", []):
			if _mod.find_apparatus(str(item.get("def", ""))).is_empty():
				layout_ok = false
		_check(not e.is_empty() and (e.get("steps", []) as Array).size() == 5 and checks.size() == 5 and _mod.demo_plan(e).size() >= 10 and layout_ok,
			"实验「%s」5 步 + 5 项判定 + 演示脚本 + 初始器材齐备" % eid)

	# ① 金属活动性顺序
	var exp: Dictionary = _mod.find_experiment("metal_activity_order")
	var nodes := _c3_rig(exp)
	var s := ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	var ctx := {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	_check(_count_done(_mod.step_checks(exp, ctx)) == 0, "金属活动性：初始 0 / 5 自动达成")
	var metals := ["mg", "zn", "fe", "cu"]
	for i in 4:
		nodes[i].set_prop("content", metals[i])
		s.overlay_for(nodes[i])
	var m1 := _mod.step_checks(exp, ctx)
	_check(_count_done(m1) == 1 and bool(m1[0].done), "四支试管分别加入镁条 / 锌粒 / 铁钉 / 铜片：第 1 步达成")
	for i in 4:
		var ns := str(_mod.mix_content(str(nodes[i].get_prop("content", "")), "hcl").get("state", ""))
		nodes[i].set_prop("content", ns)
		s.overlay_for(nodes[i])
	_check(str(nodes[0].get_prop("content", "")) == "hcl_mg" and str(nodes[1].get_prop("content", "")) == "hcl_zn"
		and str(nodes[2].get_prop("content", "")) == "fe_hcl" and str(nodes[3].get_prop("content", "")) == "mix:cu+hcl",
		"四种金属加稀盐酸：活动性规则推导 Mg 剧烈 / Zn、Fe 冒气泡 / Cu 无现象")
	var m2 := _mod.step_checks(exp, ctx)
	_check(_count_done(m2) == 4 and bool(m2[1].done) and bool(m2[2].done) and bool(m2[3].done) and not bool(m2[4].done),
		"现象观察后前 4 步达成，运行记录 H₂ 体积待完成")
	ctx["readings"] = [{"item": "生成 H₂ 体积", "value": 2.5}, {"item": "温度", "value": 25.0}, {"item": "生成 H₂ 体积", "value": 1.4}, {"item": "温度", "value": 25.0}]
	_check(_count_done(_mod.step_checks(exp, ctx)) == 5, "运行采样到生成 H₂ 体积记录后 5 / 5 达成")

	# ② 复分解反应与沉淀颜色
	exp = _mod.find_experiment("precipitate_colors")
	nodes = _c3_rig(exp)
	s = ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	ctx = {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	var setups := ["agno3", "na2co3", "fecl3", "cuso4"]
	for i in 4:
		nodes[i].set_prop("content", setups[i])
		s.overlay_for(nodes[i])
	var p1 := _mod.step_checks(exp, ctx)
	_check(_count_done(p1) == 1 and bool(p1[0].done), "沉淀颜色：四种溶液就位，第 1 步达成")
	nodes[0].set_prop("content", str(_mod.mix_content(str(nodes[0].get_prop("content", "")), "nacl").get("state", "")))
	nodes[1].set_prop("content", str(_mod.mix_content(str(nodes[1].get_prop("content", "")), "agno3").get("state", "")))
	_check(str(nodes[0].get_prop("content", "")) == "agno3_nacl" and str(s.overlay_for(nodes[0]).get("readout", "")).contains("AgCl")
		and str(nodes[1].get_prop("content", "")) == "agno3_na2co3" and str(s.overlay_for(nodes[1]).get("readout", "")).contains("淡黄色"),
		"复分解推导：AgNO₃ + NaCl → 白色 AgCl；AgNO₃ + Na₂CO₃ → 淡黄色 Ag₂CO₃")
	var p2 := _mod.step_checks(exp, ctx)
	_check(_count_done(p2) == 3 and bool(p2[1].done) and bool(p2[2].done) and not bool(p2[3].done), "AgCl 与 Ag₂CO₃ 两步达成")
	nodes[2].set_prop("content", str(_mod.mix_content(str(nodes[2].get_prop("content", "")), "naoh").get("state", "")))
	nodes[3].set_prop("content", str(_mod.mix_content(str(nodes[3].get_prop("content", "")), "naoh").get("state", "")))
	_check(str(nodes[2].get_prop("content", "")) == "fecl3_naoh" and str(nodes[3].get_prop("content", "")) == "naoh_cuso4"
		and str(s.overlay_for(nodes[2]).get("readout", "")).contains("红褐色") and str(s.overlay_for(nodes[3]).get("readout", "")).contains("蓝色"),
		"复分解推导：FeCl₃ + NaOH → 红褐色 Fe(OH)₃；CuSO₄ + NaOH → 蓝色 Cu(OH)₂")
	_check(_count_done(_mod.step_checks(exp, ctx)) == 4, "四种沉淀全部观察后 4 / 5 达成，等待运行采样")
	ctx["readings"] = [{"item": "温度"}, {"item": "温度"}, {"item": "温度"}, {"item": "温度"}]
	_check(_count_done(_mod.step_checks(exp, ctx)) == 5, "运行采样 4 只烧杯后 5 / 5 达成")

	# ③ 碳酸钠与碳酸氢钠性质对比
	exp = _mod.find_experiment("na2co3_nahco3_compare")
	nodes = _c3_rig(exp)
	s = ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	ctx = {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	nodes[0].set_prop("content", "na2co3")
	s.overlay_for(nodes[0])
	nodes[1].set_prop("content", "nahco3")
	s.overlay_for(nodes[1])
	_check(_count_done(_mod.step_checks(exp, ctx)) == 1, "碳酸钠 / 碳酸氢钠对比：两杯就位第 1 步达成")
	nodes[0].set_prop("content", str(_mod.mix_content(str(nodes[0].get_prop("content", "")), "hcl").get("state", "")))
	_check(str(nodes[0].get_prop("content", "")) == "hcl_na2co3_1" and bool((_mod.step_checks(exp, ctx) as Array)[1].done)
		and not bool((_mod.step_checks(exp, ctx) as Array)[2].done), "碳酸钠先加少量盐酸 → NaHCO₃ 中间体（无明显现象），第 2 步达成")
	s.overlay_for(nodes[0])
	nodes[0].set_prop("content", str(_mod.mix_content(str(nodes[0].get_prop("content", "")), "hcl").get("state", "")))
	_check(str(nodes[0].get_prop("content", "")) == "hcl_na2co3" and bool((_mod.step_checks(exp, ctx) as Array)[2].done),
		"继续加盐酸至过量 → 冒气泡 CO₂，第 3 步达成")
	s.overlay_for(nodes[0])
	nodes[1].set_prop("content", str(_mod.mix_content(str(nodes[1].get_prop("content", "")), "hcl").get("state", "")))
	s.overlay_for(nodes[1])
	_check(str(nodes[1].get_prop("content", "")) == "hcl_nahco3" and bool((_mod.step_checks(exp, ctx) as Array)[3].done),
		"碳酸氢钠遇盐酸立即产生 CO₂ 气泡，第 4 步达成")
	ctx["readings"] = [{"item": "生成 CO₂ 体积"}, {"item": "温度"}, {"item": "生成 CO₂ 体积"}, {"item": "温度"}]
	_check(_count_done(_mod.step_checks(exp, ctx)) == 5, "运行记录生成 CO₂ 体积后 5 / 5 达成")

	# ④ 指示剂家族（六支试管两两对照 + pH 试纸）
	exp = _mod.find_experiment("indicator_family")
	nodes = _c3_rig(exp)
	var paper: ApparatusNode = _make_node("ph_paper")
	nodes.append(paper)
	s = ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	ctx = {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	var set_sol := ["hcl", "hcl", "hcl", "naoh", "naoh", "naoh"]
	for i in 6:
		nodes[i].set_prop("content", set_sol[i])
		s.overlay_for(nodes[i])
	_check(_count_done(_mod.step_checks(exp, ctx)) == 1, "指示剂家族：三支稀盐酸 + 三支氢氧化钠就位，第 1 步达成")
	var litmus_colors: Array = []
	for idx in [0, 3]:
		nodes[idx].set_prop("content", str(_mod.mix_content(str(nodes[idx].get_prop("content", "")), "litmus").get("state", "")))
		litmus_colors.append(s.overlay_for(nodes[idx]).get("chem", {}).get("color", Color.WHITE))
	_check(str(nodes[0].get_prop("content", "")) == "hcl_litmus" and str(nodes[3].get_prop("content", "")) == "naoh_litmus"
		and bool((_mod.step_checks(exp, ctx) as Array)[1].done), "石蕊：稀盐酸变红 / 氢氧化钠变蓝，第 2 步达成")
	_check(litmus_colors.size() == 2 and litmus_colors[0].r > 0.8 and litmus_colors[0].b < 0.4 and litmus_colors[1].b > 0.8 and litmus_colors[1].r < 0.4,
		"石蕊显色由 pH 区间表驱动：酸性红 / 碱性蓝")
	for idx in [1, 4]:
		nodes[idx].set_prop("content", str(_mod.mix_content(str(nodes[idx].get_prop("content", "")), "methylorange").get("state", "")))
		s.overlay_for(nodes[idx])
	_check(str(nodes[1].get_prop("content", "")) == "hcl_methylorange" and str(nodes[4].get_prop("content", "")) == "methylorange_naoh"
		and bool((_mod.step_checks(exp, ctx) as Array)[2].done), "甲基橙：pH < 3.1 稀盐酸中变红 / 碱性变黄，第 3 步达成")
	for idx in [2, 5]:
		nodes[idx].set_prop("content", str(_mod.mix_content(str(nodes[idx].get_prop("content", "")), "phenolphthalein").get("state", "")))
		s.overlay_for(nodes[idx])
	_check(str(nodes[2].get_prop("content", "")) == "hcl_phen" and str(nodes[5].get_prop("content", "")) == "naoh_phen"
		and bool((_mod.step_checks(exp, ctx) as Array)[3].done), "酚酞：稀盐酸中仍无色 / 氢氧化钠中变红，第 4 步达成")
	var pr: Dictionary = _mod.use_tool("ph_paper", nodes[0], paper)
	_check(bool(pr.get("ok", false)) and absf(float(pr.get("changes", [])[0].get("value", 0.0)) - 1.0) < 0.01, "pH 试纸蘸取稀盐酸：pH ≈ 1.0")
	paper.set_prop("ph", float(pr.get("changes", [])[0].get("value", 7.0)))
	paper.set_prop("dipped", true)
	_check(_count_done(_mod.step_checks(exp, ctx)) == 5, "pH 试纸蘸取并读数后 5 / 5 达成")


## v0.30.0（C3 批次 2）：4 个新化学实验的判定逻辑自检（粗盐提纯 / 溶液配制 / 中和综合 / 自由沙盘）。
func _test_c3_batch2() -> void:
	for eid in ["pure_salt_purification", "prepare_solution", "neutralization_ph", "free_sandbox"]:
		var e: Dictionary = _mod.find_experiment(eid)
		var checks: Array = _mod.step_checks(e, {"nodes": [], "readings": [], "solver": null})
		var layout_ok := true
		for item in e.get("layout", []):
			if _mod.find_apparatus(str(item.get("def", ""))).is_empty():
				layout_ok = false
		_check(not e.is_empty() and (e.get("steps", []) as Array).size() == 5 and checks.size() == 5 and _mod.demo_plan(e).size() >= 10 and layout_ok,
			"实验「%s」5 步 + 5 项判定 + 演示脚本 + 初始器材齐备" % eid)

	# ⓪ 通用规则：可溶物 + 蒸馏水按溶解性显示为溶液
	var sol := ReactionEngine.mix_states("nacl", "water")
	var sol_st := str(sol.get("state", ""))
	_check(str(ReactionEngine.state_info(sol_st).get("name", "")) == "氯化钠溶液" and str(ReactionEngine.state_info(sol_st).get("kind", "")) == "solution",
		"可溶物 + 蒸馏水按溶解性规则显示为「氯化钠溶液」（kind=solution）")
	var m_salt: Dictionary = ReactionEngine.mix_states("mix:caco3+nacl", "water")
	var st_salt := str(m_salt.get("state", ""))
	_check(bool(m_salt.get("changed", false)) and ReactionEngine.state_parts(st_salt).size() == 3
		and str(ReactionEngine.state_info(st_salt).get("kind", "")) != "solution",
		"粗盐 + 蒸馏水：CaCO₃ / NaCl / H₂O 三组分共存，含不溶固体时不改名为溶液")

	# ① 粗盐提纯：溶解搅拌 → 过滤 → 滤液入蒸发皿 → 外焰蒸发结晶 → 记录
	var exp: Dictionary = _mod.find_experiment("pure_salt_purification")
	var nodes := _c3_rig(exp)
	var rod := _make_node("glass_rod")
	nodes.append(rod)
	var s := ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	var ctx := {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	_check(_count_done(_mod.step_checks(exp, ctx)) == 0, "粗盐提纯：初始 0 / 5 自动达成")
	var b0 := nodes[0] as ApparatusNode
	var b1 := nodes[1] as ApparatusNode
	var funnel := nodes[2] as ApparatusNode
	var recv := nodes[3] as ApparatusNode
	var dish := nodes[4] as ApparatusNode
	var lamp := nodes[5] as ApparatusNode
	var al := SandboxRules.heat_alignment(lamp, dish)
	_check(bool(al.get("aligned", false)), "粗盐提纯初始布局：蒸发皿正对酒精灯外焰（dx=%.0f, dy=%.1f）" % [float(al.get("dx", 0.0)), float(al.get("dy", 0.0))])
	b0.set_prop("content", st_salt)
	b1.set_prop("content", "")
	s.overlay_for(b0)
	var rr: Dictionary = _mod.use_tool("glass_rod", b0, rod)
	_check(bool(rr.get("ok", false)) and str(b0.get_prop("content", "")) == st_salt and str(rr.changes[0].key) == "stirred",
		"粗盐溶液用玻璃棒搅拌：只记录已搅拌，不改变三组分共存状态")
	rod.set_prop("stirred", true)
	var c1 := _mod.step_checks(exp, ctx)
	_check(_count_done(c1) == 1 and bool(c1[0].done), "粗盐加水搅拌溶解后第 1 步达成")
	# 第 2 步：倒入漏斗过滤
	var split := ReactionEngine.filter_split(st_salt)
	funnel.set_prop("content", st_salt)
	b0.set_prop("content", "")
	s.start()
	for i in 6:
		s.step_once(0.1)
	var fil_state := str(split.get("filtrate_state", ""))
	_check(str(funnel.get_prop("content", "")) == "caco3" and str(recv.get_prop("content", "")) == fil_state
		and not ReactionEngine.state_parts(fil_state).has("caco3"),
		"粗盐过滤：不溶 CaCO₃ 截留在滤纸上，澄清滤液（NaCl 溶液）流入下方烧杯")
	var c2 := _mod.step_checks(exp, ctx)
	_check(_count_done(c2) == 2 and bool(c2[1].done), "过滤完成后第 2 步达成")
	# 第 3 步：滤液倒入蒸发皿
	dish.set_prop("content", fil_state)
	recv.set_prop("content", "")
	var c3 := _mod.step_checks(exp, ctx)
	_check(_count_done(c3) == 3 and bool(c3[2].done), "滤液倒入蒸发皿后第 3 步达成")
	# 第 4 步：点燃酒精灯外焰加热蒸发至干
	lamp.set_prop("lit", true)
	s.step_once(0.1)
	for i in 50:
		s.step_once(0.1)
	_check(str(dish.get_prop("content", "")) == "nacl" and float(dish.get_prop("evaporated", 0.0)) >= 99.5,
		"外焰加热约 4 s：水分蒸干，蒸发皿中留下 NaCl 晶体")
	ctx["readings"] = s.readings()
	var c5 := _mod.step_checks(exp, ctx)
	_check(_count_done(c5) == 5 and bool(c5[3].done) and bool(c5[4].done), "蒸发结晶并有「蒸发皿蒸发水分」记录后 5 / 5 达成")

	# ② 溶液配制：天平称量 → 量筒读数 → 烧杯溶解 → 运行采样 → 质量分数计算
	exp = _mod.find_experiment("prepare_solution")
	nodes = _c3_rig(exp)
	rod = _make_node("glass_rod")
	nodes.append(rod)
	s = ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	ctx = {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	_check(_count_done(_mod.step_checks(exp, ctx)) == 0, "溶液配制：初始 0 / 5 自动达成")
	var bal := nodes[0] as ApparatusNode
	var cyl := nodes[1] as ApparatusNode
	var bk := nodes[2] as ApparatusNode
	bal.set_prop("load", 5.0)
	s.overlay_for(bal)
	var p1 := _mod.step_checks(exp, ctx)
	_check(_count_done(p1) == 1 and bool(p1[0].done), "托盘天平称量质量调到 5.0 g：第 1 步达成")
	cyl.set_prop("content", "water")
	cyl.set_prop("reading", 45.0)
	s.overlay_for(cyl)
	var p2 := _mod.step_checks(exp, ctx)
	_check(_count_done(p2) == 2 and bool(p2[1].done), "量筒加入蒸馏水并把液面读数调到 45.0 mL：第 2 步达成")
	var m_wr: Dictionary = ReactionEngine.mix_states("water", "nacl")
	var st_wr := str(m_wr.get("state", ""))
	bk.set_prop("content", st_wr)
	cyl.set_prop("content", "")
	s.overlay_for(bk)
	_mod.use_tool("glass_rod", bk, rod)
	rod.set_prop("stirred", true)
	var p3 := _mod.step_checks(exp, ctx)
	_check(_count_done(p3) == 3 and bool(p3[2].done) and str(ReactionEngine.state_info(st_wr).get("name", "")) == "氯化钠溶液",
		"量筒水倒入烧杯 + 加入 NaCl + 玻璃棒搅拌：得到氯化钠溶液，第 3 步达成")
	for i in 20:
		s.step_once(0.1)
	ctx["readings"] = s.readings()
	var p4 := _mod.step_checks(exp, ctx)
	_check((ctx["readings"] as Array).size() >= 4 and bool(p4[3].done), "运行采样后第 4 步达成（记录 %d 条 ≥ 4）" % (ctx["readings"] as Array).size())
	var p5 := _mod.step_checks(exp, ctx)
	_check(_count_done(p5) == 5 and bool(p5[4].done), "按 m(溶质) ÷ m(溶液) 计算 5.0 ÷ 50.0 = 10.0%：第 5 步达成")
	cyl.set_prop("reading", 50.0)
	_check(not bool((_mod.step_checks(exp, ctx) as Array)[4].done), "量筒读数改成 50.0 mL 时计算结果 9.09% 偏离 10.0%，第 5 步自动未达成（由读数实时计算）")

	# ③ 中和反应综合：酚酞变红 → 滴定突跃（褪色 / 中性 / 酸性）→ pH 试纸（实时读取滴定 pH）
	exp = _mod.find_experiment("neutralization_ph")
	nodes = _c3_rig(exp)
	s = ChemistrySolver.new()
	s.setup(_mod, exp, nodes)
	ctx = {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": s}
	var nbk := nodes[0] as ApparatusNode
	var bur := nodes[1] as ApparatusNode
	var paper := nodes[3] as ApparatusNode
	_check(_count_done(_mod.step_checks(exp, ctx)) == 0, "中和反应综合：初始 0 / 5 自动达成")
	var m_phen: Dictionary = _mod.mix_content("naoh", "phenolphthalein")
	nbk.set_prop("content", str(m_phen.get("state", "")))
	s.start()
	s.step_once(0.05)
	var t1 := s.titration_summary()
	_check(str(nbk.get_prop("content", "")) == "naoh_phen" and bool(t1.get("active", false)) and bool(t1.get("saw_red_phen", false)),
		"氢氧化钠溶液加无色酚酞变红，滴定模型进入实时 pH 模式")
	_check(bool((_mod.step_checks(exp, ctx) as Array)[0].done), "加入酚酞后第 1 步达成")
	bur.set_prop("volume", 10.0)
	s.step_once(0.05)
	_check(str(s.overlay_for(nbk).get("readout", "")).contains("酚酞变红") and not bool((_mod.step_checks(exp, ctx) as Array)[1].done),
		"滴加 10.0 mL：pH 仍偏碱，酚酞红色未褪")
	bur.set_prop("volume", 19.5)
	s.step_once(0.05)
	bur.set_prop("volume", 20.0)
	s.step_once(0.05)
	var t20 := s.titration_summary()
	_check(bool(t20.get("saw_fade", false)) and bool(t20.get("saw_neutral", false)) and absf(float(t20.get("ph", 0.0)) - 7.0) < 0.05,
		"滴加到 20.0 mL：pH = 7.00，酚酞褪为无色（褪色与恰好完全反应两步同时达成）")
	var p20 := _mod.step_checks(exp, ctx)
	_check(bool(p20[1].done) and bool(p20[2].done) and not bool(p20[3].done), "20.0 mL 时第 2、3 步达成，酸过量突跃未达成")
	bur.set_prop("volume", 21.0)
	s.step_once(0.05)
	var t21 := s.titration_summary()
	_check(bool(t21.get("saw_acidic", false)) and float(t21.get("ph", 7.0)) < 4.0, "滴加到 21.0 mL：pH 突跃到强酸性（≤ 4）")
	_check(bool((_mod.step_checks(exp, ctx) as Array)[3].done), "pH 突跃到强酸性后第 4 步达成")
	var eff_ph := s.effective_ph(nbk)
	var st_ph := ReactionEngine.state_ph(str(nbk.get_prop("content", "")))
	_check(eff_ph < 4.0 and st_ph > 8.0, "effective_ph 读取滴定实时 pH（%.2f），不等同于静态 content（%.1f）" % [eff_ph, st_ph])
	var pr: Dictionary = _mod.use_tool("ph_paper", nbk, paper, {"solver": s})
	_check(bool(pr.get("ok", false)) and absf(float(pr.changes[0].value) - eff_ph) < 0.05,
		"pH 试纸在滴定模式下按实时 pH（%.2f）显色读数" % float(pr.changes[0].value))
	paper.set_prop("ph", float(pr.changes[0].value))
	paper.set_prop("dipped", true)
	_check(_count_done(_mod.step_checks(exp, ctx)) == 5, "pH 试纸蘸取反应后溶液读数：5 / 5 达成")

	# ④ 化学自由沙盘：开放判定（混合 / 现象 / 道具 / 集气≥20% / 记录≥6）
	exp = _mod.find_experiment("free_sandbox")
	nodes = _c3_rig(exp)
	_push_sandbox_pour(nodes, "bottle_caco3", "test_tube")
	_push_sandbox_pour(nodes, "bottle_hcl", "test_tube")
	var fctx := {"nodes": nodes, "readings": [], "left_mode": "reagents", "solver": null}
	var tube: ApparatusNode = null
	var sbk: ApparatusNode = null
	var sb_paper: ApparatusNode = null
	var bottle_caco3: ApparatusNode = null
	var bottle_hcl: ApparatusNode = null
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == "test_tube":
			tube = n as ApparatusNode
		if n is ApparatusNode and (n as ApparatusNode).def_id == "beaker":
			sbk = n as ApparatusNode
		if n is ApparatusNode and (n as ApparatusNode).def_id == "bottle_caco3":
			bottle_caco3 = n as ApparatusNode
		if n is ApparatusNode and (n as ApparatusNode).def_id == "bottle_hcl":
			bottle_hcl = n as ApparatusNode
		if n is ApparatusNode and str((n as ApparatusNode).def.get("tool_kind", "")) == "ph_paper":
			sb_paper = n as ApparatusNode
	var f0 := _mod.step_checks(exp, fctx)
	_check(bottle_caco3 != null and bottle_hcl != null and str(bottle_caco3.get_prop("content", "")) == "caco3"
		and str(bottle_hcl.get_prop("content", "")) == "hcl",
		"自由沙盘：试剂瓶倾倒后瓶内药品不减少（caco3 / hcl 仍在瓶中）")
	_check(tube != null and str(tube.get_prop("content", "")) == "caco3_hcl" and bool(f0[0].done) and bool(f0[1].done) and not bool(f0[2].done),
		"试管中依次倒入 CaCO₃ 与稀盐酸：通用规则推导产生 CO₂，混合与现象两步达成、道具步未达成")
	var fs := ChemistrySolver.new()
	fs.setup(_mod, exp, nodes)
	fs.start()
	for i in 24:
		fs.step_once(0.1)
	var finfo := fs.process_summary()
	var jar_fill := 0.0
	for g in (finfo.get("gas", {}) as Dictionary).keys():
		jar_fill = maxf(jar_fill, float((finfo.get("gas", {}) as Dictionary).get(g, 0.0)))
	var method_ok := false
	for mk in (finfo.get("gas_method", {}) as Dictionary).keys():
		if str((finfo.get("gas_method", {}) as Dictionary).get(mk, "")) != "":
			method_ok = true
	_check(jar_fill >= 20.0 and method_ok,
		"试管产气 2.4 s：集气瓶自动收集气体达到 %.1f%% ≥ 20%%（收集方法由密度 / 溶解性规则给出）" % jar_fill)
	var f1 := _mod.step_checks(exp, fctx)
	_check(bool(f1[3].done) and not bool(f1[2].done) and not bool(f1[4].done), "集气进度达标后第 4 步达成，道具与记录两步未达成")
	_push_sandbox_pour(nodes, "bottle_cuso4", "beaker")
	_push_sandbox_pour(nodes, "bottle_naoh", "beaker")
	_check(sbk != null and str(sbk.get_prop("content", "")) == "naoh_cuso4" and str(ReactionEngine.state_info("naoh_cuso4").get("effect", "")) == "precipitate",
		"烧杯依次倒入 CuSO₄ 溶液与 NaOH 溶液：生成蓝色 Cu(OH)₂ 沉淀（naoh_cuso4）")
	var sf: Dictionary = _mod.use_tool("ph_paper", sbk, sb_paper)
	sb_paper.set_prop("ph", float(sf.changes[0].value))
	sb_paper.set_prop("dipped", true)
	fctx["solver"] = fs
	fctx["readings"] = []
	for i in 24:
		fctx["readings"].append({"item": "收集 CO₂", "value": 20.0})
	fctx["readings"].append({"item": "试管温度", "value": 25.0})
	var f2 := _mod.step_checks(exp, fctx)
	_check(_count_done(f2) == 5, "自由沙盘：pH 试纸蘸取 + 6 条以上运行记录后 5 / 5 达成")


## 测试辅助：在 rig 节点中按 def_id 找节点并执行一次「倒入并混合」（与页面倾倒同一通用规则入口）。
func _push_sandbox_pour(nodes: Array, from_def: String, to_def: String) -> void:
	var src: ApparatusNode = null
	var tgt: ApparatusNode = null
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == from_def and src == null:
			src = n as ApparatusNode
		if n is ApparatusNode and (n as ApparatusNode).def_id == to_def and tgt == null:
			tgt = n as ApparatusNode
	if src == null or tgt == null:
		return
	var res: Dictionary = _mod.mix_states_content(str(tgt.get_prop("content", "")), str(src.get_prop("content", "")))
	if bool(res.get("changed", false)):
		tgt.set_prop("content", str(res.get("state", tgt.get_prop("content", ""))))
		if not bool(src.def.get("reusable_source", false)):
			src.set_prop("content", "")


## v0.29.0（C3 批次 1）：页面级一键演示 —— 4 个新实验各自动播放完毕并 5 / 5 步自动达成。
func _c3_run_demo(exp_id: String, limit: float) -> Dictionary:
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": exp_id})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	if canvas == null or not page.has_method("_toggle_demo"):
		app.queue_free()
		return {}
	page.set("_right_tab", "steps")
	page.call("_refresh_panel")
	await get_tree().process_frame
	page.call("_toggle_demo")
	var waited := 0.0
	while bool(page.get("_demo_active")) and waited < limit:
		await get_tree().create_timer(0.25).timeout
		waited += 0.25
	var still_active := bool(page.get("_demo_active"))
	page.call("_eval_steps")
	var auto: Array = (page.get("_auto_steps") as Array).duplicate(true)
	var rows: Array = []
	for n in canvas.get_nodes():
		if n is ApparatusNode:
			rows.append({"def": n.def_id, "content": str(n.get_prop("content", "")),
				"tool": str(n.def.get("tool_kind", "")), "dipped": bool(n.get_prop("dipped", false)),
				"ph": float(n.get_prop("ph", 0.0)), "stirred": bool(n.get_prop("stirred", false)),
				"load": float(n.get_prop("load", 0.0)), "reading": float(n.get_prop("reading", 0.0)),
				"gas_fill": float(n.get_prop("gas_fill", 0.0)), "evaporated": float(n.get_prop("evaporated", 0.0))})
	var readings: Array = []
	var s: LabSolver = page.get("solver")
	if s != null:
		readings = s.readings().duplicate()
	app.queue_free()
	await get_tree().process_frame
	return {"active": still_active, "auto": auto, "rows": rows, "readings": readings, "waited": waited}


func _test_c3_page() -> void:
	var cases := [
		{"id": "metal_activity_order", "states": ["hcl_mg", "hcl_zn", "fe_hcl", "mix:cu+hcl"], "reading": "生成 H₂ 体积"},
		{"id": "precipitate_colors", "states": ["agno3_nacl", "agno3_na2co3", "fecl3_naoh", "naoh_cuso4"], "reading": ""},
		{"id": "na2co3_nahco3_compare", "states": ["hcl_na2co3", "hcl_nahco3"], "reading": "生成 CO₂ 体积"},
		{"id": "indicator_family", "states": ["hcl_litmus", "naoh_litmus", "hcl_methylorange", "methylorange_naoh", "hcl_phen", "naoh_phen"], "reading": ""},
		{"id": "pure_salt_purification", "states": ["caco3", "nacl"], "reading": "蒸发水分"},
		{"id": "prepare_solution", "parts": ["nacl", "water"], "reading": ""},
		{"id": "neutralization_ph", "states": ["naoh_phen"], "reading": "溶液 pH"},
		{"id": "free_sandbox", "states": ["caco3_hcl", "naoh_cuso4"], "reading": "收集"},
	]
	for tc in cases:
		var cid := str(tc.get("id", ""))
		var r: Dictionary = await _c3_run_demo(cid, 70.0)
		_check(not r.is_empty() and not bool(r.get("active", true)),
			"「%s」一键演示自动播放完毕（%.1f s）" % [cid, float(r.get("waited", 0.0))])
		if r.is_empty():
			continue
		var auto: Array = r.get("auto", [])
		_check(auto.size() == 5 and _count_done(auto) == 5, "「%s」演示完成后 5 / 5 步自动判定达成" % cid)
		var contents: Array = []
		for row in r.get("rows", []):
			contents.append(str(row.get("content", "")))
		var all_states := true
		for st in tc.get("states", []):
			if not contents.has(str(st)):
				all_states = false
		if tc.has("states"):
			_check(all_states, "「%s」演示后容器状态为通用规则推导结果" % cid)
		if tc.has("parts"):
			var parts_ok := false
			for c in contents:
				var sp: Array = ReactionEngine.state_parts(str(c))
				var okp := true
				for rq in tc.get("parts", []):
					if not sp.has(str(rq)):
						okp = false
				if okp:
					parts_ok = true
			_check(parts_ok, "「%s」演示后存在同时含 %s 的容器状态" % [cid, str(tc.get("parts", []))])
		if str(tc.get("reading", "")) != "":
			var found := false
			for rd in r.get("readings", []):
				if str(rd.get("item", "")).contains(str(tc.get("reading", ""))):
					found = true
			_check(found, "「%s」演示记录到「%s」" % [cid, str(tc.get("reading", ""))])
		if cid == "indicator_family":
			var dipped := false
			var phv := -1.0
			for row in r.get("rows", []):
				if str(row.get("tool", "")) == "ph_paper" and bool(row.get("dipped", false)):
					dipped = true
					phv = float(row.get("ph", -1.0))
			_check(dipped and phv >= 0.0 and phv < 3.0, "指示剂演示：pH 试纸蘸取稀盐酸读出 pH ≈ %.1f（酸性）" % phv)
		elif cid == "pure_salt_purification":
			var rod_ok := false
			var funnel_ok := false
			for row in r.get("rows", []):
				if str(row.get("tool", "")) == "glass_rod" and bool(row.get("stirred", false)):
					rod_ok = true
				if str(row.get("def", "")) == "funnel" and str(row.get("content", "")) == "caco3":
					funnel_ok = true
			_check(rod_ok and funnel_ok and contents.has("nacl"),
				"粗盐提纯演示：搅拌标记 + 漏斗截留 caco3 + 蒸发皿最终为 nacl 晶体")
		elif cid == "prepare_solution":
			var bal_ok := false
			var cyl_ok := false
			for row in r.get("rows", []):
				if str(row.get("def", "")) == "balance" and absf(float(row.get("load", 0.0)) - 5.0) <= 0.051:
					bal_ok = true
				if str(row.get("def", "")) == "measuring_cylinder" and absf(float(row.get("reading", 0.0)) - 45.0) <= 0.051:
					cyl_ok = true
			_check(bal_ok and cyl_ok and (r.get("readings", []) as Array).size() >= 4,
				"溶液配制演示：天平 5.0 g + 量筒 45.0 mL 读数保留，运行记录 ≥ 4 条")
		elif cid == "neutralization_ph":
			var nph := -1.0
			var ndip := false
			for row in r.get("rows", []):
				if str(row.get("tool", "")) == "ph_paper" and bool(row.get("dipped", false)):
					ndip = true
					nph = float(row.get("ph", -1.0))
			_check(ndip and nph >= 2.0 and nph < 4.0, "中和综合演示：pH 试纸按滴定实时 pH 读出 ≈ %.2f（酸过量）" % nph)
		elif cid == "free_sandbox":
			var jar_ok := false
			var sph := -1.0
			var sdip := false
			for row in r.get("rows", []):
				if str(row.get("def", "")) == "gas_jar" and str(row.get("content", "")).begins_with(ReactionEngine.GAS_PREFIX) \
					and float(row.get("gas_fill", 0.0)) >= 20.0:
					jar_ok = true
				if str(row.get("tool", "")) == "ph_paper" and bool(row.get("dipped", false)):
					sdip = true
					sph = float(row.get("ph", -1.0))
			_check(jar_ok and (r.get("readings", []) as Array).size() >= 6 and sdip and absf(sph - 7.0) < 0.2,
				"自由沙盘演示：集气瓶集满 CO₂ ≥ 20%%、记录 ≥ 6 条、pH 试纸读出中性 %.1f" % sph)


func _finish() -> void:
	print("CHEM_RESULT ", "OK" if _fails.is_empty() else "FAIL: " + ", ".join(_fails))
	get_tree().quit(0 if _fails.is_empty() else 1)


## v0.32.0：药匙 / 镊子 —— 从固体试剂瓶取药再放入容器（取药分工由试剂对象自身属性 kind / role 推导）。
func _test_solid_tools() -> void:
	_check(_mod.apparatus.size() == 28, "化学器材 28 件（新增药匙 / 镊子两件道具）")
	var scoop_u := _make_node("scoop")
	var twee_u := _make_node("tweezers")
	_check(str(scoop_u.def.get("tool_kind", "")) == "scoop" and str(twee_u.def.get("tool_kind", "")) == "tweezers"
		and scoop_u.props.has("state") and twee_u.props.has("state") and scoop_u.props.has("used"),
		"药匙 / 镊子带 tool_kind、state 与 used 属性")
	var caco_b := _make_node("bottle_caco3")
	var zn_b := _make_node("bottle_zn")
	var hcl_b := _make_node("bottle_hcl")
	var bk_u := _make_node("beaker", {"content": ""})
	var r0: Dictionary = _mod.use_tool("scoop", bk_u, scoop_u)
	_check(not bool(r0.get("ok", true)) and str(r0.get("message", "")).contains("没有固体"), "空药匙直接放到容器上被拒绝")
	var r1: Dictionary = _mod.use_tool("scoop", caco_b, scoop_u)
	_check(bool(r1.get("ok", false)) and str(r1.changes[0].key) == "state" and str(r1.changes[0].value) == "caco3",
		"药匙从碳酸钙试剂瓶取一勺固体（state=caco3）")
	scoop_u.set_prop("state", "caco3")
	var r2: Dictionary = _mod.use_tool("scoop", zn_b, scoop_u)
	_check(not bool(r2.get("ok", true)) and str(r2.get("message", "")).contains("加入容器"), "药匙里已有固体时再取药被拒绝")
	var r3: Dictionary = _mod.use_tool("scoop", hcl_b, _make_node("scoop"))
	_check(not bool(r3.get("ok", true)) and str(r3.get("message", "")).contains("滴管"), "药匙不能从稀盐酸试剂瓶取药（提示改用胶头滴管）")
	var r4: Dictionary = _mod.use_tool("scoop", zn_b, _make_node("scoop"))
	_check(not bool(r4.get("ok", true)) and str(r4.get("message", "")).contains("镊子"), "药匙不能取金属锌粒（提示用镊子）")
	var bk_hcl := _make_node("beaker", {"content": "hcl"})
	var r5: Dictionary = _mod.use_tool("scoop", bk_hcl, scoop_u)
	_check(bool(r5.get("ok", false)) and str(r5.changes[0].key) == "content" and str(r5.changes[0].value) == "caco3_hcl"
		and (r5.changes as Array).size() == 3 and str(r5.changes[1].value) == "" and bool(r5.changes[2].value),
		"药匙把碳酸钙加入稀盐酸 → 内容变为 caco3_hcl，匙清空并记录「已取用」")
	scoop_u.set_prop("state", "")
	scoop_u.set_prop("used", true)
	var t1: Dictionary = _mod.use_tool("tweezers", zn_b, twee_u)
	_check(bool(t1.get("ok", false)) and str(t1.changes[0].value) == "zn", "镊子从锌粒试剂瓶夹取锌粒（state=zn）")
	twee_u.set_prop("state", "zn")
	var t2: Dictionary = _mod.use_tool("tweezers", caco_b, _make_node("tweezers"))
	_check(not bool(t2.get("ok", true)) and str(t2.get("message", "")).contains("药匙"), "镊子不能夹碳酸钙粉末（提示用药匙）")
	var tube_u := _make_node("test_tube", {"content": "hcl"})
	var t3: Dictionary = _mod.use_tool("tweezers", tube_u, twee_u)
	_check(bool(t3.get("ok", false)) and str(t3.changes[0].value) == "hcl_zn"
		and str(ReactionEngine.state_info("hcl_zn").get("gas_name", "")) == "H₂",
		"镊子把锌粒放入稀盐酸 → 生成 H₂（hcl_zn）")
	twee_u.set_prop("state", "")
	twee_u.set_prop("used", true)
	var r6: Dictionary = _mod.use_tool("scoop", _make_node("beaker", {"content": ""}), _make_node("scoop", {"state": "caco3"}))
	_check(bool(r6.get("ok", false)) and str(r6.changes[0].value) == "caco3", "药匙把碳酸钙加入空烧杯 → 白色固体")
	var r7: Dictionary = _mod.use_tool("scoop", _make_node("gas_jar", {"content": "gas:CO₂"}), _make_node("scoop", {"state": "caco3"}))
	_check(not bool(r7.get("ok", true)) and str(r7.get("message", "")).contains("气体"), "盛有气体的集气瓶不能加入固体")
	_check(_mod._any_tool_action([scoop_u]), "自由沙盘：药匙已取用计入道具操作")
	_check(_mod._any_tool_action([twee_u]), "自由沙盘：镊子已取用计入道具操作")
	# --- 页面级：拖药匙到碳酸钙试剂瓶取药 → 拖到试管加入 → 两次撤销 ---
	var packed: PackedScene = load("res://app/main.tscn")
	var app: Control = packed.instantiate()
	add_child(app)
	await get_tree().process_frame
	await get_tree().process_frame
	Router.navigate("lab", {"module": "chemistry", "experiment": "free_sandbox"})
	await get_tree().process_frame
	await get_tree().process_frame
	var host: Control = app.get_node("PageHost")
	var page: Node = host.get_child(0)
	var canvas: LabCanvas = page.get("canvas")
	var scoop_n: ApparatusNode = null
	var caco_n: ApparatusNode = null
	var tube_n: ApparatusNode = null
	for n in canvas.get_nodes():
		if n is ApparatusNode:
			var nd := n as ApparatusNode
			if nd.def_id == "scoop":
				scoop_n = nd
			elif nd.def_id == "bottle_caco3":
				caco_n = nd
			elif nd.def_id == "test_tube":
				tube_n = nd
	_check(scoop_n != null and caco_n != null and tube_n != null, "自由沙盘预置药匙 / 镊子与碳酸钙试剂瓶、试管")
	if scoop_n != null and caco_n != null and tube_n != null:
		var home := scoop_n.position
		page.call("_use_tool_at", scoop_n, "scoop", caco_n.position, home)
		await get_tree().process_frame
		_check(str(scoop_n.get_prop("state", "")) == "caco3" and scoop_n.position == home,
			"页面：药匙拖到碳酸钙试剂瓶 → 取到 caco3 且自动回位")
		page.call("_use_tool_at", scoop_n, "scoop", tube_n.position, home)
		await get_tree().process_frame
		_check(str(tube_n.get_prop("content", "")) == "caco3" and str(scoop_n.get_prop("state", "")) == ""
			and bool(scoop_n.get_prop("used", false)), "页面：药匙把碳酸钙加入试管，匙清空并标记已取用")
		page.call("_do_undo")
		await get_tree().process_frame
		_check(str(tube_n.get_prop("content", "")) == "" and str(scoop_n.get_prop("state", "")) == "caco3"
			and not bool(scoop_n.get_prop("used", false)), "撤销放入：试管清空，药匙重新盛有 caco3")
		page.call("_do_undo")
		await get_tree().process_frame
		_check(str(scoop_n.get_prop("state", "")) == "", "撤销取药：药匙清空")
	app.queue_free()
	await get_tree().process_frame
