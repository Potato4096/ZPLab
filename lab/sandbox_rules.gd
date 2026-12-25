class_name SandboxRules
extends RefCounted
## 自由沙盘空间关系规则（通用层，v0.22.0）：容器靠近可倾倒、酒精灯加热对准 / 吸附、道具命中物品。
## 只依赖节点位置与 size 等几何信息，不依赖具体学科；是否真的能转移 / 反应由学科模块决定。

const POUR_RANGE := 235.0        # 两容器口部距离（世界 px）内出现「倾倒」按钮
const POUR_MAX_DY := 115.0       # 口部高度差过大不判定为倾倒
const LAMP_DROP_DX := 125.0      # 拖放容器到酒精灯附近的水平容差
const LAMP_DROP_TOP := -175.0    # 容器中心相对灯中心的纵向范围（上方，px）
const LAMP_DROP_BOTTOM := 20.0
const TOOL_HIT_RADIUS := 78.0    # 道具拖放命中目标的额外半径（世界 px）


static func _node(n: Variant) -> ApparatusNode:
	if n != null and is_instance_valid(n) and n is ApparatusNode:
		return n as ApparatusNode
	return null


static func is_pour_source(n: Variant) -> bool:
	var node := _node(n)
	if node == null or not node.props.has("content"):
		return false
	if not bool(node.def.get("can_pour", true)):
		return false
	# v0.27.0：集气瓶内气体（gas:<气体名>）不能像液体一样倾倒转移
	var st := str(node.get_prop("content", ""))
	if st.begins_with("gas:"):
		return false
	return true


static func is_pour_target(n: Variant) -> bool:
	var node := _node(n)
	if node == null or not node.props.has("content"):
		return false
	return bool(node.def.get("can_receive", true))


## 容器口部世界坐标（顶部中心附近，液体倒出点）。
static func mouth_world(n: Variant) -> Vector2:
	var node := _node(n)
	if node == null:
		return Vector2.ZERO
	return node.position + Vector2(0.0, -node.size.y * 0.5 + 14.0) * node.scale


## 源 → 目标倾倒匹配分（< 0 表示不满足倾倒关系）：靠得越近、口部越平齐分越高。
static func pour_score(src: Variant, tgt: Variant) -> float:
	var s := _node(src)
	var t := _node(tgt)
	if s == null or t == null or s == t:
		return -1.0
	if not is_pour_source(s) or not is_pour_target(t):
		return -1.0
	if str(s.get_prop("content", "")).strip_edges() == "":
		return -1.0
	var a := mouth_world(s)
	var b := mouth_world(t)
	var dy := absf(a.y - b.y)
	if dy > POUR_MAX_DY:
		return -1.0
	var d := a.distance_to(b)
	if d > POUR_RANGE or d < 4.0:
		return -1.0
	return 1.0 - d / POUR_RANGE - 0.18 * (dy / POUR_MAX_DY)


## 在全部节点中寻找最合适的倾倒配对；优先让当前选中的节点参与（选中容器有液体时优先作源）。
## 返回 {"source": ApparatusNode, "target": ApparatusNode, "score": float} 或空字典。
static func nearest_pour_pair(nodes: Array, selected: Variant = null) -> Dictionary:
	var sel := _node(selected)
	var best: Dictionary = {}
	var best_score := -1.0
	for i in nodes.size():
		var src := _node(nodes[i])
		if src == null:
			continue
		for j in nodes.size():
			if i == j:
				continue
			var tgt := _node(nodes[j])
			if tgt == null:
				continue
			var score := pour_score(src, tgt)
			if score < 0.0:
				continue
			if sel != null and (src == sel or tgt == sel):
				score += 0.6
				if src == sel:
					score += 0.25
			if score > best_score:
				best_score = score
				best = {"source": src, "target": tgt, "score": score}
	return best


