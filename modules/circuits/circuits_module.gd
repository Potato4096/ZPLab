class_name CircuitsModule
extends LabModule
const CircuitSolver = preload("res://modules/circuits/circuit_solver.gd")
## 电路实验室板块（v0.23.0 从物理板块拆出）：电源、小灯泡、开关、电表与直流电路求解器。
## 实验 id（intro_circuit / ohm_law / series_parallel 等）保持不变，保护既有学习进度记录。


func _init() -> void:
	id = "circuits"
	name = "电路实验室"
	short_name = "电路"
	tagline = "电池、灯泡、开关、电表……连线搭电路，读懂电流与电压"
	description = "面向中学物理的直流电路虚拟实验室：拖拽电源、灯泡、开关、电流表、电压表并用导线连接，实时求解各电表示数、灯泡亮度与电路故障。"
	icon = "res://assets/icons/circuit.svg"
	accent = Color("#D97706")
	status = "available"
	categories = ["电学"]
	_build_apparatus()
	_build_experiments()


func _build_apparatus() -> void:
	apparatus = [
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
		{
			"id": "power_supply",
			"name": "学生电源",
			"category": "电学",
			"icon": "res://assets/apparatus/power_supply.svg",
			"size": Vector2(160, 110),
			"desc": "输出电压 0–12 V 连续可调、带内阻的学生电源，适合探究电流与电压 / 电阻的关系。下方两个接线柱：左为负极（−），右为正极（+）。",
			"terminals": [
				{"id": "-", "label": "−", "pos": Vector2(-32, 39), "color": Color("#1E293B")},
				{"id": "+", "label": "+", "pos": Vector2(32, 39), "color": Color("#DC2626")},
			],
			"props": [
				{"key": "voltage", "label": "输出电压", "type": "float", "value": 3.0, "min": 0.0, "max": 12.0, "step": 0.1, "unit": "V"},
				{"key": "internal_resistance", "label": "内阻", "type": "float", "value": 0.5, "min": 0.1, "max": 2.0, "step": 0.1, "unit": "Ω"},
			],
		},
		{
			"id": "bulb_small",
			"name": "小灯泡（小功率）",
			"category": "电学",
			"icon": "res://assets/apparatus/bulb.svg",
			"size": Vector2(100, 110),
			"desc": "小规格实验小灯泡（默认 2.5 V 0.3 W），额定电压、额定功率可调；与普通小灯泡对比亮度与电流。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-7, 36), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(7, 36), "color": Color("#475569")},
			],
			"props": [
				{"key": "rated_voltage", "label": "额定电压", "type": "float", "value": 2.5, "min": 1.5, "max": 12.0, "step": 0.5, "unit": "V"},
				{"key": "rated_power", "label": "额定功率", "type": "float", "value": 0.3, "min": 0.05, "max": 3.0, "step": 0.05, "unit": "W"},
			],
		},
		{
			"id": "resistor",
			"name": "定值电阻",
			"category": "电学",
			"icon": "res://assets/apparatus/resistor.svg",
			"size": Vector2(160, 60),
			"desc": "阻值 5–500 Ω 可调的定值电阻，用来探究电流与电阻的关系或作为保护电阻。左右两个接线柱。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-66, 0), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(66, 0), "color": Color("#475569")},
			],
			"props": [
				{"key": "resistance", "label": "阻值", "type": "float", "value": 10.0, "min": 5.0, "max": 500.0, "step": 5.0, "unit": "Ω"},
			],
		},
		{
			"id": "rheostat",
			"name": "滑动变阻器",
			"category": "电学",
			"icon": "res://assets/apparatus/rheostat.svg",
			"size": Vector2(160, 100),
			"desc": "最大阻值 5–50 Ω 可调、滑片 0–100% 可调。下方 A、B 接电阻丝两端，上方 C、D 接滑片；接「A(或 B) + 上方接线柱」时接入电阻随滑片变化，接 A、B 为全部电阻。",
			"terminals": [
				{"id": "a", "label": "A", "pos": Vector2(-58, 38), "color": Color("#1E293B")},
				{"id": "b", "label": "B", "pos": Vector2(58, 38), "color": Color("#1E293B")},
				{"id": "c", "label": "C", "pos": Vector2(-36, -32), "color": Color("#DC2626")},
				{"id": "d", "label": "D", "pos": Vector2(36, -32), "color": Color("#DC2626")},
			],
			"props": [
				{"key": "max_resistance", "label": "最大阻值", "type": "float", "value": 20.0, "min": 5.0, "max": 50.0, "step": 5.0, "unit": "Ω"},
				{"key": "slider", "label": "滑片位置", "type": "float", "value": 0.5, "min": 0.0, "max": 1.0, "step": 0.01, "unit": ""},
			],
		},
		{
			"id": "switch_dpdt",
			"name": "单刀双掷开关",
			"category": "电学",
			"icon": "res://assets/apparatus/switch_dpdt.svg",
			"size": Vector2(160, 80),
			"desc": "公共端 A 可掷向触点 1（B）或触点 2（C），用来切换两条支路或改变电动机转向 / 电路接法。",
			"terminals": [
				{"id": "a", "label": "A", "pos": Vector2(-52, 24), "color": Color("#475569")},
				{"id": "b", "label": "1", "pos": Vector2(0, 24), "color": Color("#475569")},
				{"id": "c", "label": "2", "pos": Vector2(52, 24), "color": Color("#475569")},
			],
			"props": [
				{"key": "throw2", "label": "掷向触点2", "type": "bool", "value": false},
			],
		},
		{
			"id": "led",
			"name": "发光二极管",
			"category": "电学",
			"icon": "res://assets/apparatus/led.svg",
			"size": Vector2(160, 60),
			"desc": "具有单向导电性的发光二极管：左为阳极（+）、右为阴极（−）。正向电压达到导通电压（默认 2.0 V）时导通发光，反向接入时截止不亮。",
			"terminals": [
				{"id": "+", "label": "+", "pos": Vector2(-56, 0), "color": Color("#DC2626")},
				{"id": "-", "label": "−", "pos": Vector2(56, 0), "color": Color("#1E293B")},
			],
			"props": [
				{"key": "forward_voltage", "label": "导通电压", "type": "float", "value": 2.0, "min": 1.6, "max": 3.0, "step": 0.1, "unit": "V"},
			],
		},
		{
			"id": "bell",
			"name": "电铃",
			"category": "电学",
			"icon": "res://assets/apparatus/bell.svg",
			"size": Vector2(160, 100),
			"desc": "通电后电磁铁吸动小锤敲击铃碗发声的电铃（等效电阻默认 20 Ω）。电流足够大时响铃并显示声波提示。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-38, 38), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(38, 38), "color": Color("#475569")},
			],
			"props": [
				{"key": "resistance", "label": "线圈电阻", "type": "float", "value": 20.0, "min": 5.0, "max": 100.0, "step": 5.0, "unit": "Ω"},
			],
		},
		{
			"id": "motor",
			"name": "电动机",
			"category": "电学",
			"icon": "res://assets/apparatus/motor.svg",
			"size": Vector2(160, 100),
			"desc": "通电后转子转动的直流电动机（等效电阻默认 10 Ω），电流越大转动越快；可与单刀双掷开关配合改变电流方向。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-42, 38), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(42, 38), "color": Color("#475569")},
			],
			"props": [
				{"key": "resistance", "label": "线圈电阻", "type": "float", "value": 10.0, "min": 2.0, "max": 50.0, "step": 1.0, "unit": "Ω"},
			],
		},
		{
			"id": "fuse",
			"name": "保险丝",
			"category": "电学",
			"icon": "res://assets/apparatus/fuse.svg",
			"size": Vector2(160, 50),
			"desc": "额定电流 0.1–5 A 可调。电流超过额定值并持续一段时间后熔断，电路变为断路，起保护作用；在属性面板切换「熔断」可更换保险丝恢复。",
			"terminals": [
				{"id": "a", "label": "", "pos": Vector2(-64, 0), "color": Color("#475569")},
				{"id": "b", "label": "", "pos": Vector2(64, 0), "color": Color("#475569")},
			],
			"props": [
				{"key": "rated_current", "label": "额定电流", "type": "float", "value": 0.5, "min": 0.1, "max": 5.0, "step": 0.1, "unit": "A"},
				{"key": "blown", "label": "熔断", "type": "bool", "value": false},
			],
		},
	]


