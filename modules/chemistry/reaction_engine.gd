class_name ReactionEngine
extends RefCounted
## 化学反应规则引擎：药品库、容器状态表与混合推导（数据驱动，不依赖界面与节点）。
## 容器通过字符串状态（如 "hcl"、"caco3_hcl"、"mix:fe+water"）记录所盛物质；
## mix(current, reagent) 按「状态规则 → 两两反应规则 → 无明显现象混合」的优先级推导新状态。

const STATE_PREFIX := "mix:"

const PAIR_RULES := [
	{"a": "caco3", "b": "hcl", "result": "caco3_hcl"},
	{"a": "naoh", "b": "cuso4", "result": "naoh_cuso4"},
	{"a": "fe", "b": "cuso4", "result": "fe_cuso4"},
	{"a": "hcl", "b": "litmus", "result": "hcl_litmus"},
	{"a": "naoh", "b": "litmus", "result": "naoh_litmus"},
	{"a": "hcl", "b": "phenolphthalein", "result": "hcl_phen"},
	{"a": "naoh", "b": "phenolphthalein", "result": "naoh_phen"},
	{"a": "hcl", "b": "naoh", "result": "hcl_naoh"},
]

const STATE_RULES := [
	{"from": "hcl_litmus", "add": "naoh", "result": "naoh_litmus"},
	{"from": "naoh_litmus", "add": "hcl", "result": "hcl_litmus"},
	{"from": "naoh_phen", "add": "hcl", "result": "hcl_phen"},
	{"from": "hcl_phen", "add": "naoh", "result": "naoh_phen"},
]

static var _state_cache: Dictionary = {}


static func reagents() -> Array[Dictionary]:
	return [
		{"id": "hcl", "name": "稀盐酸", "formula": "HCl", "role": "酸", "kind": "liquid", "color": Color("#93C5FD"),
			"desc": "无色酸性溶液，能使紫色石蕊变红，与碳酸钙反应放出二氧化碳。", "note": "酸的通性：使石蕊变红、与活泼金属 / 碳酸盐反应。"},
		{"id": "naoh", "name": "氢氧化钠溶液", "formula": "NaOH", "role": "碱", "kind": "liquid", "color": Color("#BAE6FD"),
			"desc": "无色强碱溶液（俗称烧碱、火碱），能使石蕊变蓝、酚酞变红。", "note": "碱的通性：使石蕊变蓝、酚酞变红，与硫酸铜生成蓝色沉淀。"},
		{"id": "cuso4", "name": "硫酸铜溶液", "formula": "CuSO₄", "role": "盐", "kind": "liquid", "color": Color("#38BDF8"),
			"desc": "蓝色溶液，与氢氧化钠反应生成蓝色沉淀，与铁反应析出铜。", "note": "蓝色溶液是 Cu²⁺ 的特征颜色。"},
		{"id": "caco3", "name": "碳酸钙", "formula": "CaCO₃", "role": "盐", "kind": "solid", "color": Color("#F1F5F9"),
			"desc": "白色固体（大理石 / 石灰石主要成分），与稀盐酸反应放出二氧化碳。", "note": "实验室制取 CO₂ 的常用药品。"},
		{"id": "fe", "name": "铁钉", "formula": "Fe", "role": "金属", "kind": "solid", "color": Color("#94A3B8"),
			"desc": "银灰色金属固体，能置换出硫酸铜溶液中的铜。", "note": "活动性比铜强：Fe + CuSO₄ → FeSO₄ + Cu。"},
		{"id": "water", "name": "蒸馏水", "formula": "H₂O", "role": "水", "kind": "liquid", "color": Color("#E0F2FE"),
			"desc": "纯净的水，用于溶解固体或稀释溶液。", "note": "稀释溶液时通常先加水再缓慢加入试剂。"},
		{"id": "litmus", "name": "紫色石蕊试液", "formula": "石蕊", "role": "指示剂", "kind": "liquid", "color": Color("#8B5CF6"),
			"desc": "酸碱指示剂：遇酸变红，遇碱变蓝，遇中性溶液不变色。", "note": "可检验溶液的酸碱性。"},
		{"id": "phenolphthalein", "name": "无色酚酞试液", "formula": "酚酞", "role": "指示剂", "kind": "liquid", "color": Color("#F1F5F9"),
			"desc": "酸碱指示剂：遇碱变红，遇酸或中性溶液不变色（无色）。", "note": "检验碱性溶液常用酚酞。"},
	]


