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
			"desc": "自由沙盘道具：拖到盛液容器中松手，用玻璃棒搅拌使溶液混合均匀（加速溶解）。",
			"props": [
				{"key": "stirred", "label": "已搅拌", "type": "bool", "value": false},
			],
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
		# v0.32.0：药匙 / 镊子 —— 从固体试剂瓶取定量固体加入容器（取药 → 放入两步，与滴管吸液 / 滴加对称）
		{
			"id": "scoop",
			"name": "药匙",
			"category": "道具",
			"icon": "res://assets/apparatus/scoop.svg",
			"size": Vector2(70, 140),
			"tool_kind": "scoop",
			"desc": "自由沙盘道具：拖到盛有粉末 / 颗粒状固体药品的试剂瓶上松手取一勺（匙中显示所取药品）；再拖到烧杯 / 试管 / 蒸发皿等容器上松手即把这一勺固体加入并观察反应。",
			"props": [
				{"key": "state", "label": "匙中固体", "type": "content", "value": "",
					"hint": "拖到盛有固体药品（粉末、颗粒）的试剂瓶上松手即可取一勺。"},
				{"key": "used", "label": "已取用", "type": "bool", "value": false},
			],
		},
		{
			"id": "tweezers",
			"name": "镊子",
			"category": "道具",
			"icon": "res://assets/apparatus/tweezers.svg",
			"size": Vector2(64, 140),
			"tool_kind": "tweezers",
			"desc": "自由沙盘道具：拖到金属试剂瓶（镁条、铝片、锌粒、铁钉、铜片、银片）上松手夹取一块金属；再拖到容器上松手即把金属块放入并观察反应。",
			"props": [
				{"key": "state", "label": "夹取的金属", "type": "content", "value": "",
					"hint": "拖到金属试剂瓶上松手即可夹取一块金属。"},
				{"key": "used", "label": "已取用", "type": "bool", "value": false},
			],
		},
		# v0.31.0（C1 批次 3）：辅助小件 —— 点滴板（6 孔显色比色）、表面皿、试管架
		{
			"id": "spot_plate",
			"name": "点滴板",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/spot_plate.svg",
			"size": Vector2(150, 150),
			"vessel": "spot_plate",
			"heatable": false,
			"can_pour": false,
			"can_receive": false,
			"desc": "白瓷 6 孔点滴板，用于少量试剂的显色对比：用胶头滴管吸取药液后拖到点滴板上松手，每个新药品滴入下一个空孔，指示剂滴入最近一次样品的孔穴并立即按通用规则显色。",
			"props": [
				{"key": "wells", "label": "孔穴样品", "type": "content", "value": ""},
			],
		},
		{
			"id": "watch_glass",
			"name": "表面皿",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/watch_glass.svg",
			"size": Vector2(140, 110),
			"vessel": "watch_glass",
			"desc": "浅弧形玻璃皿，可盛放少量液体 / 固体、覆盖烧杯或拖到点燃的酒精灯上直接加热；可倾倒、可接收上方容器倾倒。",
			"props": [
				{"key": "content", "label": "盛装药品", "type": "content", "value": ""},
				{"key": "volume", "label": "容积", "type": "float", "value": 40.0, "min": 10.0, "max": 150.0, "step": 10.0, "unit": "mL"},
			],
		},
		{
			"id": "test_tube_rack",
			"name": "试管架",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/test_tube_rack.svg",
			"size": Vector2(150, 130),
			"desc": "木质试管架，用于摆放与固定试管（自由沙盘装饰 / 摆放辅助件，不改变物质状态）。",
			"props": [],
		},
	]


## v0.31.0（C1 批次 3）：点滴板孔穴编码 "spot::s1|s2|…"（6 孔，空孔留空串）。
const SPOT_PREFIX := "spot::"
const SPOT_CELLS := 6


func _spot_slots(raw: String) -> Array:
	var out: Array = []
	var body := raw.trim_prefix(SPOT_PREFIX) if raw.begins_with(SPOT_PREFIX) else ""
	var parts := body.split("|", true) if body != "" else PackedStringArray()
	for i in SPOT_CELLS:
		out.append(str(parts[i]) if i < parts.size() else "")
	return out


func _spot_encode(slots: Array) -> String:
	var arr := PackedStringArray()
	for i in SPOT_CELLS:
		arr.append(str(slots[i]) if i < slots.size() else "")
	return SPOT_PREFIX + "|".join(arr)


func _is_indicator_id(rid: String) -> bool:
	return str(ReactionEngine.reagent(rid).get("role", "")) == "指示剂"


func describe_content(state_id: String) -> Dictionary:
	if state_id.begins_with(SPOT_PREFIX):
		var slots := _spot_slots(state_id)
		var names := PackedStringArray()
		for i in slots.size():
			if str(slots[i]) != "":
				names.append("%d 孔：%s" % [i + 1, str(ReactionEngine.state_info(str(slots[i])).get("name", str(slots[i])))])
		if names.is_empty():
			return {"name": "空点滴板", "note": "用胶头滴管吸取药液后滴入孔穴。"}
		return {"name": "%d 孔已滴加" % names.size(), "note": "；".join(names)}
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
			# v0.31.0（C1 批次 3）：点滴板显色 —— 新药品滴入下一个空孔，指示剂滴入最近一次样品孔穴按通用规则显色
			if tgt != null and str(tgt.def.get("vessel", "")) == "spot_plate":
				if held.strip_edges() == "":
					return {"ok": false, "message": "滴管里没有液体：先从盛液容器吸取，再滴到点滴板孔穴中", "changes": []}
				var slots := _spot_slots(str(tgt.get_prop("wells", "")))
				var cell := -1
				if _is_indicator_id(held):
					for i in range(SPOT_CELLS - 1, -1, -1):
						if str(slots[i]) != "":
							cell = i
							break
				if cell < 0:
					for i in SPOT_CELLS:
						if str(slots[i]) == "":
							cell = i
							break
				if cell < 0:
					return {"ok": false, "message": "点滴板 6 个孔穴都已滴满，可在属性面板清空后继续使用", "changes": []}
				var cur := str(slots[cell])
				var next_state := held
				if cur != "":
					next_state = str(ReactionEngine.mix_states(cur, held).get("state", cur))
				# 若新药品与当前孔穴混合没有新状态（例如向已饱和同种样品再次取样），仍保留原孔并新建空孔？保持通用：按混合结果写回
				slots[cell] = next_state
				var winfo := ReactionEngine.state_info(next_state)
				return {"ok": true, "message": "滴入第 %d 孔：%s" % [cell + 1, str(winfo.get("name", "样品"))],
					"changes": [{"node": "target", "key": "wells", "value": _spot_encode(slots)}]}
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
			# v0.30.0：记录已搅拌状态（不改变化学状态，供步骤判定 / 存档 / 撤销）
			return {"ok": true, "message": "用玻璃棒搅拌，使溶液混合均匀、加速溶解",
				"changes": [{"node": "tool", "key": "stirred", "value": true}]}
		"ph_paper":
			# v0.27.0（C1 批次 2）：pH 试纸蘸取溶液 → 通用 pH 估算（试剂对象 ph 属性 + 酸碱规则）→ 显色与读数
			# v0.30.0：若上下文带求解器（滴定模式），优先读取求解器实时计算的溶液 pH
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
			var ph_src := str(ReactionEngine.state_info(p_state).get("name", "溶液"))
			var sv: Variant = _ctx.get("solver")
			if sv != null and is_instance_valid(sv) and sv.has_method("effective_ph"):
				var ep := float(sv.call("effective_ph", tgt))
				if absf(ep - ph_val) > 0.001:
					ph_val = ep
					ph_src = "烧杯中的溶液"
			var ph_kind := ReactionEngine.ph_kind(ph_val)
			return {"ok": true,
				"message": "pH 试纸蘸取%s后显色：pH ≈ %.1f（%s）" % [ph_src, ph_val, ph_kind],
				"changes": [{"node": "tool", "key": "ph", "value": ph_val},
					{"node": "tool", "key": "dipped", "value": true}]}
		"scoop", "tweezers":
			# v0.32.0：药匙 / 镊子 —— 从固体试剂瓶取药再放入容器（取药规则由试剂对象自身属性推导）
			return _solid_tool_use(tool_kind, tgt, tool_node)
	return {"ok": false, "message": "", "changes": []}