## 该容器能否放到酒精灯火焰上直接加热（试剂瓶、滴管等不应直接加热）。
## v0.33.0：容器判定放宽为「带 content 属性，或器材定义声明了 vessel 几何」（热学烧杯 / 试管无 content 也是容器），
## 仍受器材定义 heatable:false 约束（如量筒、集气瓶、点滴板）。
static func is_heatable(n: Variant) -> bool:
	var node := _node(n)
	if node == null:
		return false
	if not bool(node.def.get("heatable", true)):
		return false
	return node.props.has("content") or node.def.has("vessel")


## 酒精灯火焰中部近似世界坐标（与 ChemLayer 火焰绘制对齐：u = min(size)/160）。
static func flame_mid_world(lamp: ApparatusNode) -> Vector2:
	var u: float = minf(lamp.size.x, lamp.size.y) / 160.0
	return lamp.position + Vector2(0.0, -(52.0 + 23.0) * u)


## 容器底部中心世界坐标。
static func bottom_world(node: ApparatusNode) -> Vector2:
	return node.position + Vector2(0.0, node.size.y * 0.5) * node.scale


## 容器与酒精灯火焰的对准程度：strength 0…1，aligned 表示水平与高度都对准外焰。
static func heat_alignment(lamp: Variant, container: Variant) -> Dictionary:
	var l := _node(lamp)
	var c := _node(container)
	if l == null or c == null or not is_heatable(c):
		return {"strength": 0.0, "aligned": false, "dx": 999.0}
	var mid := flame_mid_world(l)
	var b := bottom_world(c)
	var dx := absf(c.position.x - l.position.x)
	var dy := b.y - mid.y
	var h := clampf(1.0 - dx / 120.0, 0.0, 1.0)
	var v := clampf(1.0 - absf(dy) / 60.0, 0.0, 1.0)
	return {
		"strength": clampf(h * v, 0.0, 1.0),
		"aligned": dx <= 64.0 and absf(dy) <= 36.0,
		"dx": dx,
		"dy": dy,
	}


## 把容器拖到点燃的酒精灯附近松手时，吸附到火焰上方的位置（容器底部位于外焰中部）。
static func snap_heat_pos(lamp: ApparatusNode, container: ApparatusNode) -> Vector2:
	var mid := flame_mid_world(lamp)
	return Vector2(lamp.position.x, mid.y - container.size.y * 0.5)


## 松手位置是否落在酒精灯附近的加热吸附区（允许拖到灯上或灯上方）。
static func drop_near_lamp(drop_pos: Vector2, container: ApparatusNode, lamp: ApparatusNode) -> bool:
	if not is_heatable(container):
		return false
	if absf(drop_pos.x - lamp.position.x) > LAMP_DROP_DX:
		return false
	var rel_y := drop_pos.y - lamp.position.y
	return rel_y >= LAMP_DROP_TOP and rel_y <= LAMP_DROP_BOTTOM


## 在已点燃的酒精灯中寻找松手位置可吸附的一盏（取最近者）。
static func nearest_lit_lamp(nodes: Array, container: ApparatusNode, drop_pos: Vector2) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := INF
	for item in nodes:
		var n := _node(item)
		if n == null or n.def_id != "alcohol_lamp" or not bool(n.get_prop("lit", false)):
			continue
		if not drop_near_lamp(drop_pos, container, n):
			continue
		var d := drop_pos.distance_to(n.position)
		if d < best_d:
			best_d = d
			best = n
	return best


## 道具释放位置的目标物品：优先直接命中的节点，其次半径内最近的可作用物品（排除道具自身）。
static func tool_target_at(nodes: Array, tool_node: ApparatusNode, drop_pos: Vector2) -> ApparatusNode:
	var best: ApparatusNode = null
	var best_d := INF
	for i in range(nodes.size() - 1, -1, -1):
		var n := _node(nodes[i])
		if n == null or n == tool_node:
			continue
		if n.def.has("tool_kind"):
			continue
		if n.hit_test(drop_pos):
			return n
		var d := n.position.distance_to(drop_pos) - maxf(n.size.x, n.size.y) * 0.34
		if d <= TOOL_HIT_RADIUS and d < best_d:
			best_d = d
			best = n
	return best