static func reagent(reagent_id: String) -> Dictionary:
	for r in reagents():
		if str(r.get("id", "")) == reagent_id:
			return r
	return {}


static func _states() -> Dictionary:
	if not _state_cache.is_empty():
		return _state_cache
	_state_cache = {
		"hcl": {"name": "稀盐酸", "color": Color("#93C5FD"), "parts": ["hcl"], "effect": "",
			"note": "稀盐酸（酸性溶液）"},
		"naoh": {"name": "氢氧化钠溶液", "color": Color("#BAE6FD"), "parts": ["naoh"], "effect": "",
			"note": "氢氧化钠溶液（碱性溶液）"},
		"cuso4": {"name": "硫酸铜溶液", "color": Color("#38BDF8"), "parts": ["cuso4"], "effect": "",
			"note": "硫酸铜溶液（蓝色）"},
		"caco3": {"name": "碳酸钙", "color": Color("#F1F5F9"), "parts": ["caco3"], "effect": "solid",
			"note": "白色碳酸钙固体"},
		"fe": {"name": "铁钉", "color": Color("#94A3B8"), "parts": ["fe"], "effect": "metal",
			"note": "银灰色铁钉"},
		"water": {"name": "蒸馏水", "color": Color("#E0F2FE"), "parts": ["water"], "effect": "",
			"note": "蒸馏水"},
		"litmus": {"name": "紫色石蕊试液", "color": Color("#8B5CF6"), "parts": ["litmus"], "effect": "",
			"note": "紫色石蕊试液"},
		"phenolphthalein": {"name": "无色酚酞试液", "color": Color("#F8FAFC"), "parts": ["phenolphthalein"], "effect": "",
			"note": "无色酚酞试液"},
		"caco3_hcl": {"name": "碳酸钙 + 稀盐酸（冒气泡）", "color": Color("#BFDBFE"), "parts": ["caco3", "hcl"],
			"effect": "bubbles", "gas_rate": 2.4,
			"note": "产生大量气泡，气体为 CO₂（使澄清石灰水变浑浊）：CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑"},
		"naoh_cuso4": {"name": "蓝色絮状沉淀", "color": Color("#E0F2FE"), "parts": ["naoh", "cuso4"],
			"effect": "precipitate", "precip_color": Color("#2563EB"),
			"note": "生成蓝色絮状沉淀：CuSO₄ + 2NaOH → Cu(OH)₂↓ + Na₂SO₄"},
		"fe_cuso4": {"name": "铁表面析出铜", "color": Color("#86EFAC"), "parts": ["fe", "cuso4"],
			"effect": "copper", "precip_color": Color("#B45309"),
			"note": "铁表面覆盖红色物质，溶液由蓝色变为浅绿色：Fe + CuSO₄ → FeSO₄ + Cu"},
		"hcl_litmus": {"name": "石蕊遇酸变红", "color": Color("#EF4444"), "parts": ["hcl", "litmus"],
			"effect": "", "note": "紫色石蕊试液遇酸变红"},
		"naoh_litmus": {"name": "石蕊遇碱变蓝", "color": Color("#3B82F6"), "parts": ["naoh", "litmus"],
			"effect": "", "note": "紫色石蕊试液遇碱变蓝"},
		"hcl_phen": {"name": "酚酞遇酸不变色", "color": Color("#F8FAFC"), "parts": ["hcl", "phenolphthalein"],
			"effect": "", "note": "无色酚酞遇酸仍为无色"},
		"naoh_phen": {"name": "酚酞遇碱变红", "color": Color("#F472B6"), "parts": ["naoh", "phenolphthalein"],
			"effect": "", "note": "无色酚酞遇碱变红"},
		"hcl_naoh": {"name": "盐酸与氢氧化钠（中和反应）", "color": Color("#E0F2FE"), "parts": ["hcl", "naoh"],
			"effect": "", "note": "发生中和反应：HCl + NaOH → NaCl + H₂O"},
	}
	return _state_cache


