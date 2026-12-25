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
		{
			"id": "current_voltage",
			"title": "探究电流与电压的关系",
			"chapter": "电学 · 欧姆定律",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["电学", "欧姆定律", "实验探究"],
			"summary": "保持定值电阻不变，用学生电源改变电阻两端电压，用电流表和电压表测出多组 U、I 数据，分析电流与电压的关系。",
			"steps": [
				"学生电源、开关、电流表、定值电阻与电压表连成回路（5 件器材 + 6 根导线）。",
				"闭合开关运行，读取电压表与电流表示数。",
				"调节学生电源电压，获得至少 3 组不同电压下的 U、I 数据。",
				"计算各组 U / I 的比值，发现电阻一定时电流与电压成正比。",
				"再测一组（共至少 4 组不同电压），在记录页查看数据并导出。",
			],
			"layout": [
				{"def": "power_supply", "pos": Vector2(0, 170), "props": {"voltage": 3.0, "internal_resistance": 0.2}},
				{"def": "switch", "pos": Vector2(-200, 20), "props": {"closed": true}},
				{"def": "ammeter", "pos": Vector2(-60, -90), "props": {"range": 0.6}},
				{"def": "resistor", "pos": Vector2(100, -90), "props": {"resistance": 10.0}},
				{"def": "voltmeter", "pos": Vector2(220, 30), "props": {"range": 3.0}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "+"},
				{"from": 2, "from_terminal": "-", "to": 3, "to_terminal": "a"},
				{"from": 3, "from_terminal": "b", "to": 0, "to_terminal": "-"},
				{"from": 3, "from_terminal": "a", "to": 4, "to_terminal": "+"},
				{"from": 3, "from_terminal": "b", "to": 4, "to_terminal": "-"},
			],
		},
		{
			"id": "current_resistance",
			"title": "探究电流与电阻的关系",
			"chapter": "电学 · 欧姆定律",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["电学", "欧姆定律", "滑动变阻器", "实验探究"],
			"summary": "定值电阻与滑动变阻器串联，更换不同阻值的定值电阻后调节滑片，使电压表示数保持约 2.0 V 不变，分析电流与电阻的关系。",
			"steps": [
				"学生电源、开关、电流表、定值电阻、滑动变阻器与电压表连成回路（6 件器材 + 7 根导线）。",
				"闭合开关运行，读取电压表与电流表示数。",
				"换用至少 3 种不同阻值的定值电阻，每次调节滑片使电压表示数保持约 2.0 V。",
				"分析数据：电压一定时，电流与电阻的乘积 I·R 近似不变（电流与电阻成反比）。",
			],
			"layout": [
				{"def": "power_supply", "pos": Vector2(-140, 160), "props": {"voltage": 4.0, "internal_resistance": 0.2}},
				{"def": "switch", "pos": Vector2(-240, 0), "props": {"closed": true}},
				{"def": "ammeter", "pos": Vector2(-110, -110), "props": {"range": 0.6}},
				{"def": "resistor", "pos": Vector2(40, -110), "props": {"resistance": 10.0}},
				{"def": "rheostat", "pos": Vector2(190, 160), "props": {"max_resistance": 20.0, "slider": 0.5}},
				{"def": "voltmeter", "pos": Vector2(40, 55), "props": {"range": 3.0}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "+"},
				{"from": 2, "from_terminal": "-", "to": 3, "to_terminal": "a"},
				{"from": 3, "from_terminal": "b", "to": 4, "to_terminal": "a"},
				{"from": 4, "from_terminal": "c", "to": 0, "to_terminal": "-"},
				{"from": 3, "from_terminal": "a", "to": 5, "to_terminal": "+"},
				{"from": 3, "from_terminal": "b", "to": 5, "to_terminal": "-"},
			],
		},
		{
			"id": "measure_bulb_power",
			"title": "测量小灯泡的电功率",
			"chapter": "电学 · 电功率",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["电学", "电功率", "伏安法", "实验探究"],
			"summary": "用伏安法测量小灯泡（小功率）在不同电压下的实际功率，观察灯泡亮度随实际功率的变化，认识额定电压与额定功率。",
			"steps": [
				"学生电源、开关、电流表、小灯泡（小功率）、滑动变阻器与电压表连成回路（6 件器材 + 7 根导线）。",
				"闭合开关运行，读取小灯泡的电压、电流与实际功率 P = UI。",
				"调节滑片使小灯泡两端电压达到额定电压 2.5 V 附近，观察正常发光。",
				"改变滑片位置，记录至少 3 组不同电压下的实际功率并比较亮度。",
				"使小灯泡两端电压高于额定电压，观察实际功率超过额定功率时灯泡偏亮。",
			],
			"layout": [
				{"def": "power_supply", "pos": Vector2(-100, 160), "props": {"voltage": 3.0, "internal_resistance": 0.1}},
				{"def": "switch", "pos": Vector2(-230, 10), "props": {"closed": true}},
				{"def": "ammeter", "pos": Vector2(-90, -90), "props": {"range": 0.6}},
				{"def": "bulb_small", "pos": Vector2(60, -90), "props": {"rated_voltage": 2.5, "rated_power": 0.3}},
				{"def": "rheostat", "pos": Vector2(210, -50), "props": {"max_resistance": 20.0, "slider": 0.5}},
				{"def": "voltmeter", "pos": Vector2(215, 140), "props": {"range": 3.0}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "+"},
				{"from": 2, "from_terminal": "-", "to": 3, "to_terminal": "a"},
				{"from": 3, "from_terminal": "b", "to": 4, "to_terminal": "a"},
				{"from": 4, "from_terminal": "c", "to": 0, "to_terminal": "-"},
				{"from": 3, "from_terminal": "a", "to": 5, "to_terminal": "+"},
				{"from": 3, "from_terminal": "b", "to": 5, "to_terminal": "-"},
			],
		},
		{
			"id": "series_voltage",
			"title": "探究串联电路的电压规律",
			"chapter": "电学 · 电压与电阻",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["电学", "串联", "电压", "实验探究"],
			"summary": "两只不同阻值的定值电阻串联，用两只电压表分别测出各自两端的电压，与电源路端电压比较，探究串联电路的电压规律。",
			"steps": [
				"学生电源、开关、两只定值电阻串联，两只电压表分别并联在 R1、R2 两端（6 件器材 + 8 根导线）。",
				"闭合开关运行，读取两只电压表示数 U1、U2。",
				"更换其中一只电阻的阻值（至少 2 组不同阻值组合），继续测量 U1、U2。",
				"比较数据，验证串联电路总电压等于各部分两端电压之和：U = U1 + U2。",
				"进一步比较 U1 / U2 与 R1 / R2，发现串联电路中电压按电阻成正比分配。",
			],
			"layout": [
				{"def": "power_supply", "pos": Vector2(-10, 170), "props": {"voltage": 3.0, "internal_resistance": 0.2}},
				{"def": "switch", "pos": Vector2(-240, 30), "props": {"closed": true}},
				{"def": "resistor", "pos": Vector2(-70, -110), "props": {"resistance": 10.0}},
				{"def": "resistor", "pos": Vector2(140, -110), "props": {"resistance": 20.0}},
				{"def": "voltmeter", "pos": Vector2(-70, 25), "props": {"range": 3.0}},
				{"def": "voltmeter", "pos": Vector2(140, 25), "props": {"range": 3.0}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "a"},
				{"from": 2, "from_terminal": "b", "to": 3, "to_terminal": "a"},
				{"from": 3, "from_terminal": "b", "to": 0, "to_terminal": "-"},
				{"from": 2, "from_terminal": "a", "to": 4, "to_terminal": "+"},
				{"from": 2, "from_terminal": "b", "to": 4, "to_terminal": "-"},
				{"from": 3, "from_terminal": "a", "to": 5, "to_terminal": "+"},
				{"from": 3, "from_terminal": "b", "to": 5, "to_terminal": "-"},
			],
		},
		{
			"id": "circuit_faults",
			"title": "电路故障诊断与保险丝保护",
			"chapter": "电学 · 欧姆定律",
			"difficulty": "挑战",
			"minutes": 20,
			"tags": ["电学", "故障诊断", "短路", "保险丝", "实验探究"],
			"summary": "在灯泡两端并联一个开关模拟短路故障，观察电流剧增使保险丝熔断、切断电路的保护过程，再更换保险丝使电路恢复正常。",
			"steps": [
				"电池组、主开关、保险丝、小灯泡与并联在灯泡两端的开关连成回路（5 件器材 + 6 根导线）。",
				"闭合主开关运行，观察正常通路时灯泡发光、保险丝正常。",
				"闭合与灯泡并联的开关：灯泡被短接，电流剧增，观察保险丝熔断切断电路。",
				"保险丝熔断后电路变为断路（电流为 0），观察短路与熔断警示。",
				"断开短接开关并在属性面板更换保险丝（关闭「熔断」），电路恢复正常通路。",
			],
			"layout": [
				{"def": "battery", "pos": Vector2(-130, 200), "props": {"voltage": 2.5, "internal_resistance": 0.5}},
				{"def": "switch", "pos": Vector2(-240, 105), "props": {"closed": true}},
				{"def": "fuse", "pos": Vector2(-100, 20), "props": {"rated_current": 0.5, "blown": false}},
				{"def": "bulb", "pos": Vector2(80, 20), "props": {"rated_voltage": 2.5, "rated_power": 0.75}},
				{"def": "switch", "pos": Vector2(100, 175), "props": {"closed": false}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "a"},
				{"from": 2, "from_terminal": "b", "to": 3, "to_terminal": "b"},
				{"from": 3, "from_terminal": "a", "to": 0, "to_terminal": "-"},
				{"from": 4, "from_terminal": "a", "to": 3, "to_terminal": "b"},
				{"from": 4, "from_terminal": "b", "to": 3, "to_terminal": "a"},
			],
		},
		{
			"id": "diode_one_way",
			"title": "探究发光二极管的单向导电性",
			"chapter": "电学 · 电流与电路",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["电学", "发光二极管", "单向导电", "实验探究"],
			"summary": "用单刀双掷开关在两个支路之间切换：一只发光二极管正向接入、另一只反向接入，比较正向导通发光与反向截止不亮，并探究导通电压条件。",
			"steps": [
				"学生电源、开关、定值电阻、单刀双掷开关与两只反向接入的发光二极管连成回路（6 件器材 + 7 根导线）。",
				"运行并掷向触点 1：正向接入的发光二极管导通发光，记录正向电流。",
				"将单刀双掷开关掷向触点 2：反向接入的发光二极管截止，不发光。",
				"把电源电压调低到低于导通电压（约 1.5 V）并掷向触点 1：正向接入也不导通。",
				"思考：发光二极管为什么能单向导电？达成后手动勾选。",
			],
			"layout": [
				{"def": "power_supply", "pos": Vector2(-20, 160), "props": {"voltage": 5.0, "internal_resistance": 0.1}},
				{"def": "switch", "pos": Vector2(-230, 20), "props": {"closed": true}},
				{"def": "resistor", "pos": Vector2(-100, -100), "props": {"resistance": 100.0}},
				{"def": "switch_dpdt", "pos": Vector2(70, -100), "props": {"throw2": false}},
				{"def": "led", "pos": Vector2(240, -100), "props": {"forward_voltage": 2.0}},
				{"def": "led", "pos": Vector2(240, 30), "props": {"forward_voltage": 2.0}},
			],
			"wires": [
				{"from": 0, "from_terminal": "+", "to": 1, "to_terminal": "a"},
				{"from": 1, "from_terminal": "b", "to": 2, "to_terminal": "a"},
				{"from": 2, "from_terminal": "b", "to": 3, "to_terminal": "a"},
				{"from": 3, "from_terminal": "b", "to": 4, "to_terminal": "+"},
				{"from": 4, "from_terminal": "-", "to": 0, "to_terminal": "-"},
				{"from": 3, "from_terminal": "c", "to": 5, "to_terminal": "-"},
				{"from": 5, "from_terminal": "+", "to": 0, "to_terminal": "-"},
			],
		},
	]


