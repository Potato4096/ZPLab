class_name AcousticsSolver
extends LabSolver
## 物理 · 声学求解器（v0.10.0）：音叉发声、示波器波形、真空罩传声。
## - 音叉：频率 f（200–1000 Hz，决定音调高低）与振幅 A（20–100%，决定响度大小）；
##   打开「发声」后示波器显示正弦波形，波形疏密 ∝ f（10 ms 窗口），波形高低 ∝ A。
## - 真空罩（内置闹钟）：闹钟响铃频率 440 Hz，罩内空气含量 air（0–100%）；
##   声音传播需要介质：响度 dB = 60 + 20·lg(air)（air 为比例），空气 ≤ 0.5% 时视为真空、听不到声音，
##   示波器波形变为直线；抽气机靠近（≤ 220 px）开启后以 25%/s 抽气，停止后保持；手动调回 100% 模拟放气。
## - 记录：音叉（音叉频率 / 振幅 / 响度）、闹钟（罩内空气 / 声音响度），并绘制振幅–响度或空气含量–响度图像。

const PX_RANGE := 320.0        # 示波器能感测声源的距离
const PUMP_RANGE := 220.0      # 抽气机有效距离
const PUMP_RATE := 25.0        # 抽气速率（%/s）
const FORK_DB_BASE := 20.0
const FORK_DB_GAIN := 50.0
const BELL_FREQ := 440.0
const BELL_MAX_AMP := 0.85
const BELL_DB_BASE := 60.0
const SILENT_AIR := 0.005      # 空气比例 ≤ 0.5% 时视为真空
const MAX_SERIES := 120

const COL_WAVE := Color("#34D399")

var _fork_series: Array = []
var _bell_series: Array = []
# 会话观察标记（步骤自动判定）
var _saw_fork := false
var _saw_silent := false
var _saw_high_freq := false
var _saw_high_amp := false
var _saw_bell := false
var _saw_pumped := false
var _saw_vacuum := false
var _saw_restored := false


func _on_reset() -> void:
	_fork_series.clear()
	_bell_series.clear()
	_clear_markers()


func _on_start() -> void:
	_fork_series.clear()
	_bell_series.clear()
	_clear_markers()
	# 开始运行即按当前状态写入一组记录（如闹钟已响铃、音叉已发声）
	_sample()


func _clear_markers() -> void:
	_saw_fork = false
	_saw_silent = false
	_saw_high_freq = false
	_saw_high_amp = false
	_saw_bell = false
	_saw_pumped = false
	_saw_vacuum = false
	_saw_restored = false


func live_props() -> bool:
	return true


func start_message() -> String:
	return "开始记录声学数据：每 %.2f s 采样一次" % sample_interval


# --------------------------------------------------------------------------
# 数据访问与读数
# --------------------------------------------------------------------------
func _fork_freq(node: ApparatusNode) -> float:
	return clampf(float(node.get_prop("freq", 440.0)), 200.0, 1000.0)


func _fork_amp(node: ApparatusNode) -> float:
	# 0..1（属性以百分数存储）
	return clampf(float(node.get_prop("amp", 60.0)), 0.0, 100.0) / 100.0


func _fork_db(amp_frac: float) -> float:
	return FORK_DB_BASE + FORK_DB_GAIN * amp_frac


func _bell_air(node: ApparatusNode) -> float:
	return clampf(float(node.get_prop("air", 100.0)), 0.0, 100.0)


func _bell_db(air_pct: float) -> float:
	var frac := clampf(air_pct / 100.0, 0.0, 1.0)
	if frac <= SILENT_AIR:
		return 0.0
	return maxf(0.0, BELL_DB_BASE + 20.0 * log(frac) / log(10.0))


func _bell_silent(air_pct: float) -> bool:
	return air_pct / 100.0 <= SILENT_AIR


func _nearest_scope(source: ApparatusNode) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := PX_RANGE
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var sc := n as ApparatusNode
		if sc.def_id != "oscilloscope" or sc == source:
			continue
		var d := sc.position.distance_to(source.position)
		if d <= best_d:
			best_d = d
			best = sc
	return best


func _scope_source(scope: ApparatusNode) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := PX_RANGE
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var src := n as ApparatusNode
		if src == scope:
			continue
		var sounding := false
		if src.def_id == "tuning_fork":
			sounding = bool(src.get_prop("striking", false))
		elif src.def_id == "bell_jar":
			sounding = bool(src.get_prop("ringing", false))
		if not sounding:
			continue
		var d := src.position.distance_to(scope.position)
		if d <= best_d:
			best_d = d
			best = src
	return best


func _pumping(bell: ApparatusNode) -> bool:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var pump := n as ApparatusNode
		if pump.def_id != "air_pump" or not bool(pump.get_prop("running", false)):
			continue
		if pump.position.distance_to(bell.position) <= PUMP_RANGE:
			return true
	return false


func _near_pump_bell(pump: ApparatusNode) -> ApparatusNode:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var b := n as ApparatusNode
		if b.def_id == "bell_jar" and b.position.distance_to(pump.position) <= PUMP_RANGE:
			return b
	return null


