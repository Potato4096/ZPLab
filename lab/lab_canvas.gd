class_name LabCanvas
extends Control
## 实验台画布：网格 / 缩放平移 / 选择 / 拖动吸附 / 接收器材卡片拖放 / 序列化。

signal selection_changed(node)
signal apparatus_count_changed(count: int)
signal zoom_changed(zoom: float)
signal drag_finished(node, from_pos: Vector2, to_pos: Vector2)
signal node_moved(node)
signal apparatus_dropped(def_id: String, world_pos: Vector2)
signal reagent_dropped(reagent_id: String, world_pos: Vector2)
signal wire_requested(from_node, from_terminal: String, to_node, to_terminal: String)
signal wire_remove_requested(wire: Dictionary)
signal wires_changed(count: int)

const WIRE_COLOR := Color("#334155")
const WIRE_SELECT_RADIUS := 10.0

const MIN_ZOOM := 0.4
const MAX_ZOOM := 2.2
const GRID_MINOR := 32.0
const GRID_MAJOR := 160.0
const SNAP_STEP := 8.0

var module: LabModule
var world: Node2D
var tool := "select" # select | pan | wire
var grid_visible := true
var snap_enabled := true

var wires: Array = [] # [{from_node, from_terminal, to_node, to_terminal}]
var _pending_terminal: Dictionary = {}
var _wire_preview := Vector2.ZERO
var _hover_node: ApparatusNode
var _hover_term := ""

## 自由沙盘（v0.22.0）：可倾倒配对提示与倒液动画状态。
var pour_hint: Dictionary = {}
var _pour_from: ApparatusNode
var _pour_to: ApparatusNode
var _pour_t := 0.0
var _pour_dur := 0.72
var _pour_active := false
var _pour_tween: Tween

var _zoom := 1.0
var _pan := Vector2.ZERO
var _selected: ApparatusNode
var _dragging_node: ApparatusNode
var _drag_offset := Vector2.ZERO
var _drag_start := Vector2.ZERO
var _drag_moved := false
var _panning := false
var _pan_last := Vector2.ZERO


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	clip_contents = true
	world = Node2D.new()
	world.name = "World"
	add_child(world)
	world.position = size * 0.5
	resized.connect(_on_resized)
	set_process_input(true)
	set_process(false)


## 自由沙盘（v0.22.0）：抛入当前最近的倾倒配对（{} 清除）。
func set_pour_hint(pair: Dictionary) -> void:
	var a = pair.get("source")
	var b = pair.get("target")
	if a == pour_hint.get("source") and b == pour_hint.get("target"):
		return
	if a != null and b != null:
		pour_hint = {"source": a, "target": b}
	else:
		pour_hint = {}
	queue_redraw()


func is_dragging() -> bool:
	return _dragging_node != null


## 播放倾倒动画：源容器向目标倾斜，同时绘制流向目标口的液流。
func play_pour(src, tgt) -> void:
	if src == null or tgt == null or not is_instance_valid(src) or not is_instance_valid(tgt):
		return
	if _pour_tween != null and _pour_tween.is_valid():
		_pour_tween.kill()
	if _pour_from != null and is_instance_valid(_pour_from):
		_pour_from.rotation = 0.0
	_pour_from = src as ApparatusNode
	_pour_to = tgt as ApparatusNode
	_pour_t = 0.0
	_pour_dur = 0.72
	_pour_active = true
	set_process(true)
	raise_node(_pour_from)
	var dir := signf(_pour_to.position.x - _pour_from.position.x)
	if absf(dir) < 0.1:
		dir = 1.0
	_pour_tween = create_tween()
	_pour_tween.tween_property(_pour_from, "rotation", 0.46 * dir, 0.2).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	_pour_tween.tween_interval(0.28)
	_pour_tween.tween_property(_pour_from, "rotation", 0.0, 0.22).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	queue_redraw()


func _process(delta: float) -> void:
	if not _pour_active:
		return
	_pour_t += delta
	if _pour_t >= _pour_dur:
		_finish_pour()
	queue_redraw()


func _finish_pour() -> void:
	_pour_active = false
	_pour_t = 0.0
	if _pour_from != null and is_instance_valid(_pour_from):
		_pour_from.rotation = 0.0
	_pour_from = null
	_pour_to = null
	set_process(false)
	queue_redraw()


