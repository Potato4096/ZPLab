class_name PhysicsModule
extends LabModule
const CircuitSolver = preload("res://modules/physics/circuit_solver.gd")
const MechanicsSolver = preload("res://modules/physics/mechanics_solver.gd")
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
			"desc": "可调电压的直流电源，带有内阻，用于搭建简单电路。下方两个接线柱：左为负极（−），右为正极（+）。",
			"terminals": [
				{"id": "-", "label": "−", "pos": Vector2(-23, 42), "color": Color("#1E293B")},
				{"id": "+", "label": "+", "pos": Vector2(19, 42), "color": Color("#DC2626")},
			],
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
			"desc": "额定电压、额定功率可调的小灯泡，接入电路后观察发光情况。灯座底部有两个接线柱。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-8, 40), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(8, 40), "color": Color("#475569")},
			],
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
			"desc": "单刀单掷开关，用来控制电路的通断。左右两个接线柱接入电路。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-20, 18), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(20, 18), "color": Color("#475569")},
			],
			"props": [
				{"key": "closed", "label": "闭合", "type": "bool", "value": false},
			],
		},
		{
			"id": "ammeter",
			"name": "电流表",
			"category": "电学",
			"icon": "res://assets/apparatus/ammeter.svg",
			"size": Vector2(120, 120),
			"desc": "直流电流表，串联接入电路，量程可选 0.6 A 或 3 A。电流应从正接线柱流入。",
			"terminals": [
				{"id": "-", "label": "−", "pos": Vector2(-24, 38), "color": Color("#1E293B")},
				{"id": "+", "label": "+", "pos": Vector2(24, 38), "color": Color("#DC2626")},
			],
			"props": [
				{"key": "range", "label": "量程", "type": "float", "value": 0.6, "min": 0.6, "max": 3.0, "step": 2.4, "unit": "A"},
			],
		},
		{
			"id": "voltmeter",
			"name": "电压表",
			"category": "电学",
			"icon": "res://assets/apparatus/voltmeter.svg",
			"size": Vector2(120, 120),
			"desc": "直流电压表，并联在被测元件两端，量程可选 3 V 或 15 V。电流应从正接线柱流入。",
			"terminals": [
				{"id": "-", "label": "−", "pos": Vector2(-24, 38), "color": Color("#1E293B")},
				{"id": "+", "label": "+", "pos": Vector2(24, 38), "color": Color("#DC2626")},
			],
			"props": [
				{"key": "range", "label": "量程", "type": "float", "value": 3.0, "min": 3.0, "max": 15.0, "step": 12.0, "unit": "V"},
			],
		},
	])


