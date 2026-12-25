class_name ReactionEngine
extends RefCounted
const ChemIndicator = preload("res://modules/chemistry/chem_indicator.gd")
const ChemLibrary = preload("res://modules/chemistry/chem_library.gd")
const ChemReagent = preload("res://modules/chemistry/chem_reagent.gd")
const ChemRules = preload("res://modules/chemistry/chem_rules.gd")
const ChemSalt = preload("res://modules/chemistry/chem_salt.gd")
## 化学反应推导入口（v0.18.0 起为「独立试剂对象 + 通用规则」的面向对象版，对外接口不变）。
##
## 设计原则：
## - 每种试剂是独立对象（ChemLibrary 中的 ChemAcid / ChemBase / ChemSalt / ChemMetal / ChemIndicator / ChemWater），
##   自身携带现实属性：组成离子、溶解性、颜色、形态、产气速率、指示剂变色表 …；
##   离子是 ChemIon 对象（电荷、金属活动性、析氢速率、溶液 / 沉淀颜色、难溶物表、微溶盐）。
## - 反应不按「哪种药品和哪种药品反应」成对定义：ChemRules 按通用化学规则（金属活动性、复分解与溶解性表、
##   弱酸根水解显碱性、指示剂显色）动态推导产物、现象与配平后的化学方程式（ChemFormula）。
##   新增药品只需在 ChemLibrary 实例化对应类别并填好参数，不需要为它单独写任何反应。
## - 本类只做容器状态 id 的解析 / 生成 / 缓存，以及把 ChemRules 的结果组装为求解器与界面使用的信息字典；
##   旧状态 id（fe_cuso4 / naoh_phen / hcl_phen / naoh_cuso4 / naoh_litmus）继续兼容，可溶一元碳酸盐
##   加少量酸的碳酸氢盐中间体状态带 "_1" 后缀（如 hcl_na2co3_1），未反应混合为 "mix:<药品>+<药品>…"。

const STATE_PREFIX := "mix:"
const GAS_PREFIX := "gas:"
const GAS_CO2 := "CO₂"
const DEFAULT_PRECIP := Color("#2563EB")

## 历史状态 id 兼容：按字母序的 parts 键 → 旧 id（旧存档 / 旧截图 / 旧测试继续可用）。
const LEGACY_IDS := {
	"hcl+phenolphthalein": "hcl_phen",
	"naoh+phenolphthalein": "naoh_phen",
	"cuso4+naoh": "naoh_cuso4",
	"cuso4+fe": "fe_cuso4",
	"litmus+naoh": "naoh_litmus",
}

## 旧状态 id 里的缩写 token → 药品 id。
const TOKEN_ALIASES := {
	"phen": "phenolphthalein",
}

static var _info_cache: Dictionary = {}


# --------------------------------------------------------------------------
# 药品库（对外仍返回字典，供界面卡片与模块使用；对象本身在 ChemLibrary）
# --------------------------------------------------------------------------
static func reagents() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for r in ChemLibrary.all():
		out.append((r as ChemReagent).to_def())
	return out


static func reagent(reagent_id: String) -> Dictionary:
	var r := ChemLibrary.get_reagent(reagent_id)
	if r == null:
		return {}
	return r.to_def()


static func _type_of(reagent_id: String) -> String:
	var r := ChemLibrary.get_reagent(reagent_id)
	if r == null:
		return ""
	return r.chem_type()


static func _is_acid(reagent_id: String) -> bool:
	return _type_of(reagent_id) == "acid"


static func _resolve_token(tok: String) -> String:
	if ChemLibrary.has_reagent(tok):
		return tok
	if TOKEN_ALIASES.has(tok):
		var real := str(TOKEN_ALIASES[tok])
		if ChemLibrary.has_reagent(real):
			return real
	return ""