func _on_resized() -> void:
	_update_transform()
	queue_redraw()


func _update_transform() -> void:
	if world != null:
		world.position = size * 0.5 + _pan
		world.scale = Vector2(_zoom, _zoom)


func screen_to_world(screen_pos: Vector2) -> Vector2:
	return (screen_pos - world.position) / _zoom


func world_to_screen(world_pos: Vector2) -> Vector2:
	return world_pos * _zoom + world.position


func snap(value: Vector2) -> Vector2:
	if not snap_enabled:
		return value
	return Vector2(roundf(value.x / SNAP_STEP) * SNAP_STEP, roundf(value.y / SNAP_STEP) * SNAP_STEP)


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		_handle_mouse_button(event)
	elif event is InputEventMouseMotion:
		_handle_mouse_motion(event)


func _handle_mouse_button(event: InputEventMouseButton) -> void:
	var p := event.position
	if event.button_index == MOUSE_BUTTON_RIGHT:
		# v0.24.0 修复：任意工具下右键点击导线即可删除
		if event.pressed:
			var hit_wire := _wire_at_screen(p)
			if not hit_wire.is_empty():
				wire_remove_requested.emit(hit_wire)
				accept_event()
		return
	if event.button_index == MOUSE_BUTTON_WHEEL_UP or event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
		if event.pressed:
			var factor := 1.1 if event.button_index == MOUSE_BUTTON_WHEEL_UP else 1.0 / 1.1
			zoom_at(p, _zoom * factor)
			accept_event()
		return
	if event.button_index == MOUSE_BUTTON_MIDDLE:
		_panning = event.pressed
		_pan_last = p
		mouse_default_cursor_shape = Control.CURSOR_DRAG if _panning else Control.CURSOR_ARROW
		accept_event()
		return
	if event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			if tool == "wire":
				_handle_wire_click(p)
				accept_event()
				return
			if tool == "pan":
				_panning = true
				_pan_last = p
				mouse_default_cursor_shape = Control.CURSOR_DRAG
				accept_event()
				return
			var wp := screen_to_world(p)
			var hit := _node_at(wp)
			if hit != null:
				_select(hit)
				_dragging_node = hit
				_drag_start = hit.position
				_drag_offset = wp - hit.position
				_drag_moved = false
				raise_node(hit)
			else:
				_select(null)
			accept_event()
		else:
			if _panning and tool == "pan":
				_panning = false
				mouse_default_cursor_shape = Control.CURSOR_ARROW
				accept_event()
				return
			if _dragging_node != null:
				var node := _dragging_node
				_dragging_node = null
				if _drag_moved and node.position != _drag_start:
					drag_finished.emit(node, _drag_start, node.position)
				accept_event()


func _handle_mouse_motion(event: InputEventMouseMotion) -> void:
	if _panning:
		_pan += event.position - _pan_last
		_pan_last = event.position
		_update_transform()
		queue_redraw()
		return
	if tool == "wire":
		_wire_preview = screen_to_world(event.position)
		_update_wire_hover(event.position)
		queue_redraw()
		return
	if _dragging_node != null and is_instance_valid(_dragging_node):
		var wp := screen_to_world(event.position)
		var target := snap(wp - _drag_offset)
		if target != _dragging_node.position:
			_dragging_node.position = target
			queue_redraw()
			node_moved.emit(_dragging_node)
			if not _drag_moved and target != _drag_start:
				_drag_moved = true


func zoom_at(screen_pos: Vector2, new_zoom: float) -> void:
	var z := clampf(new_zoom, MIN_ZOOM, MAX_ZOOM)
	if is_equal_approx(z, _zoom):
		return
	var anchor := screen_to_world(screen_pos)
	_zoom = z
	# 保持指针下的世界点不动
	_pan = screen_pos - size * 0.5 - anchor * _zoom
	_update_transform()
	queue_redraw()
	zoom_changed.emit(_zoom)


func zoom_in() -> void:
	zoom_at(size * 0.5, _zoom * 1.15)


func zoom_out() -> void:
	zoom_at(size * 0.5, _zoom / 1.15)