## 教学能力（P5）· 步骤自动判定：按当前器材、导线、运行状态与记录项判断（电路板块）。
func chapter_order() -> Array:
	return ["电学 · 入门", "电学 · 电流与电路", "电学 · 电压与电阻", "电学 · 欧姆定律", "电学 · 电功率"]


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
		"current_voltage":
			out.append(_chk(_has(nodes, "power_supply") and _has(nodes, "switch") and _has(nodes, "ammeter") and _has(nodes, "resistor") and _has(nodes, "voltmeter") and wires >= 6,
				"学生电源、开关、电流表、定值电阻、电压表连成回路（5 件器材 + 6 根导线）"))
			out.append(_chk(started and _has_reading(readings, "电流表示数") and _has_reading(readings, "电压表示数"), "闭合开关运行，读取电压表与电流表示数"))
			var rs_trials := _resistor_trials(ctx)
			var u_vals: Array = []
			for item in rs_trials:
				u_vals.append(float(item.get("u", 0.0)))
			var groups := _group_by_u(u_vals, rs_trials, 0.06)
			out.append(_chk(groups.size() >= 3, "调节学生电源电压，获得至少 3 组不同电压下的 U、I 数据（当前 %d 组）" % groups.size()))
			var ratio_ok := false
			if groups.size() >= 3:
				var lo := INF
				var hi := 0.0
				for g in groups:
					var kv := float(g.get("ratio", 0.0))
					lo = minf(lo, kv)
					hi = maxf(hi, kv)
				ratio_ok = lo > 0.0 and (hi - lo) / ((hi + lo) * 0.5) <= 0.06
			out.append(_chk(ratio_ok, "计算各组 U / I 的比值，电阻一定时电流与电压成正比"))
			out.append(_chk(groups.size() >= 4, "再测一组（共至少 4 组不同电压），在记录页查看数据（当前 %d 组）" % groups.size()))
		"current_resistance":
			out.append(_chk(_has(nodes, "power_supply") and _has(nodes, "switch") and _has(nodes, "ammeter") and _has(nodes, "resistor") and _has(nodes, "rheostat") and _has(nodes, "voltmeter") and wires >= 7,
				"学生电源、开关、电流表、定值电阻、滑动变阻器与电压表连成回路（6 件器材 + 7 根导线）"))
			out.append(_chk(started and _has_reading(readings, "电流表示数") and _has_reading(readings, "电压表示数"), "闭合开关运行，读取电压表与电流表示数"))
			var rs_trials2 := _resistor_trials(ctx)
			var by_r: Dictionary = {}
			for item in rs_trials2:
				var u_v := float(item.get("u", 0.0))
				if absf(u_v - 2.0) <= 0.12:
					var key := str(int(round(float(item.get("r", 0.0)) * 10.0)))
					var prev: Dictionary = by_r.get(key, {})
					if prev.is_empty() or absf(u_v - 2.0) < absf(float(prev.get("u", 9.0)) - 2.0):
						by_r[key] = item
			out.append(_chk(by_r.size() >= 3, "换用至少 3 种不同阻值的定值电阻，每次调节滑片使电压表示数保持约 2.0 V（当前 %d 种）" % by_r.size()))
			var prod_ok := false
			if by_r.size() >= 3:
				var lo2 := INF
				var hi2 := 0.0
				for k in by_r:
					var prod := float(by_r[k].get("i", 0.0)) * float(by_r[k].get("r", 0.0))
					lo2 = minf(lo2, prod)
					hi2 = maxf(hi2, prod)
				prod_ok = lo2 > 0.0 and (hi2 - lo2) / ((hi2 + lo2) * 0.5) <= 0.08
			out.append(_chk(prod_ok, "分析数据：电压一定时，电流与电阻的乘积 I·R 近似不变（电流与电阻成反比）"))
		"measure_bulb_power":
			out.append(_chk(_has(nodes, "power_supply") and _has(nodes, "switch") and _has(nodes, "ammeter") and _has(nodes, "bulb_small") and _has(nodes, "rheostat") and _has(nodes, "voltmeter") and wires >= 7,
				"学生电源、开关、电流表、小灯泡（小功率）、滑动变阻器与电压表连成回路（6 件器材 + 7 根导线）"))
			out.append(_chk(started and _has_reading(readings, "电流表示数") and _has_reading(readings, "电压表示数") and _has_reading_suffix(readings, "· 功率 P"), "闭合开关运行，读取小灯泡的电压、电流与实际功率"))
			var bulb_list := _bulb_trials(ctx)
			var rated_ok := false
			var over_ok := false
			var b_us: Array = []
			for item in bulb_list:
				var bu := float(item.get("u", 0.0))
				var bi := float(item.get("i", 0.0))
				var bp := float(item.get("p", 0.0))
				var bv := float(item.get("rated_v", 2.5))
				var bp_rated := float(item.get("rated_p", 0.3))
				b_us.append(bu)
				if bi > 0.01 and absf(bu - bv) <= 0.08:
					rated_ok = true
				if bu > bv + 0.05 and bp > bp_rated:
					over_ok = true
			out.append(_chk(rated_ok, "调节滑片使小灯泡两端电压达到额定电压附近，观察正常发光"))
			out.append(_chk(_distinct_count(b_us, 0.06) >= 3, "改变滑片位置，记录至少 3 组不同电压下的实际功率并比较亮度（当前 %d 组）" % _distinct_count(b_us, 0.06)))
			out.append(_chk(over_ok, "使电压高于额定电压，观察实际功率超过额定功率时灯泡偏亮"))
		"series_voltage":
			out.append(_chk(_has(nodes, "power_supply") and _has(nodes, "switch") and _count_def(nodes, "resistor") >= 2 and _count_def(nodes, "voltmeter") >= 2 and wires >= 8,
				"两只定值电阻串联，两只电压表分别并联在 R1、R2 两端（6 件器材 + 8 根导线）"))
			out.append(_chk(started and _count_reading(readings, "电压表示数") >= 2, "闭合开关运行，读取两只电压表示数 U1、U2"))
			var pairs := {}
			var sum_ok := false
			var ratio_ok2 := false
			for tr in _conduct_trials(ctx):
				var res_list: Array = tr.get("resistors", [])
				var vm_list: Array = tr.get("voltmeters", [])
				if res_list.size() < 2 or vm_list.size() < 2:
					continue
				var r1 := float(res_list[0].get("r", 0.0))
				var r2 := float(res_list[1].get("r", 0.0))
				var u1 := float(vm_list[0].get("u", 0.0))
				var u2 := float(vm_list[1].get("u", 0.0))
				var ut := float(tr.get("u_term", 0.0))
				if float(res_list[0].get("i", 0.0)) <= 1e-4:
					continue
				pairs["%.1f|%.1f" % [r1, r2]] = true
				if u1 > 0.05 and u2 > 0.05 and ut > 0.3 and absf(u1 + u2 - ut) <= 0.06 * ut:
					sum_ok = true
				if u1 > 0.02 and u2 > 0.02 and r1 > 0.01 and r2 > 0.01 and absf(u1 / u2 - r1 / r2) <= 0.05 * (r1 / r2):
					ratio_ok2 = true
			out.append(_chk(pairs.size() >= 2, "更换其中一只电阻的阻值，测量至少 2 组不同阻值组合（当前 %d 组）" % pairs.size()))
			out.append(_chk(sum_ok, "比较数据，验证串联电路总电压等于各部分两端电压之和：U = U1 + U2"))
			out.append(_chk(ratio_ok2, "比较 U1 / U2 与 R1 / R2，发现串联电路中电压按电阻成正比分配"))
		"circuit_faults":
			out.append(_chk(_has(nodes, "battery") and _has(nodes, "fuse") and _has(nodes, "bulb") and _count_def(nodes, "switch") >= 2 and wires >= 6,
				"电池组、主开关、保险丝、小灯泡与并联在灯泡两端的开关连成回路（5 件器材 + 6 根导线）"))
			var trs := _trials(ctx)
			var normal_ok := false
			var short_seen := false
			var blown_seen := false
			var recover_ok := false
			var short_idx := -1
			var blown_idx := -1
			for idx in trs.size():
				var tr: Dictionary = trs[idx]
				var st := str(tr.get("status", ""))
				var f_list: Array = tr.get("fuses", [])
				var b_list: Array = tr.get("bulbs", [])
				var f_blown := not f_list.is_empty() and bool((f_list[0] as Dictionary).get("blown", false))
				var bulb_lit := not b_list.is_empty() and float((b_list[0] as Dictionary).get("i", 0.0)) > 0.01
				if st == "通路" and not f_blown and bulb_lit and short_idx < 0 and blown_idx < 0:
					normal_ok = true
				if st == "短路":
					short_seen = true
					short_idx = idx
				if short_idx >= 0 and blown_idx < 0 and st == "断路" and f_blown and idx > short_idx:
					blown_seen = true
					blown_idx = idx
				if blown_idx >= 0 and idx > blown_idx and st == "通路" and not f_blown and bulb_lit:
					recover_ok = true
			out.append(_chk(started and normal_ok, "闭合主开关运行，观察正常通路时灯泡发光、保险丝正常"))
			out.append(_chk(short_seen, "闭合与灯泡并联的开关：灯泡被短接，电流剧增"))
			out.append(_chk(blown_seen, "保险丝熔断切断电路：熔断后电路变为断路（电流为 0）"))
			out.append(_chk(recover_ok, "断开短接开关并更换保险丝（属性面板关闭「熔断」），电路恢复正常通路"))
		"diode_one_way":
			out.append(_chk(_has(nodes, "power_supply") and _has(nodes, "switch") and _has(nodes, "resistor") and _has(nodes, "switch_dpdt") and _count_def(nodes, "led") >= 2 and wires >= 7,
				"学生电源、开关、定值电阻、单刀双掷开关与两只发光二极管连成回路（6 件器材 + 7 根导线）"))
			var fwd_ok := false
			var rev_ok := false
			var low_ok := false
			for tr in _trials(ctx):
				var leds: Array = tr.get("leds", [])
				var dps: Array = tr.get("dpdt", [])
				if leds.size() < 1:
					continue
				var led0: Dictionary = leds[0]
				var led1: Dictionary = leds[1] if leds.size() >= 2 else {}
				var throw2 := not dps.is_empty() and bool((dps[0] as Dictionary).get("throw2", false))
				if bool(led0.get("on", false)) and float(led0.get("i", 0.0)) > 0.005 and not throw2:
					fwd_ok = true
				if throw2 and not bool(led0.get("on", true)) and not bool(led1.get("on", true)):
					rev_ok = true
				if not throw2 and not bool(led0.get("on", true)) and not bool(led1.get("on", true)) and float(tr.get("e", 99.0)) <= 2.2:
					low_ok = true
			out.append(_chk(started and fwd_ok, "运行并掷向触点 1：正向接入的发光二极管导通发光，记录正向电流"))
			out.append(_chk(rev_ok, "掷向触点 2：反向接入的发光二极管截止，不发光"))
			out.append(_chk(low_ok, "把电源电压调低到低于导通电压（约 1.5 V）并掷向触点 1：正向接入也不导通"))
			out.append({"done": false, "hint": "思考：发光二极管为什么能单向导电？达成后手动勾选"})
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
		"current_voltage":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：保持电阻不变，改变学生电源电压，记录多组 U 与 I"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.7},
				{"action": "select", "def": "power_supply"},
				{"action": "set_prop", "def": "power_supply", "key": "voltage", "value": 1.5},
				{"action": "wait", "seconds": 0.6},
				{"action": "set_prop", "def": "power_supply", "key": "voltage", "value": 2.5},
				{"action": "wait", "seconds": 0.6},
				{"action": "set_prop", "def": "power_supply", "key": "voltage", "value": 3.5},
				{"action": "wait", "seconds": 0.6},
				{"action": "set_prop", "def": "power_supply", "key": "voltage", "value": 4.5},
				{"action": "wait", "seconds": 0.6},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：U / I 比值不变，电阻一定时电流与电压成正比"},
			]
		"current_resistance":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：更换定值电阻并调节滑动变阻器，保持电压表示数约 2.0 V"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.7},
				{"action": "select", "def": "resistor"},
				{"action": "set_prop", "def": "resistor", "key": "resistance", "value": 5.0},
				{"action": "wait", "seconds": 0.4},
				{"action": "set_prop", "def": "rheostat", "key": "slider", "value": 0.24},
				{"action": "wait", "seconds": 0.6},
				{"action": "set_prop", "def": "resistor", "key": "resistance", "value": 15.0},
				{"action": "wait", "seconds": 0.4},
				{"action": "set_prop", "def": "rheostat", "key": "slider", "value": 0.74},
				{"action": "wait", "seconds": 0.6},
				{"action": "set_prop", "def": "resistor", "key": "resistance", "value": 20.0},
				{"action": "wait", "seconds": 0.4},
				{"action": "set_prop", "def": "rheostat", "key": "slider", "value": 0.99},
				{"action": "wait", "seconds": 0.6},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：电压一定时，电流与电阻成反比"},
			]
		"measure_bulb_power":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：伏安法测小灯泡在不同电压下的实际功率"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.7},
				{"action": "select", "def": "rheostat"},
				{"action": "set_prop", "def": "rheostat", "key": "slider", "value": 0.20},
				{"action": "wait", "seconds": 0.7},
				{"action": "set_prop", "def": "rheostat", "key": "slider", "value": 0.80},
				{"action": "wait", "seconds": 0.7},
				{"action": "set_prop", "def": "rheostat", "key": "slider", "value": 0.05},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：额定电压下正常发光，实际功率随电压升高而增大"},
			]
		"series_voltage":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：两只电阻串联，用两只电压表分别测量 U1、U2"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.7},
				{"action": "select", "def": "resistor", "index": 1},
				{"action": "set_prop", "def": "resistor", "index": 1, "key": "resistance", "value": 30.0},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：U = U1 + U2，串联电路中电压按电阻成正比分配"},
			]
		"circuit_faults":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：闭合短接开关造成短路，保险丝熔断保护电路，再更换保险丝恢复"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "switch", "index": 1},
				{"action": "set_prop", "def": "switch", "index": 1, "key": "closed", "value": true},
				{"action": "wait", "seconds": 1.0},
				{"action": "set_prop", "def": "switch", "index": 1, "key": "closed", "value": false},
				{"action": "wait", "seconds": 0.4},
				{"action": "select", "def": "fuse"},
				{"action": "set_prop", "def": "fuse", "key": "blown", "value": false},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：保险丝在短路时熔断切断电路，更换后恢复通路"},
			]
		"diode_one_way":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：单刀双掷开关切换两只反向接入的发光二极管，探究单向导电性"},
				{"action": "wait", "seconds": 0.8},
				{"action": "run"},
				{"action": "wait", "seconds": 0.8},
				{"action": "select", "def": "switch_dpdt"},
				{"action": "set_prop", "def": "switch_dpdt", "key": "throw2", "value": true},
				{"action": "wait", "seconds": 0.7},
				{"action": "set_prop", "def": "switch_dpdt", "key": "throw2", "value": false},
				{"action": "wait", "seconds": 0.4},
				{"action": "select", "def": "power_supply"},
				{"action": "set_prop", "def": "power_supply", "key": "voltage", "value": 1.5},
				{"action": "wait", "seconds": 0.7},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.0},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：正向导通发光、反向截止，且正向电压需达到导通电压"},
			]
	return []