# --------------------------------------------------------------------------
# 状态 id 解析 / 生成
# --------------------------------------------------------------------------
static func _parse_state(state_id: String) -> Dictionary:
	var s := state_id.strip_edges()
	var parts: Array = []
	var stage := 0
	var is_mix := false
	if s.begins_with(STATE_PREFIX):
		is_mix = true
		for tok in s.trim_prefix(STATE_PREFIX).split("+", false):
			parts.append(str(tok))
	else:
		var tokens: Array = Array(s.split("_", false))
		if tokens.size() > 1 and str(tokens[tokens.size() - 1]) == "1":
			stage = 1
			tokens.remove_at(tokens.size() - 1)
		parts = tokens
	var resolved: Array = []
	for p in parts:
		var pid := _resolve_token(str(p))
		if pid == "":
			return {"valid": false, "mix": is_mix, "parts": [], "stage": 0}
		resolved.append(pid)
	if resolved.is_empty():
		return {"valid": false, "mix": is_mix, "parts": [], "stage": 0}
	return {"valid": true, "mix": is_mix, "parts": resolved, "stage": stage}


static func _canonical_id(parts: Array, stage: int) -> String:
	var sorted: Array = parts.duplicate()
	sorted.sort()
	var key_parts := PackedStringArray()
	for p in sorted:
		key_parts.append(str(p))
	var key := "+".join(key_parts)
	var out := ""
	if LEGACY_IDS.has(key):
		out = str(LEGACY_IDS[key])
	else:
		out = "_".join(key_parts)
	if stage == 1:
		out += "_1"
	return out


static func _mix_id(parts: Array) -> String:
	var sorted: Array = parts.duplicate()
	sorted.sort()
	var key_parts := PackedStringArray()
	for p in sorted:
		key_parts.append(str(p))
	return STATE_PREFIX + "+".join(key_parts)


# --------------------------------------------------------------------------
# 单质 / 混合 / 指示剂信息
# --------------------------------------------------------------------------
static func _single_info(pid: String) -> Dictionary:
	var r := ChemLibrary.get_reagent(pid)
	if r == null:
		return {"name": "未知状态", "color": Color("#E2E8F0"), "effect": "", "note": "", "gas_rate": 0.0,
			"gas_name": GAS_CO2, "precip_color": DEFAULT_PRECIP, "reacted": false, "kind": "none"}
	return {"name": r.effective_state_name(), "color": r.color, "effect": r.single_effect(),
		"note": r.effective_state_note(), "gas_rate": 0.0, "gas_name": GAS_CO2,
		"precip_color": DEFAULT_PRECIP, "reacted": false, "kind": "single", "nature": r.nature()}


## 指示剂在指定酸碱性 / pH 溶液中的显色（名称 / 颜色 / 说明）。
## v0.28.0：指示剂若配置了多区间 ranges（石蕊 / 甲基橙），优先按 pH 查色（指示剂显色优先于溶液自身的淡离子色）。
static func _apply_indicator(base: Dictionary, ind_id: String, nature: String, ph: float = -1.0) -> Dictionary:
	var ind := ChemLibrary.get_reagent(ind_id) as ChemIndicator
	if ind == null:
		return base
	var iv: Dictionary
	if ph >= 0.0 and ind.has_ranges():
		iv = ind.look_ph(ph)
	else:
		iv = ind.look(nature)
	var out := base.duplicate(true)
	out["name"] = str(iv.get("name", ""))
	out["color"] = iv.get("color", Color("#F8FAFC"))
	out["note"] = str(iv.get("note", ""))
	out["reacted"] = true
	var kind := str(out.get("kind", ""))
	if kind == "none" or kind == "single":
		out["kind"] = "indicator"
	return out


