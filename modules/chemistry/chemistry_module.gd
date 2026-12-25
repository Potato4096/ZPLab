class_name ChemistryModule
extends LabModule
const ChemistrySolver = preload("res://modules/chemistry/chemistry_solver.gd")
const ReactionEngine = preload("res://modules/chemistry/reaction_engine.gd")
## 化学实验室板块：常用仪器 + 药品库 + 反应规则引擎（P4）。


func _init() -> void:
	id = "chemistry"
	name = "化学实验室"
	short_name = "化学"
	tagline = "烧杯、试管、酒精灯……观察反应中的颜色与气泡"
	description = "面向中学化学的虚拟实验室：常用仪器、药品库、反应规则与现象动画，支持变色、气泡、沉淀与置换反应。"
	icon = "res://assets/icons/flask.svg"
	accent = Color("#10B981")
	status = "available"
	categories = ["常用仪器", "测量与加热", "道具"]
	reagents = ReactionEngine.reagents()
	_build_apparatus()
	_build_experiments()


func _build_apparatus() -> void:
	apparatus = [
		{
			"id": "beaker",
			"name": "烧杯",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/beaker.svg",
			"size": Vector2(120, 140),
			"desc": "用于配制溶液、溶解和加热较多量液体的玻璃容器。选中后在左侧「药品」页签点击药品即可加入。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 250.0, "min": 50.0, "max": 500.0, "step": 50.0, "unit": "mL"},
			],
		},
		{
			"id": "test_tube",
			"name": "试管",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/test_tube.svg",
			"size": Vector2(90, 150),
			"desc": "用于少量试剂的反应容器，便于观察颜色变化与气泡。选中后在左侧「药品」页签点击药品即可加入。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "liquid", "label": "液体体积", "type": "float", "value": 5.0, "min": 0.0, "max": 20.0, "step": 0.5, "unit": "mL"},
			],
		},
		{
			"id": "alcohol_lamp",
			"name": "酒精灯",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/alcohol_lamp.svg",
			"size": Vector2(110, 130),
			"desc": "实验室常用的加热仪器，使用时注意用外焰加热。点燃后靠近容器即可加热（距离约 240 像素内）。",
			"props": [
				{"key": "lit", "label": "点燃", "type": "bool", "value": false},
			],
		},
		{
			"id": "iron_stand",
			"name": "铁架台",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/iron_stand.svg",
			"size": Vector2(110, 170),
			"desc": "带铁夹和铁圈，用于固定试管、烧瓶等仪器。",
			"props": [],
		},
		{
			"id": "thermometer",
			"name": "温度计",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/thermometer.svg",
			"size": Vector2(60, 170),
			"desc": "测量溶液温度的变化，记录反应过程中的温度。放在容器附近即可显示该容器的温度。",
			"props": [
				{"key": "range", "label": "量程", "type": "float", "value": 100.0, "min": -20.0, "max": 200.0, "step": 10.0, "unit": "℃"},
			],
		},
		{
			"id": "balance",
			"name": "托盘天平",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/balance.svg",
			"size": Vector2(150, 130),
			"desc": "用于称量固体药品的质量，精确到 0.1 g。",
			"props": [
				{"key": "load", "label": "称量质量", "type": "float", "value": 0.0, "min": 0.0, "max": 200.0, "step": 0.1, "unit": "g"},
			],
		},
		{
			"id": "burette",
			"name": "滴定管",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/burette.svg",
			"size": Vector2(64, 190),
			"desc": "带刻度和活塞的精密加液仪器。把「滴加体积」滑块从小调大，相当于逐滴加入稀盐酸，观察烧杯中溶液 pH 与指示剂颜色的变化。",
			"props": [
				{"key": "volume", "label": "滴加体积", "type": "float", "value": 0.0, "min": 0.0, "max": 25.0, "step": 0.5, "unit": "mL"},
			],
		},
		{
			"id": "ph_meter",
			"name": "pH 计",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/ph_meter.svg",
			"size": Vector2(130, 130),
			"desc": "实时测量溶液的 pH：放在待测烧杯附近，读数胶囊显示 pH 数值与酸碱性（< 7 酸性、= 7 中性、> 7 碱性）。",
			"props": [],
		},
		# v0.26.0 （C1 批次 1）：常见容器与量取器材 —— 容器几何写在 vessel 字段（ChemLayer.VESSEL_PRESETS），
		# 倾倒 / 加热 / 显色绘制全部走通用规则（heatable / can_pour / can_receive 控制能否直接加热与倒取）。
		{
			"id": "wide_mouth_bottle",
			"name": "广口瓶",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/wide_mouth_bottle.svg",
			"size": Vector2(110, 130),
			"vessel": "wide_mouth_bottle",
			"heatable": false,
			"desc": "广口瓶瓶口较大，用于盛放固体药品。可盛装药品、拖近其它容器倾倒；不能直接加热。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 125.0, "min": 25.0, "max": 500.0, "step": 25.0, "unit": "mL"},
			],
		},
		{
			"id": "narrow_mouth_bottle",
			"name": "细口瓶",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/reagent_bottle.svg",
			"size": Vector2(110, 130),
			"vessel": "narrow_mouth_bottle",
			"heatable": false,
			"desc": "细口瓶瓶口较小，用于盛放液体药品。可盛装药品、拖近烧杯或试管倾倒；不能直接加热。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 250.0, "min": 50.0, "max": 1000.0, "step": 50.0, "unit": "mL"},
			],
		},
		{
			"id": "conical_flask",
			"name": "锥形瓶",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/conical_flask.svg",
			"size": Vector2(130, 150),
			"vessel": "conical_flask",
			"desc": "上窄下宽的锥形瓶便于振荡，常用于滴定与反应容器。可倾倒、可拖到酒精灯外焰上加热。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 150.0, "min": 50.0, "max": 500.0, "step": 50.0, "unit": "mL"},
			],
		},
		{
			"id": "round_flask",
			"name": "圆底烧瓶",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/round_flask.svg",
			"size": Vector2(140, 150),
			"vessel": "round_flask",
			"desc": "圆底烧瓶受热面积大、受热均匀，常用于加热液体。可倾倒、可拖到酒精灯外焰上加热。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 250.0, "min": 100.0, "max": 1000.0, "step": 50.0, "unit": "mL"},
			],
		},
		{
			"id": "gas_jar",
			"name": "集气瓶",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/gas_jar.svg",
			"size": Vector2(120, 140),
			"vessel": "gas_jar",
			"heatable": false,
			"desc": "集气瓶用于收集与贮存气体：拖到产气容器附近（约 210 像素内）自动集气，读数胶囊显示气体、收集百分比与收集方法；按气体密度 / 水溶性自动判定向上排空气、向下排空气（勾选「倒放」）或排水法（放在盛水水槽旁）。不能直接加热。",
			"props": [
				{"key": "content", "label": "盛装物质", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 250.0, "min": 100.0, "max": 500.0, "step": 50.0, "unit": "mL"},
				{"key": "inverted", "label": "倒放", "type": "bool", "value": false},
				{"key": "gas_fill", "label": "集气进度", "type": "float", "value": 0.0, "min": 0.0, "max": 100.0, "step": 1.0, "unit": "%"},
			],
		},
		{
			"id": "water_trough",
			"name": "水槽",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/water_trough.svg",
			"size": Vector2(160, 110),
			"vessel": "water_trough",
			"heatable": false,
			"desc": "水槽用于盛水作排水法收集气体或水浴加热的容器。可盛装液体与倾倒；不能直接加热。",
			"props": [
				{"key": "content", "label": "盛装物质", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 1000.0, "min": 200.0, "max": 5000.0, "step": 200.0, "unit": "mL"},
			],
		},
		{
			"id": "evaporating_dish",
			"name": "蒸发皿",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/evaporating_dish.svg",
			"size": Vector2(130, 110),
			"vessel": "evaporating_dish",
			"desc": "蒸发皿用于蒸发浓缩溶液、析出晶体：拖到点燃的酒精灯外焰上加热，溶剂水按蒸发速率减少，溶质达到溶解度上限后析出晶体，蒸干后得到晶体。可倾倒、可直接加热。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 60.0, "min": 10.0, "max": 200.0, "step": 10.0, "unit": "mL"},
				{"key": "evaporated", "label": "已蒸发水分", "type": "float", "value": 0.0, "min": 0.0, "max": 100.0, "step": 1.0, "unit": "%"},
			],
		},
		{
			"id": "funnel",
			"name": "漏斗",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/funnel.svg",
			"size": Vector2(110, 150),
			"vessel": "funnel",
			"filter": true,
			"can_pour": false,
			"heatable": false,
			"desc": "漏斗内附滤纸层，用于过滤分离不溶性固体与液体。可接收上方容器倒入的混合物；不能直接加热。",
			"props": [
				{"key": "content", "label": "漏斗内物质", "type": "content", "value": ""},
			],
		},
		{
			"id": "measuring_cylinder",
			"name": "量筒",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/measuring_cylinder.svg",
			"size": Vector2(80, 160),
			"vessel": "measuring_cylinder",
			"heatable": false,
			"desc": "量筒用于精确量取液体体积：属性面板「液面读数」可调，读数胶囊实时显示「药品名 · 读数 mL」。可倾倒、不能加热。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "reading", "label": "液面读数", "type": "float", "value": 0.0, "min": 0.0, "max": 100.0, "step": 0.5, "unit": "mL"},
				{"key": "volume", "label": "容积", "type": "float", "value": 100.0, "min": 10.0, "max": 500.0, "step": 10.0, "unit": "mL"},
			],
		},
		{
			"id": "wire_gauze",
			"name": "陶土网",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/wire_gauze.svg",
			"size": Vector2(130, 70),
			"desc": "陶土网（石棉网）垫在烧杯、蒸发皿等容器下，使受热均匀、防止局部过热炸裂。",
			"props": [],
		},
		# v0.22.0 自由沙盘道具：拖到目标物品上松手即可直接操控
		{
			"id": "igniter",
			"name": "点火器",
			"category": "道具",
			"icon": "res://assets/apparatus/igniter.svg",
			"size": Vector2(84, 120),
			"tool_kind": "igniter",
			"desc": "自由沙盘道具：按住拖到酒精灯上松手即可点燃酒精灯（无需在属性面板切换开关）。松手后点火器自动回到原位。",
			"props": [],
		},
		{
			"id": "lamp_cap",
			"name": "灯帽",
			"category": "道具",
			"icon": "res://assets/apparatus/lamp_cap.svg",
			"size": Vector2(86, 108),
			"tool_kind": "lamp_cap",
			"desc": "自由沙盘道具：拖到点燃的酒精灯上松手，用灯帽盖灭火焰。",
			"props": [],
		},
		{
			"id": "dropper",
			"name": "胶头滴管",
			"category": "道具",
			"icon": "res://assets/apparatus/dropper.svg",
			"size": Vector2(66, 140),
			"tool_kind": "dropper",
			"desc": "自由沙盘道具：拖到盛有液体的烧杯 / 试管上松手可吸取少量液体；再拖到另一容器上松手即逐滴加入并观察现象。",
			"props": [
				{"key": "state", "label": "吸取的液体", "type": "content", "value": ""},
			],
		},
		{
			"id": "glass_rod",
			"name": "玻璃棒",
			"category": "道具",
			"icon": "res://assets/apparatus/glass_rod.svg",
			"size": Vector2(56, 140),
			"tool_kind": "glass_rod",
			"desc": "自由沙盘道具：拖到盛液容器中松手，用玻璃棒搅拌使溶液混合均匀。",
			"props": [],
		},
		{
			"id": "ph_paper",
			"name": "pH 试纸",
			"category": "道具",
			"icon": "res://assets/apparatus/ph_paper.svg",
			"size": Vector2(84, 120),
			"tool_kind": "ph_paper",
			"desc": "自由沙盘道具：拖到盛有待测溶液的容器上松手，试纸蘸取溶液后按通用 pH 模型显色并报出 pH 与酸碱性（酸性红橙、中性绿、碱性蓝紫）。",
			"props": [
				{"key": "ph", "label": "测得 pH", "type": "float", "value": 7.0, "min": 0.0, "max": 14.0, "step": 0.1},
				{"key": "dipped", "label": "已蘸取", "type": "bool", "value": false},
			],
		},
	]


