class_name AcousticsSolver
extends LabSolver
## 物理 · 声学求解器（v0.10.0 · 声学二期 v0.15.0）：音叉发声、示波器波形、真空罩传声、回声测距、噪声与隔音。
## - 音叉：频率 f（200–1000 Hz，决定音调高低）与振幅 A（20–100%，决定响度大小）；
##   打开「发声」后示波器显示正弦波形，波形疏密 ∝ f（10 ms 窗口），波形高低 ∝ A。
## - 真空罩（内置闹钟）：闹钟响铃频率 440 Hz，罩内空气含量 air（0–100%）；
##   声音传播需要介质：响度 dB = 60 + 20·lg(air)（air 为比例），空气 ≤ 0.5% 时视为真空、听不到声音，
##   示波器波形变为直线；抽气机靠近（≤ 220 px）开启后以 25%/s 抽气，停止后保持；手动调回 100% 模拟放气。
## - 回声墙（山崖，v0.15.0）：附近 320 px 内有发声体（音叉 / 闹钟 / 噪声源）时反射回声，
##   回声到达时间 t = 2s/v（v = 340 m/s，s 为「到障碍物距离」属性），回声响度 = 原声 − 10 dB；
##   s ≥ 17 m（t ≥ 0.1 s）人耳才能把回声与原声区分开。
## - 噪声与隔音（v0.15.0）：噪声源（电铃）40–110 dB 可调；声级计测量 320 px 内最近发声体的声级，
##   若声级计 160 px 内有隔音板则减去其隔音效果（10–40 dB）；等级 50 以下安静 / 50–70 一般 / 70–90 较吵 / ≥90 噪声超标。
## - 记录：音叉（音叉频率 / 振幅 / 响度）、闹钟（罩内空气 / 声音响度）、回声（回声距离 / 回声时间 / 回声响度）、
##   噪声（噪声源声级 / 隔音板衰减 / 实测声级）；图像分别为振幅–响度、空气含量–响度、距离–回声时间、噪声源声级–实测声级。

const PX_RANGE := 320.0        # 示波器 / 回声墙 / 声级计能感测声源的距离
const PUMP_RANGE := 220.0      # 抽气机有效距离
const PUMP_RATE := 25.0        # 抽气速率（%/s）
const FORK_DB_BASE := 20.0
const FORK_DB_GAIN := 50.0
const BELL_FREQ := 440.0
const BELL_MAX_AMP := 0.85
const BELL_DB_BASE := 60.0
const SILENT_AIR := 0.005      # 空气比例 ≤ 0.5% 时视为真空
const SOUND_SPEED := 340.0     # 声速（m/s）
const ECHO_LOSS := 10.0        # 回声比原声弱的 dB 数
const ECHO_NEAR_M := 17.0      # 间隔 0.1 s 对应的最小可区分距离（m）
const ECHO_FAR_M := 80.0       # 演示用远距离（回声约 0.47 s）
const ECHO_MIN_M := 10.0
const ECHO_MAX_M := 120.0
const METER_RANGE := 320.0     # 声级计感测声源的距离
const BARRIER_RANGE := 160.0   # 隔音板靠近声级计生效的距离
const NOISE_MIN_DB := 40.0
const NOISE_MAX_DB := 110.0
const NOISE_QUIET_DB := 50.0
const NOISE_NORMAL_DB := 70.0
const NOISE_LOUD_DB := 90.0
const BARRIER_MIN_DB := 10.0
const BARRIER_MAX_DB := 40.0
const MAX_SERIES := 120

const COL_WAVE := Color("#34D399")

var _fork_series: Array = []
var _bell_series: Array = []
var _echo_series: Array = []
var _noise_series: Array = []
# 会话观察标记（步骤自动判定）
var _saw_fork := false
var _saw_silent := false
var _saw_high_freq := false
var _saw_high_amp := false
var _saw_bell := false
var _saw_pumped := false
var _saw_vacuum := false
var _saw_restored := false
var _saw_echo := false
var _saw_echo_close := false
var _saw_echo_far := false
var _saw_echo_80 := false
var _saw_meter := false
var _saw_low := false
var _saw_loud := false
var _saw_barrier := false