func reset_view() -> void:
	_zoom = 1.0
	_pan = Vector2.ZERO
	_update_transform()
	queue_redraw()
	zoom_changed.emit(_zoom)


func fit_view() -> void:
	var nodes := get_nodes()
	if nodes.is_empty():
		reset_view()
		return
	var min_p := Vector2(INF, INF)
	var max_p := Vector2(-INF, -INF)
	for n in nodes:
		min_p = min_p.min(n.position - n.size * 0.5)
		max_p = max_p.max(n.position + n.size * 0.5)
	var content := max_p - min_p + Vector2(120, 140)
	var z := clampf(min(size.x / max(content.x, 1.0), size.y / max(content.y, 1.0)), MIN_ZOOM, MAX_ZOOM)
	_zoom = z
	var center := (min_p + max_p) * 0.5
	_pan = -center * _zoom
	_update_transform()
	queue_redraw()
	zoom_changed.emit(_zoom)


func get_zoom() -> float:
	return _zoom


func set_grid_visible(v: bool) -> void:
	grid_visible = v
	queue_redraw()


func set_snap_enabled(v: bool) -> void:
	snap_enabled = v


func set_tool(t: String) -> void:
	tool = t
	if t != "wire":
		_cancel_pending_wire()
	else:
		_select(null)
	mouse_default_cursor_shape = Control.CURSOR_DRAG if t == "pan" else (Control.CURSOR_CROSS if t == "wire" else Control.CURSOR_ARROW)
	queue_redraw()


# --------------------------------------------------------------------------
# 端子连线（简化插槽模型）：点击一个接线柱，再点击另一个接线柱建立导线
# --------------------------------------------------------------------------
func _cancel_pending_wire() -> void:
	if not _pending_terminal.is_empty():
		var n = _pending_terminal.get("node")
		if n != null and is_instance_valid(n):
			n.set_terminal_highlight("")
	_pending_terminal = {}
	queue_redraw()


## v0.24.0：连线工具悬停接线柱高亮（提示可吸附的端点）。
func _update_wire_hover(p: Vector2) -> void:
	var wp := screen_to_world(p)
	var hn: ApparatusNode = null
	var ht := ""
	for n in get_nodes():
		var t := n.hit_terminal(wp, 16.0 / maxf(_zoom, 0.01))
		if t != "":
			hn = n
			ht = t
			break
	if hn == _hover_node and ht == _hover_term:
		return
	var pending_node = _pending_terminal.get("node")
	if _hover_node != null and is_instance_valid(_hover_node) and _hover_node != pending_node:
		_hover_node.set_terminal_highlight("")
	_hover_node = hn
	_hover_term = ht
	if hn != null:
		hn.set_terminal_highlight(ht)
	elif pending_node != null and is_instance_valid(pending_node):
		pending_node.set_terminal_highlight(str(_pending_terminal.get("terminal", "")))


func _handle_wire_click(p: Vector2) -> void:
	var wp := screen_to_world(p)
	var hit_node: ApparatusNode = null
	var hit_term := ""
	for n in get_nodes():
		var t := n.hit_terminal(wp, 16.0 / maxf(_zoom, 0.01))
		if t != "":
			hit_node = n
			hit_term = t
			break
	if hit_node == null:
		_cancel_pending_wire()
		return
	if _pending_terminal.is_empty():
		_pending_terminal = {"node": hit_node, "terminal": hit_term}
		hit_node.set_terminal_highlight(hit_term)
		queue_redraw()
		return
	var from_node = _pending_terminal.get("node")
	var from_term := str(_pending_terminal.get("terminal", ""))
	_cancel_pending_wire()
	if from_node != null and is_instance_valid(from_node) and not (from_node == hit_node and from_term == hit_term):
		wire_requested.emit(from_node, from_term, hit_node, hit_term)


func _live_wire(w: Dictionary) -> bool:
	var a = w.get("from_node")
	var b = w.get("to_node")
	if a == null or b == null or not is_instance_valid(a) or not is_instance_valid(b):
		return false
	return a.get_parent() == world and b.get_parent() == world


func get_live_wires() -> Array:
	var out: Array = []
	for w in wires:
		if _live_wire(w):
			out.append(w)
	return out