func describe_content(state_id: String) -> Dictionary:
	return ReactionEngine.state_info(state_id)


func mix_content(current_state: String, reagent_id: String) -> Dictionary:
	return ReactionEngine.mix(current_state, reagent_id)


## 自由沙盘（v0.22.0 / A5）：为药品库每种药品动态生成试剂瓶器材定义（不在左侧器材列表重复展示）。
func bottle_def(reagent_id: String) -> Dictionary:
	var r: Dictionary = find_reagent(reagent_id)
	if r.is_empty():
		return {}
	var rname := str(r.get("name", "药品"))
	return {
		"id": "bottle_" + reagent_id,
		"name": "%s试剂瓶" % rname,
		"short_name": rname,
		"category": "试剂瓶",
		"icon": "res://assets/apparatus/reagent_bottle.svg",
		"size": Vector2(84, 120),
		"bottle_of": reagent_id,
		"can_pour": true,
		"can_receive": false,
		"heatable": false,
		"reusable_source": true,
		"desc": "盛放%s的试剂瓶：按住拖到烧杯或试管上松手即可倾倒（瓶内药品不会减少）；也可以在选中容器后点击该药品加入。" % rname,
		"props": [
			{"key": "content", "label": "瓶内药品", "type": "content", "value": reagent_id},
		],
	}