## 含电学器材时接入电路求解器 CircuitSolver；含力学器材时接入 MechanicsSolver。
func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	var has_mech := false
	var has_elec := false
	for n in params_nodes:
		if not (n is ApparatusNode):
			continue
		if str(n.category) == "力学":
			has_mech = true
		elif str(n.category) == "电学":
			has_elec = true
	if has_elec and not has_mech:
		return CircuitSolver.new()
	if has_mech:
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
			"summary": "认识电池组、小灯泡和开关，了解电压、额定功率与开关通断的作用，并用导线把它们连成通路。",
			"steps": [
				"把电池组、小灯泡和开关摆好（初始布局已用导线连成一个回路）。",
				"切换到画布工具条的「连线」工具，可以把导线改接到其他接线柱；右键点击导线可删除。",
				"选中开关，在属性面板切换「闭合」状态，或直接点击顶栏「运行」观察灯泡发光。",
				"调节电池组电压与小灯泡额定值，观察亮度变化；最后导出记录数据。",
			],
			"layout": [
				{"def": "battery", "pos": Vector2(30, 150), "props": {}},
				{"def": "switch", "pos": Vector2(-80, -90), "props": {"closed": false}},
				{"def": "bulb", "pos": Vector2(140, -90), "props": {}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 2, "to_terminal": "b"},
				{"from": 2, "from_terminal": "a", "to": 1, "to_terminal": "b"},
				{"from": 1, "from_terminal": "a", "to": 0, "to_terminal": "-"},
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
			"summary": "用电池组、小灯泡、开关、电流表和电压表搭建电路，观察电压变化对灯泡发光情况的影响。",
			"steps": [
				"观察初始电路：电流表与小灯泡、开关串联，电压表并联在小灯泡两端。",
				"点击顶栏「运行」，读取灯泡两端的电压 U 与通过灯泡的电流 I，记录 U、I、P。",
				"关闭开关或断开某根导线（连线工具右键删除），观察断路时电流表的示数。",
				"调节电池组电压或小灯泡额定值，比较灯泡亮度的变化；在记录页导出 CSV 数据。",
			],
			"layout": [
				{"def": "battery", "pos": Vector2(30, 150), "props": {"voltage": 3.0}},
				{"def": "ammeter", "pos": Vector2(-180, 60), "props": {}},
				{"def": "switch", "pos": Vector2(-80, -90), "props": {"closed": true}},
				{"def": "bulb", "pos": Vector2(140, -90), "props": {}},
				{"def": "voltmeter", "pos": Vector2(260, 60), "props": {}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 3, "to_terminal": "b"},
				{"from": 3, "from_terminal": "a", "to": 2, "to_terminal": "b"},
				{"from": 2, "from_terminal": "a", "to": 1, "to_terminal": "+"},
				{"from": 1, "from_terminal": "-", "to": 0, "to_terminal": "-"},
				{"from": 3, "from_terminal": "a", "to": 4, "to_terminal": "-"},
				{"from": 3, "from_terminal": "b", "to": 4, "to_terminal": "+"},
			],
		},
		{
			"id": "series_parallel",
			"title": "探究并联电路的电流规律",
			"chapter": "电学 · 电流与电路",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["电学", "并联", "实验探究"],
			"summary": "两只相同的小灯泡并联接入电路，观察干路电流与各支路电流的关系以及灯泡亮度。",
			"steps": [
				"观察初始电路：两只小灯泡并联，开关控制整个电路。",
				"点击顶栏「运行」，比较干路电流与每只灯泡的电流（干路电流等于各支路电流之和）。",
				"在属性面板调节其中一只灯泡的额定功率，观察两灯亮度是否相互影响。",
				"尝试用「连线」工具改接成串联电路，再运行比较亮度差异。",
			],
			"layout": [
				{"def": "battery", "pos": Vector2(0, 150), "props": {"voltage": 3.0, "internal_resistance": 0.2}},
				{"def": "switch", "pos": Vector2(-260, 50), "props": {"closed": true}},
				{"def": "bulb", "pos": Vector2(-140, -80), "props": {}},
				{"def": "bulb", "pos": Vector2(150, -80), "props": {}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "b"},
				{"from": 1, "from_terminal": "b", "to": 3, "to_terminal": "b"},
				{"from": 2, "from_terminal": "a", "to": 0, "to_terminal": "-"},
				{"from": 3, "from_terminal": "a", "to": 0, "to_terminal": "-"},
			],
		},
	]


## 教学能力（P5）· 步骤自动判定：按当前器材、导线、运行状态与记录项判断。
## 教材同步顺序（v0.9.0）：先力学（入门 → 弹力）后电学（入门 → 电流与电路 → 欧姆定律）。
func chapter_order() -> Array:
	return ["力学 · 入门", "力学 · 弹力与胡克定律", "电学 · 入门", "电学 · 电流与电路", "电学 · 欧姆定律"]