func _on_reset() -> void:
	_fork_series.clear()
	_bell_series.clear()
	_echo_series.clear()
	_noise_series.clear()
	_clear_markers()


func _on_start() -> void:
	_fork_series.clear()
	_bell_series.clear()
	_echo_series.clear()
	_noise_series.clear()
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
	_saw_echo = false
	_saw_echo_close = false
	_saw_echo_far = false
	_saw_echo_80 = false
	_saw_meter = false
	_saw_low = false
	_saw_loud = false
	_saw_barrier = false


func live_props() -> bool:
	return true


func start_message() -> String:
	if _has_def("echo_wall"):
		return "开始记录回声数据：每 %.2f s 采样一次（t = 2s/v，v = 340 m/s）" % sample_interval
	if _has_def("noise_source") or _has_def("sound_meter"):
		return "开始记录噪声数据：每 %.2f s 采样一次（声级单位 dB）" % sample_interval
	return "开始记录声学数据：每 %.2f s 采样一次" % sample_interval


func _has_def(def_id: String) -> bool:
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == def_id:
			return true
	return false


func _first_def(def_id: String) -> ApparatusNode:
	for n in nodes:
		if n is ApparatusNode and (n as ApparatusNode).def_id == def_id:
			return n as ApparatusNode
	return null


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


## 附近（max_dist 内）最近的正在发声的声源：音叉发声 / 闹钟响铃 / 噪声源开启。
func _nearest_sounding(from: ApparatusNode, max_dist: float) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := max_dist
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var src := n as ApparatusNode
		if src == from:
			continue
		var sounding := false
		if src.def_id == "tuning_fork":
			sounding = bool(src.get_prop("striking", false))
		elif src.def_id == "bell_jar":
			sounding = bool(src.get_prop("ringing", false)) and not _bell_silent(_bell_air(src))
		elif src.def_id == "noise_source":
			sounding = bool(src.get_prop("on", false))
		if not sounding:
			continue
		var d := src.position.distance_to(from.position)
		if d <= best_d:
			best_d = d
			best = src
	return best


func _noise_source_level(node: ApparatusNode) -> float:
	return clampf(float(node.get_prop("level", NOISE_LOUD_DB)), NOISE_MIN_DB, NOISE_MAX_DB)


## 声源本身在近处的声级（dB）：音叉 20+50×振幅、闹钟 60+20·lg(空气)、噪声源直接取「声级」。
func _source_db(src: ApparatusNode) -> float:
	if src.def_id == "tuning_fork":
		return _fork_db(_fork_amp(src))
	if src.def_id == "bell_jar":
		return _bell_db(_bell_air(src))
	if src.def_id == "noise_source":
		return _noise_source_level(src)
	return 0.0


func _noise_level(db: float) -> String:
	if db < NOISE_QUIET_DB:
		return "安静"
	if db < NOISE_NORMAL_DB:
		return "一般"
	if db < NOISE_LOUD_DB:
		return "较吵"
	return "噪声超标"


func _echo_distance(wall: ApparatusNode) -> float:
	return clampf(float(wall.get_prop("distance", 30.0)), ECHO_MIN_M, ECHO_MAX_M)


func _barrier_reduction_at(center: ApparatusNode) -> float:
	var red := 0.0
	for n in nodes:
		if not (n is ApparatusNode):
			continue
		var b := n as ApparatusNode
		if b.def_id != "sound_barrier" or b == center:
			continue
		if b.position.distance_to(center.position) <= BARRIER_RANGE:
			red = maxf(red, clampf(float(b.get_prop("reduction", 25.0)), BARRIER_MIN_DB, BARRIER_MAX_DB))
	return red


## 回声状态：{wall, source, dist, time, db}；无声源或无回声墙返回 {}。
func _echo_state() -> Dictionary:
	var wall := _first_def("echo_wall")
	if wall == null:
		return {}
	var src := _nearest_sounding(wall, PX_RANGE)
	if src == null:
		return {}
	var d := _echo_distance(wall)
	return {
		"wall": wall,
		"source": src,
		"dist": d,
		"time": 2.0 * d / SOUND_SPEED,
		"db": maxf(0.0, _source_db(src) - ECHO_LOSS),
	}


