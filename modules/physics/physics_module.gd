class_name PhysicsModule
extends LabModule
## 物理实验室板块：力学 / 电学 器材与演示实验。


func _init() -> void:
	id = "physics"
	name = "物理实验室"
	short_name = "物理"
	tagline = "斜面、小车、电路……把课本实验搬进屏幕"
	description = "覆盖初中到高中物理的力学、电学实验，拖拽真实器材、调节参数、运行模拟并自动记录数据。"
	icon = "res://assets/icons/atom.svg"
	accent = Color("#2563EB")
	status = "available"
	categories = ["力学", "电学"]
	_build_apparatus()
	_build_electrical()
	_build_experiments()


func _build_apparatus() -> void:
	apparatus = [
		{
			"id": "inclined_plane",
			"name": "斜面",
			"category": "力学",
			"icon": "res://assets/apparatus/inclined_plane.svg",
			"size": Vector2(150, 150),
			"desc": "可调节倾角的斜面，用于研究重力分解、摩擦力与加速度。",
			"props": [
				{"key": "angle", "label": "倾角", "type": "float", "value": 30.0, "min": 5.0, "max": 60.0, "step": 1.0, "unit": "°"},
				{"key": "friction", "label": "摩擦系数", "type": "float", "value": 0.2, "min": 0.0, "max": 0.8, "step": 0.05, "unit": ""},
			],
		},
		{
			"id": "cart",
			"name": "小车",
			"category": "力学",
			"icon": "res://assets/apparatus/cart.svg",
			"size": Vector2(130, 110),
			"desc": "带轮小车，可在斜面上运动，用于测量速度与加速度。",
			"props": [
				{"key": "mass", "label": "质量", "type": "float", "value": 0.5, "min": 0.1, "max": 5.0, "step": 0.1, "unit": "kg"},
			],
		},
		{
			"id": "spring_scale",
			"name": "弹簧测力计",
			"category": "力学",
			"icon": "res://assets/apparatus/spring_scale.svg",
			"size": Vector2(84, 150),
			"desc": "用于测量力的大小，遵循胡克定律：弹力与弹簧形变量成正比。",
			"props": [
				{"key": "range", "label": "量程", "type": "float", "value": 5.0, "min": 1.0, "max": 10.0, "step": 0.5, "unit": "N"},
				{"key": "division", "label": "分度值", "type": "float", "value": 0.2, "min": 0.1, "max": 0.5, "step": 0.1, "unit": "N"},
			],
		},
	]


func _build_electrical() -> void:
	apparatus.append_array([
		{
			"id": "battery",
			"name": "电池组",
			"category": "电学",
			"icon": "res://assets/apparatus/battery.svg",
			"size": Vector2(150, 110),
			"desc": "可调电压的直流电源，带有内阻，用于搭建简单电路。",
			"props": [
				{"key": "voltage", "label": "电压", "type": "float", "value": 3.0, "min": 1.5, "max": 12.0, "step": 0.5, "unit": "V"},
				{"key": "internal_resistance", "label": "内阻", "type": "float", "value": 0.5, "min": 0.0, "max": 2.0, "step": 0.1, "unit": "Ω"},
			],
		},
		{
			"id": "bulb",
			"name": "小灯泡",
			"category": "电学",
			"icon": "res://assets/apparatus/bulb.svg",
			"size": Vector2(110, 120),
			"desc": "额定电压、额定功率可调的小灯泡，接入电路后观察发光情况。",
			"props": [
				{"key": "rated_voltage", "label": "额定电压", "type": "float", "value": 2.5, "min": 1.5, "max": 12.0, "step": 0.5, "unit": "V"},
				{"key": "rated_power", "label": "额定功率", "type": "float", "value": 0.75, "min": 0.1, "max": 5.0, "step": 0.05, "unit": "W"},
			],
		},
		{
			"id": "switch",
			"name": "开关",
			"category": "电学",
			"icon": "res://assets/apparatus/switch.svg",
			"size": Vector2(120, 80),
			"desc": "单刀单掷开关，用来控制电路的通断。",
			"props": [
				{"key": "closed", "label": "闭合", "type": "bool", "value": false},
			],
		},
	])