## 药匙 / 镊子（v0.32.0）：两步交互 —— ① 拖到固体试剂瓶上取药（写入道具 state，空匙才能取）；
## ② 拖到容器上把所取固体加入并走 ReactionEngine.mix 通用规则。分工由试剂对象自身属性决定：
## 药匙取粉末 / 颗粒状非金属固体（kind == "solid" 且 role != "金属"），镊子夹取块状金属（role == "金属"）。
func _solid_tool_use(tool_kind: String, tgt: ApparatusNode, tool_node: ApparatusNode) -> Dictionary:
	if tool_node == null:
		return {"ok": false, "message": "", "changes": []}
	var is_scoop := tool_kind == "scoop"
	var tool_name := "药匙" if is_scoop else "镊子"
	if tgt == null:
		return {"ok": false, "message": "%s要对准试剂瓶或容器使用" % tool_name, "changes": []}
	var held := str(tool_node.get_prop("state", ""))
	# ① 试剂瓶取药
	if tgt.def.has("bottle_of"):
		if held.strip_edges() != "":
			return {"ok": false, "message": "%s里还有%s，先把它加入容器再取药" % [tool_name, str(ReactionEngine.state_info(held).get("name", "固体"))], "changes": []}
		var rid := str(tgt.def.get("bottle_of", ""))
		var r: Dictionary = find_reagent(rid)
		if r.is_empty():
			return {"ok": false, "message": "未知药品", "changes": []}
		var rname := str(r.get("name", "药品"))
		var is_solid := str(r.get("kind", "liquid")) == "solid"
		var is_metal := str(r.get("role", "")) == "金属"
		if is_scoop and not (is_solid and not is_metal):
			if is_solid:
				return {"ok": false, "message": "药匙取不了块状金属：%s请用镊子夹取" % rname, "changes": []}
			return {"ok": false, "message": "药匙只能取固体药品：%s要改用胶头滴管吸取" % rname, "changes": []}
		if not is_scoop and not is_metal:
			if is_solid:
				return {"ok": false, "message": "镊子夹不了粉末 / 颗粒状固体：%s请用药匙取用" % rname, "changes": []}
			return {"ok": false, "message": "镊子只能夹取块状金属：%s要改用胶头滴管吸取" % rname, "changes": []}
		var verb := "取了一勺" if is_scoop else "夹取了一块"
		return {"ok": true, "message": "%s%s%s" % [tool_name, verb, rname],
			"changes": [{"node": "tool", "key": "state", "value": rid}]}
	# ② 容器放入
	if not tgt.props.has("content"):
		return {"ok": false, "message": "%s要对准烧杯、试管等容器加入固体" % tool_name, "changes": []}
	if held.strip_edges() == "":
		return {"ok": false, "message": "%s里没有固体：先从固体试剂瓶取药，再拖到容器上加入" % tool_name, "changes": []}
	var t_state := str(tgt.get_prop("content", ""))
	var held_name := str(ReactionEngine.state_info(held).get("name", "固体"))
	if t_state.begins_with(ReactionEngine.GAS_PREFIX):
		return {"ok": false, "message": "容器里装有气体，不能再加入%s" % held_name, "changes": []}
	var res := ReactionEngine.mix(t_state, held)
	var new_state := str(res.get("state", t_state))
	if new_state == t_state:
		return {"ok": false, "message": str(res.get("note", "没有观察到变化")), "changes": []}
	var verb2 := "加入一勺" if is_scoop else "放入一块"
	return {"ok": true,
		"message": "%s把%s%s：%s" % [tool_name, verb2, held_name, str(res.get("note", "已加入"))],
		"changes": [{"node": "target", "key": "content", "value": new_state},
			{"node": "tool", "key": "state", "value": ""},
			{"node": "tool", "key": "used", "value": true}]}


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
		# v0.29.0（C3 批次 1）：化学新实验 4 个 —— 全部由通用规则动态推导，不写死任何「A 与 B 才反应」。
		{
			"id": "metal_activity_order",
			"title": "探究金属活动性顺序",
			"chapter": "化学 · 金属与金属材料",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "金属活动性", "置换反应", "氢气", "实验探究"],
			"summary": "把镁条、锌粒、铁钉、铜片分别放入四支盛有稀盐酸的试管，比较气泡产生的剧烈程度与快慢，并借助生成的 H₂ 体积归纳镁、锌、铁、铜的活动性顺序。",
			"steps": [
				"在四支试管中分别加入镁条、锌粒、铁钉、铜片。",
				"向四支试管各加入稀盐酸：镁条表面剧烈反应，产生大量气泡。",
				"锌粒、铁钉表面也产生气泡，但比镁条缓和；铜片放入稀盐酸无明显现象。",
				"点击顶部「运行」，在记录页查看各试管「生成 H₂ 体积」与温度记录。",
				"按气泡由剧烈到不反应的顺序，归纳活动性 Mg > Zn > Fe > (H) > Cu，达成后手动勾选。",
			],
			"layout": [
				{"def": "test_tube", "pos": Vector2(-195, 10), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(-65, 10), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(65, 10), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(195, 10), "props": {"content": ""}},
			],
		},
		{
			"id": "precipitate_colors",
			"title": "复分解反应与沉淀颜色探究",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "复分解反应", "沉淀", "溶解性表", "实验探究"],
			"summary": "四种可溶盐 / 碱溶液两两混合：硝酸银遇氯化钠生成白色 AgCl、遇碳酸钠生成淡黄色 Ag₂CO₃，氯化铁遇氢氧化钠生成红褐色 Fe(OH)₃，硫酸铜遇氢氧化钠生成蓝色 Cu(OH)₂——沉淀与颜色全部由离子溶解性表自动推导。",
			"steps": [
				"在四只烧杯中分别准备硝酸银溶液、碳酸钠溶液、氯化铁溶液和硫酸铜溶液。",
				"向硝酸银溶液中加入氯化钠溶液：生成白色沉淀（AgCl）。",
				"向硝酸银溶液中加入碳酸钠溶液：生成淡黄色沉淀（Ag₂CO₃）。",
				"向氯化铁、硫酸铜溶液中分别加入氢氧化钠溶液：生成红褐色沉淀（Fe(OH)₃）与蓝色沉淀（Cu(OH)₂）。",
				"点击顶部「运行」观察并记录四种沉淀的颜色，归纳复分解反应发生的条件（生成沉淀、气体或水）。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(-225, 40), "props": {"content": ""}},
				{"def": "beaker", "pos": Vector2(-75, 40), "props": {"content": ""}},
				{"def": "beaker", "pos": Vector2(75, 40), "props": {"content": ""}},
				{"def": "beaker", "pos": Vector2(225, 40), "props": {"content": ""}},
			],
		},
		{
			"id": "na2co3_nahco3_compare",
			"title": "碳酸钠与碳酸氢钠的性质对比",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "碳酸钠", "碳酸氢钠", "对比实验", "实验探究"],
			"summary": "向碳酸钠溶液逐滴加入稀盐酸：先无明显现象（生成 NaHCO₃），继续加酸才放出 CO₂；而向碳酸氢钠溶液中加酸立即产生大量气泡——比较两者与酸反应的差异，并记录生成 CO₂ 体积。",
			"steps": [
				"在左、右两只烧杯中分别加入碳酸钠溶液和碳酸氢钠溶液。",
				"向左侧碳酸钠溶液滴加少量稀盐酸：无明显现象（Na₂CO₃ + HCl → NaHCO₃ + NaCl）。",
				"继续向左侧烧杯加入稀盐酸至过量：产生大量气泡（CO₂）。",
				"向右侧碳酸氢钠溶液加入稀盐酸：立即产生大量气泡（CO₂）。",
				"点击顶部「运行」，在记录页查看「生成 CO₂ 体积」，比较两者与酸反应的速率和历程。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(-140, 40), "props": {"content": ""}},
				{"def": "beaker", "pos": Vector2(120, 40), "props": {"content": ""}},
			],
		},
		{
			"id": "indicator_family",
			"title": "酸碱指示剂家族：石蕊 · 酚酞 · 甲基橙 · pH 试纸",
			"chapter": "化学 · 常见的酸和碱",
			"difficulty": "入门",
			"minutes": 20,
			"tags": ["化学", "指示剂", "甲基橙", "石蕊", "酚酞", "pH 试纸"],
			"summary": "六支试管分成两组（稀盐酸 / 氢氧化钠溶液），分别加入紫色石蕊、甲基橙、无色酚酞，并用 pH 试纸测定 pH：同一溶液在不同指示剂下的颜色不同，指示剂的变色范围由 pH 模型统一推导。",
			"steps": [
				"三支试管各加入稀盐酸，另三支各加入氢氧化钠溶液。",
				"向第 1、4 支试管加入紫色石蕊试液：稀盐酸中变红，氢氧化钠溶液中变蓝。",
				"向第 2、5 支试管加入甲基橙试液：稀盐酸中变红，氢氧化钠溶液中变黄。",
				"向第 3、6 支试管加入无色酚酞试液：氢氧化钠溶液中变红，稀盐酸中仍为无色。",
				"用 pH 试纸蘸取溶液读出 pH（< 7 酸性、= 7 中性、> 7 碱性）：从左侧「道具」把 pH 试纸拖到试管上即可。",
			],
			"layout": [
				{"def": "test_tube", "pos": Vector2(-250, 25), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(-150, 25), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(-50, 25), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(50, 25), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(150, 25), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(250, 25), "props": {"content": ""}},
			],
		},
		# v0.30.0（C3 批次 2）：化学新实验 4 个 —— 粗盐提纯（溶解 · 过滤 · 蒸发结晶）、溶液配制、中和反应综合、自由沙盘。
		# 全部由通用溶解性 / 过滤 / 蒸发结晶 / 中和滴定 / 仪器读数推导，不写死任何成对反应。
		{
			"id": "pure_salt_purification",
			"title": "粗盐提纯：溶解 · 过滤 · 蒸发结晶",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["化学", "粗盐提纯", "过滤", "蒸发结晶", "溶解性", "实验探究"],
			"summary": "粗盐中含有不溶性杂质：先加蒸馏水溶解并用玻璃棒搅拌，再经漏斗过滤把不溶杂质截留在滤纸上，滤液倒入蒸发皿加热蒸发水分、达到溶解度上限后析出氯化钠晶体，最终蒸干得到食盐晶体。",
			"steps": [
				"选中盛有粗盐的烧杯，把装蒸馏水的容器拖近并倾倒（或用玻璃棒搅拌），使粗盐充分溶解。",
				"把混合液倒入漏斗（下方放好承接烧杯）：不溶杂质截留在滤纸上，澄清滤液流入下方烧杯。",
				"把承接烧杯中的滤液倒入蒸发皿。",
				"点燃酒精灯并移到蒸发皿下方外焰加热：水分不断蒸发，溶液达到饱和后析出氯化钠晶体，最终蒸干得到食盐晶体。",
				"点击顶部「运行」，在记录页查看「蒸发皿蒸发水分」记录与温度曲线。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(-272, 112), "props": {"content": "mix:caco3+nacl"}},
				{"def": "beaker", "pos": Vector2(-144, 112), "props": {"content": "water"}},
				{"def": "funnel", "pos": Vector2(16, -24), "props": {"content": ""}},
				{"def": "beaker", "pos": Vector2(16, 168), "props": {"content": ""}},
				{"def": "evaporating_dish", "pos": Vector2(216, 88), "props": {"content": ""}},
				{"def": "alcohol_lamp", "pos": Vector2(216, 192), "props": {"lit": false}},
			],
		},
		{
			"id": "prepare_solution",
			"title": "配制一定溶质质量分数的氯化钠溶液",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "入门",
			"minutes": 20,
			"tags": ["化学", "溶液配制", "溶质质量分数", "量筒", "托盘天平", "实验探究"],
			"summary": "用托盘天平称取 5.0 g 氯化钠，用量筒量取 45.0 mL 蒸馏水倒入烧杯，加入氯化钠并用玻璃棒搅拌溶解，得到 50.0 g 溶质质量分数为 10.0% 的氯化钠溶液：w = m(溶质) ÷ m(溶液) × 100%。",
			"steps": [
				"选中托盘天平，把属性「称量质量」调到 5.0 g。",
				"选中量筒，在「药品」页签加入蒸馏水，把「液面读数」调到 45.0 mL。",
				"把量筒拖到烧杯上倾倒，再向烧杯中加入氯化钠，并用玻璃棒搅拌使其完全溶解。",
				"点击顶部「运行」，在记录页查看溶液温度等数据记录。",
				"计算溶质质量分数：w = 5.0 g ÷ (5.0 g + 45.0 g) × 100% = 10.0%，对照实验台数据验证。",
			],
			"layout": [
				{"def": "balance", "pos": Vector2(-232, 40), "props": {"load": 0.0}},
				{"def": "measuring_cylinder", "pos": Vector2(-120, 72), "props": {"content": "", "reading": 0.0}},
				{"def": "beaker", "pos": Vector2(24, 168), "props": {"content": ""}},
			],
		},
		{
			"id": "neutralization_ph",
			"title": "中和反应综合探究：酚酞 · pH 计 · pH 试纸",
			"chapter": "化学 · 常见的酸和碱",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["化学", "中和反应", "pH", "pH 试纸", "滴定曲线", "实验探究"],
			"summary": "向氢氧化钠溶液中滴入酚酞试液后，用滴定管逐滴加入稀盐酸，借助 pH 计观察 pH 突跃与酚酞褪色，找到恰好完全反应的点，并用 pH 试纸检验反应后溶液的酸碱性。",
			"steps": [
				"选中烧杯，切换到左侧「药品」页签，点击「无色酚酞试液」：溶液由无色变为红色。",
				"点击顶部「运行」，逐渐调大滴定管「滴加体积」：pH 降到 8.2 以下时，酚酞由红色褪为无色。",
				"继续滴加到 pH ≈ 7（V(HCl) ≈ 20.0 mL），找到酸碱恰好完全反应的点。",
				"把滴加体积调到 20.5 mL 以上，观察 pH 从碱性突跃到强酸性（≤ 4）。",
				"从左侧「道具」把 pH 试纸拖到烧杯上蘸取溶液，按测得的 pH 显色并读出数值。",
			],
			"layout": [
				{"def": "beaker", "pos": Vector2(0, 70), "props": {"content": "naoh"}},
				{"def": "burette", "pos": Vector2(-115, -75), "props": {"volume": 0.0}},
				{"def": "ph_meter", "pos": Vector2(135, 70), "props": {}},
				{"def": "ph_paper", "pos": Vector2(256, 128), "props": {}},
			],
		},
		{
			"id": "free_sandbox",
			"title": "化学自由沙盘：自主探究",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 30,
			"tags": ["化学", "自由沙盘", "开放探究", "气泡", "沉淀", "气体收集"],
			"summary": "实验台预置 10 瓶常见试剂（酸、碱、盐、金属、指示剂）与烧杯、试管、集气瓶、酒精灯、pH 试纸、药匙、镊子等器材：自由把试剂瓶拖到容器上倾倒、用药匙取固体 / 镊子夹金属 / 滴管吸取滴加 / 玻璃棒搅拌 / pH 试纸测酸碱度、把集气瓶放到产气容器旁收集气体，自主发现颜色变化、沉淀与气泡，并尝试写出反应方程式。",
			"steps": [
				"把至少两种试剂瓶拖到同一个容器（烧杯或试管）上松手倾倒并混合。",
				"观察到一种明显现象：产生气泡、生成沉淀或溶液变色。",
				"用道具直接操控物品：用药匙 / 镊子从试剂瓶取固体加入容器、用 pH 试纸蘸取溶液、用玻璃棒搅拌、用滴管吸液滴加或点燃酒精灯加热。",
				"成功制得并收集一种气体：把集气瓶放到产气容器附近，观察集气进度达到 20% 以上。",
				"点击顶部「运行」，在记录页查看温度、气体生成与收集进度等数据，并写出至少一个反应的化学方程式。",
			],
			"layout": [
				{"def": "bottle_hcl", "pos": Vector2(-248, -240), "props": {}},
				{"def": "bottle_h2so4", "pos": Vector2(-124, -240), "props": {}},
				{"def": "bottle_naoh", "pos": Vector2(0, -240), "props": {}},
				{"def": "bottle_caco3", "pos": Vector2(124, -240), "props": {}},
				{"def": "bottle_na2co3", "pos": Vector2(248, -240), "props": {}},
				{"def": "bottle_cuso4", "pos": Vector2(-248, -80), "props": {}},
				{"def": "bottle_agno3", "pos": Vector2(-124, -80), "props": {}},
				{"def": "bottle_nacl", "pos": Vector2(0, -80), "props": {}},
				{"def": "bottle_zn", "pos": Vector2(124, -80), "props": {}},
				{"def": "bottle_phenolphthalein", "pos": Vector2(248, -80), "props": {}},
				{"def": "beaker", "pos": Vector2(-128, 184), "props": {"content": ""}},
				{"def": "test_tube", "pos": Vector2(24, 184), "props": {"content": ""}},
				{"def": "gas_jar", "pos": Vector2(168, 184), "props": {"content": "", "gas_fill": 0.0}},
				{"def": "ph_paper", "pos": Vector2(296, 48), "props": {}},
				{"def": "alcohol_lamp", "pos": Vector2(296, 184), "props": {"lit": false}},
				{"def": "scoop", "pos": Vector2(-252, 40), "props": {"state": "", "used": false}},
				{"def": "tweezers", "pos": Vector2(-252, 172), "props": {"state": "", "used": false}},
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
		"metal_activity_order":
			# v0.29.0（C3 批次 1）：由通用金属活动性规则推导的产物状态判定，不写死任何成对反应。
			out.append(_chk(_ever_parts(contents, seen, "mg") and _ever_parts(contents, seen, "zn")
				and _ever_parts(contents, seen, "fe") and _ever_parts(contents, seen, "cu"),
				"在四支试管中分别加入镁条、锌粒、铁钉、铜片"))
			out.append(_chk(_saw(contents, seen, "hcl_mg"), "向镁条所在试管加入稀盐酸：剧烈反应，产生大量气泡"))
			out.append(_chk(_saw(contents, seen, "hcl_zn") and _saw(contents, seen, "fe_hcl"),
				"向锌粒、铁钉所在试管也加入稀盐酸：产生气泡但比镁缓和"))
			out.append(_chk(_saw(contents, seen, "mix:cu+hcl"), "向铜片所在试管加入稀盐酸：无明显现象（铜不与稀盐酸反应）"))
			out.append(_chk(readings.size() >= 4 and _has_reading(readings, "生成 H₂ 体积"),
				"点击顶部「运行」，在记录页查看各试管生成 H₂ 体积，比较反应快慢"))
		"precipitate_colors":
			out.append(_chk(_ever_parts(contents, seen, "agno3") and _ever_parts(contents, seen, "na2co3")
				and _ever_parts(contents, seen, "fecl3") and _ever_parts(contents, seen, "cuso4"),
				"在四只烧杯中分别准备硝酸银溶液、碳酸钠溶液、氯化铁溶液和硫酸铜溶液"))
			out.append(_chk(_saw(contents, seen, "agno3_nacl"), "向硝酸银溶液中加入氯化钠溶液：生成白色沉淀（AgCl）"))
			out.append(_chk(_saw(contents, seen, "agno3_na2co3"), "向硝酸银溶液中加入碳酸钠溶液：生成淡黄色沉淀（Ag₂CO₃）"))
			out.append(_chk(_saw(contents, seen, "fecl3_naoh") and _saw(contents, seen, "naoh_cuso4"),
				"向氯化铁、硫酸铜溶液中分别加入氢氧化钠溶液：生成红褐色沉淀（Fe(OH)₃）与蓝色沉淀（Cu(OH)₂）"))
			out.append(_chk(readings.size() >= 4, "点击顶部「运行」观察并记录四种沉淀颜色，归纳复分解反应的条件"))
		"na2co3_nahco3_compare":
			out.append(_chk(_ever_parts(contents, seen, "na2co3") and _ever_parts(contents, seen, "nahco3"),
				"在左、右两只烧杯中分别加入碳酸钠溶液和碳酸氢钠溶液"))
			out.append(_chk(_saw(contents, seen, "hcl_na2co3_1"), "向左侧烧杯（碳酸钠溶液）滴加少量稀盐酸：无明显现象（生成 NaHCO₃）"))
			out.append(_chk(_saw(contents, seen, "hcl_na2co3"), "继续向左侧烧杯加入稀盐酸至过量：产生大量气泡（CO₂）"))
			out.append(_chk(_saw(contents, seen, "hcl_nahco3"), "向右侧烧杯（碳酸氢钠溶液）加入稀盐酸：立即产生大量气泡（CO₂）"))
			out.append(_chk(readings.size() >= 4 and _has_reading(readings, "生成 CO₂ 体积"),
				"点击顶部「运行」，在记录页查看生成 CO₂ 体积，比较两者与酸反应的差异"))
		"indicator_family":
			var ph_info := _process_info(nodes, ctx)
			out.append(_chk(_ever_parts(contents, seen, "hcl") and _ever_parts(contents, seen, "naoh"),
				"三支试管各加入稀盐酸，另三支各加入氢氧化钠溶液"))
			out.append(_chk(_saw(contents, seen, "hcl_litmus") and _saw(contents, seen, "naoh_litmus"),
				"向第 1、4 支试管加入紫色石蕊试液：稀盐酸中变红，氢氧化钠溶液中变蓝"))
			out.append(_chk(_saw(contents, seen, "hcl_methylorange") and _saw(contents, seen, "methylorange_naoh"),
				"向第 2、5 支试管加入甲基橙试液：稀盐酸中变红，氢氧化钠溶液中变黄"))
			out.append(_chk(_saw(contents, seen, "naoh_phen") and _saw(contents, seen, "hcl_phen"),
				"向第 3、6 支试管加入无色酚酞试液：氢氧化钠溶液中变红，稀盐酸中仍为无色"))
			out.append(_chk(float(ph_info.get("ph", -1.0)) >= 0.0,
				"用 pH 试纸蘸取溶液读出 pH（< 7 酸性、= 7 中性、> 7 碱性）"))
		"pure_salt_purification":
			# v0.30.0（C3 批次 2）：粗盐提纯 —— 溶解搅拌 → 过滤 → 滤液入蒸发皿 → 蒸发结晶 → 记录
			var pinfo := _process_info(nodes, ctx)
			out.append(_chk(_saw_parts_all(contents, seen, ["caco3", "nacl", "water"]) and _tool_flag(nodes, "glass_rod", "stirred"),
				"把蒸馏水倒入盛有粗盐的烧杯，并用玻璃棒搅拌使粗盐充分溶解"))
			out.append(_chk(_filter_done(nodes) or bool(pinfo.get("filtered", false)),
				"把混合液倒入漏斗（下方放好承接烧杯）：不溶杂质截留在滤纸上，滤液流入下方烧杯"))
			out.append(_chk(_dish_contains(nodes, "nacl"), "把承接烧杯中的滤液倒入蒸发皿"))
			out.append(_chk(bool(pinfo.get("crystals", false)),
				"点燃酒精灯对准蒸发皿外焰加热：水分蒸发至干，析出氯化钠晶体"))
			out.append(_chk(readings.size() >= 4 and _has_reading_containing(readings, "蒸发水分"),
				"点击顶部「运行」，在记录页查看「蒸发皿蒸发水分」记录与温度曲线"))
		"prepare_solution":
			# v0.30.0（C3 批次 2）：溶液配制 —— 天平称量 / 量筒读数 / 溶解搅拌 / 运行记录 / 由质量与体积计算溶质质量分数
			var bal := _balance_load(nodes)
			out.append(_chk(absf(bal - 5.0) <= 0.051, "选中托盘天平，把「称量质量」调到 5.0 g"))
			var cyl_r := _cylinder_reading(nodes)
			out.append(_chk(absf(cyl_r - 45.0) <= 0.051 and _ever_parts(contents, seen, "water"),
				"选中量筒加入蒸馏水，把「液面读数」调到 45.0 mL"))
			out.append(_chk(_saw_parts_all(contents, seen, ["nacl", "water"]) and _tool_flag(nodes, "glass_rod", "stirred"),
				"把量筒中的水倒入烧杯、加入氯化钠，并用玻璃棒搅拌使其完全溶解"))
			out.append(_chk(readings.size() >= 4, "点击顶部「运行」，在记录页查看溶液温度等数据记录"))
			var w := 0.0
			if absf(bal + cyl_r) > 0.001:
				w = bal / (bal + cyl_r) * 100.0
			out.append(_chk(readings.size() >= 4 and absf(w - 10.0) <= 0.5,
				"计算溶质质量分数：w = m(溶质) ÷ m(溶液) × 100% = 5.0 g ÷ 50.0 g × 100% = 10.0%，对照实验台数据验证"))
		"neutralization_ph":
			# v0.30.0（C3 批次 2）：中和反应综合 —— 酚酞指示 + 滴定 pH 突跃 + pH 试纸检验
			var t2 := _titration_info(experiment, ctx)
			var ph2 := _process_info(nodes, ctx)
			out.append(_chk(_ever_parts(contents, seen, "phenolphthalein") and _ever_parts(contents, seen, "naoh"),
				"选中烧杯，在「药品」页签加入无色酚酞试液：溶液由无色变为红色"))
			out.append(_chk(bool(t2.get("saw_fade", false)),
				"点击「运行」并逐渐调大滴定管「滴加体积」：pH 降到 8.2 以下时酚酞褪为无色"))
			out.append(_chk(bool(t2.get("saw_neutral", false)), "继续滴加到 pH ≈ 7（V(HCl) ≈ 20.0 mL），找到恰好完全反应点"))
			out.append(_chk(bool(t2.get("saw_acidic", false)), "把滴加体积调到 20.5 mL 以上，观察 pH 突跃到强酸性（≤ 4）"))
			out.append(_chk(float(ph2.get("ph", -1.0)) >= 0.0,
				"把 pH 试纸拖到烧杯上蘸取溶液，按测得的 pH 显色并读出数值"))
		"free_sandbox":
			# v0.30.0（C3 批次 2）：自由沙盘 —— 开放任务：混合 / 现象 / 道具 / 集气 / 记录
			var fi := _process_info(nodes, ctx)
			var gas_ok := false
			var gmap: Dictionary = fi.get("gas", {})
			for g in gmap.keys():
				if float(gmap[g]) >= 20.0:
					gas_ok = true
			out.append(_chk(_saw_mixed(contents, seen), "把至少两种试剂瓶拖到同一个容器上倾倒混合"))
			out.append(_chk(_saw_effect(contents, seen), "观察到明显现象：产生气泡、生成沉淀或溶液变色"))
			out.append(_chk(_any_tool_action(nodes), "用道具直接操控物品（药匙 / 镊子取固体、pH 试纸蘸取、玻璃棒搅拌、滴管、点燃酒精灯）"))
			out.append(_chk(gas_ok, "把集气瓶放到产气容器附近收集一种气体，集气进度达到 20% 以上"))
			out.append(_chk(readings.size() >= 6, "点击「运行」，在记录页查看温度、气体生成与集气进度记录并写出方程式"))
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
		"metal_activity_order":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：比较镁、锌、铁、铜与稀盐酸反应的现象"},
				{"action": "wait", "seconds": 0.8},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "test_tube", "index": 0},
				{"action": "mix", "def": "test_tube", "index": 0, "reagent": "mg"},
				{"action": "wait", "seconds": 0.3},
				{"action": "select", "def": "test_tube", "index": 1},
				{"action": "mix", "def": "test_tube", "index": 1, "reagent": "zn"},
				{"action": "wait", "seconds": 0.3},
				{"action": "select", "def": "test_tube", "index": 2},
				{"action": "mix", "def": "test_tube", "index": 2, "reagent": "fe"},
				{"action": "wait", "seconds": 0.3},
				{"action": "select", "def": "test_tube", "index": 3},
				{"action": "mix", "def": "test_tube", "index": 3, "reagent": "cu"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "四支试管中分别放入镁条、锌粒、铁钉、铜片"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "test_tube", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "镁条与稀盐酸剧烈反应：表面产生大量气泡（H₂）"},
				{"action": "wait", "seconds": 0.7},
				{"action": "mix", "def": "test_tube", "index": 1, "reagent": "hcl"},
				{"action": "mix", "def": "test_tube", "index": 2, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "锌粒、铁钉表面也产生气泡，但比镁条缓和"},
				{"action": "wait", "seconds": 0.7},
				{"action": "mix", "def": "test_tube", "index": 3, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "铜片放入稀盐酸中无明显现象：铜的活动性排在氢之后"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 2.2},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可比较生成 H₂ 体积，活动性 Mg > Zn > Fe > (H) > Cu"},
			]
		"precipitate_colors":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：四种溶液两两混合，由溶解性表推导沉淀与颜色"},
				{"action": "wait", "seconds": 0.8},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker", "index": 0},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "agno3"},
				{"action": "wait", "seconds": 0.35},
				{"action": "select", "def": "beaker", "index": 1},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "na2co3"},
				{"action": "wait", "seconds": 0.35},
				{"action": "select", "def": "beaker", "index": 2},
				{"action": "mix", "def": "beaker", "index": 2, "reagent": "fecl3"},
				{"action": "wait", "seconds": 0.35},
				{"action": "select", "def": "beaker", "index": 3},
				{"action": "mix", "def": "beaker", "index": 3, "reagent": "cuso4"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "四只烧杯分别盛有硝酸银、碳酸钠、氯化铁、硫酸铜溶液"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "nacl"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "硝酸银 + 氯化钠：生成白色沉淀 AgCl"},
				{"action": "wait", "seconds": 0.7},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "agno3"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "硝酸银 + 碳酸钠：生成淡黄色沉淀 Ag₂CO₃"},
				{"action": "wait", "seconds": 0.7},
				{"action": "mix", "def": "beaker", "index": 2, "reagent": "naoh"},
				{"action": "mix", "def": "beaker", "index": 3, "reagent": "naoh"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "氯化铁遇碱生成红褐色 Fe(OH)₃，硫酸铜遇碱生成蓝色 Cu(OH)₂"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.1},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：复分解反应发生条件——生成沉淀、气体或水"},
			]
		"na2co3_nahco3_compare":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：碳酸钠与碳酸氢钠分别与稀盐酸反应"},
				{"action": "wait", "seconds": 0.8},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker", "index": 0},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "na2co3"},
				{"action": "wait", "seconds": 0.4},
				{"action": "select", "def": "beaker", "index": 1},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "nahco3"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "左杯碳酸钠溶液，右杯碳酸氢钠溶液"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "碳酸钠中先加少量盐酸：无明显现象，生成 NaHCO₃"},
				{"action": "wait", "seconds": 0.8},
				{"action": "mix", "def": "beaker", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "继续加盐酸至过量：产生大量气泡（CO₂）"},
				{"action": "wait", "seconds": 0.8},
				{"action": "mix", "def": "beaker", "index": 1, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "碳酸氢钠中加盐酸：立即产生大量气泡（CO₂）"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 2.1},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.1},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看生成 CO₂ 体积并导出报告"},
			]
		"indicator_family":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：石蕊、甲基橙、酚酞与 pH 试纸遇酸、遇碱的颜色"},
				{"action": "wait", "seconds": 0.8},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "test_tube", "index": 0},
				{"action": "mix", "def": "test_tube", "index": 0, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.25},
				{"action": "select", "def": "test_tube", "index": 1},
				{"action": "mix", "def": "test_tube", "index": 1, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.25},
				{"action": "select", "def": "test_tube", "index": 2},
				{"action": "mix", "def": "test_tube", "index": 2, "reagent": "hcl"},
				{"action": "wait", "seconds": 0.25},
				{"action": "select", "def": "test_tube", "index": 3},
				{"action": "mix", "def": "test_tube", "index": 3, "reagent": "naoh"},
				{"action": "wait", "seconds": 0.25},
				{"action": "select", "def": "test_tube", "index": 4},
				{"action": "mix", "def": "test_tube", "index": 4, "reagent": "naoh"},
				{"action": "wait", "seconds": 0.25},
				{"action": "select", "def": "test_tube", "index": 5},
				{"action": "mix", "def": "test_tube", "index": 5, "reagent": "naoh"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "前三支试管盛稀盐酸，后三支盛氢氧化钠溶液"},
				{"action": "wait", "seconds": 0.6},
				{"action": "mix", "def": "test_tube", "index": 0, "reagent": "litmus"},
				{"action": "mix", "def": "test_tube", "index": 3, "reagent": "litmus"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "紫色石蕊：稀盐酸中变红，氢氧化钠溶液中变蓝"},
				{"action": "wait", "seconds": 0.7},
				{"action": "mix", "def": "test_tube", "index": 1, "reagent": "methylorange"},
				{"action": "mix", "def": "test_tube", "index": 4, "reagent": "methylorange"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "甲基橙：稀盐酸中变红（pH < 3.1），氢氧化钠溶液中呈黄色"},
				{"action": "wait", "seconds": 0.7},
				{"action": "mix", "def": "test_tube", "index": 2, "reagent": "phenolphthalein"},
				{"action": "mix", "def": "test_tube", "index": 5, "reagent": "phenolphthalein"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "无色酚酞：氢氧化钠溶液中变红，稀盐酸中仍为无色"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "从道具栏取出 pH 试纸，蘸取稀盐酸读出 pH"},
				{"action": "wait", "seconds": 0.6},
				{"action": "use_tool", "tool": "ph_paper", "target": "test_tube", "target_index": 0,
					"auto_add": true, "add_pos": Vector2(0, 180)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "pH 试纸蘸取稀盐酸显红色：pH ≈ 1（酸性）"},
				{"action": "wait", "seconds": 0.8},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 0.9},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：不同指示剂变色范围不同，可用 pH 试纸读出 pH"},
			]
		"pure_salt_purification":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：粗盐提纯——溶解、过滤、蒸发结晶"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "beaker", "index": 0},
				{"action": "pour", "from": "beaker", "from_index": 1, "to": "beaker", "to_index": 0},
				{"action": "wait", "seconds": 0.4},
				{"action": "toast", "text": "把蒸馏水倒入盛有粗盐的烧杯"},
				{"action": "wait", "seconds": 0.5},
				{"action": "use_tool", "tool": "glass_rod", "target": "beaker", "target_index": 0,
					"auto_add": true, "add_pos": Vector2(-240, -80)},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "用玻璃棒搅拌：可溶的氯化钠溶解，难溶杂质仍为固体"},
				{"action": "wait", "seconds": 0.6},
				{"action": "move", "def": "beaker", "index": 0, "pos": Vector2(160, -56)},
				{"action": "pour", "from": "beaker", "from_index": 0, "to": "funnel", "to_index": 0},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "把混合液倒入漏斗：不溶杂质截留在滤纸上，澄清滤液流入下方烧杯"},
				{"action": "wait", "seconds": 0.7},
				{"action": "move", "def": "beaker", "index": 2, "pos": Vector2(72, 112)},
				{"action": "pour", "from": "beaker", "from_index": 2, "to": "evaporating_dish", "to_index": 0},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "把滤液倒入蒸发皿"},
				{"action": "wait", "seconds": 0.5},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 0.6},
				{"action": "toast", "text": "点燃酒精灯，用外焰加热蒸发皿：水分不断蒸发，溶液逐渐浓缩"},
				{"action": "wait", "seconds": 4.3},
				{"action": "toast", "text": "达到溶解度上限后析出氯化钠晶体，蒸干得到白色食盐晶体"},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.1},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看蒸发皿蒸发水分、温度记录并导出报告"},
			]
		"prepare_solution":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：配制 50.0 g 溶质质量分数为 10.0% 的氯化钠溶液"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "balance"},
				{"action": "set_prop", "def": "balance", "key": "load", "value": 5.0},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "用托盘天平称取 5.0 g 氯化钠"},
				{"action": "wait", "seconds": 0.6},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "measuring_cylinder"},
				{"action": "mix", "def": "measuring_cylinder", "reagent": "water"},
				{"action": "wait", "seconds": 0.35},
				{"action": "set_prop", "def": "measuring_cylinder", "key": "reading", "value": 45.0},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "用量筒量取 45.0 mL 蒸馏水（质量约 45.0 g）"},
				{"action": "wait", "seconds": 0.7},
				{"action": "select", "def": "beaker"},
				{"action": "move", "def": "measuring_cylinder", "pos": Vector2(-64, 104)},
				{"action": "pour", "from": "measuring_cylinder", "to": "beaker"},
				{"action": "wait", "seconds": 0.45},
				{"action": "toast", "text": "把量筒中的水沿内壁倒入烧杯"},
				{"action": "wait", "seconds": 0.5},
				{"action": "mix", "def": "beaker", "reagent": "nacl"},
				{"action": "wait", "seconds": 0.45},
				{"action": "toast", "text": "向烧杯中加入称好的 5.0 g 氯化钠"},
				{"action": "wait", "seconds": 0.5},
				{"action": "use_tool", "tool": "glass_rod", "target": "beaker",
					"auto_add": true, "add_pos": Vector2(208, 32)},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "用玻璃棒搅拌，加速溶解，得到澄清的氯化钠溶液"},
				{"action": "wait", "seconds": 0.6},
				{"action": "run"},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "w = m(溶质) ÷ m(溶液) × 100% = 5.0 g ÷ (5.0 g + 45.0 g) × 100% = 10.0%"},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看溶液温度等数据并导出报告"},
			]
		"neutralization_ph":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：中和反应综合探究——酚酞指示、pH 计读数与 pH 试纸检验"},
				{"action": "wait", "seconds": 0.8},
				{"action": "left_mode", "mode": "reagents"},
				{"action": "select", "def": "beaker"},
				{"action": "mix", "def": "beaker", "reagent": "phenolphthalein"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "无色酚酞遇氢氧化钠溶液变红：pH 计读数 13.00，溶液显碱性"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.45},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 10.0},
				{"action": "wait", "seconds": 0.45},
				{"action": "toast", "text": "滴加 10.0 mL 稀盐酸：pH 缓慢下降，仍为碱性，酚酞红色未褪"},
				{"action": "wait", "seconds": 0.7},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 19.5},
				{"action": "wait", "seconds": 0.45},
				{"action": "toast", "text": "滴加到 19.5 mL：pH ≈ 11.1，酚酞仍为红色"},
				{"action": "wait", "seconds": 0.7},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 20.0},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "20.0 mL：pH = 7.00，酚酞恰好褪为无色，酸碱完全中和"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 20.5},
				{"action": "wait", "seconds": 0.45},
				{"action": "toast", "text": "20.5 mL：pH 突跃到约 2.9，盐酸过量，溶液显酸性"},
				{"action": "wait", "seconds": 0.7},
				{"action": "set_prop", "def": "burette", "key": "volume", "value": 21.0},
				{"action": "wait", "seconds": 0.45},
				{"action": "use_tool", "tool": "ph_paper", "target": "beaker"},
				{"action": "wait", "seconds": 0.7},
				{"action": "toast", "text": "pH 试纸蘸取反应后溶液显红橙色：pH ≈ 2.9（酸性）"},
				{"action": "wait", "seconds": 0.8},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可查看 pH–滴加体积曲线的突跃并导出报告"},
			]
		"free_sandbox":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：化学自由沙盘——自由倾倒、道具操控、反应现象与气体收集"},
				{"action": "wait", "seconds": 0.8},
				{"action": "move", "def": "bottle_caco3", "pos": Vector2(-52, 64)},
				{"action": "pour", "from": "bottle_caco3", "to": "test_tube"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "把碳酸钙试剂瓶拖到试管上倾倒：瓶内药品不减少，试管中盛有碳酸钙固体"},
				{"action": "wait", "seconds": 0.6},
				{"action": "move", "def": "bottle_hcl", "pos": Vector2(92, 64)},
				{"action": "pour", "from": "bottle_hcl", "to": "test_tube"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "把稀盐酸试剂瓶拖到试管上倾倒：产生大量气泡（CO₂）"},
				{"action": "wait", "seconds": 0.5},
				{"action": "run"},
				{"action": "wait", "seconds": 2.0},
				{"action": "toast", "text": "集气瓶靠近产气试管自动收集 CO₂：密度比空气大，用向上排空气法"},
				{"action": "wait", "seconds": 0.7},
				{"action": "move", "def": "bottle_cuso4", "pos": Vector2(-212, 72)},
				{"action": "pour", "from": "bottle_cuso4", "to": "beaker"},
				{"action": "wait", "seconds": 0.45},
				{"action": "move", "def": "bottle_naoh", "pos": Vector2(-252, 148)},
				{"action": "pour", "from": "bottle_naoh", "to": "beaker"},
				{"action": "wait", "seconds": 0.5},
				{"action": "toast", "text": "氢氧化钠溶液倒入硫酸铜溶液：生成蓝色沉淀 Cu(OH)₂"},
				{"action": "wait", "seconds": 0.8},
				{"action": "use_tool", "tool": "ph_paper", "target": "beaker"},
				{"action": "wait", "seconds": 0.7},
				{"action": "toast", "text": "pH 试纸蘸取上层清液：pH ≈ 7（中性）"},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：自由沙盘中还可继续用玻璃棒、滴管、酒精灯与更多试剂自主探究"},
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


