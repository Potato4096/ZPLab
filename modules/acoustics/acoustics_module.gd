class_name AcousticsModule
extends LabModule
## 声学实验室板块（v0.10.0）：音叉、示波器、真空罩（内置闹钟）与抽气机；
## 探究音调 / 响度与波形的关系、声音的传播需要介质；求解器 AcousticsSolver。


func _init() -> void:
	id = "acoustics"
	name = "声学实验室"
	short_name = "声学"
	tagline = "音叉、示波器、真空罩……看见声音的波形"
	description = "面向中学物理的声学虚拟实验室：敲击音叉并用示波器观察波形，改变频率与振幅比较音调与响度；用抽气机抽出真空罩内的空气，观察闹钟声音逐渐减弱直至听不到——理解声音的传播需要介质。"
	icon = "res://assets/icons/wave.svg"
	accent = Color("#0891B2")
	status = "available"
	categories = ["声源", "测量仪器", "辅助器材"]
	_build_apparatus()
	_build_experiments()


func _build_apparatus() -> void:
	apparatus = [
		{
			"id": "tuning_fork",
			"name": "音叉",
			"category": "声源",
			"icon": "res://assets/apparatus/tuning_fork.svg",
			"size": Vector2(120, 140),
			"desc": "振动的音叉可以发声。频率 f 越高音调越高（波形越密），振幅越大响度越大（波形越高）；把它放在示波器附近（约 320 像素内）即可在示波器上看到波形。",
			"props": [
				{"key": "freq", "label": "频率 f", "type": "float", "value": 440.0, "min": 200.0, "max": 1000.0, "step": 10.0, "unit": "Hz"},
				{"key": "amp", "label": "振幅", "type": "float", "value": 60.0, "min": 20.0, "max": 100.0, "step": 5.0, "unit": "%"},
				{"key": "striking", "label": "敲击发声", "type": "bool", "value": false},
			],
		},
		{
			"id": "oscilloscope",
			"name": "示波器",
			"category": "测量仪器",
			"icon": "res://assets/apparatus/oscilloscope.svg",
			"size": Vector2(150, 150),
			"desc": "把声信号显示成波形：屏幕上波形的疏密表示频率高低（音调），上下起伏的高度表示振幅大小（响度）。只能显示附近正在发声的音叉或闹钟的波形。",
			"props": [],
		},
		{
			"id": "bell_jar",
			"name": "真空罩（闹钟）",
			"category": "声源",
			"icon": "res://assets/apparatus/bell_jar.svg",
			"size": Vector2(140, 150),
			"desc": "密封玻璃罩内放着一只响铃的闹钟，底座有抽气阀。罩内空气含量（0–100%）决定声音能否传出：空气越稀薄声音越小，接近真空时听不到声音；把「空气」调回 100% 相当于放气。",
			"props": [
				{"key": "air", "label": "空气含量", "type": "float", "value": 100.0, "min": 0.0, "max": 100.0, "step": 5.0, "unit": "%"},
				{"key": "ringing", "label": "闹钟响铃", "type": "bool", "value": false},
			],
		},
		{
			"id": "air_pump",
			"name": "抽气机",
			"category": "辅助器材",
			"icon": "res://assets/apparatus/air_pump.svg",
			"size": Vector2(120, 110),
			"desc": "抽出真空罩内的空气。放在真空罩附近（约 220 像素内）打开「抽气」后，罩内空气含量约每秒减少 25%；停止后保持现状。",
			"props": [
				{"key": "running", "label": "抽气", "type": "bool", "value": false},
			],
		},
	]


func supports_preview() -> bool:
	return true


func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	for n in params_nodes:
		if n is ApparatusNode and str(n.def_id) in ["tuning_fork", "oscilloscope", "bell_jar", "air_pump"]:
			return AcousticsSolver.new()
	return null