static func state_info(state_id: String) -> Dictionary:
	var sid := state_id.strip_edges()
	if sid == "":
		return {"id": "", "name": "空容器", "color": Color("#E2E8F0"), "parts": [], "effect": "",
			"note": "", "gas_rate": 0.0, "precip_color": Color("#2563EB")}
	var st := _states()
	if st.has(sid):
		var item: Dictionary = (st[sid] as Dictionary).duplicate(true)
		item["id"] = sid
		if not item.has("gas_rate"):
			item["gas_rate"] = 0.0
		if not item.has("precip_color"):
			item["precip_color"] = Color("#2563EB")
		return item
	if sid.begins_with(STATE_PREFIX):
		var parts: Array = sid.trim_prefix(STATE_PREFIX).split("+", false)
		var names: Array[String] = []
		var total := Color(0, 0, 0, 0)
		var n := 0
		for p in parts:
			var r := reagent(str(p))
			if not r.is_empty():
				names.append(str(r.name))
				var c: Color = r.get("color", Color("#E2E8F0"))
				total = total + c
				n += 1
		var col := Color("#E2E8F0")
		if n > 0:
			col = Color(total.r / n, total.g / n, total.b / n, 1.0)
		return {"id": sid, "name": " 与 ".join(PackedStringArray(names)) + "（无明显现象）", "color": col,
			"parts": parts, "effect": "", "note": "混合后未观察到明显现象，仅作容器内共存示意。",
			"gas_rate": 0.0, "precip_color": Color("#2563EB")}
	return {"id": sid, "name": "未知状态", "color": Color("#E2E8F0"), "parts": [sid], "effect": "",
		"note": "", "gas_rate": 0.0, "precip_color": Color("#2563EB")}


static func display_name(state_id: String) -> String:
	return str(state_info(state_id).get("name", ""))


## 将药品加入当前状态，返回 {"state", "changed", "note", "effect"}。
static func mix(current_state: String, reagent_id: String) -> Dictionary:
	var r := reagent(reagent_id)
	if r.is_empty():
		return {"state": current_state, "changed": false, "note": "未知药品", "effect": ""}
	var cur := current_state.strip_edges()
	if cur == "":
		var info0 := state_info(reagent_id)
		return {"state": reagent_id, "changed": true, "note": "已加入%s：%s" % [str(r.get("name", "")), str(info0.get("note", ""))], "effect": str(info0.get("effect", ""))}
	for sr in STATE_RULES:
		if str(sr.get("from", "")) == cur and str(sr.get("add", "")) == reagent_id:
			var res := str(sr.get("result", ""))
			var info1 := state_info(res)
			return {"state": res, "changed": true, "note": str(info1.get("note", "")), "effect": str(info1.get("effect", ""))}
	var cur_info := state_info(cur)
	var parts: Array = cur_info.get("parts", [])
	if parts.has(reagent_id):
		return {"state": cur, "changed": false, "note": "%s 已在该容器中" % str(r.get("name", "")), "effect": str(cur_info.get("effect", ""))}
	for pr in PAIR_RULES:
		var a := str(pr.get("a", ""))
		var b := str(pr.get("b", ""))
		if (a == reagent_id and parts.has(b)) or (b == reagent_id and parts.has(a)):
			var res2 := str(pr.get("result", ""))
			var info2 := state_info(res2)
			return {"state": res2, "changed": true, "note": str(info2.get("note", "")), "effect": str(info2.get("effect", ""))}
	var new_parts: Array = parts.duplicate()
	new_parts.append(reagent_id)
	new_parts.sort()
	var state_id := STATE_PREFIX + "+".join(PackedStringArray(new_parts))
	var info3 := state_info(state_id)
	return {"state": state_id, "changed": true, "note": str(info3.get("note", "")), "effect": str(info3.get("effect", ""))}