func find_apparatus(apparatus_id: String) -> Dictionary:
	if apparatus_id.begins_with("bottle_"):
		return bottle_def(apparatus_id.trim_prefix("bottle_"))
	return super.find_apparatus(apparatus_id)


## 过滤（v0.27.0 C1 批次 2）：把固液混合物倒入漏斗时，若漏斗下方已有承接容器，
## 立即按通用溶解性拆分（不溶固体截留在滤纸上，滤液进入下方容器），供倾倒动作一次撤销恢复三者状态。
## 无承接容器或全是液体时不拆分（返回 {}，由求解器动态过滤 / 提示「漏斗下方未放置承接容器」）。
func filter_after_pour(nodes: Array, funnel: ApparatusNode, funnel_state: String, source: ApparatusNode = null) -> Dictionary:
	if funnel == null or funnel_state.strip_edges() == "":
		return {}
	var split := ReactionEngine.filter_split(funnel_state)
	if not bool(split.get("ok", false)) or not bool(split.get("has_liquid", false)):
		return {}
	var recv := _filter_receiver(nodes, funnel, source)
	if recv == null:
		return {}
	var r_old := str(recv.get_prop("content", ""))
	var res := ReactionEngine.mix_states(r_old, str(split.get("filtrate_state", "")))
	var kept_names: Array[String] = []
	for rid in split.get("retained", []):
		kept_names.append(str(ReactionEngine.state_info(str(rid)).get("name", str(rid))))
	var note := "滤液穿过滤纸流入%s" % recv.title
	if not kept_names.is_empty():
		note += "，滤纸上截留%s" % "、".join(PackedStringArray(kept_names))
	return {"receiver": recv, "receiver_old": r_old,
		"receiver_state": str(res.get("state", r_old)),
		"funnel_state": str(split.get("retained_state", "")),
		"note": note}