## v0.29.0（C3）：本次会话出现过的状态（当前容器状态或历史状态集合）。
func _saw(contents: Array, seen: Dictionary, state_id: String) -> bool:
	return seen.has(state_id) or contents.has(state_id)


## v0.29.0（C3）：当前容器状态或历史状态中，是否曾有某药品参与（按 parts 判定，不关心最终产物）。
func _ever_parts(contents: Array, seen: Dictionary, reagent: String) -> bool:
	if _parts_has(contents, reagent):
		return true
	for k in seen.keys():
		if (ReactionEngine.state_info(str(k)).get("parts", []) as Array).has(reagent):
			return true
	return false


## v0.30.0（C3 批次 2）：当前 / 历史状态中是否存在同时含有全部指定组成（parts）的状态（如 caco3+nacl+water）。
func _saw_parts_all(contents: Array, seen: Dictionary, reagents: Array) -> bool:
	var all: Array = contents.duplicate()
	for k in seen.keys():
		all.append(str(k))
	for c in all:
		var sp: Array = ReactionEngine.state_parts(str(c))
		if sp.is_empty():
			continue
		var ok := true
		for r in reagents:
			if not sp.has(str(r)):
				ok = false
				break
		if ok:
			return true
	return false


## 记录中是否存在项目名包含指定关键字的读数（如「蒸发皿蒸发水分」）。
func _has_reading_containing(readings: Array, keyword: String) -> bool:
	for r in readings:
		if str(r.get("item", "")).contains(keyword):
			return true
	return false


