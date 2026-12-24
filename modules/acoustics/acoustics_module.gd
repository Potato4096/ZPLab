class_name AcousticsModule
extends LabModule
const AcousticsSolver = preload("res://modules/acoustics/acoustics_solver.gd")
## 声学实验室板块（v0.10.0 · 声学二期 v0.15.0）：音叉、示波器、真空罩（内置闹钟）、抽气机，
## 回声墙（山崖）、声级计、噪声源（电铃）、隔音板；求解器 AcousticsSolver。
## 5 个实验：认识声学器材、音调 / 响度与波形、声音的传播需要介质、回声测距、噪声的强弱与防治。


func _init() -> void:
	id = "acoustics"
	name = "声学实验室"
	short_name = "声学"
	tagline = "音叉、示波器、真空罩……看见声音的波形"
	description = "面向中学物理的声学虚拟实验室：敲击音叉并用示波器观察波形，改变频率与振幅比较音调与响度；用抽气机抽出真空罩内的空气，观察闹钟声音逐渐减弱直至听不到——理解声音的传播需要介质；用回声墙测量回声到达时间理解回声测距，用噪声源与声级计认识分贝等级并用隔音板减弱噪声。"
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
		{
			"id": "echo_wall",
			"name": "回声墙（山崖）",
			"category": "辅助器材",
			"icon": "res://assets/apparatus/echo_wall.svg",
			"size": Vector2(150, 150),
			"desc": "声音碰到障碍物会反射形成回声。放在声源附近（约 320 像素内）即可反射音叉或闹钟的声音；「距离」表示声源到障碍物的距离（10–120 m，声速 v = 340 m/s），回声回到声源的时间 t = 2s/v；距离约 17 m 以上（间隔 0.1 s 以上）人耳才能把回声与原声区分开。",
			"props": [
				{"key": "distance", "label": "到障碍物距离 s", "type": "float", "value": 30.0, "min": 10.0, "max": 120.0, "step": 5.0, "unit": "m"},
			],
		},
		{
			"id": "sound_meter",
			"name": "声级计",
			"category": "测量仪器",
			"icon": "res://assets/apparatus/sound_meter.svg",
			"size": Vector2(120, 140),
			"desc": "测量附近正在发声的声源（约 320 像素内）的声级（dB，分贝）。等级划分：50 dB 以下安静，50–70 dB 一般，70–90 dB 较吵，90 dB 及以上为噪声超标；把隔音板放在声级计附近（约 160 像素内）可以降低读数。",
			"props": [],
		},
		{
			"id": "noise_source",
			"name": "噪声源（电铃）",
			"category": "声源",
			"icon": "res://assets/apparatus/noise_source.svg",
			"size": Vector2(140, 140),
			"desc": "发出 40–110 dB 可调的声音，用来模拟不同强弱的噪声。打开「开启」后附近声级计显示它的声级；90 dB 及以上属于噪声超标，长期处在这样的环境中会损伤听力。",
			"props": [
				{"key": "level", "label": "声级", "type": "float", "value": 90.0, "min": 40.0, "max": 110.0, "step": 5.0, "unit": "dB"},
				{"key": "on", "label": "开启", "type": "bool", "value": false},
			],
		},
		{
			"id": "sound_barrier",
			"name": "隔音板",
			"category": "辅助器材",
			"icon": "res://assets/apparatus/sound_barrier.svg",
			"size": Vector2(140, 150),
			"desc": "在传播过程中减弱噪声。「隔音效果」为可降低的声级（10–40 dB）；把它放在声级计附近（约 160 像素内）即能遮挡噪声源，声级计读数相应下降。",
			"props": [
				{"key": "reduction", "label": "隔音效果", "type": "float", "value": 25.0, "min": 10.0, "max": 40.0, "step": 5.0, "unit": "dB"},
			],
		},
	]


func supports_preview() -> bool:
	return true