func _filter_receiver(nodes: Array, funnel: ApparatusNode, source: ApparatusNode = null) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := INF
	var fb := funnel.position.y + funnel.size.y * 0.5 * funnel.scale.y
	for item in nodes:
		if not (item is ApparatusNode):
			continue
		var c := item as ApparatusNode
		if c == funnel or c == source or not c.props.has("content") or c.props.has("gas_fill") or c.props.has("evaporated"):
			continue
		if c.def.has("tool_kind") or bool(c.def.get("filter", false)):
			continue
		if c.position.y <= funnel.position.y:
			continue
		var dx := absf(c.position.x - funnel.position.x)
		if dx > 100.0:
			continue
		var ctop := c.position.y - c.size.y * 0.5 * c.scale.y
		var dy := ctop - fb
		if dy < -70.0 or dy > 130.0:
			continue
		var d := absf(dx) + absf(dy) * 0.5
		if d < best_d:
			best_d = d
			best = c
	return best


## 自由沙盘（v0.22.0）：把来源容器 / 试剂瓶的整份状态倒入当前容器，走通用规则推导反应。
func mix_states_content(current_state: String, incoming_state: String) -> Dictionary:
	return ReactionEngine.mix_states(current_state, incoming_state)


## 自由沙盘道具（v0.22.0）：点火器点燃酒精灯、灯帽盖灭、胶头滴管吸取 / 滴加、玻璃棒搅拌。
## 返回 {"ok", "message", "changes": [{"node": "target"|"tool", "key", "value"}]}，通用层负责撤销与应用。
func use_tool(tool_kind: String, target: Variant, tool: Variant, _ctx: Dictionary = {}) -> Dictionary:
	var tgt: ApparatusNode = target if target is ApparatusNode else null
	var tool_node: ApparatusNode = tool if tool is ApparatusNode else null
	match tool_kind:
		"igniter":
			if tgt == null or tgt.def_id != "alcohol_lamp":
				return {"ok": false, "message": "点火器要对准酒精灯使用", "changes": []}
			if bool(tgt.get_prop("lit", false)):
				return {"ok": false, "message": "酒精灯已经点燃了", "changes": []}
			return {"ok": true, "message": "用点火器点燃了酒精灯", "changes": [{"node": "target", "key": "lit", "value": true}]}
		"lamp_cap":
			if tgt == null or tgt.def_id != "alcohol_lamp":
				return {"ok": false, "message": "灯帽要盖在酒精灯上使用", "changes": []}
			if not bool(tgt.get_prop("lit", false)):
				return {"ok": false, "message": "酒精灯没有点燃", "changes": []}
			return {"ok": true, "message": "用灯帽盖灭了酒精灯", "changes": [{"node": "target", "key": "lit", "value": false}]}
		"dropper":
			if tool_node == null:
				return {"ok": false, "message": "", "changes": []}
			var held := str(tool_node.get_prop("state", ""))
			if tgt == null or not tgt.props.has("content"):
				return {"ok": false, "message": "胶头滴管要对准烧杯或试管使用", "changes": []}
			var t_state := str(tgt.get_prop("content", ""))
			if held.strip_edges() == "":
				if t_state.strip_edges() == "":
					return {"ok": false, "message": "容器里没有可吸取的液体", "changes": []}
				var info := ReactionEngine.state_info(t_state)
				return {"ok": true, "message": "胶头滴管吸取了少量%s" % str(info.get("name", "液体")),
					"changes": [{"node": "tool", "key": "state", "value": t_state}]}
			var res := ReactionEngine.mix_states(t_state, held)
			if not bool(res.get("changed", false)):
				return {"ok": false, "message": str(res.get("note", "没有观察到变化")), "changes": []}
			return {"ok": true, "message": "滴加后：%s" % str(res.get("note", "已滴加")),
				"changes": [{"node": "target", "key": "content", "value": str(res.get("state", t_state))}]}
		"glass_rod":
			if tgt == null or not tgt.props.has("content"):
				return {"ok": false, "message": "玻璃棒要伸入烧杯或试管中搅拌", "changes": []}
			if str(tgt.get_prop("content", "")).strip_edges() == "":
				return {"ok": false, "message": "容器是空的，无需搅拌", "changes": []}
			return {"ok": true, "message": "用玻璃棒搅拌，使溶液混合均匀", "changes": []}
		"ph_paper":
			# v0.27.0（C1 批次 2）：pH 试纸蘸取溶液 → 通用 pH 估算（试剂对象 ph 属性 + 酸碱规则）→ 显色与读数
			if tool_node == null:
				return {"ok": false, "message": "", "changes": []}
			if tgt == null or not tgt.props.has("content"):
				return {"ok": false, "message": "pH 试纸要蘸取容器中的溶液", "changes": []}
			var p_state := str(tgt.get_prop("content", ""))
			if p_state.strip_edges() == "" or p_state.begins_with(ReactionEngine.GAS_PREFIX):
				return {"ok": false, "message": "容器里没有可蘸取的溶液", "changes": []}
			if not ReactionEngine.has_liquid(p_state):
				return {"ok": false, "message": "pH 试纸要蘸取溶液，不能测固体", "changes": []}
			var ph_val := ReactionEngine.state_ph(p_state)
			var ph_kind := ReactionEngine.ph_kind(ph_val)
			return {"ok": true,
				"message": "pH 试纸蘸取%s后显色：pH ≈ %.1f（%s）" % [
					str(ReactionEngine.state_info(p_state).get("name", "溶液")), ph_val, ph_kind],
				"changes": [{"node": "tool", "key": "ph", "value": ph_val},
					{"node": "tool", "key": "dipped", "value": true}]}
	return {"ok": false, "message": "", "changes": []}