func _build_experiments() -> void:
	experiments = [
		{
			"id": "intro_acoustics",
			"title": "认识声学实验器材",
			"chapter": "声学 · 入门",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["声学", "入门", "器材认知", "示波器"],
			"summary": "认识音叉、示波器、真空罩（闹钟）与抽气机。运行后打开音叉「发声」，观察示波器上的波形，再改变频率与振幅看波形怎样变化。",
			"steps": [
				"认识实验台上的声学器材：音叉、示波器、真空罩（内置闹钟）与抽气机。",
				"点击顶栏「运行」，选中音叉打开「敲击发声」，观察示波器屏幕上出现正弦波形。",
				"调节音叉的频率（音调）或振幅（响度），观察示波器波形变疏 / 变密、变矮 / 变高。",
				"关闭音叉的「敲击发声」，观察示波器上的波形消失。",
			],
			"layout": [
				{"def": "tuning_fork", "pos": Vector2(-180, 10), "props": {"freq": 440.0, "amp": 60.0, "striking": false}},
				{"def": "oscilloscope", "pos": Vector2(0, 30), "props": {}},
				{"def": "bell_jar", "pos": Vector2(170, 10), "props": {"air": 100.0, "ringing": false}},
				{"def": "air_pump", "pos": Vector2(160, 140), "props": {"running": false}},
			],
		},
		{
			"id": "pitch_loudness",
			"title": "探究音调、响度与波形的关系",
			"chapter": "声学 · 声现象",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["声学", "音调", "响度", "实验探究"],
			"summary": "用示波器观察音叉发声的波形：频率越高音调越高、波形越密；振幅越大响度越大、波形越高。运行中调节参数，自动记录频率、振幅、响度并绘制振幅–响度图像。",
			"steps": [
				"把音叉与示波器放在一起（相距约 320 像素内）。",
				"点击「运行」，选中音叉打开「敲击发声」，观察示波器上的稳定波形。",
				"把频率调到 500 Hz 以上：音调变高，观察波形变密。",
				"把振幅调到 80% 以上：响度变大，观察波形变高。",
				"在记录页查看振幅–响度数据与图像，并导出实验报告。",
			],
			"layout": [
				{"def": "tuning_fork", "pos": Vector2(-110, 20), "props": {"freq": 440.0, "amp": 60.0, "striking": false}},
				{"def": "oscilloscope", "pos": Vector2(90, 30), "props": {}},
			],
		},
		{
			"id": "sound_needs_medium",
			"title": "探究声音的传播需要介质",
			"chapter": "声学 · 声现象",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["声学", "真空", "介质", "实验探究"],
			"summary": "真空罩内的闹钟响铃，示波器显示它的波形。用抽气机逐渐抽出罩内空气：空气越少，声音越弱，波形越矮；抽成真空后听不到声音、波形变成直线；放气后声音又恢复。",
			"steps": [
				"备齐真空罩（内置闹钟）、抽气机与示波器，抽气机放在真空罩附近。",
				"点击「运行」，闹钟响铃、示波器显示波形：记录此时的空气含量与响度。",
				"打开抽气机「抽气」：罩内空气减少，观察波形变矮、响度下降。",
				"继续抽气到接近真空（空气接近 0%）：听不到声音，示波器波形变成直线。",
				"停止抽气并把真空罩「空气含量」调回 100%（放气）：闹钟声音恢复。",
			],
			"layout": [
				{"def": "bell_jar", "pos": Vector2(-130, 10), "props": {"air": 100.0, "ringing": true}},
				{"def": "air_pump", "pos": Vector2(-270, 70), "props": {"running": false}},
				{"def": "oscilloscope", "pos": Vector2(80, 30), "props": {}},
			],
		},
	]


## 教材同步顺序（v0.9.0）：认识器材 → 声现象（音调与响度、传播需要介质）。
func chapter_order() -> Array:
	return ["声学 · 入门", "声学 · 声现象"]


## 步骤自动判定：复用运行中的 AcousticsSolver（含会话观察标记），未运行时创建临时求解器。
func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var s: AcousticsSolver = null
	var cand: Variant = ctx.get("solver")
	if cand is AcousticsSolver:
		s = cand as AcousticsSolver
	if s == null or s.nodes.size() != (ctx.get("nodes", []) as Array).size():
		s = AcousticsSolver.new()
		s.setup(self, experiment, ctx.get("nodes", []))
	return s.step_checks(str(experiment.get("id", "")), ctx)


## 一键示例演示脚本。
func demo_plan(experiment: Dictionary) -> Array:
	match str(experiment.get("id", "")):
		"intro_acoustics":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：认识声学实验器材——音叉、示波器、真空罩与抽气机"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "tuning_fork"},
				{"action": "set_prop", "def": "tuning_fork", "key": "striking", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "音叉发声：示波器显示 440 Hz 正弦波形，振幅 60%"},
				{"action": "set_prop", "def": "tuning_fork", "key": "freq", "value": 880.0},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "频率升到 880 Hz：音调变高，示波器波形变密"},
				{"action": "set_prop", "def": "tuning_fork", "key": "amp", "value": 90.0},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "振幅增到 90%：响度变大，示波器波形变高"},
				{"action": "set_prop", "def": "tuning_fork", "key": "striking", "value": false},
				{"action": "wait", "seconds": 1.1},
				{"action": "toast", "text": "关闭发声：示波器上的波形消失，变为一条直线"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页可查看频率 / 振幅 / 响度数据并导出报告"},
			]
		"pitch_loudness":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：探究音调、响度与波形的关系（音叉 + 示波器）"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "tuning_fork"},
				{"action": "set_prop", "def": "tuning_fork", "key": "striking", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 1.4},
				{"action": "toast", "text": "440 Hz、振幅 60%：示波器显示稳定的正弦波形"},
				{"action": "set_prop", "def": "tuning_fork", "key": "freq", "value": 640.0},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "频率升到 640 Hz：音调变高，波形变密"},
				{"action": "set_prop", "def": "tuning_fork", "key": "amp", "value": 90.0},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "振幅增到 90%：响度变大，波形变高"},
				{"action": "set_prop", "def": "tuning_fork", "key": "amp", "value": 35.0},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "振幅减到 35%：响度变小，波形变矮"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：振幅–响度图像近似一条斜直线（振幅越大响度越大）"},
			]
		"sound_needs_medium":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：真空罩中的闹钟——探究声音的传播需要介质"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "闹钟响铃：空气 100%，示波器波形完整，响度约 60 dB"},
				{"action": "set_prop", "def": "air_pump", "key": "running", "value": true},
				{"action": "wait", "seconds": 1.7},
				{"action": "toast", "text": "抽气机启动：罩内空气降到 60% 左右，波形变矮、响度下降"},
				{"action": "wait", "seconds": 2.7},
				{"action": "toast", "text": "抽成真空：听不到闹钟声，示波器波形变成一条直线"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "air_pump", "key": "running", "value": false},
				{"action": "set_prop", "def": "bell_jar", "key": "air", "value": 100.0},
				{"action": "wait", "seconds": 1.1},
				{"action": "toast", "text": "放气后空气回到 100%：闹钟声音恢复，说明声音的传播需要介质"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页可查看空气含量–响度图像"},
			]
	return []
