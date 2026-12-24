class_name ChemistryModule
extends LabModule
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
	categories = ["常用仪器", "测量与加热"]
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
	]


func describe_content(state_id: String) -> Dictionary:
	return ReactionEngine.state_info(state_id)


func mix_content(current_state: String, reagent_id: String) -> Dictionary:
	return ReactionEngine.mix(current_state, reagent_id)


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
	]