func create_solver(_experiment: Dictionary, _nodes: Array) -> RefCounted:
	return ChemistrySolver.new()


func _build_experiments() -> void:
	experiments = [
		{
			"id": "acid_base_indicator",
			"title": "探究酸碱指示剂与溶液变色",
			"chapter": "化学 · 常见的酸和碱",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["化学", "指示剂", "酸碱", "实验探究"],
			"summary": "用紫色石蕊或无色酚酞检验溶液的酸碱性，观察颜色变化，并尝试用碱 / 酸把颜色重新变回去。",
			"steps": [
				"选中左侧烧杯，切换到左侧面板顶部的「药品」页签。",
				"点击「紫色石蕊试液」加入烧杯，观察颜色；再点击「稀盐酸」，石蕊变红。",
				"再加入「氢氧化钠溶液」，观察石蕊由红变蓝；换一只烧杯用酚酞重复对比。",
				"点击顶栏「运行」，在记录页查看温度记录并导出 CSV。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(-140, 40), "props": {"content": ""}},
				{"def": "beaker", "pos": Vector2(40, 40), "props": {"content": ""}},
				{"def": "thermometer", "pos": Vector2(170, 10), "props": {}},
			],
		},
		{
			"id": "ca_co3_hcl",
			"title": "碳酸钙与稀盐酸的反应",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "二氧化碳", "反应现象"],
			"summary": "在试管中加入碳酸钙与稀盐酸，观察气泡产生；用酒精灯加热比较反应快慢，并记录生成的 CO₂ 体积与温度。",
			"steps": [
				"选中试管，在「药品」页签点击「碳酸钙」，再加入「稀盐酸」。",
				"观察试管内产生大量气泡——气体是 CO₂，可使澄清石灰水变浑浊。",
				"选中酒精灯，在属性面板把「点燃」打开，移到试管附近，观察温度上升、气泡变快。",
				"点击顶栏「运行」，在记录页查看「生成 CO₂ 体积」「溶液温度」与温度曲线，并导出 CSV。",
			],
			"layout": [
				{"def": "test_tube", "pos": Vector2(0, 0), "props": {"content": ""}},
				{"def": "alcohol_lamp", "pos": Vector2(-170, 40), "props": {"lit": false}},
				{"def": "thermometer", "pos": Vector2(130, -10), "props": {}},
			],
		},
		{
			"id": "iron_cuso4",
			"title": "探究铁与硫酸铜溶液的反应",
			"chapter": "化学 · 金属与金属材料",
			"difficulty": "进阶",
			"minutes": 15,
			"tags": ["化学", "置换反应", "金属活动性"],
			"summary": "把铁钉放入硫酸铜溶液中，观察铁表面析出红色铜、溶液由蓝色变为浅绿色，认识置换反应。",
			"steps": [
				"选中烧杯，在「药品」页签先点击「铁钉」，再加入「硫酸铜溶液」。",
				"观察烧杯：铁表面覆盖红色物质，溶液由蓝色变为浅绿色。",
				"点击顶栏「运行」，在记录页查看温度变化并导出 CSV。",
				"思考：为什么溶液颜色会变浅？写出反应的化学方程式。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(0, 30), "props": {"content": ""}},
				{"def": "iron_stand", "pos": Vector2(-190, 0), "props": {}},
			],
		},
		{
			"id": "neutralization_titration",
			"title": "用 pH 传感器探究酸碱中和反应",
			"chapter": "化学 · 常见的酸和碱",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["化学", "中和反应", "pH", "滴定曲线", "实验探究"],
			"summary": "向滴有无色酚酞的氢氧化钠溶液中逐滴加入稀盐酸，借助 pH 计观察溶液 pH 与颜色的变化，绘制 pH–滴加体积曲线，认识中和反应与恰好完全反应点。",
			"steps": [
				"选中烧杯，切换到左侧「药品」页签，点击「无色酚酞试液」：溶液由无色变为红色。",
				"选中滴定管并点击「运行」，把「滴加体积」从小调大：当 pH 降到 8.2 以下时，酚酞由红色褪为无色。",
				"继续滴加到 pH = 7 附近（V(HCl) ≈ 20.0 mL），找到酸碱恰好完全反应的点。",
				"把滴加体积调到 20.5 mL 以上，观察 pH 从碱性突跃到强酸性（≤ 4），溶液显酸性。",
				"在记录页查看「溶液 pH–滴加体积图像」，确认至少记录了 5 组不同滴加体积的数据。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(10, 70), "props": {"content": "naoh"}},
				{"def": "burette", "pos": Vector2(-95, -75), "props": {"volume": 0.0}},
				{"def": "ph_meter", "pos": Vector2(135, 70), "props": {}},
			],
		},
		{
			"id": "na2co3_hcl_order",
			"title": "探究碳酸钠与稀盐酸反应的用量与滴加顺序",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "碳酸钠", "稀盐酸", "用量", "滴加顺序", "实验探究"],
			"summary": "向碳酸钠溶液中逐滴加入稀盐酸：盐酸量不足时无明显现象，过量后才产生气泡；再把碳酸钠溶液滴入稀盐酸，立即产生气泡——认识药品用量与滴加顺序对反应现象的影响。",
			"steps": [
				"选中左侧烧杯（盛有碳酸钠溶液），在「药品」页签点击「稀盐酸」：盐酸量不足，暂时无明显现象（生成 NaHCO₃）。",
				"继续向左侧烧杯加入「稀盐酸」至过量，观察产生大量气泡（CO₂）。",
				"选中右侧烧杯（盛有稀盐酸），点击「碳酸钠溶液」：反滴立即产生气泡——滴加顺序不同，现象不同。",
				"点击顶部「运行」，在记录页查看「生成 CO₂ 体积」随反应的记录，并导出 CSV 或实验报告。",
				"对照两次实验现象，写出盐酸不足与过量时的化学方程式，达成后点击手动勾选。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(-175, 40), "props": {"content": "na2co3"}},
				{"def": "beaker", "pos": Vector2(95, 40), "props": {"content": "hcl"}},
			],
		},
		{
			"id": "zn_h2so4_hydrogen",
			"title": "探究锌与稀硫酸反应制取氢气",
			"chapter": "化学 · 金属与金属材料",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "锌", "稀硫酸", "氢气", "金属活动性"],
			"summary": "在试管中加入锌粒和稀硫酸，观察锌粒表面产生大量气泡（H₂）；用酒精灯加热比较反应快慢，并记录生成的 H₂ 体积与温度。",
			"steps": [
				"选中试管，在「药品」页签点击「锌粒」。",
				"再加入「稀硫酸」，观察锌粒表面产生大量气泡——气体是 H₂。",
				"选中酒精灯，在属性面板把「点燃」打开并移到试管附近（约 240 像素内），加热使气泡变快。",
				"点击顶部「运行」，在记录页查看「生成 H₂ 体积」「温度」记录与温度曲线，并导出 CSV。",
			],
			"layout": [
				{"def": "test_tube", "pos": Vector2(0, 0), "props": {"content": ""}},
				{"def": "alcohol_lamp", "pos": Vector2(-170, 40), "props": {"lit": false}},
				{"def": "thermometer", "pos": Vector2(130, -10), "props": {}},
			],
		},
	]


