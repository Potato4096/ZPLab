class_name ChemistryModule
extends LabModule
## 化学实验室板块：即将上线，先提供规划器材与预告实验（接口与物理模块一致）。


func _init() -> void:
	id = "chemistry"
	name = "化学实验室"
	short_name = "化学"
	tagline = "烧杯、试管、酒精灯……观察反应中的颜色与气泡"
	description = "面向中学化学的虚拟实验室：常用仪器、药品库、反应规则与现象动画。板块正在建设中。"
	icon = "res://assets/icons/flask.svg"
	accent = Color("#10B981")
	status = "coming_soon"
	categories = ["常用仪器", "测量与加热"]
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
			"desc": "用于配制溶液、溶解和加热较多量液体的玻璃容器。",
			"props": [
				{"key": "volume", "label": "容积", "type": "float", "value": 250.0, "min": 50.0, "max": 500.0, "step": 50.0, "unit": "mL"},
			],
		},
		{
			"id": "test_tube",
			"name": "试管",
			"category": "常用仪器",
			"icon": "res://assets/apparatus/test_tube.svg",
			"size": Vector2(70, 150),
			"desc": "用于少量试剂的反应容器，便于观察颜色变化与气泡。",
			"props": [
				{"key": "liquid", "label": "液体体积", "type": "float", "value": 5.0, "min": 0.0, "max": 20.0, "step": 0.5, "unit": "mL"},
			],
		},
		{
			"id": "alcohol_lamp",
			"name": "酒精灯",
			"category": "测量与加热",
			"icon": "res://assets/apparatus/alcohol_lamp.svg",
			"size": Vector2(110, 130),
			"desc": "实验室常用的加热仪器，使用时注意用外焰加热。",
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
			"desc": "测量溶液温度的变化，记录反应过程中的温度。",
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


func _build_experiments() -> void:
	experiments = [
		{
			"id": "ca_co3_hcl",
			"title": "碳酸钙与稀盐酸的反应",
			"chapter": "化学 · 酸碱盐",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["化学", "二氧化碳", "预告"],
			"summary": "在试管中加入碳酸钙与稀盐酸，观察气泡产生并检验生成的气体。",
			"steps": [
				"取少量碳酸钙放入试管。",
				"加入适量稀盐酸，观察现象。",
				"将生成气体通入澄清石灰水。",
			],
			"layout": [],
		},
		{
			"id": "acid_base_indicator",
			"title": "酸碱指示剂与溶液变色",
			"chapter": "化学 · 常见的酸和碱",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["化学", "指示剂", "预告"],
			"summary": "用紫色石蕊或无色酚酞检验溶液的酸碱性，观察颜色变化。",
			"steps": [
				"向试管中倒入待测溶液。",
				"滴加紫色石蕊溶液，观察颜色。",
				"换成酚酞溶液再做一次对比。",
			],
			"layout": [],
		},
	]