## 过滤完成：任一漏斗内只剩不溶固体（无液体可穿透）。
func _filter_done(nodes: Array) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var nd := n as ApparatusNode
		if not bool(nd.def.get("filter", false)):
			continue
		var st := str(nd.get_prop("content", ""))
		if st.strip_edges() == "":
			continue
		var sp := ReactionEngine.filter_split(st)
		if bool(sp.get("has_solid", false)) and not bool(sp.get("has_liquid", true)):
			return true
	return false


## 是否有某类道具记录过指定布尔标记（如玻璃棒 stirred）。
func _tool_flag(nodes: Array, tool_kind: String, key: String) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var nd := n as ApparatusNode
		if str(nd.def.get("tool_kind", "")) == tool_kind and bool(nd.get_prop(key, false)):
			return true
	return false


## 蒸发皿中是否盛有含指定物质（如滤液中的 nacl，含干态晶体）。
func _dish_contains(nodes: Array, reagent: String) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var nd := n as ApparatusNode
		if not nd.props.has("evaporated"):
			continue
		if ReactionEngine.state_parts(str(nd.get_prop("content", ""))).has(reagent):
			return true
	return false


func _balance_load(nodes: Array) -> float:
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).props.has("load"):
			return float((n as ApparatusNode).get_prop("load", 0.0))
	return 0.0