## 教学能力（P5）· 步骤自动判定：根据容器内物质状态（含本次会话中出现过的状态）、加热与记录判断。
## 教材同步顺序（v0.9.0）：酸碱盐知识递进（常见的酸和碱 → 酸碱盐 → 金属材料）。
func chapter_order() -> Array:
	return ["化学 · 常见的酸和碱", "化学 · 酸碱盐", "化学 · 金属与金属材料"]


func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var nodes: Array = ctx.get("nodes", [])
	var contents := _container_states(nodes)
	var seen := _seen_map(ctx.get("solver"))
	var readings: Array = ctx.get("readings", [])
	var left_mode := str(ctx.get("left_mode", ""))
	var out: Array = []
	var any_content := false
	for c in contents:
		if c != "":
			any_content = true
	match str(experiment.get("id", "")):
		"acid_base_indicator":
			out.append(_chk(left_mode == "reagents" or any_content, "选中烧杯，切换到左侧「药品」页签"))
			out.append(_chk(seen.has("hcl_litmus") or contents.has("hcl_litmus"), "加入紫色石蕊试液，再加稀盐酸 → 溶液变红"))
			out.append(_chk(seen.has("naoh_litmus") or seen.has("naoh_phen") or seen.has("hcl_phen") or seen.has("naoh_litmus"), "加入氢氧化钠溶液使石蕊由红变蓝，或用酚酞在另一烧杯遇碱变红"))
			out.append(_chk(readings.size() >= 2, "点击顶部「运行」，在记录页查看温度记录"))
		"ca_co3_hcl":
			out.append(_chk(_parts_has(contents, "caco3") or seen.has("caco3") or seen.has("caco3_hcl"), "选中试管，在「药品」页签加入碳酸钙"))
			out.append(_chk(seen.has("caco3_hcl") or contents.has("caco3_hcl") or _parts_has(contents, "hcl"), "再加入稀盐酸，观察产生大量气泡（CO₂）"))
			out.append(_chk(_lamp_heating(nodes), "点燃酒精灯并移到试管附近（约 240 像素内）加热"))
			out.append(_chk(readings.size() >= 4 and _has_reading(readings, "生成 CO₂ 体积"), "点击「运行」，让反应持续一段时间，记录 CO₂ 体积与温度"))
		"iron_cuso4":
			out.append(_chk(_parts_has(contents, "fe") or seen.has("fe") or seen.has("fe_cuso4"), "选中烧杯，先加入铁钉"))
			out.append(_chk(seen.has("fe_cuso4") or contents.has("fe_cuso4") or _parts_has(contents, "cuso4"), "再加入硫酸铜溶液，观察铁表面析出红色铜、溶液变浅绿"))
			out.append(_chk(readings.size() >= 2, "点击「运行」，在记录页查看温度记录"))
			out.append({"done": false, "hint": "对照现象写出化学方程式，达成后点击手动勾选"})
		"neutralization_titration":
			var t := _titration_info(experiment, ctx)
			var has_phen := _parts_has(contents, "phenolphthalein") and _parts_has(contents, "naoh")
			out.append(_chk(has_phen or seen.has("naoh_phen"), "选中烧杯，在「药品」页签加入无色酚酞试液：溶液由无色变为红色"))
			out.append(_chk(bool(t.get("saw_fade", false)), "运行后调大滴定管「滴加体积」，当 pH 降到 8.2 以下时酚酞褪为无色"))
			out.append(_chk(bool(t.get("saw_neutral", false)), "继续滴加到 pH ≈ 7（V(HCl) ≈ 20.0 mL），找到恰好完全反应点"))
			out.append(_chk(bool(t.get("saw_basic", false)) and bool(t.get("saw_acidic", false)),
				"把滴加体积调到 20.5 mL 以上，观察 pH 由碱性突跃到强酸性（≤ 4）"))
			out.append(_chk(int(t.get("distinct", 0)) >= 5, "运行后在不同滴加体积下至少记录 5 组数据，再到记录页查看 pH–滴加体积图像"))
		"na2co3_hcl_order":
			var o := _order_info(experiment, ctx)
			out.append(_chk(bool(o.get("saw_low_acid", false)) or seen.has("hcl_na2co3_1"),
				"选中左侧烧杯（碳酸钠溶液），加入稀盐酸：盐酸量不足，暂时无明显现象"))
			out.append(_chk(bool(o.get("saw_excess_co2", false)),
				"继续向左侧烧杯加入稀盐酸至过量，观察产生大量气泡（CO₂）"))
			out.append(_chk(bool(o.get("saw_reverse_drop", false)),
				"选中右侧烧杯（稀盐酸），加入碳酸钠溶液：反滴立即产生气泡"))
			out.append(_chk(readings.size() >= 4 and _has_reading(readings, "生成 CO₂ 体积"),
				"点击顶部「运行」，在记录页查看「生成 CO₂ 体积」记录"))
			out.append({"done": false, "hint": "对照两次实验现象，写出盐酸不足与过量时的化学方程式，达成后点击手动勾选"})
		"zn_h2so4_hydrogen":
			out.append(_chk(_parts_has(contents, "zn") or seen.has("zn") or seen.has("h2so4_zn"), "选中试管，在「药品」页签加入锌粒"))
			out.append(_chk(seen.has("h2so4_zn") or contents.has("h2so4_zn") or _parts_has(contents, "h2so4"),
				"再加入稀硫酸，观察锌粒表面产生大量气泡（H₂）"))
			out.append(_chk(_lamp_heating(nodes), "点燃酒精灯并移到试管附近（约 240 像素内）加热"))
			out.append(_chk(readings.size() >= 4 and _has_reading(readings, "生成 H₂ 体积"),
				"点击「运行」，让反应持续一段时间，记录生成的 H₂ 体积与温度"))
	return out