## 未观察到现象的多物质共存状态：颜色取各自颜色的平均。
## v0.30.0（C3 批次 2）：若其中含蒸馏水且其余组分全部可溶（无难溶固体），按通用溶解规则显示为「<溶质>溶液」。
static func _mix_info(sid: String, parts: Array) -> Dictionary:
	var names: Array[String] = []
	var total := Color(0, 0, 0, 0)
	var n := 0
	var has_water := false
	var all_soluble := true
	var sol_names: Array[String] = []
	for p in parts:
		var r := ChemLibrary.get_reagent(str(p))
		if r == null:
			continue
		names.append(r.name)
		total = total + r.color
		n += 1
		if r.is_water():
			has_water = true
		elif r.is_soluble():
			var nm := r.name
			if nm.ends_with("溶液"):
				nm = nm.trim_suffix("溶液")
			sol_names.append(nm)
		else:
			all_soluble = false
	var col := Color("#E2E8F0")
	if n > 0:
		col = Color(total.r / n, total.g / n, total.b / n, 1.0)
	if has_water and all_soluble and not sol_names.is_empty():
		return {"id": sid, "name": "、".join(PackedStringArray(sol_names)) + "溶液", "color": col,
			"parts": parts.duplicate(), "effect": "", "note": "可溶物溶于蒸馏水形成的溶液。",
			"gas_rate": 0.0, "gas_name": GAS_CO2, "precip_color": DEFAULT_PRECIP, "reacted": false, "kind": "solution"}
	return {"id": sid, "name": " 与 ".join(PackedStringArray(names)) + "（无明显现象）", "color": col,
		"parts": parts.duplicate(), "effect": "", "note": "混合后未观察到明显现象，仅作容器内共存示意。",
		"gas_rate": 0.0, "gas_name": GAS_CO2, "precip_color": DEFAULT_PRECIP, "reacted": false, "kind": "none"}


static func _finalize(info: Dictionary, parts: Array) -> Dictionary:
	var out := info
	out["parts"] = parts.duplicate()
	if not out.has("effect"):
		out["effect"] = ""
	if not out.has("note"):
		out["note"] = ""
	if not out.has("color"):
		out["color"] = Color("#E2E8F0")
	if not out.has("gas_rate"):
		out["gas_rate"] = 0.0
	if not out.has("gas_name"):
		out["gas_name"] = GAS_CO2
	if not out.has("precip_color"):
		out["precip_color"] = DEFAULT_PRECIP
	if not out.has("reacted"):
		out["reacted"] = false
	if not out.has("kind"):
		out["kind"] = "none"
	if not out.has("name"):
		out["name"] = ""
	return out


static func _nature_of_ids(part_ids: Array) -> String:
	var objs: Array = []
	for p in part_ids:
		var r := ChemLibrary.get_reagent(str(p))
		if r != null:
			objs.append(r)
	return ChemRules.nature_of(objs)


## 按容器内已有物质推导状态信息：单质直接取对象属性；多种物质交给 ChemRules 动态推导；再叠加指示剂显色。
static func _derive(parts: Array, stage: int) -> Dictionary:
	var core: Array = []
	var core_ids: Array = []
	var inds: Array = []
	for p in parts:
		var pid := str(p)
		var r := ChemLibrary.get_reagent(pid)
		if r == null:
			continue
		if r.is_indicator():
			inds.append(pid)
		elif r.is_water():
			continue
		else:
			core.append(r)
			core_ids.append(pid)
	if core.is_empty():
		if parts.size() == 1:
			return _single_info(str(parts[0]))
		if inds.size() >= 1:
			var base0 := _single_info(str(parts[0]))
			base0["reacted"] = false
			return _apply_indicator(base0, str(inds[0]), "neutral")
		return _mix_info("", parts)
	var base: Dictionary
	if core.size() == 1:
		base = _single_info(str(core_ids[0]))
	else:
		var rxn := ChemRules.react_core(core, stage)
		if rxn != null:
			base = rxn.to_info()
		else:
			base = _mix_info("", parts)
	if not inds.is_empty():
		var kind := str(base.get("kind", ""))
		if kind == "single" or kind == "indicator" or kind == "neutral" or kind == "none":
			var phv := _ph_from_core(core, 0, kind)
			base = _apply_indicator(base, str(inds[0]), ChemRules.nature_of(core), phv)
		elif kind == "stage1":
			# 逐步加酸中间体 NaHCO₃ 溶液仍显弱碱性：酚酞呈浅红、石蕊呈蓝
			base = _apply_indicator(base, str(inds[0]), "base", 8.0)
	return base


