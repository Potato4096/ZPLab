class_name ThermalModule
extends LabModule
const ThermalSolver = preload("res://modules/thermal/thermal_solver.gd")
## 热学实验室板块（v0.7.0 / v0.13.0）：水与煤油的吸热升温 / 沸腾、海波与冰的熔化、水浴加热与热传递；
## 器材：烧杯（水）、烧杯（煤油）、试管（海波）、试管（冰）、温度计、酒精灯、电加热器、铁架台；求解器 ThermalSolver。

const CONTAINER_IDS := ["water_beaker", "oil_beaker", "hypo_tube", "ice_tube"]


func _init() -> void:
	id = "thermal"
	name = "热学实验室"
	short_name = "热学"
	tagline = "温度计、烧杯、酒精灯……追踪温度随时间的变化"
	description = "面向中学物理的热学虚拟实验室：用电加热器或酒精灯给水、煤油、海波和冰加热，实时观察温度计示数、沸腾气泡、水浴热传递与熔化现象，自动记录温度–时间图像并比较比热容。"
	icon = "res://assets/icons/heat.svg"
	accent = Color("#EA580C")
	status = "available"
	categories = ["热学器材", "加热器材", "测量仪器"]
	_build_apparatus()
	_build_experiments()


func _build_apparatus() -> void:
	apparatus = [
		{
			"id": "water_beaker",
			"name": "烧杯（水）",
			"category": "热学器材",
			"icon": "res://assets/apparatus/beaker.svg",
			"size": Vector2(120, 140),
			"vessel": "beaker",
			"desc": "盛有水的玻璃烧杯。水的比热容 c = 4.2×10³ J/(kg·℃)，标准大气压下沸点 100 ℃；改变水的质量可比较升温快慢。",
			"props": [
				{"key": "mass", "label": "水的质量", "type": "float", "value": 50.0, "min": 20.0, "max": 300.0, "step": 10.0, "unit": "g"},
			],
		},
		{
			"id": "oil_beaker",
			"name": "烧杯（煤油）",
			"category": "热学器材",
			"icon": "res://assets/apparatus/beaker.svg",
			"size": Vector2(120, 140),
			"vessel": "beaker",
			"desc": "盛有煤油的玻璃烧杯。煤油的比热容 c = 2.1×10³ J/(kg·℃)，约为水的一半，沸点约 150 ℃。",
			"props": [
				{"key": "mass", "label": "煤油的质量", "type": "float", "value": 100.0, "min": 20.0, "max": 300.0, "step": 10.0, "unit": "g"},
			],
		},
		{
			"id": "hypo_tube",
			"name": "试管（海波）",
			"category": "热学器材",
			"icon": "res://assets/apparatus/test_tube.svg",
			"size": Vector2(90, 150),
			"vessel": "test_tube",
			"desc": "盛有海波（硫代硫酸钠）的试管。海波熔点约 48 ℃：熔化过程中继续吸热，但温度保持 48 ℃ 不变；全部熔化后温度才继续升高。",
			"props": [
				{"key": "mass", "label": "海波的质量", "type": "float", "value": 100.0, "min": 50.0, "max": 200.0, "step": 10.0, "unit": "g"},
			],
		},
		{
			"id": "ice_tube",
			"name": "试管（冰）",
			"category": "热学器材",
			"icon": "res://assets/apparatus/test_tube.svg",
			"size": Vector2(90, 150),
			"vessel": "test_tube",
			"desc": "盛有碎冰的试管，初温 −10 ℃。冰的熔点 0 ℃：熔化过程中继续吸热但温度保持 0 ℃ 不变，全部熔化成水后温度才继续升高。放在盛水的烧杯附近（约 150 像素内）即组成水浴法装置，热量由较热的水传给冰。",
			"props": [
				{"key": "mass", "label": "冰的质量", "type": "float", "value": 100.0, "min": 50.0, "max": 200.0, "step": 10.0, "unit": "g"},
			],
		},
		{
			"id": "thermometer",
			"name": "温度计",
			"category": "测量仪器",
			"icon": "res://assets/apparatus/thermometer.svg",
			"size": Vector2(60, 170),
			"desc": "测量容器内液体或固体的温度。放在容器附近（约 280 像素内）即可显示最近的容器的示数；液温超过所选量程时会给出超量程警示。",
			"props": [
				{"key": "range", "label": "量程", "type": "float", "value": 100.0, "min": 50.0, "max": 200.0, "step": 10.0, "unit": "℃"},
			],
		},
		{
			"id": "alcohol_lamp",
			"name": "酒精灯",
			"category": "加热器材",
			"icon": "res://assets/apparatus/alcohol_lamp.svg",
			"size": Vector2(110, 130),
			"desc": "实验室常用的加热仪器，用外焰加热。点燃后靠近容器（约 240 像素内）即可持续加热，等效加热功率约 1800 W（教学示意）；把烧杯 / 试管拖到火焰上方（容器底部竖直对准外焰）会吸附就位并显示「外焰加热中」，功率提升至 1.2 倍。有多个容器时只直接加热距酒精灯最近的一个（例如水浴时的外层烧杯）。",
			"props": [
				{"key": "lit", "label": "点燃", "type": "bool", "value": false},
			],
		},
		{
			"id": "heater",
			"name": "电加热器",
			"category": "加热器材",
			"icon": "res://assets/apparatus/heater.svg",
			"size": Vector2(90, 150),
			"desc": "浸入式电加热器，加热功率 50–900 W 可调。靠近容器（约 190 像素内）即可加热（只直接加热最近的容器）：功率越大、质量越小、比热容越小，升温越快。",
			"props": [
				{"key": "power", "label": "加热功率", "type": "float", "value": 500.0, "min": 50.0, "max": 900.0, "step": 50.0, "unit": "W"},
			],
		},
		{
			"id": "iron_stand",
			"name": "铁架台",
			"category": "热学器材",
			"icon": "res://assets/apparatus/iron_stand.svg",
			"size": Vector2(110, 170),
			"desc": "带铁夹和铁圈，用于固定烧杯、试管等加热仪器，使实验装置稳定。",
			"props": [],
		},
	]