## 教学能力（P5）· 一键示例演示脚本。
func demo_plan(experiment: Dictionary) -> Array:
	match str(experiment.get("id", "")):
		"acid_base_indicator":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：用石蕊与酚酞检验溶液的酸碱性"},
				{"action": "wait", "seconds": 0.9},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker", "index": 0},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "litmus"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "紫色石蕊试液遇稀盐酸变红，说明稀盐酸显酸性"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "beaker", "index": 1},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "phenolphthalein"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "naoh"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "无色酚酞遇氢氧化钠溶液变红，说明氢氧化钠溶液显碱性"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：可在记录页导出 CSV 或实验报告"},
			]
		"ca_co3_hcl":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：碳酸钙与稀盐酸反应，并用酒精灯加热比较快慢"},
				{"action": "wait", "seconds": 0.9},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "test_tube"},
				{"action": "mix", "def": "test_tube", "reagent": "caco3"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "test_tube", "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "试管中产生大量气泡：碳酸钙与稀盐酸反应放出 CO₂"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "alcohol_lamp"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "move", "def": "alcohol_lamp", "pos": Vector2(-90, 40)},
				{"action": "wait", "seconds": 0.7},
				{"action": "toast", "text": "点燃酒精灯并靠近试管加热：温度升高，气泡明显变快"},
				{"action": "run"},
				{"action": "wait", "seconds": 1.8},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看 CO₂ 体积、温度记录与温度–时间曲线"},
			]
		"iron_cuso4":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：把铁钉放入硫酸铜溶液中观察置换反应"},
				{"action": "wait", "seconds": 0.9},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker"},
				{"action": "mix", "def": "beaker", "reagent": "fe"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "beaker", "reagent": "cuso4"},
				{"action": "wait", "seconds": 1.0},
				{"action": "toast", "text": "铁表面覆盖红色物质，溶液由蓝色变为浅绿色：Fe + CuSO₄ → FeSO₄ + Cu"},
				{"action": "wait", "seconds": 0.9},
				{"action": "run"},
				{"action": "wait", "seconds": 1.4},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可导出 CSV 或实验报告"},
			]
		"neutralization_titration":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：向滴有酚酞的 NaOH 溶液中逐滴加入稀盐酸，观察 pH 与颜色变化"},
				{"action": "wait", "seconds": 0.8},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker"},
				{"action": "mix", "def": "beaker", "reagent": "phenolphthalein"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "无色酚酞遇氢氧化钠溶液变红：pH 13.00，溶液显碱性"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.5},
				{"action": "select", "def": "burette"},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 10.0},
				{"action": "wait", "seconds": 0.45},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 18.0},
				{"action": "wait", "seconds": 0.45},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 19.5},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "滴加到 19.5 mL：pH 11.10，酚酞仍为红色"},
				{"action": "wait", "seconds": 0.8},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 20.0},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "20.0 mL 时 pH = 7.00：酚酞恰好褪为无色，酸碱恰好完全反应"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 20.5},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "再加 0.5 mL：pH 突跃到 2.91，盐酸过量，溶液显酸性"},
				{"action": "wait", "seconds": 0.8},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 21.0},
				{"action": "wait", "seconds": 0.45},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看 pH–滴加体积曲线并导出报告"},
			]
		"na2co3_hcl_order":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：碳酸钠与稀盐酸反应——用量不同、滴加顺序不同，现象不同"},
				{"action": "wait", "seconds": 0.9},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker", "index": 0},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "盐酸量不足：Na₂CO₃ + HCl → NaHCO₃ + NaCl，暂时无明显现象"},
				{"action": "wait", "seconds": 0.9},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "继续加盐酸至过量：产生大量气泡（CO₂），Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑"},
				{"action": "wait", "seconds": 0.9},
				{"action": "select", "def": "beaker", "index": 1},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "na2co3"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "反滴：把碳酸钠溶液滴入稀盐酸，立即产生气泡——滴加顺序不同，现象不同"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 1.6},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看生成 CO₂ 体积记录并导出报告"},
			]
		"zn_h2so4_hydrogen":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：锌粒与稀硫酸反应制取氢气"},
				{"action": "wait", "seconds": 0.9},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "test_tube"},
				{"action": "mix", "def": "test_tube", "reagent": "zn"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "test_tube", "reagent": "h2so4"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "锌粒表面产生大量气泡：Zn + H₂SO₄ → ZnSO₄ + H₂↑"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "alcohol_lamp"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "move", "def": "alcohol_lamp", "pos": Vector2(-90, 40)},
				{"action": "wait", "seconds": 0.7},
				{"action": "toast", "text": "点燃酒精灯并靠近试管加热：温度升高，气泡明显变快"},
				{"action": "run"},
				{"action": "wait", "seconds": 1.8},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看生成 H₂ 体积与温度记录"},
			]
	return []


