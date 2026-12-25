class_name PhysicsModule
extends LabModule
const MechanicsSolver = preload("res://modules/physics/mechanics_solver.gd")
## 物理实验室板块（力学）：斜面、小车、弹簧测力计与力学实验。
## v0.23.0：电学（电路）器材与实验已拆分到独立板块「电路实验室」（modules/circuits）。


func _init() -> void:
	id = "physics"
	name = "物理实验室"
	short_name = "物理"
	tagline = "斜面、小车、弹簧测力计……把力学实验搬进屏幕"
	description = "面向中学物理的力学虚拟实验室：斜面、小车、弹簧测力计等器材，支持受力分析、胡克定律探究与一键演示。电路内容已独立为「电路实验室」板块。"
	icon = "res://assets/icons/atom.svg"
	accent = Color("#2563EB")
	status = "available"
	categories = ["力学"]
	_build_apparatus()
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


## 含力学器材时接入 MechanicsSolver（电学已迁移到 circuits 板块）。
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
	]


## 教学能力（P5）· 步骤自动判定：按当前器材、运行状态与记录项判断（力学部分）。
func chapter_order() -> Array:
	return ["力学 · 入门", "力学 · 弹力与胡克定律"]


func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var nodes: Array = ctx.get("nodes", [])
	var readings: Array = ctx.get("readings", [])
	var started := bool(ctx.get("started", false))
	var out: Array = []
	match str(experiment.get("id", "")):
		"intro_mechanics":
			out.append(_chk(_has(nodes, "inclined_plane"), "从左侧器材库点击或拖入斜面"))
			out.append(_chk(_has(nodes, "cart"), "再放入小车，把它摆在斜面附近"))
			out.append(_chk(_has(nodes, "spring_scale"), "再放入弹簧测力计，选中查看量程与分度值"))
			out.append({"done": false, "hint": "选中任意器材修改参数并尝试撤销 / 重做，达成后手动勾选"})
		"hooke_law":
			out.append(_chk(_has(nodes, "spring_scale"), "放入弹簧测力计并选择合适量程"))
			out.append(_chk(_has(nodes, "spring_scale") and _has(nodes, "cart") and started, "挂上小车作为钩码，点击「运行」"))
			out.append(_chk(_has_reading(readings, "形变量 x") and readings.size() >= 4, "记录弹力 F 与形变量 x 的数据（当前 %d 条）" % readings.size()))
			out.append({"done": false, "hint": "比较 F 与 x 的比值求出劲度系数，达成后手动勾选"})
	return out


## 教学能力（P5）· 一键示例演示脚本（力学部分）。
func demo_plan(experiment: Dictionary) -> Array:
	match str(experiment.get("id", "")):
		"intro_mechanics":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：斜面 + 小车 + 弹簧测力计，观察受力与运动"},
				{"action": "wait", "seconds": 0.9},
				{"action": "select", "def": "cart"},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：画布显示受力箭头，记录页可查看 v–t 图像与 CSV 导出"},
			]
		"hooke_law":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：弹簧测力计挂上 0.5 kg 小车（F = 4.90 N，x = 9.8 cm）"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "spring_scale"},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "更换为 1.0 kg 小车：F = 9.80 N，超过 5 N 量程出现警示"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "cart", "key": "mass", "value": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
			]
	return []


func _has(nodes: Array, def_id: String) -> bool:
	for n in nodes:
		if n is ApparatusNode and n.def_id == def_id:
			return true
	return false


func _has_reading(readings: Array, item: String) -> bool:
	for r in readings:
		if str(r.get("item", "")) == item:
			return true
	return false


func _chk(done: bool, hint: String) -> Dictionary:
	return {"done": done, "hint": "" if done else hint}