# --------------------------------------------------------------------------
# 对外接口
# --------------------------------------------------------------------------
static func state_info(state_id: String) -> Dictionary:
	var sid := state_id.strip_edges()
	if sid == "":
		return {"id": "", "name": "空容器", "color": Color("#E2E8F0"), "parts": [], "effect": "",
			"note": "", "gas_rate": 0.0, "gas_name": GAS_CO2, "precip_color": DEFAULT_PRECIP}
	# v0.27.0：集气瓶内气体状态（gas:<气体名>）直接由气体属性表（ChemRules.GAS_PROPS）给出名称 / 颜色
	if sid.begins_with(GAS_PREFIX):
		var gname := sid.trim_prefix(GAS_PREFIX)
		var gp := ChemRules.gas_props(gname)
		return {"id": sid, "name": str(gp.get("name", gname)), "color": gp.get("color", Color("#E2E8F0")),
			"parts": [], "effect": "gas", "note": str(gp.get("note", "")), "gas_rate": 0.0,
			"gas_name": gname, "precip_color": DEFAULT_PRECIP, "reacted": false, "kind": "gas",
			"formula": str(gp.get("formula", gname))}
	if _info_cache.has(sid):
		return (_info_cache[sid] as Dictionary).duplicate(true)
	var parsed := _parse_state(sid)
	var info: Dictionary
	if not bool(parsed.get("valid", false)):
		info = {"id": sid, "name": "未知状态", "color": Color("#E2E8F0"), "parts": [sid], "effect": "",
			"note": "", "gas_rate": 0.0, "gas_name": GAS_CO2, "precip_color": DEFAULT_PRECIP}
	elif bool(parsed.get("mix", false)):
		var parts_m: Array = parsed.get("parts", [])
		info = _mix_info(sid, parts_m)
		if not inds_of(parts_m).is_empty():
			info = _apply_indicator(info, str(inds_of(parts_m)[0]), _nature_of_ids(core_of(parts_m)))
			info["id"] = sid
			info["parts"] = parts_m.duplicate()
	else:
		var parts: Array = parsed.get("parts", [])
		info = _finalize(_derive(parts, int(parsed.get("stage", 0))), parts)
		info["id"] = sid
	_info_cache[sid] = info
	return info.duplicate(true)


static func inds_of(parts: Array) -> Array:
	var out: Array = []
	for p in parts:
		if _type_of(str(p)) == "indicator":
			out.append(str(p))
	return out


static func core_of(parts: Array) -> Array:
	var out: Array = []
	for p in parts:
		var t := _type_of(str(p))
		if t != "indicator" and t != "water" and t != "":
			out.append(str(p))
	return out


static func display_name(state_id: String) -> String:
	return str(state_info(state_id).get("name", ""))


static func _acid_in(parts: Array) -> String:
	for p in parts:
		if _type_of(str(p)) == "acid":
			return str(p)
	return ""


## 当前容器是否为「单一可溶性一元碳酸盐溶液」且新加入的是酸：是则先生成碳酸氢盐（无明显现象）。
static func _is_soluble_carbonate_first_acid(parts: Array, reagent_id: String) -> bool:
	if not _is_acid(reagent_id):
		return false
	var core := core_of(parts)
	if core.size() != 1:
		return false
	var pc := ChemLibrary.get_reagent(str(core[0])) as ChemSalt
	if pc == null or pc.anion() == null or pc.anion().key != "co3":
		return false
	var cat := pc.cation()
	return pc.is_soluble() and cat != null and cat.charge == 1


## 指示剂翻转：酸 + 指示剂 中加碱，或 碱 + 指示剂 中加酸 → 生成新加入的过量试剂 + 指示剂。
static func _indicator_flip(parts: Array, reagent_id: String) -> Array:
	var t := _type_of(reagent_id)
	if t != "base" and t != "acid":
		return []
	var inds: Array = []
	var others: Array = []
	for p in parts:
		if _type_of(str(p)) == "indicator":
			inds.append(str(p))
		else:
			others.append(str(p))
	if inds.is_empty() or others.size() != 1:
		return []
	var otype := _type_of(str(others[0]))
	if (t == "base" and otype == "acid") or (t == "acid" and otype == "base"):
		var out: Array = [reagent_id]
		out.append_array(inds)
		out.sort()
		return out
	return []