func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	for n in params_nodes:
		if n is ApparatusNode and str(n.def_id) in ["tuning_fork", "oscilloscope", "bell_jar", "air_pump",
				"echo_wall", "sound_meter", "noise_source", "sound_barrier"]:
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
		{
			"id": "echo_ranging",
			"title": "回声测距与声音的反射",
			"chapter": "声学 · 声的利用",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["声学", "回声", "声音的反射", "回声测距", "实验探究"],
			"summary": "音叉发声后声音碰到回声墙（山崖）反射回来形成回声。运行中调节回声墙到声源的距离，观察回声到达时间的变化：t = 2s/v（v = 340 m/s）；距离约 17 m 以上时回声比原声晚 0.1 s 以上，人耳才能区分；记录数据并绘制距离–回声时间图像。",
			"steps": [
				"备齐音叉与回声墙（山崖）：「距离」表示声源到障碍物的距离 s。",
				"点击「运行」并打开音叉「发声」：声音传到回声墙再反射回来，观察回声到达时间 t = 2s/v。",
				"把距离调到 17 m 以下再调到 17 m 以上：间隔不足 0.1 s 时回声与原声混在一起，超过 0.1 s 才能区分。",
				"把距离调到 80 m：回声到达时间约 0.47 s，验证 t = 2s/v。",
				"在记录页查看「距离–回声时间」图像，用 s = vt/2 计算距离并导出实验报告。",
			],
			"layout": [
				{"def": "tuning_fork", "pos": Vector2(-120, 30), "props": {"freq": 440.0, "amp": 60.0, "striking": false}},
				{"def": "echo_wall", "pos": Vector2(90, 20), "props": {"distance": 30.0}},
			],
		},
		{
			"id": "noise_control",
			"title": "探究噪声的强弱与防治",
			"chapter": "声学 · 噪声的危害和控制",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["声学", "噪声", "分贝", "隔音", "实验探究"],
			"summary": "用电铃作噪声源、声级计测量声级，认识 40–110 dB 的强弱等级与 90 dB 的噪声超标线；降低噪声源声级（在声源处减弱）或把隔音板放到声级计附近（在传播过程中减弱），比较读数变化并绘制噪声源声级–实测声级图像。",
			"steps": [
				"备齐噪声源（电铃）、声级计与隔音板，噪声源放在声级计附近（约 320 像素内）。",
				"点击「运行」并打开噪声源的「开启」：声级计读数达到 90 dB 以上，属于噪声超标。",
				"把噪声源的声级调到 70 dB 以下：声级计等级变为「一般」或「安静」——在声源处减弱噪声。",
				"把声级调回 90 dB，再把隔音板放到声级计附近（约 160 像素内）：读数下降约 25 dB——在传播过程中减弱噪声。",
				"在记录页查看「噪声源声级–实测声级」图像，比较隔音前后的数据并导出实验报告。",
			],
			"layout": [
				{"def": "noise_source", "pos": Vector2(-140, 20), "props": {"level": 90.0, "on": false}},
				{"def": "sound_meter", "pos": Vector2(60, 20), "props": {}},
				{"def": "sound_barrier", "pos": Vector2(200, 130), "props": {"reduction": 25.0}},
			],
		},
	]


## 教材同步顺序（v0.9.0 / v0.15.0）：认识器材 → 声现象 → 声的利用 → 噪声的危害和控制。
func chapter_order() -> Array:
	return ["声学 · 入门", "声学 · 声现象", "声学 · 声的利用", "声学 · 噪声的危害和控制"]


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
		"echo_ranging":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：回声测距——音叉发声碰到回声墙反射形成回声"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "tuning_fork"},
				{"action": "set_prop", "def": "tuning_fork", "key": "striking", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "距离 30 m：回声约 0.18 s 后到达，人耳能区分回声与原声"},
				{"action": "set_prop", "def": "echo_wall", "key": "distance", "value": 15.0},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "距离 15 m：间隔不足 0.1 s，回声与原声混在一起，难以区分"},
				{"action": "set_prop", "def": "echo_wall", "key": "distance", "value": 25.0},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "距离 25 m：回声约 0.15 s 后到达，可以听到回声"},
				{"action": "set_prop", "def": "echo_wall", "key": "distance", "value": 80.0},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "距离 80 m：回声约 0.47 s 后到达——t = 2s/v，s = vt/2"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页「距离–回声时间」图像是一条斜直线（斜率 2/v）"},
			]
		"noise_control":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：噪声的强弱与防治——电铃噪声源 + 声级计 + 隔音板"},
				{"action": "wait", "seconds": 1.0},
				{"action": "select", "def": "noise_source"},
				{"action": "set_prop", "def": "noise_source", "key": "on", "value": true},
				{"action": "run"},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "噪声源 90 dB：声级计读数 90 dB，噪声超标"},
				{"action": "set_prop", "def": "noise_source", "key": "level", "value": 65.0},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "声级调到 65 dB：声级计显示「一般」——在声源处减弱噪声"},
				{"action": "select", "def": "noise_source"},
				{"action": "set_prop", "def": "noise_source", "key": "level", "value": 90.0},
				{"action": "wait", "seconds": 1.2},
				{"action": "toast", "text": "声级调回 90 dB：声级计 90 dB，再次超标"},
				{"action": "move", "def": "sound_barrier", "pos": Vector2(205, 0)},
				{"action": "wait", "seconds": 1.3},
				{"action": "toast", "text": "隔音板靠近声级计：读数降到 65 dB——在传播过程中减弱噪声"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.4},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页可比较隔音前后「噪声源声级–实测声级」图像"},
			]
	return []