func has_wire(from_node: ApparatusNode, from_terminal: String, to_node: ApparatusNode, to_terminal: String) -> bool:
	for w in wires:
		var same: bool = (w["from_node"] == from_node and w["from_terminal"] == from_terminal and w["to_node"] == to_node and w["to_terminal"] == to_terminal) \
			or (w["from_node"] == to_node and w["from_terminal"] == to_terminal and w["to_node"] == from_node and w["to_terminal"] == from_terminal)
		if same:
			return true
	return false


func insert_wire(wire: Dictionary) -> bool:
	if wire.is_empty():
		return false
	for w in wires:
		if is_same(w, wire) or w == wire:
			return false
	wires.append(wire)
	queue_redraw()
	wires_changed.emit(get_live_wires().size())
	return true


func cancel_pending_wire() -> void:
	_cancel_pending_wire()


func add_wire(from_node: ApparatusNode, from_terminal: String, to_node: ApparatusNode, to_terminal: String) -> Dictionary:
	if from_node == null or to_node == null or not is_instance_valid(from_node) or not is_instance_valid(to_node):
		return {}
	if from_node == to_node and from_terminal == to_terminal:
		return {}
	if has_wire(from_node, from_terminal, to_node, to_terminal):
		return {}
	var wire := {
		"from_node": from_node, "from_terminal": from_terminal,
		"to_node": to_node, "to_terminal": to_terminal,
	}
	wires.append(wire)
	queue_redraw()
	wires_changed.emit(get_live_wires().size())
	return wire


func remove_wire(wire: Dictionary) -> bool:
	var idx := -1
	for i in wires.size():
		if is_same(wires[i], wire) or wires[i] == wire:
			idx = i
			break
	if idx == -1:
		return false
	wires.remove_at(idx)
	queue_redraw()
	wires_changed.emit(get_live_wires().size())
	return true


func wire_count() -> int:
	return get_live_wires().size()


func clear_wires() -> void:
	_cancel_pending_wire()
	if wires.is_empty():
		return
	wires.clear()
	queue_redraw()
	wires_changed.emit(0)


func serialize_wires() -> Array:
	var nodes := get_nodes()
	var out: Array = []
	for w in get_live_wires():
		var i := nodes.find(w["from_node"])
		var j := nodes.find(w["to_node"])
		if i < 0 or j < 0:
			continue
		out.append({
			"from": i, "from_terminal": str(w["from_terminal"]),
			"to": j, "to_terminal": str(w["to_terminal"]),
		})
	return out


func _wire_at_screen(p: Vector2) -> Dictionary:
	for i in range(wires.size() - 1, -1, -1):
		var w: Dictionary = wires[i]
		if not _live_wire(w):
			continue
		var a := world_to_screen(w["from_node"].terminal_world(str(w["from_terminal"])))
		var b := world_to_screen(w["to_node"].terminal_world(str(w["to_terminal"])))
		if _dist_point_segment(p, a, b) <= WIRE_SELECT_RADIUS:
			return w
	return {}