## 按实验台的器材组合创建求解器：含力学器材时接入 MechanicsSolver；电学内核（P2）接入前返回 null。
func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	for n in params_nodes:
		if n is ApparatusNode and str(n.category) == "力学":
			return MechanicsSolver.new()
	return null


func _build_experiments() -> void:
	experiments = [
		{
			"id": "intro_mechanics",
			"title": "认识力学实验器材",
			"chapter": "力学 · 入门",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["力学", "入门", "器材认知"],
			"summary": "把斜面、小车和弹簧测力计摆到实验台上，熟悉倾角、质量、量程等参数的含义。",
			"steps": [
				"从左侧器材库拖入斜面，观察倾角与摩擦系数对装置的影响。",
				"拖入小车，把它放在斜面附近，调节小车质量。",
				"拖入弹簧测力计，认识量程与分度值。",
				"选中任意器材，在右侧属性面板修改参数，再尝试撤销与重做。",
			],
			"layout": [
				{"def": "inclined_plane", "pos": Vector2(-170, 50), "props": {}},
				{"def": "cart", "pos": Vector2(30, 70), "props": {}},
				{"def": "spring_scale", "pos": Vector2(200, -10), "props": {}},
			],
		},
		{
			"id": "intro_circuit",
			"title": "认识电学实验器材",
			"chapter": "电学 · 入门",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["电学", "入门", "器材认知"],
			"summary": "认识电池组、小灯泡和开关，了解电压、额定功率与开关通断的作用。",
			"steps": [
				"拖入电池组，调节输出电压与内阻。",
				"拖入小灯泡，查看额定电压与额定功率。",
				"拖入开关，切换闭合与断开状态。",
				"为后续的电路连接实验做好准备。",
			],
			"layout": [
				{"def": "battery", "pos": Vector2(-180, 0), "props": {}},
				{"def": "bulb", "pos": Vector2(20, -10), "props": {}},
				{"def": "switch", "pos": Vector2(190, 10), "props": {}},
			],
		},
		{
			"id": "hooke_law",
			"title": "探究弹簧的形变量与弹力的关系",
			"chapter": "力学 · 弹力与胡克定律",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["力学", "弹簧", "实验探究"],
			"summary": "调节弹簧测力计的量程与分度值，用已知质量的钩码探究弹力与形变量的关系。",
			"steps": [
				"拖入弹簧测力计，选择合适量程（不超过量程）。",
				"挂上不同质量的小车（钩码），记录弹簧的伸长量。",
				"在记录页整理弹力 F 与形变量 x 的数据。",
				"模拟内核接入后，绘制 F-x 图像并求出劲度系数。",
			],
			"layout": [
				{"def": "spring_scale", "pos": Vector2(0, -40), "props": {"range": 5.0, "division": 0.2}},
				{"def": "cart", "pos": Vector2(0, 130), "props": {"mass": 0.5}},
			],
		},
		{
			"id": "ohm_law",
			"title": "探究电流与电压、电阻的关系",
			"chapter": "电学 · 欧姆定律",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["电学", "欧姆定律", "实验探究"],
			"summary": "用电池组、小灯泡与开关搭建简单电路，观察电压变化对灯泡发光情况的影响。",
			"steps": [
				"拖入电池组、小灯泡与开关。",
				"闭合开关，观察小灯泡的亮度变化。",
				"调节电池组电压，记录不同电压下的电流与功率。",
				"模拟内核接入后，在记录页整理数据并分析。",
			],
			"layout": [
				{"def": "battery", "pos": Vector2(-180, 0), "props": {"voltage": 3.0}},
				{"def": "bulb", "pos": Vector2(10, -10), "props": {}},
				{"def": "switch", "pos": Vector2(190, 10), "props": {"closed": true}},
			],
		},
	]