# --------------------------------------------------------------------------
# 探究式步骤判定辅助（读取 CircuitSolver 的试验快照 trials / history，鸭子类型避免跨模块耦合）
# --------------------------------------------------------------------------
func _trials(ctx: Dictionary) -> Array:
	var s: Variant = ctx.get("solver", null)
	if s != null and s.has_method("snapshot_trials"):
		return s.call("snapshot_trials")
	return []


func _history(ctx: Dictionary) -> Dictionary:
	var s: Variant = ctx.get("solver", null)
	if s != null and s.has_method("snapshot_history"):
		return s.call("snapshot_history")
	return {}


func _conduct_trials(ctx: Dictionary) -> Array:
	var out: Array = []
	for tr in _trials(ctx):
		if tr is Dictionary and str(tr.get("status", "")) == "通路":
			out.append(tr)
	return out


## 通路状态下第一只定值电阻的 {r, u, i} 列表。
func _resistor_trials(ctx: Dictionary) -> Array:
	var out: Array = []
	for tr in _conduct_trials(ctx):
		var rs: Array = tr.get("resistors", [])
		if rs.is_empty():
			continue
		var r0: Dictionary = rs[0]
		if float(r0.get("i", 0.0)) <= 1e-4:
			continue
		out.append({"r": float(r0.get("r", 0.0)), "u": float(r0.get("u", 0.0)), "i": float(r0.get("i", 0.0))})
	return out