## 将药品加入当前状态，返回 {"state", "changed", "note", "effect"}。
static func mix(current_state: String, reagent_id: String) -> Dictionary:
	var r := ChemLibrary.get_reagent(reagent_id)
	if r == null:
		return {"state": current_state, "changed": false, "note": "未知药品", "effect": ""}
	var cur := current_state.strip_edges()
	if cur == "":
		var info0 := state_info(reagent_id)
		return {"state": reagent_id, "changed": true,
			"note": "已加入%s：%s" % [r.name, str(info0.get("note", ""))],
			"effect": str(info0.get("effect", ""))}
	var parsed := _parse_state(cur)
	if not bool(parsed.get("valid", false)):
		return {"state": cur, "changed": false, "note": "容器状态无法识别", "effect": ""}
	var parts: Array = parsed.get("parts", [])
	var stage := int(parsed.get("stage", 0))
	# 1) 碳酸氢盐中间体继续加酸 → 放出 CO₂
	if stage == 1:
		var acid_id := _acid_in(parts)
		if acid_id != "" and _is_acid(reagent_id):
			var new_id1 := _canonical_id(parts, 0)
			return _mix_result(new_id1)
	# 2) 容器里已有该药品
	if parts.has(reagent_id):
		var cur_info := state_info(cur)
		return {"state": cur, "changed": false,
			"note": "%s 已在该容器中" % r.name, "effect": str(cur_info.get("effect", ""))}
	# 3) 指示剂遇相反性质的试剂 → 颜色翻转
	var flip := _indicator_flip(parts, reagent_id)
	if not flip.is_empty():
		var new_id2 := _canonical_id(flip, 0)
		return _mix_result(new_id2)
	# 4) 合并后按规则推导；可溶一元碳酸盐 + 少量酸先生成中间体（stage 1）
	var new_parts: Array = parts.duplicate()
	new_parts.append(reagent_id)
	new_parts.sort()
	var new_stage := 0
	if _is_soluble_carbonate_first_acid(parts, reagent_id):
		new_stage = 1
	var probe := _derive(new_parts, new_stage)
	var new_id := ""
	if bool(probe.get("reacted", false)) or new_stage == 1:
		new_id = _canonical_id(new_parts, new_stage)
	else:
		new_id = _mix_id(new_parts)
	return _mix_result(new_id)


## 将整份物质状态（如倾倒、滴管转移、试剂瓶倒入）并入当前状态：把来源中的各组成按通用规则逐个并入，
## 结果与 mix() 同结构。来源为空或无法识别时不改变目标状态；目标为空时直接盛装来源状态。
static func mix_states(current_state: String, incoming_state: String) -> Dictionary:
	var cur := current_state.strip_edges()
	var inc := incoming_state.strip_edges()
	if inc == "":
		return {"state": cur, "changed": false, "note": "没有可转移的物质", "effect": ""}
	var parsed := _parse_state(inc)
	if not bool(parsed.get("valid", false)):
		return {"state": cur, "changed": false, "note": "待转移的物质状态无法识别", "effect": ""}
	if cur == "":
		var info0 := state_info(inc)
		return {"state": inc, "changed": true,
			"note": "倒入%s" % str(info0.get("name", "")), "effect": str(info0.get("effect", ""))}
	var res_state := cur
	for p in parsed.get("parts", []):
		var step := mix(res_state, str(p))
		res_state = str(step.get("state", res_state))
	var changed := res_state != cur
	var info := state_info(res_state)
	if not changed:
		return {"state": cur, "changed": false, "note": "没有观察到变化", "effect": str(info.get("effect", ""))}
	return {"state": res_state, "changed": true, "note": str(info.get("note", "")),
		"effect": str(info.get("effect", "")), "name": str(info.get("name", ""))}


static func _mix_result(new_id: String) -> Dictionary:
	var info := state_info(new_id)
	return {"state": new_id, "changed": true, "note": str(info.get("note", "")), "effect": str(info.get("effect", ""))}