# --------------------------------------------------------------------------
# 模拟步进 / 采样
# --------------------------------------------------------------------------
func _step(dt: float) -> void:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if node.def_id == "tuning_fork":
			if bool(node.get_prop("striking", false)):
				_saw_fork = true
			elif _saw_fork:
				_saw_silent = true
		elif node.def_id == "bell_jar":
			var air := _bell_air(node)
			if bool(node.get_prop("ringing", false)):
				_saw_bell = true
				if air <= 80.0:
					_saw_pumped = true
				if _bell_silent(air):
					_saw_vacuum = true
				if _saw_vacuum and air >= 90.0:
					_saw_restored = true
			if _pumping(node) and air > 0.0:
				var nxt := maxf(0.0, air - PUMP_RATE * dt)
				node.set_prop("air", nxt)
				air = nxt
				if air <= 80.0:
					_saw_pumped = true
				if _bell_silent(air):
					_saw_vacuum = true
				if _saw_vacuum and air >= 90.0:
					_saw_restored = true


func _sample() -> void:
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var node := n as ApparatusNode
		if node.def_id == "tuning_fork" and bool(node.get_prop("striking", false)):
			var freq := _fork_freq(node)
			var amp_pct := _fork_amp(node) * 100.0
			var db := _fork_db(_fork_amp(node))
			_push("音叉频率", freq, "Hz")
			_push("振幅", amp_pct, "%")
			_push("响度", db, "dB")
			if freq >= 500.0:
				_saw_high_freq = true
			if amp_pct >= 80.0:
				_saw_high_amp = true
			_fork_series.append(Vector2(amp_pct, db))
			if _fork_series.size() > MAX_SERIES:
				_fork_series.pop_front()
		elif node.def_id == "bell_jar" and bool(node.get_prop("ringing", false)):
			var air := _bell_air(node)
			var db2 := _bell_db(air)
			_push("罩内空气", air, "%")
			_push("声音响度", db2, "dB")
			_bell_series.append(Vector2(air, db2))
			if _bell_series.size() > MAX_SERIES:
				_bell_series.pop_front()


func series() -> Dictionary:
	var use_bell := false
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == "bell_jar":
			use_bell = true
			break
	var pts: Array = _bell_series if use_bell else _fork_series
	if pts.size() < 2:
		return {}
	if use_bell:
		return {
			"title": "空气含量–响度图像",
			"unit": "dB",
			"points": pts.duplicate(),
			"color": Color("#0891B2"),
			"x_label": "空气含量",
			"x_unit": "%",
			"y_label": "响度",
		}
	return {
		"title": "振幅–响度图像",
		"unit": "dB",
		"points": pts.duplicate(),
		"color": Color("#0891B2"),
		"x_label": "振幅",
		"x_unit": "%",
		"y_label": "响度",
	}


# --------------------------------------------------------------------------
# 叠加层
# --------------------------------------------------------------------------
func overlay_for(node: Variant) -> Dictionary:
	if not (node is ApparatusNode):
		return {}
	var n := node as ApparatusNode
	match n.def_id:
		"tuning_fork":
			var f := _fork_freq(n)
			if bool(n.get_prop("striking", false)):
				return {"readout": "%d Hz · 发声" % int(round(f))}
			return {"readout": "%d Hz · 静止" % int(round(f))}
		"oscilloscope":
			return _scope_overlay(n)
		"bell_jar":
			return _bell_overlay(n)
		"air_pump":
			if bool(n.get_prop("running", false)):
				var b := _near_pump_bell(n)
				if b == null:
					return {"readout": "抽气中", "warning": "请把抽气机靠近真空罩（约 220 像素内）"}
				return {"readout": "抽气中 · 空气 %d%%" % int(round(_bell_air(b)))}
			return {"readout": "待机"}
	return {}


func _scope_overlay(scope: ApparatusNode) -> Dictionary:
	var src := _scope_source(scope)
	if src == null:
		return {"readout": "无信号", "wave": {"active": false}}
	if src.def_id == "tuning_fork":
		var f := _fork_freq(src)
		var af := _fork_amp(src)
		return {
			"readout": "%d Hz · 振幅 %d%%" % [int(round(f)), int(round(af * 100.0))],
			"wave": {"active": af > 0.001, "freq": f, "amp": af, "color": COL_WAVE},
		}
	var air := _bell_air(src)
	if _bell_silent(air):
		return {
			"readout": "真空 · 无波形",
			"warning": "真空不能传声",
			"wave": {"active": false},
		}
	var frac := clampf(air / 100.0, 0.0, 1.0)
	return {
		"readout": "%d Hz · 空气 %d%%" % [int(round(BELL_FREQ)), int(round(air))],
		"wave": {"active": true, "freq": BELL_FREQ, "amp": BELL_MAX_AMP * frac, "color": COL_WAVE},
	}