## 通路状态下各小灯泡的 {u, i, p, ratio, rated_v, rated_p} 列表。
func _bulb_trials(ctx: Dictionary) -> Array:
	var out: Array = []
	for tr in _conduct_trials(ctx):
		for item in tr.get("bulbs", []):
			out.append(item)
	return out


## 按电压把试验分组（容差 tol V），每组给出平均比值 U / I。
func _group_by_u(us: Array, trials: Array, tol: float) -> Array:
	var groups: Array = []
	for idx in trials.size():
		var u := float(us[idx])
		var i := float((trials[idx] as Dictionary).get("i", 0.0))
		if i <= 1e-5:
			continue
		var ratio := u / i
		var hit := false
		for g in groups:
			if absf(float(g.get("u", 0.0)) - u) <= tol:
				var n := int(g.get("n", 1))
				g["ratio"] = (float(g.get("ratio", 0.0)) * float(n) + ratio) / float(n + 1)
				g["n"] = n + 1
				hit = true
				break
		if not hit:
			groups.append({"u": u, "ratio": ratio, "n": 1})
	return groups


func _distinct_count(vals: Array, tol: float) -> int:
	var out: Array = []
	for v in vals:
		var found := false
		for o in out:
			if absf(float(o) - float(v)) <= tol:
				found = true
				break
		if not found:
			out.append(float(v))
	return out.size()


func _count_reading(readings: Array, item: String) -> int:
	var n := 0
	for r in readings:
		if str(r.get("item", "")) == item:
			n += 1
	return n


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