# --------------------------------------------------------------------------
# 通用物性过程（v0.27.0 C1 批次 2）：气体状态 / pH / 过滤分离 / 蒸发结晶 / 液态判定
# 全部只依赖试剂对象自身的参数（形态、溶解性、pH、溶解度、密度、水溶性），不写死具体药品对。
# --------------------------------------------------------------------------

## 集气瓶内气体状态 id：gas:<气体名>（如 gas:CO₂）。
static func gas_state(gas_name: String) -> String:
	return GAS_PREFIX + gas_name


## 状态包含的试剂 id 列表（无效或空返回 []）。
static func state_parts(state_id: String) -> Array:
	var parsed := _parse_state(state_id)
	if not bool(parsed.get("valid", false)):
		return []
	return (parsed.get("parts", []) as Array).duplicate()


## 由试剂 id 列表重新组合为规范状态 id（单个直接用 id；混合不反应为 mix:…；能反应为规范顺序 id）。
static func compose_state(parts: Array) -> String:
	if parts.is_empty():
		return ""
	if parts.size() == 1:
		return str(parts[0])
	var sorted: Array = parts.duplicate()
	sorted.sort()
	var probe := _derive(sorted, 0)
	if bool(probe.get("reacted", false)):
		return _canonical_id(sorted, 0)
	return _mix_id(sorted)


## 容器内是否有液态物质（过滤 / 试纸 / 倾倒判定用）。
static func has_liquid(state_id: String) -> bool:
	for p in state_parts(state_id):
		var r := ChemLibrary.get_reagent(str(p))
		if r != null and r.kind == "liquid":
			return true
	return false


## 通用 pH 估算：由各溶质对象自身的「ph」属性按酸碱性规则组合，再考虑中和 / 过量：
## - 弱酸根碳酸氢盐中间体（stage 1）显弱碱性约 8.0；
## - 酸与碱恰好完全中和（kind == neutral）→ 7.0；
## - 仍含酸（酸过量、金属 / 碳酸盐与酸）→ 酸对象的 ph（如强酸 1.0）；
## - 仅含碱性物质（强碱 / 弱酸根可溶盐）→ 碱对象的最大 ph（如 NaOH 13.0、Na₂CO₃ 11.0）；
## - 其余中性盐取自身 ph（如 CuSO₄ 4.5）。
static func state_ph(state_id: String) -> float:
	var sid := state_id.strip_edges()
	if sid == "" or sid.begins_with(GAS_PREFIX):
		return 7.0
	var parsed := _parse_state(sid)
	if not bool(parsed.get("valid", false)):
		return 7.0
	if int(parsed.get("stage", 0)) == 1:
		return 8.0
	var core := core_of(parsed.get("parts", []) as Array)
	var kind := str(state_info(sid).get("kind", ""))
	var objs: Array = []
	for cid in core:
		var r := ChemLibrary.get_reagent(str(cid))
		if r != null:
			objs.append(r)
	return _ph_from_core(objs, int(parsed.get("stage", 0)), kind)


## 由核心试剂对象列表按酸碱性规则估算 pH（不依赖状态 id，避免与 state_info 递归）。
## - 弱酸根碳酸氢盐中间体（stage 1）显弱碱性约 8.0；
## - 酸与碱恰好完全中和（kind == neutral）→ 7.0；沉淀 / 置换产物 → 7.0；
## - 仍含酸（酸过量、金属 / 碳酸盐与酸、氧化性酸与金属）→ 酸对象自身 ph（强酸 1.0、醋酸 2.9）；
## - 仅含碱性物质（强碱 / 弱碱氨水 / 弱酸根可溶盐）→ 碱对象的最大 ph（NaOH 13.0、Na₂CO₃ 11.0、NaHCO₃ 8.3）；
## - 其余中性盐取自身 ph（如 CuSO₄ 4.5、FeCl₃ 2.2）。
static func _ph_from_core(core: Array, stage: int, kind: String) -> float:
	if stage == 1:
		return 8.0
	if core.is_empty():
		return 7.0
	if kind == "neutral" or kind == "precipitate" or kind == "copper":
		return 7.0
	var has_acid := false
	var has_base := false
	var acid_ph := 14.0
	var base_ph := 0.0
	var neutral_ph := 7.0
	var neutral_set := false
	for item in core:
		var r := item as ChemReagent
		if r == null:
			continue
		var n := r.nature()
		if n == "acid":
			has_acid = true
			acid_ph = minf(acid_ph, r.ph)
		elif n == "base":
			has_base = true
			base_ph = maxf(base_ph, r.ph)
		elif not neutral_set:
			neutral_ph = r.ph
			neutral_set = true
	if has_acid and has_base and kind == "indicator":
		# 中和后溶液中的指示剂显色（如酚酞褪色 / 石蕊仍显中性色）
		return 7.0
	if has_acid:
		return acid_ph
	if has_base:
		return base_ph
	return neutral_ph


