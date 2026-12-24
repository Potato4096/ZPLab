class_name ZPHistory
extends RefCounted
## 命令式撤销 / 重做栈：record(label, redo_fn, undo_fn) 入栈并执行。

signal changed

const MAX_STEPS := 100

var _undo: Array[Dictionary] = []
var _redo: Array[Dictionary] = []
var _applying := false


func record(label: String, redo: Callable, undo: Callable) -> void:
	if _applying:
		return
	_applying = true
	redo.call()
	_applying = false
	_redo.clear()
	_undo.append({"label": label, "redo": redo, "undo": undo})
	if _undo.size() > MAX_STEPS:
		_undo.pop_front()
	changed.emit()


func undo() -> String:
	if _undo.is_empty():
		return ""
	var step: Dictionary = _undo.pop_back()
	_applying = true
	(step["undo"] as Callable).call()
	_applying = false
	_redo.append(step)
	changed.emit()
	return str(step["label"])


func redo() -> String:
	if _redo.is_empty():
		return ""
	var step: Dictionary = _redo.pop_back()
	_applying = true
	(step["redo"] as Callable).call()
	_applying = false
	_undo.append(step)
	changed.emit()
	return str(step["label"])


func can_undo() -> bool:
	return not _undo.is_empty()


func can_redo() -> bool:
	return not _redo.is_empty()


func undo_label() -> String:
	return "" if _undo.is_empty() else str(_undo.back()["label"])


func redo_label() -> String:
	return "" if _redo.is_empty() else str(_redo.back()["label"])


func clear() -> void:
	_undo.clear()
	_redo.clear()
	changed.emit()