func supports_preview() -> bool:
	return true


func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	for n in params_nodes:
		if n is ApparatusNode and str(n.def_id) in CONTAINER_IDS:
			return ThermalSolver.new()
	return null


func _build_experiments() -> void:
	experiments = [
		{
			"id": "intro_thermal",
			"title": "认识热学实验器材",
			"chapter": "热学 · 入门",
			"difficulty": "入门",
			"minutes": 12,
			"tags": ["热学", "入门", "器材认知", "温度计"],
			"summary": "认识铁架台、烧杯（水）、温度计与酒精灯。点燃酒精灯给 50 g 水加热，观察温度计示数上升；熄灭酒精灯后水温逐渐回落。",
			"steps": [
				"认识实验台上的热学器材：铁架台、烧杯（盛 50 g 水）、温度计和酒精灯。",
				"选中酒精灯，在属性面板把「点燃」打开并靠近烧杯，观察火焰出现、烧杯开始被加热。",
				"点击顶栏「运行」，观察温度计示数上升、烧杯内水的状态变化。",
				"把酒精灯熄灭并继续运行片刻：观察水温逐渐回落，理解热传递使水温回到室温。",
			],
			"layout": [
				{"def": "iron_stand", "pos": Vector2(-290, -10), "props": {}},
				{"def": "water_beaker", "pos": Vector2(-20, 20), "props": {"mass": 50.0}},
				{"def": "thermometer", "pos": Vector2(110, -10), "props": {"range": 100.0}},
				{"def": "alcohol_lamp", "pos": Vector2(-160, 50), "props": {"lit": false}},
			],
		},
		{
			"id": "boil_water",
			"title": "探究水沸腾时温度变化的特点",
			"chapter": "热学 · 物态变化",
			"difficulty": "入门",
			"minutes": 20,
			"tags": ["热学", "沸腾", "沸点", "实验探究"],
			"summary": "用酒精灯给 50 g 水加热，观察水温升高、沸腾前与沸腾时的气泡；沸腾后继续加热，温度保持 100 ℃ 不变（沸点）。",
			"steps": [
				"按图组装器材：铁架台、烧杯（水 50 g）、温度计与酒精灯，温度计玻璃泡不要碰到杯底和杯壁。",
				"点燃酒精灯并靠近烧杯，点击「运行」：观察水温不断升高。",
				"水沸腾后继续加热，观察温度计示数保持 100 ℃ 不变——沸腾时继续吸热但温度不变。",
				"在记录页查看水温–时间图像并导出报告；思考：沸腾后继续加热，为什么温度不再升高？",
			],
			"layout": [
				{"def": "iron_stand", "pos": Vector2(-290, -10), "props": {}},
				{"def": "water_beaker", "pos": Vector2(-20, 20), "props": {"mass": 50.0}},
				{"def": "thermometer", "pos": Vector2(110, -10), "props": {"range": 100.0}},
				{"def": "alcohol_lamp", "pos": Vector2(-160, 50), "props": {"lit": false}},
			],
		},
		{
			"id": "compare_heat",
			"title": "比较不同物质的吸热能力",
			"chapter": "热学 · 内能与比热容",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["热学", "比热容", "控制变量", "实验探究"],
			"summary": "质量相同的水和煤油（各 100 g）用相同电加热器同时加热，记录两杯液体的温度–时间图像，比较升温快慢，认识比热容。",
			"steps": [
				"在两只烧杯中分别装入质量相等的水和煤油（各 100 g），各插入一支温度计，并用电加热器分别加热。",
				"点击「运行」，观察两杯液体的初温都是 25 ℃；同时加热，比较温度计示数上升的快慢。",
				"加热相同时间（约 5 s），比较温度变化：煤油升温比水快（水的比热容大）。",
				"在记录页查看两条温度–时间曲线，解释斜率不同的原因并导出实验报告。",
			],
			"layout": [
				{"def": "water_beaker", "pos": Vector2(-165, 20), "props": {"mass": 100.0}},
				{"def": "heater", "pos": Vector2(-275, 20), "props": {"power": 500.0}},
				{"def": "thermometer", "pos": Vector2(-60, -10), "props": {"range": 100.0}},
				{"def": "oil_beaker", "pos": Vector2(165, 20), "props": {"mass": 100.0}},
				{"def": "heater", "pos": Vector2(275, 20), "props": {"power": 500.0}},
				{"def": "thermometer", "pos": Vector2(60, -10), "props": {"range": 100.0}},
			],
		},
		{
			"id": "melt_hypo",
			"title": "探究海波熔化时温度的变化规律",
			"chapter": "热学 · 物态变化",
			"difficulty": "进阶",
			"minutes": 22,
			"tags": ["热学", "熔化", "熔点", "实验探究"],
			"summary": "用酒精灯给 100 g 海波（硫代硫酸钠）加热，观察固态 → 液态的熔化过程：温度升到 48 ℃ 后保持不变，全部熔化后温度继续升高。",
			"steps": [
				"把装有海波（硫代硫酸钠）的试管放在酒精灯附近，并插入温度计。",
				"点燃酒精灯并点击「运行」：观察海波吸热升温，温度升到 48 ℃ 时开始熔化。",
				"继续加热：熔化过程中温度保持 48 ℃ 不变（熔点）；全部熔化成液态后温度又继续升高。",
				"在记录页查看海波温度–时间图像：48 ℃ 附近的水平段对应熔化过程，导出报告说明熔化特点。",
			],
			"layout": [
				{"def": "hypo_tube", "pos": Vector2(0, 0), "props": {"mass": 100.0}},
				{"def": "thermometer", "pos": Vector2(130, -10), "props": {"range": 100.0}},
				{"def": "alcohol_lamp", "pos": Vector2(-170, 40), "props": {"lit": false}},
			],
		},
		{
			"id": "melt_ice",
			"title": "探究冰熔化时温度的变化规律",
			"chapter": "热学 · 物态变化",
			"difficulty": "进阶",
			"minutes": 22,
			"tags": ["热学", "熔化", "熔点", "水浴法", "实验探究"],
			"summary": "用水浴法给 100 g 冰（初温 −10 ℃）加热：烧杯中的温水把热量传给试管里的冰，冰升到 0 ℃ 后开始熔化，熔化过程中继续吸热但温度保持 0 ℃ 不变；全部熔化成水后温度才继续升高。",
			"steps": [
				"按水浴法组装器材：把试管（冰 100 g）放入盛水的烧杯（水 200 g）中，用两支温度计分别测水温和冰温。",
				"点击「运行」：冰从水浴吸热，温度从 −10 ℃ 升到 0 ℃，同时烧杯中的水温下降（热传递）。",
				"观察熔化过程：冰在 0 ℃ 开始熔化，继续吸热但温度保持 0 ℃ 不变——这就是冰的熔点。",
				"冰全部熔化成水后温度继续升高；在记录页查看水与冰两条温度–时间曲线并导出实验报告。",
			],
			"layout": [
				{"def": "water_beaker", "pos": Vector2(-20, 20), "props": {"mass": 200.0}},
				{"def": "ice_tube", "pos": Vector2(8, 0), "props": {"mass": 100.0}},
				{"def": "thermometer", "pos": Vector2(-92, 55), "props": {"range": 100.0}},
				{"def": "thermometer", "pos": Vector2(50, -70), "props": {"range": 50.0}},
			],
		},
		{
			"id": "bath_water",
			"title": "用水浴法加热冰并认识热传递",
			"chapter": "热学 · 物态变化",
			"difficulty": "进阶",
			"minutes": 22,
			"tags": ["热学", "水浴法", "热传递", "熔化", "实验探究"],
			"summary": "用酒精灯加热盛水的烧杯，试管里的冰并不直接接触火焰：热量先由火焰传给水，再由水传给冰（热传递）。观察冰在 0 ℃ 保持一段时间后熔化成水，体会水浴法使物质受热均匀、升温平缓的好处。",
			"steps": [
				"组装水浴加热装置：铁架台、烧杯（水 200 g）、试管（冰 100 g）、两支温度计和酒精灯。",
				"点燃酒精灯并靠近烧杯：酒精灯先加热烧杯里的水，热量再由水传给试管中的冰——热传递由高温物体传向低温物体。",
				"点击「运行」：观察冰升到 0 ℃ 后开始熔化，熔化过程中继续吸热但温度保持 0 ℃ 不变。",
				"冰全部熔化成水后温度继续升高；对比两支温度计并导出实验报告，说明水浴加热的好处。",
			],
			"layout": [
				{"def": "iron_stand", "pos": Vector2(-320, -10), "props": {}},
				{"def": "water_beaker", "pos": Vector2(-20, 20), "props": {"mass": 200.0}},
				{"def": "ice_tube", "pos": Vector2(8, 0), "props": {"mass": 100.0}},
				{"def": "thermometer", "pos": Vector2(-92, 55), "props": {"range": 100.0}},
				{"def": "thermometer", "pos": Vector2(50, -70), "props": {"range": 50.0}},
				{"def": "alcohol_lamp", "pos": Vector2(-185, 55), "props": {"lit": false}},
			],
		},
	]