## pH 试纸 / 读数文案：酸性 / 中性 / 碱性。
static func ph_kind(ph: float) -> String:
	if ph < 6.8:
		return "酸性"
	if ph > 7.2:
		return "碱性"
	return "中性"


## 过滤分离（通用溶解性规则）：按每种物质自身的形态与溶解性，把不溶固体截留在滤纸上，
## 可溶物 / 液体作为滤液穿透。返回：
## {"ok","retained": [id…], "filtrate": [id…], "retained_state", "filtrate_state", "has_solid", "has_liquid"}
static func filter_split(state_id: String) -> Dictionary:
	var out := {"ok": false, "retained": [], "filtrate": [], "retained_state": "", "filtrate_state": "",
		"has_solid": false, "has_liquid": false}
	var parts := state_parts(state_id)
	if parts.is_empty():
		return out
	var retained: Array = []
	var filtrate: Array = []
	for p in parts:
		var r := ChemLibrary.get_reagent(str(p))
		if r == null:
			continue
		var insoluble_solid := r.kind == "solid" and not r.is_soluble()
		if insoluble_solid:
			retained.append(str(p))
		else:
			filtrate.append(str(p))
	out["ok"] = true
	out["retained"] = retained
	out["filtrate"] = filtrate
	out["has_solid"] = not retained.is_empty()
	out["has_liquid"] = not filtrate.is_empty()
	out["retained_state"] = compose_state(retained)
	out["filtrate_state"] = compose_state(filtrate)
	return out


## 蒸发结晶信息（通用溶解度规则）：以水为溶剂，其余非指示剂溶质按自身 solubility（g/100 g 水）参数
## 估算「开始析出晶体的蒸发百分比」：onset = (1 − s / (s + 10)) × 100%（溶解度越大越晚析出）。
## 返回 {"ok","has_water","has_solute","dry_state","crystal_onset","crystal_color","crystal_name","solution_color"}
static func evap_info(state_id: String) -> Dictionary:
	var out := {"ok": false, "has_water": false, "has_solute": false, "dry_state": "",
		"crystal_onset": 100.0, "crystal_color": Color("#F8FAFC"), "crystal_name": "晶体",
		"solution_color": Color("#E2E8F0")}
	var parts := state_parts(state_id)
	if parts.is_empty():
		return out
	out["ok"] = true
	var has_water := false
	var dry: Array = []
	var first := true
	var min_sol := 36.0
	var has_soluble := false
	for p in parts:
		var r := ChemLibrary.get_reagent(str(p))
		if r == null:
			continue
		if r.is_water():
			has_water = true
			continue
		if r.is_indicator():
			continue
		dry.append(str(p))
		if first:
			first = false
			out["crystal_color"] = r.color
			out["solution_color"] = r.color
			out["crystal_name"] = r.solid_name if r.solid_name != "" else (r.name + "晶体")
		if r.is_soluble():
			has_soluble = true
			min_sol = minf(min_sol, r.solubility)
	out["has_water"] = has_water
	out["has_solute"] = not dry.is_empty()
	out["dry_state"] = compose_state(dry)
	if has_soluble:
		out["crystal_onset"] = clampf((1.0 - min_sol / (min_sol + 10.0)) * 100.0, 8.0, 88.0)
	return out