func _seen_map(solver: Variant) -> Dictionary:
	if solver is ChemistrySolver:
		return (solver as ChemistrySolver).seen_states()
	return {}


func _titration_info(experiment: Dictionary, ctx: Dictionary) -> Dictionary:
	var nodes: Array = ctx.get("nodes", [])
	var s: Variant = ctx.get("solver")
	if s is ChemistrySolver and (s as ChemistrySolver).nodes.size() == nodes.size():
		return (s as ChemistrySolver).titration_summary()
	var tmp := ChemistrySolver.new()
	tmp.setup(self, experiment, nodes)
	return tmp.titration_summary()


## 过程摘要（v0.27.0 C1 批次 2）：过滤 / 蒸发结晶 / 气体收集 / pH 试纸，供步骤判定与冒烟使用。
func _process_info(nodes: Array, ctx: Dictionary) -> Dictionary:
	var s: Variant = ctx.get("solver")
	if s is ChemistrySolver and (s as ChemistrySolver).nodes.size() == nodes.size():
		return (s as ChemistrySolver).process_summary()
	var tmp := ChemistrySolver.new()
	tmp.setup(self, {}, nodes)
	return tmp.process_summary()


## 用量 / 滴加顺序摘要：优先复用当前求解器记录的迁移历史，否则用临时求解器（只能看到当前状态）。
func _order_info(experiment: Dictionary, ctx: Dictionary) -> Dictionary:
	var nodes: Array = ctx.get("nodes", [])
	var s: Variant = ctx.get("solver")
	if s is ChemistrySolver and (s as ChemistrySolver).nodes.size() == nodes.size():
		return (s as ChemistrySolver).order_summary()
	return {"saw_low_acid": false, "saw_excess_co2": false, "saw_reverse_drop": false}


func _container_states(nodes: Array) -> Array:
	var out: Array = []
	for n in nodes:
		if n is ApparatusNode and n.props.has("content"):
			out.append(str(n.get_prop("content", "")))
	return out


func _parts_has(contents: Array, reagent: String) -> bool:
	for c in contents:
		var info := ReactionEngine.state_info(str(c))
		if (info.get("parts", []) as Array).has(reagent):
			return true
	return false


func _lamp_heating(nodes: Array) -> bool:
	for n in nodes:
		if not (n is ApparatusNode) or n.def_id != "alcohol_lamp" or not bool(n.get_prop("lit", false)):
			continue
		for c in nodes:
			if c is ApparatusNode and c.props.has("content") and c.position.distance_to(n.position) <= 240.0:
				return true
	return false


func _has_reading(readings: Array, item: String) -> bool:
	for r in readings:
		if str(r.get("item", "")) == item:
			return true
	return false


func _chk(done: bool, hint: String) -> Dictionary:
	return {"done": done, "hint": "" if done else hint}