func _cylinder_reading(nodes: Array) -> float:
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).props.has("reading"):
			return float((n as ApparatusNode).get_prop("reading", 0.0))
	return 0.0


## v0.30.0（C3 批次 2）：自由沙盘 —— 当前 / 历史状态里是否出现过多种物质共存的混合态（parts ≥ 2）。
func _saw_mixed(contents: Array, seen: Dictionary) -> bool:
	var all: Array = contents.duplicate()
	for k in seen.keys():
		all.append(str(k))
	for c in all:
		var st := str(c)
		if st == "" or st.begins_with(ReactionEngine.GAS_PREFIX):
			continue
		if ReactionEngine.state_parts(st).size() >= 2:
			return true
	return false


## 是否观察到明显现象：气泡 / 沉淀 / 析出铜，或指示剂在酸碱溶液中显色变化。
func _saw_effect(contents: Array, seen: Dictionary) -> bool:
	var all: Array = contents.duplicate()
	for k in seen.keys():
		all.append(str(k))
	for c in all:
		var st := str(c)
		if st == "" or st.begins_with(ReactionEngine.GAS_PREFIX):
			continue
		var info := ReactionEngine.state_info(st)
		var eff := str(info.get("effect", ""))
		if eff == "bubbles" or eff == "precipitate" or eff == "copper":
			return true
		if bool(info.get("reacted", false)) and not ReactionEngine.inds_of(info.get("parts", [])).is_empty():
			return true
	return false


## 是否已用道具直接操控过物品（pH 试纸蘸取、玻璃棒搅拌、滴管吸液、点燃酒精灯）。
func _any_tool_action(nodes: Array) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var nd := n as ApparatusNode
		var tk := str(nd.def.get("tool_kind", ""))
		if tk == "ph_paper" and bool(nd.get_prop("dipped", false)):
			return true
		if tk == "glass_rod" and bool(nd.get_prop("stirred", false)):
			return true
		if tk == "dropper" and str(nd.get_prop("state", "")).strip_edges() != "":
			return true
		if (tk == "scoop" or tk == "tweezers") and bool(nd.get_prop("used", false)):
			return true
		if nd.def_id == "alcohol_lamp" and bool(nd.get_prop("lit", false)):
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
