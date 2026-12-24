class_name LabSolver
extends RefCounted
## 模拟求解器基类 / 接口约定（P1 起）：学科模块实现 _on_start/_step/_sample/overlay_for，
## 通用实验台只通过本类驱动运行、暂停、单步、重置与数据记录。

signal readings_changed

const MAX_READINGS := 120

var module: LabModule
var experiment: Dictionary = {}
var nodes: Array = []
var running := false
var time := 0.0
var sample_interval := 0.25

var _readings: Array = []
var _accum := 0.0
var _started_once := false


func setup(p_module: LabModule, p_experiment: Dictionary, p_nodes: Array) -> void:
	module = p_module
	experiment = p_experiment
	nodes = p_nodes
	reset()


func reset() -> void:
	running = false
	time = 0.0
	_accum = 0.0
	_started_once = false
	_readings.clear()
	_on_reset()
	readings_changed.emit()


func start() -> void:
	if nodes.is_empty():
		running = false
		return
	if not _started_once:
		_on_start()
		_started_once = true
	running = true


func pause() -> void:
	running = false


func step(delta: float) -> void:
	if not running:
		return
	_advance(minf(delta, 0.05))


func step_once(dt: float = 0.05) -> void:
	if nodes.is_empty():
		return
	if not _started_once:
		_on_start()
		_started_once = true
	_advance(dt)


## 求解器是否已经真正开始过（首次 start / step_once 之后为 true；决定叠加层是否可见）。
func has_started() -> bool:
	return _started_once


func readings() -> Array:
	return _readings


## 简易图表数据：{"title","unit","points":Array[Vector2],"color"}；无数据返回 {}。
func series() -> Dictionary:
	return {}


## 某器材的叠加显示信息：{"readout": String, "warning": String, "vectors": Array}。
func overlay_for(_node) -> Dictionary:
	return {}


## 运行时提示文案（通用层不区分学科，由求解器按自身语义给出）。
func start_message() -> String:
	return "开始模拟：每 %.2f s 采样一次" % sample_interval


## 求解器是否实时读取器材属性（为 true 时实验台改参数不会中断运行，如化学现象直接跟随内容变化）。
func live_props() -> bool:
	return false


## 实时模式下属性或导线变化时的重算入口（v0.20.0）：默认按新参数重置求解器，并保持原来的运行 / 暂停状态；
## 静态电路等覆写为原地重算，不重置计时与运行状态。节点数量变化由 LabPage 重建求解器处理。
func refresh_live() -> void:
	var was_running := running
	reset()
	if was_running:
		start()


func _advance(dt: float) -> void:
	time += dt
	_step(dt)
	_accum += dt
	if _accum >= sample_interval:
		_accum = 0.0
		_sample()
		readings_changed.emit()


func _push(item: String, value: float, unit: String) -> void:
	_readings.append({"t": snappedf(time, 0.01), "item": item, "value": value, "unit": unit})
	if _readings.size() > MAX_READINGS:
		_readings.pop_front()


func _on_reset() -> void:
	pass


func _on_start() -> void:
	pass


func _step(_dt: float) -> void:
	pass


func _sample() -> void:
	pass