## 教学能力（P5）· 步骤自动判定：复用运行中的 ThermalSolver（含会话观察标记），未运行时创建临时求解器。
## 教材同步顺序（v0.9.0）：认识器材 → 物态变化（沸腾 / 熔化）→ 内能与比热容。
func chapter_order() -> Array:
	return ["热学 · 入门", "热学 · 物态变化", "热学 · 内能与比热容"]


func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var s: ThermalSolver = null
	var cand: Variant = ctx.get("solver")
	if cand is ThermalSolver:
		s = cand as ThermalSolver
	if s == null or s.nodes.size() != (ctx.get("nodes", []) as Array).size():
		s = ThermalSolver.new()
		s.setup(self, experiment, ctx.get("nodes", []))
	return s.step_checks(str(experiment.get("id", "")), ctx)


## 教学能力（P5）· 一键示例演示脚本。
func demo_plan(experiment: Dictionary) -> Array:
	match str(experiment.get("id", "")):
		"intro_thermal":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：认识热学实验器材——铁架台、烧杯（水）、温度计与酒精灯"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "alcohol_lamp"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "点燃酒精灯并靠近烧杯：火焰出现，水开始吸热升温"},
				{"action": "run"},
				{"action": "wait", "seconds": 2.2},
				{"action": "toast", "text": "温度计示数上升：水温从 25 ℃ 升到 40 ℃ 以上"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": false},
				{"action": "wait", "seconds": 1.8},
				{"action": "toast", "text": "熄灭酒精灯：水温停止上升，逐渐回落到室温"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页可查看水温–时间图像并导出报告"},
			]
		"boil_water":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：探究水沸腾时温度变化的特点（水 50 g，酒精灯加热）"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "alcohol_lamp"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 3.0},
				{"action": "toast", "text": "水温不断升高：25 ℃ → 50 ℃ 左右，杯底出现小气泡"},
				{"action": "wait", "seconds": 5.3},
				{"action": "toast", "text": "接近 100 ℃：气泡增多、变大，上升加快"},
				{"action": "wait", "seconds": 1.8},
				{"action": "toast", "text": "水沸腾了！继续加热，温度保持 100 ℃ 不变——沸点为 100 ℃"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：图像沸腾前升温、沸腾时水平；第 4 步思考题可手动勾选"},
			]
		"compare_heat":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：比较质量相同的水和煤油的吸热能力（各 100 g）"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 2.2},
				{"action": "toast", "text": "两杯液体初温都是 25 ℃，用相同的电加热器同时加热"},
				{"action": "wait", "seconds": 3.6},
				{"action": "toast", "text": "加热时间相同：煤油升温约 13 ℃，水只升高约 7 ℃——煤油升温更快"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "两条温度–时间曲线斜率不同：水的比热容大，升温慢、吸热多"},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
			]
		"melt_hypo":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：探究海波（硫代硫酸钠）熔化时温度的变化规律"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "alcohol_lamp"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 2.6},
				{"action": "toast", "text": "海波吸热升温：从 25 ℃ 升到 48 ℃ 后开始熔化"},
				{"action": "wait", "seconds": 4.0},
				{"action": "toast", "text": "熔化进行中：继续加热，温度保持 48 ℃ 不变（熔点）"},
				{"action": "wait", "seconds": 3.0},
				{"action": "toast", "text": "全部熔化成液态后，继续加热温度重新升高"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.2},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：图像中 48 ℃ 的水平段就是熔化过程"},
			]
		"melt_ice":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：用水浴法探究冰熔化时温度的变化规律（冰 100 g，水温 25 ℃）"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 2.0},
				{"action": "select", "def": "ice_tube"},
				{"action": "toast", "text": "冰从水浴吸热：温度从 -10 ℃ 升到 0 ℃，烧杯中的水温下降"},
				{"action": "wait", "seconds": 3.4},
				{"action": "toast", "text": "熔化中：冰在 0 ℃ 继续吸热，但温度保持 0 ℃ 不变（熔点）"},
				{"action": "wait", "seconds": 3.6},
				{"action": "toast", "text": "冰全部熔化成水后，温度继续升高"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：曲线中 0 ℃ 的水平段就是冰的熔化过程"},
			]
		"bath_water":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：用酒精灯加热水浴，热量由水传给试管中的冰"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "alcohol_lamp"},
				{"action": "set_prop", "def": "alcohol_lamp", "key": "lit", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 2.6},
				{"action": "toast", "text": "酒精灯先加热烧杯中的水，水再把热量传给冰（热传递：高温 → 低温）"},
				{"action": "wait", "seconds": 2.4},
				{"action": "toast", "text": "冰升到 0 ℃ 后开始熔化：继续吸热，温度保持 0 ℃ 不变"},
				{"action": "wait", "seconds": 3.8},
				{"action": "toast", "text": "冰全部熔化成水后温度继续升高；水浴使冰受热均匀、升温平缓"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：点击「导出实验报告」保存两条温度曲线"},
			]
	return []