## 声级计测量结果：{meter, source, raw, reduction, eff}；无声源返回 {}。
func _meter_state() -> Dictionary:
	var meter := _first_def("sound_meter")
	if meter == null:
		return {}
	return _meter_state_for(meter)


func _meter_state_for(meter: ApparatusNode) -> Dictionary:
	var src := _nearest_sounding(meter, METER_RANGE)
	if src == null:
		return {}
	var raw := _source_db(src)
	var red := _barrier_reduction_at(meter)
	return {
		"meter": meter,
		"source": src,
		"raw": raw,
		"reduction": red,
		"eff": maxf(0.0, raw - red),
	}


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
	if _has_def("echo_wall"):
		_sample_echo()
		return
	if _has_def("noise_source") or _has_def("sound_meter"):
		_sample_noise()
		return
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


func _sample_echo() -> void:
	var st := _echo_state()
	if st.is_empty():
		return
	var d := float(st.get("dist", 0.0))
	var t := float(st.get("time", 0.0))
	var db := float(st.get("db", 0.0))
	_push("回声距离", d, "m")
	_push("回声时间", t, "s")
	_push("回声响度", db, "dB")
	_echo_series.append(Vector2(d, t))
	if _echo_series.size() > MAX_SERIES:
		_echo_series.pop_front()
	_saw_echo = true
	if d < ECHO_NEAR_M:
		_saw_echo_close = true
	else:
		_saw_echo_far = true
		if d >= ECHO_FAR_M:
			_saw_echo_80 = true


func _sample_noise() -> void:
	var st := _meter_state()
	if st.is_empty():
		return
	var raw := float(st.get("raw", 0.0))
	var red := float(st.get("reduction", 0.0))
	var eff := float(st.get("eff", 0.0))
	_push("噪声源声级", raw, "dB")
	_push("隔音板衰减", red, "dB")
	_push("实测声级", eff, "dB")
	_noise_series.append(Vector2(raw, eff))
	if _noise_series.size() > MAX_SERIES:
		_noise_series.pop_front()
	_saw_meter = true
	if raw < NOISE_NORMAL_DB:
		_saw_low = true
	if raw >= NOISE_LOUD_DB and eff >= NOISE_LOUD_DB:
		_saw_loud = true
	if raw >= 85.0 and red > 0.0 and eff < raw:
		_saw_barrier = true


func series() -> Dictionary:
	if _has_def("echo_wall"):
		if _echo_series.size() < 2:
			return {}
		return {
			"title": "距离–回声时间图像",
			"unit": "s",
			"points": _echo_series.duplicate(),
			"color": Color("#0891B2"),
			"x_label": "距离",
			"x_unit": "m",
			"y_label": "回声时间",
		}
	if _has_def("noise_source") or _has_def("sound_meter"):
		if _noise_series.size() < 2:
			return {}
		return {
			"title": "噪声源声级–实测声级图像",
			"unit": "dB",
			"points": _noise_series.duplicate(),
			"color": Color("#0891B2"),
			"x_label": "噪声源声级",
			"x_unit": "dB",
			"y_label": "实测声级",
		}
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
		"echo_wall":
			return _echo_overlay(n)
		"sound_meter":
			return _meter_overlay(n)
		"noise_source":
			return _noise_overlay(n)
		"sound_barrier":
			return _barrier_overlay(n)
	return {}


func _echo_overlay(wall: ApparatusNode) -> Dictionary:
	var d := _echo_distance(wall)
	var src := _nearest_sounding(wall, PX_RANGE)
	if src == null:
		return {"readout": "距声源 %d m" % int(round(d)), "warning": "附近没有正在发声的声源（音叉 / 闹钟）"}
	var t := 2.0 * d / SOUND_SPEED
	var db := maxf(0.0, _source_db(src) - ECHO_LOSS)
	var out := {"readout": "距声源 %d m · 回声 %.2f s · %d dB" % [int(round(d)), t, int(round(db))]}
	if d < ECHO_NEAR_M:
		out["warning"] = "间隔不足 0.1 s，回声与原声混在一起"
	return out