## 含电学器材时接入 CircuitSolver（MNA 改进节点电压法）。
func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	for n in params_nodes:
		if n is ApparatusNode and str(n.category) == "电学":
			return CircuitSolver.new()
	return null


func _build_experiments() -> void:
	experiments = [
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


## 教学能力（P5）· 步骤自动判定：按当前器材、导线、运行状态与记录项判断（电路板块）。
func chapter_order() -> Array:
	return ["电学 · 入门", "电学 · 电流与电路", "电学 · 欧姆定律"]


func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var nodes: Array = ctx.get("nodes", [])
	var readings: Array = ctx.get("readings", [])
	var started := bool(ctx.get("started", false))
	var wires := int(ctx.get("wires", 0))
	var out: Array = []
	match str(experiment.get("id", "")):
		"intro_circuit":
			out.append(_chk(_has(nodes, "battery") and _has(nodes, "switch") and _has(nodes, "bulb") and wires >= 3, "电池组、小灯泡、开关与 3 根导线连成回路"))
			out.append({"done": false, "hint": "用「连线」工具改接或右键删除导线，达成后手动勾选"})
			out.append(_chk(started and _switch_closed(nodes), "闭合开关并点击「运行」观察灯泡发光"))
			out.append(_chk(readings.size() >= 6, "运行中查看记录页数据（当前 %d 条）" % readings.size()))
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


## 教学能力（P5）· 一键示例演示脚本（电路板块）。
func demo_plan(experiment: Dictionary) -> Array:
	match str(experiment.get("id", "")):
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