func _bell_overlay(n: ApparatusNode) -> Dictionary:
	var air := _bell_air(n)
	var ringing := bool(n.get_prop("ringing", false))
	var out: Dictionary = {}
	if not ringing:
		out["readout"] = "空气 %d%% · 未响铃" % int(round(air))
		return out
	var silent := _bell_silent(air)
	if silent:
		out["readout"] = "空气 %d%% · 听不到声音" % int(round(air))
		out["warning"] = "真空 · 听不到声音"
	else:
		out["readout"] = "空气 %d%% · 响度 %d dB" % [int(round(air)), int(round(_bell_db(air)))]
		if air < 25.0:
			out["warning"] = "空气稀薄 · 声音很弱"
	return out


# --------------------------------------------------------------------------
# 步骤自动判定
# --------------------------------------------------------------------------
func step_checks(exp_id: String, ctx: Dictionary) -> Array:
	var nodes_ctx: Array = ctx.get("nodes", [])
	var readings: Array = ctx.get("readings", [])
	var started := bool(ctx.get("started", false))
	var out: Array = []
	match exp_id:
		"intro_acoustics":
			out.append(_chk(_count_def(nodes_ctx, "tuning_fork") >= 1 and _count_def(nodes_ctx, "oscilloscope") >= 1
				and _count_def(nodes_ctx, "bell_jar") >= 1 and _count_def(nodes_ctx, "air_pump") >= 1,
				"从左侧器材库备齐音叉、示波器、真空罩（闹钟）与抽气机"))
			out.append(_chk(started and _saw_fork and _readings_count(readings, "音叉频率") >= 1,
				"点击「运行」，选中音叉打开「发声」，观察示波器出现波形"))
			out.append(_chk(_distinct_values(readings, "音叉频率") >= 2 or _distinct_values(readings, "振幅") >= 2,
				"调节音叉的频率或振幅，观察示波器波形变疏 / 变密、变矮 / 变高"))
			out.append(_chk(_saw_silent, "关闭音叉的「发声」，观察示波器波形消失"))
		"pitch_loudness":
			out.append(_chk(_count_def(nodes_ctx, "tuning_fork") >= 1 and _count_def(nodes_ctx, "oscilloscope") >= 1,
				"准备音叉与示波器"))
			out.append(_chk(started and _saw_fork and _readings_count(readings, "音叉频率") >= 1,
				"点击「运行」，打开音叉「发声」，观察示波器的波形"))
			out.append(_chk(_saw_fork and _saw_high_freq,
				"把频率调到 500 Hz 以上：音调变高，波形变密"))
			out.append(_chk(_saw_fork and _saw_high_amp,
				"把振幅调到 80% 以上：响度变大，波形变高"))
			var pts: Array = _fork_series if not _fork_series.is_empty() else _points_from_points(ctx)
			out.append(_chk(started and pts.size() >= 3 and readings.size() >= 6,
				"在记录页查看「振幅–响度」图像并导出实验报告"))
		"sound_needs_medium":
			out.append(_chk(_count_def(nodes_ctx, "bell_jar") >= 1 and _count_def(nodes_ctx, "air_pump") >= 1
				and _count_def(nodes_ctx, "oscilloscope") >= 1,
				"备齐真空罩（闹钟）、抽气机与示波器"))
			out.append(_chk(started and _saw_bell and _readings_count(readings, "罩内空气") >= 1,
				"点击「运行」，保持闹钟响铃，观察示波器出现波形"))
			out.append(_chk(started and _saw_pumped,
				"打开抽气机「抽气」并靠近真空罩：空气减少，波形变矮、响度下降"))
			out.append(_chk(started and _saw_vacuum,
				"继续抽气到接近真空（空气 0%）：听不到声音，波形变成直线"))
			out.append(_chk(_saw_restored,
				"停止抽气并把真空罩「空气」调回 100%（放气）：声音恢复"))
	return out


func _points_from_points(ctx: Dictionary) -> Array:
	var ser: Dictionary = ctx.get("series", {})
	return ser.get("points", [])


func _chk(done: bool, hint: String) -> Dictionary:
	return {"done": done, "hint": "" if done else hint}


func _count_def(nodes_arr: Array, def_id: String) -> int:
	var c := 0
	for n in nodes_arr:
		if n is ApparatusNode and (n as ApparatusNode).def_id == def_id:
			c += 1
	return c


func _readings_count(readings: Array, item: String) -> int:
	var c := 0
	for r in readings:
		if r is Dictionary and str((r as Dictionary).get("item", "")) == item:
			c += 1
	return c


func _distinct_values(readings: Array, item: String) -> int:
	var seen: Array = []
	for r in readings:
		if not (r is Dictionary) or str((r as Dictionary).get("item", "")) != item:
			continue
		var v := snappedf(float((r as Dictionary).get("value", 0.0)), 0.1)
		if not seen.has(v):
			seen.append(v)
	return seen.size()


## 供自检读取：当前波形参数（示波器数值）。
func wave_state() -> Dictionary:
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == "oscilloscope":
			return _scope_overlay(n as ApparatusNode)
	return {}