func _meter_overlay(meter: ApparatusNode) -> Dictionary:
	var st := _meter_state_for(meter)
	if st.is_empty():
		return {"readout": "无声源", "warning": "把声源放在声级计附近（约 320 像素内）"}
	var eff := float(st.get("eff", 0.0))
	var red := float(st.get("reduction", 0.0))
	var txt := "%d dB · %s" % [int(round(eff)), _noise_level(eff)]
	if red > 0.0:
		txt += " · 降 %d dB" % int(round(red))
	var out := {"readout": txt}
	if eff >= NOISE_LOUD_DB:
		out["warning"] = "噪声超标（≥90 dB），注意保护听力"
	return out


func _noise_overlay(n: ApparatusNode) -> Dictionary:
	var lvl := _noise_source_level(n)
	if bool(n.get_prop("on", false)):
		var out := {"readout": "开启 · %d dB · %s" % [int(round(lvl)), _noise_level(lvl)]}
		if lvl >= NOISE_LOUD_DB:
			out["warning"] = "噪声超标（≥90 dB）"
		return out
	return {"readout": "关闭 · %d dB" % int(round(lvl))}


func _barrier_overlay(n: ApparatusNode) -> Dictionary:
	var red := clampf(float(n.get_prop("reduction", 25.0)), BARRIER_MIN_DB, BARRIER_MAX_DB)
	for m in nodes:
		if m is ApparatusNode and (m as ApparatusNode).def_id == "sound_meter" \
				and (m as ApparatusNode).position.distance_to(n.position) <= BARRIER_RANGE:
			return {"readout": "隔音板 · 遮蔽中 −%d dB" % int(round(red))}
	return {"readout": "隔音板 · 可降 %d dB" % int(round(red)), "warning": "放到声级计附近（约 160 像素内）生效"}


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
		"echo_ranging":
			out.append(_chk(_count_def(nodes_ctx, "tuning_fork") >= 1 and _count_def(nodes_ctx, "echo_wall") >= 1,
				"备齐音叉与回声墙（山崖）"))
			out.append(_chk(started and _saw_echo and _readings_count(readings, "回声时间") >= 1,
				"点击「运行」并打开音叉「发声」，观察回声到达时间"))
			out.append(_chk(_saw_echo_close and _saw_echo_far,
				"把距离调到 17 m 以下再调到 17 m 以上，比较回声能否与原声区分"))
			out.append(_chk(_saw_echo_80,
				"把距离调到 80 m：回声约 0.47 s 后到达，验证 t = 2s/v"))
			var echo_pts: Array = _echo_series if not _echo_series.is_empty() else _points_from_points(ctx)
			out.append(_chk(started and _distinct_x(echo_pts) >= 3 and readings.size() >= 9,
				"改变距离记录至少 3 组数据：在记录页查看「距离–回声时间」图像并导出报告"))
		"noise_control":
			out.append(_chk(_count_def(nodes_ctx, "noise_source") >= 1 and _count_def(nodes_ctx, "sound_meter") >= 1
				and _count_def(nodes_ctx, "sound_barrier") >= 1,
				"备齐噪声源（电铃）、声级计与隔音板"))
			out.append(_chk(started and _saw_meter and _saw_loud,
				"点击「运行」并打开噪声源「开启」：声级计读数 ≥ 90 dB，噪声超标"))
			out.append(_chk(_saw_low,
				"把噪声源声级调到 70 dB 以下：声级计等级变为「一般」或「安静」"))
			out.append(_chk(_saw_barrier,
				"把声级调回 90 dB 左右，把隔音板放到声级计附近（约 160 像素内）：读数下降"))
			var noise_pts: Array = _noise_series if not _noise_series.is_empty() else _points_from_points(ctx)
			out.append(_chk(started and _distinct_points(noise_pts) >= 3 and readings.size() >= 9,
				"在记录页查看「噪声源声级–实测声级」图像并导出实验报告"))
	return out


func _distinct_x(pts: Array) -> int:
	var seen: Array = []
	for p in pts:
		if not (p is Vector2):
			continue
		var x := snappedf((p as Vector2).x, 0.1)
		if not seen.has(x):
			seen.append(x)
	return seen.size()


func _distinct_points(pts: Array) -> int:
	var seen: Array = []
	for p in pts:
		if not (p is Vector2):
			continue
		var key := Vector2(snappedf((p as Vector2).x, 0.1), snappedf((p as Vector2).y, 0.1))
		if not seen.has(key):
			seen.append(key)
	return seen.size()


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