func _dist_point_segment(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var len2 := ab.length_squared()
	if len2 < 0.0001:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / len2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


# --------------------------------------------------------------------------
# 器材节点管理
# --------------------------------------------------------------------------
func get_nodes() -> Array[ApparatusNode]:
	var out: Array[ApparatusNode] = []
	if world == null:
		return out
	for c in world.get_children():
		if c is ApparatusNode:
			out.append(c)
	return out


func get_selected() -> ApparatusNode:
	return _selected


func make_node(def_id: String, pos: Vector2, props: Dictionary = {}) -> ApparatusNode:
	var def: Dictionary = {}
	if module != null:
		def = module.find_apparatus(def_id)
	if def.is_empty():
		return null
	var node := ApparatusNode.new()
	node.setup(def, props)
	node.position = snap(pos)
	return node


func attach_node(node: ApparatusNode) -> void:
	if node == null:
		return
	if node.get_parent() != world:
		world.add_child(node)
	node.play_pop_in()
	queue_redraw()
	apparatus_count_changed.emit(get_nodes().size())


func detach_node(node: ApparatusNode) -> void:
	if node == null or not is_instance_valid(node):
		return
	if not _pending_terminal.is_empty() and _pending_terminal.get("node") == node:
		_cancel_pending_wire()
	else:
		node.set_terminal_highlight("")
	if node.get_parent() == world:
		world.remove_child(node)
	if _selected == node:
		_select(null)
	queue_redraw()
	apparatus_count_changed.emit(get_nodes().size())
	wires_changed.emit(get_live_wires().size())


func add_apparatus(def_id: String, pos: Vector2, props: Dictionary = {}) -> ApparatusNode:
	var node := make_node(def_id, pos, props)
	if node == null:
		return null
	attach_node(node)
	return node


func remove_node(node: ApparatusNode) -> void:
	if node == null or not is_instance_valid(node):
		return
	detach_node(node)
	node.queue_free()


func move_node_to(node: ApparatusNode, pos: Vector2) -> void:
	if node == null or not is_instance_valid(node):
		return
	node.position = pos
	queue_redraw()


func duplicate_node(node: ApparatusNode) -> ApparatusNode:
	if node == null or module == null:
		return null
	var def: Dictionary = module.find_apparatus(node.def_id)
	if def.is_empty():
		return null
	var copy := ApparatusNode.new()
	copy.setup(def, node.props.duplicate())
	copy.position = snap(node.position + Vector2(32, 32))
	return copy


func raise_node(node: ApparatusNode) -> void:
	if node == null or node.get_parent() != world:
		return
	world.move_child(node, world.get_child_count() - 1)


func select_node(node: ApparatusNode) -> void:
	_select(node)


func _select(node: ApparatusNode) -> void:
	if _selected == node:
		return
	if _selected != null and is_instance_valid(_selected):
		_selected.set_selected(false)
	_selected = node
	if _selected != null:
		_selected.set_selected(true)
	selection_changed.emit(_selected)
	queue_redraw()


func _node_at(world_pos: Vector2) -> ApparatusNode:
	var nodes := get_nodes()
	for i in range(nodes.size() - 1, -1, -1):
		if nodes[i].hit_test(world_pos):
			return nodes[i]
	return null


func serialize() -> Array:
	var out: Array = []
	for n in get_nodes():
		out.append(n.serialize())
	return out


func clear() -> void:
	_select(null)
	_cancel_pending_wire()
	var had_wires := not wires.is_empty()
	wires.clear()
	for n in get_nodes():
		world.remove_child(n)
		n.queue_free()
	queue_redraw()
	apparatus_count_changed.emit(0)
	if had_wires:
		wires_changed.emit(0)


func restore(snapshot: Array, wire_snapshot: Array = []) -> void:
	clear()
	if module == null:
		return
	var added: Array = []
	for item in snapshot:
		if not (item is Dictionary):
			continue
		var raw_pos: Variant = item.get("pos", Vector2.ZERO)
		var pos := Vector2.ZERO
		if raw_pos is Vector2:
			pos = raw_pos
		elif raw_pos is Array and (raw_pos as Array).size() >= 2:
			var pos_arr: Array = raw_pos
			pos = Vector2(float(pos_arr[0]), float(pos_arr[1]))
		var props: Dictionary = item.get("props", {})
		var node := add_apparatus(str(item.get("def", "")), pos, props)
		if node != null:
			added.append(node)
	for w in wire_snapshot:
		if not (w is Dictionary):
			continue
		var wd := w as Dictionary
		var i := int(wd.get("from", -1))
		var j := int(wd.get("to", -1))
		if i < 0 or j < 0 or i >= added.size() or j >= added.size():
			continue
		var a: ApparatusNode = added[i]
		var b: ApparatusNode = added[j]
		var ft := str(wd.get("from_terminal", ""))
		var tt := str(wd.get("to_terminal", ""))
		if a.terminal_has(ft) and b.terminal_has(tt):
			add_wire(a, ft, b, tt)
	_select(null)
	apparatus_count_changed.emit(get_nodes().size())
	wires_changed.emit(get_live_wires().size())


# --------------------------------------------------------------------------
# 拖放接收（来自左侧器材卡片）
# --------------------------------------------------------------------------
func _can_drop_data(at_position: Vector2, data: Variant) -> bool:
	if not (data is Dictionary):
		return false
	var kind := str(data.get("kind", ""))
	return kind == "apparatus_def" or kind == "reagent"


func _drop_data(at_position: Vector2, data: Variant) -> void:
	if not _can_drop_data(at_position, data):
		return
	var kind := str(data.get("kind", ""))
	if kind == "reagent":
		reagent_dropped.emit(str(data.get("id", "")), screen_to_world(at_position))
	else:
		apparatus_dropped.emit(str(data.get("id", "")), screen_to_world(at_position))


# --------------------------------------------------------------------------
# 自绘：画布底色、网格、空状态提示
# --------------------------------------------------------------------------
func _draw() -> void:
	var sb := StyleBoxFlat.new()
	sb.bg_color = ZPPalette.CANVAS_BG
	sb.border_color = ZPPalette.BORDER_STRONG
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(ZPPalette.RADIUS_CANVAS)
	sb.anti_aliasing = true
	draw_style_box(sb, Rect2(Vector2.ZERO, size))

	if grid_visible:
		_draw_grid()

	_draw_wires()
	_draw_pour_hint()
	_draw_pour_stream()

	if world != null and get_nodes().is_empty() and not _is_dragging_type():
		_draw_empty_state()


func _draw_pour_hint() -> void:
	var src = pour_hint.get("source")
	var tgt = pour_hint.get("target")
	if src == null or tgt == null or not is_instance_valid(src) or not is_instance_valid(tgt):
		return
	var a := world_to_screen(SandboxRules.mouth_world(src))
	var b := world_to_screen(SandboxRules.mouth_world(tgt))
	draw_dashed_line(a, b, Color(0.96, 0.62, 0.04, 0.85), 2.6, 8.0, true)
	draw_circle(a, 4.5, ZPPalette.AMBER_SOFT_2)
	draw_arc(a, 4.5, 0.0, TAU, 18, ZPPalette.AMBER, 2.0, true)
	var dir := (b - a).normalized()
	if dir.length() > 0.01:
		var side := Vector2(-dir.y, dir.x)
		var base := b - dir * 10.0
		draw_colored_polygon(PackedVector2Array([b, base + side * 5.0, base - side * 5.0]), Color(0.96, 0.62, 0.04, 0.9))


func _draw_pour_stream() -> void:
	if not _pour_active or _pour_from == null or _pour_to == null:
		return
	if not is_instance_valid(_pour_from) or not is_instance_valid(_pour_to):
		return
	var t := clampf(_pour_t / _pour_dur, 0.0, 1.0)
	if t < 0.10 or t > 0.88:
		return
	var alpha := clampf(minf((t - 0.10) * 9.0, (0.88 - t) * 9.0), 0.0, 1.0)
	var spout := _pour_from.position + Vector2(0.0, -_pour_from.size.y * 0.42 * _pour_from.scale.y).rotated(_pour_from.rotation)
	var p0 := world_to_screen(spout)
	var p1 := world_to_screen(SandboxRules.mouth_world(_pour_to) + Vector2(0.0, 8.0))
	var ctrl := p0 + Vector2(0.0, 54.0 * _zoom)
	var color := Color("#93C5FD")
	# 自由沙盘（A5）：试剂瓶倾倒时液流颜色取瓶内药品的颜色
	if _pour_from.def.has("bottle_of") and module != null:
		var r: Dictionary = module.find_reagent(str(_pour_from.def.get("bottle_of", "")))
		if r.has("color"):
			color = r.get("color", color)
	var chem: Dictionary = (_pour_from.solver_overlay as Dictionary).get("chem", {})
	var fx := str(chem.get("effect", ""))
	if chem.has("color") and fx != "solid" and fx != "metal" and fx != "lamp":
		color = chem.get("color", color)
	var pts := PackedVector2Array()
	for i in 17:
		var u := float(i) / 16.0
		var q := p0.lerp(ctrl, u)
		pts.append(q.lerp(ctrl.lerp(p1, u), u))
	draw_polyline(pts, Color(1, 1, 1, 0.35 * alpha), 6.0, true)
	draw_polyline(pts, Color(color.r, color.g, color.b, 0.9 * alpha), 3.4, true)
	for k in 3:
		var u2 := fposmod(t * 2.4 + float(k) * 0.33, 1.0)
		var q2 := p0.lerp(ctrl, u2)
		var pos := q2.lerp(ctrl.lerp(p1, u2), u2)
		draw_circle(pos, 3.6 + 0.6 * float(k % 2), Color(color.r, color.g, color.b, 0.92 * alpha))


func _draw_wires() -> void:
	if world == null:
		return
	for w in get_live_wires():
		var a: Vector2 = w["from_node"].terminal_world(str(w["from_terminal"]))
		var b: Vector2 = w["to_node"].terminal_world(str(w["to_terminal"]))
		var pa := world_to_screen(a)
		var pb := world_to_screen(b)
		draw_line(pa + Vector2(0, 2.0), pb + Vector2(0, 2.0), Color(0.06, 0.1, 0.17, 0.14), 5.6, true)
		draw_line(pa, pb, WIRE_COLOR, 3.2, true)
		draw_line(pa - Vector2(0, 0.8), pb - Vector2(0, 0.8), Color(1, 1, 1, 0.22), 1.0, true)
	if not _pending_terminal.is_empty():
		var pn = _pending_terminal.get("node")
		if pn != null and is_instance_valid(pn):
			var from_s := world_to_screen(pn.terminal_world(str(_pending_terminal.get("terminal", ""))))
			var to_s := world_to_screen(_wire_preview)
			draw_dashed_line(from_s, to_s, ZPPalette.AMBER, 2.4, 7.0, true)
			draw_circle(to_s, 4.0, ZPPalette.AMBER_SOFT)
			draw_arc(to_s, 4.0, 0.0, TAU, 16, ZPPalette.AMBER_DARK, 1.8, true)


func _is_dragging_type() -> bool:
	return _dragging_node != null


func _draw_grid() -> void:
	if world == null:
		return
	var m := 2.0
	var ox := world.position.x
	var oy := world.position.y
	var minor_step := GRID_MINOR * _zoom
	var major_step := GRID_MAJOR * _zoom
	var major_every := int(GRID_MAJOR / GRID_MINOR)
	if minor_step >= 12.0:
		var x := ox + floorf((m - ox) / minor_step) * minor_step
		while x < size.x - m:
			if x > m and int(roundf((x - ox) / minor_step)) % major_every != 0:
				draw_line(Vector2(x, m), Vector2(x, size.y - m), ZPPalette.GRID_MINOR, 1.0)
			x += minor_step
		var y := oy + floorf((m - oy) / minor_step) * minor_step
		while y < size.y - m:
			if y > m and int(roundf((y - oy) / minor_step)) % major_every != 0:
				draw_line(Vector2(m, y), Vector2(size.x - m, y), ZPPalette.GRID_MINOR, 1.0)
			y += minor_step
	if major_step >= 16.0:
		var mx := ox + floorf((m - ox) / major_step) * major_step
		while mx < size.x - m:
			if mx > m:
				draw_line(Vector2(mx, m), Vector2(mx, size.y - m), ZPPalette.GRID_MAJOR, 1.0)
			mx += major_step
		var my := oy + floorf((m - oy) / major_step) * major_step
		while my < size.y - m:
			if my > m:
				draw_line(Vector2(m, my), Vector2(size.x - m, my), ZPPalette.GRID_MAJOR, 1.0)
			my += major_step


func _draw_empty_state() -> void:
	var w := 330.0
	var h := 118.0
	var rect := Rect2(Vector2((size.x - w) * 0.5, (size.y - h) * 0.5), Vector2(w, h))
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(1, 1, 1, 0.88)
	sb.border_color = ZPPalette.BORDER_STRONG
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(16)
	sb.anti_aliasing = true
	draw_style_box(sb, rect)

	var font_b := ZpTheme.cached_font(600)
	var font_r := ZpTheme.cached_font(400)
	var t1 := "从左侧拖入器材开始实验"
	var w1 := font_b.get_string_size(t1, HORIZONTAL_ALIGNMENT_LEFT, -1, 15).x
	draw_string(font_b, Vector2(rect.position.x + (w - w1) * 0.5, rect.position.y + 50), t1, HORIZONTAL_ALIGNMENT_LEFT, -1, 15, ZPPalette.TEXT_2)
	var t2 := "也可以直接点击器材卡片添加"
	var w2 := font_r.get_string_size(t2, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x
	draw_string(font_r, Vector2(rect.position.x + (w - w2) * 0.5, rect.position.y + 76), t2, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, ZPPalette.TEXT_3)