func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var nodes: Array = ctx.get("nodes", [])
	var readings: Array = ctx.get("readings", [])
	var started := bool(ctx.get("started", false))
	var wires := int(ctx.get("wires", 0))
	var out: Array = []
	match str(experiment.get("id", "")):
		"intro_mechanics":
			out.append(_chk(_has(nodes, "inclined_plane"), "从左侧器材库点击或拖入斜面"))
			out.append(_chk(_has(nodes, "cart"), "再放入小车，把它摆在斜面附近"))
			out.append(_chk(_has(nodes, "spring_scale"), "再放入弹簧测力计，选中查看量程与分度值"))
			out.append({"done": false, "hint": "选中任意器材修改参数并尝试撤销 / 重做，达成后手动勾选"})
		"intro_circuit":
			out.append(_chk(_has(nodes, "battery") and _has(nodes, "switch") and _has(nodes, "bulb") and wires >= 3, "电池组、小灯泡、开关与 3 根导线连成回路"))
			out.append({"done": false, "hint": "用「连线」工具改接或右键删除导线，达成后手动勾选"})
			out.append(_chk(started and _switch_closed(nodes), "闭合开关并点击「运行」观察灯泡发光"))
			out.append(_chk(readings.size() >= 6, "运行中查看记录页数据（当前 %d 条）" % readings.size()))
		"hooke_law":
			out.append(_chk(_has(nodes, "spring_scale"), "放入弹簧测力计并选择合适量程"))
			out.append(_chk(_has(nodes, "spring_scale") and _has(nodes, "cart") and started, "挂上小车作为钩码，点击「运行」"))
			out.append(_chk(_has_reading(readings, "形变量 x") and readings.size() >= 4, "记录弹力 F 与形变量 x 的数据（当前 %d 条）" % readings.size()))
			out.append({"done": false, "hint": "比较 F 与 x 的比值求出劲度系数，达成后手动勾选"})
		"ohm_law":
			out.append(_chk(_has(nodes, "battery") and _has(nodes, "ammeter") and _has(nodes, "switch") and _has(nodes, "bulb") and _has(nodes, "voltmeter") and wires >= 6, "电流表串联、电压表并联在灯泡两端（5 件器材 + 6 根导线）"))
			out.append(_chk(started and _has_reading(readings, "电流表示数") and _has_reading(readings, "电压表示数"), "点击「运行」，读取电流表与电压表示数"))
			out.append(_chk(started and not _switch_closed(nodes), "断开开关或删除导线，观察断路时电流表示数"))
			out.append(_chk(readings.size() >= 8, "调节电压 / 灯泡参数并采集足够数据（当前 %d 条）" % readings.size()))
		"series_parallel":
			out.append(_chk(_has(nodes, "battery") and _has(nodes, "switch") and _count_def(nodes, "bulb") >= 2 and wires >= 5, "两只小灯泡并联、开关控制整个电路"))
			out.append(_chk(started and _has_reading(readings, "电源电流 I") and _has_reading_suffix(readings, "· 电流 I"), "点击「运行」，比较干路电流与各支路灯泡电流"))
			out.append(_chk(_bulb_power_changed(nodes), "在属性面板调节其中一只灯泡的额定功率，观察两灯亮度"))
			out.append({"done": false, "hint": "用「连线」工具改接成串联电路并运行比较，达成后手动勾选"})
	return out


## 教学能力（P5）· 一键示例演示脚本。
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
		"intro_circuit":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：闭合开关，观察小灯泡发光"},
				{"action": "wait", "seconds": 0.9},
				{"action": "select", "def": "switch"},
				{"action": "set_prop", "def": "switch", "key": "closed", "value": true},
				{"action": "wait", "seconds": 0.6},
				{"action": "run"},
				{"action": "wait", "seconds": 1.4},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：可在记录页查看电流、电压、功率并导出数据"},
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
		"ohm_law":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：闭合回路中电流表、电压表读数与灯泡功率"},
				{"action": "wait", "seconds": 0.9},
				{"action": "run"},
				{"action": "wait", "seconds": 1.5},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页可导出 CSV 与实验报告"},
			]
		"series_parallel":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：两只相同灯泡并联，干路电流等于两支路电流之和"},
				{"action": "wait", "seconds": 0.9},
				{"action": "run"},
				{"action": "wait", "seconds": 1.5},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：可在记录页对比干路与各支路电流"},
			]
	return []


func _has(nodes: Array, def_id: String) -> bool:
	for n in nodes:
		if n is ApparatusNode and n.def_id == def_id:
			return true
	return false


func _count_def(nodes: Array, def_id: String) -> int:
	var c := 0
	for n in nodes:
		if n is ApparatusNode and n.def_id == def_id:
			c += 1
	return c


func _switch_closed(nodes: Array) -> bool:
	for n in nodes:
		if n is ApparatusNode and n.def_id == "switch":
			return bool(n.get_prop("closed", false))
	return false


func _bulb_power_changed(nodes: Array) -> bool:
	for n in nodes:
		if n is ApparatusNode and n.def_id == "bulb" and absf(float(n.get_prop("power", 0.75)) - 0.75) > 0.001:
			return true
	return false


func _has_reading(readings: Array, item: String) -> bool:
	for r in readings:
		if str(r.get("item", "")) == item:
			return true
	return false


func _has_reading_suffix(readings: Array, suffix: String) -> bool:
	for r in readings:
		if str(r.get("item", "")).ends_with(suffix):
			return true
	return false


func _chk(done: bool, hint: String) -> Dictionary:
	return {"done": done, "hint": "" if done else hint}
