class_name LabModule
extends RefCounted
## 学科板块接口：通用层只用本类访问学科数据，不直接依赖具体学科。

var id: String = ""
var name: String = ""
var short_name: String = ""
var tagline: String = ""
var description: String = ""
var icon: String = ""
var accent: Color = Color("#2563EB")
var status: String = "available" # available | coming_soon
var categories: Array[String] = []
var apparatus: Array[Dictionary] = []
## 可选数据集（如化学药品库）：id/name/formula/role/kind/color/desc/note；空数组表示本板块没有药品库。
var reagents: Array[Dictionary] = []
var experiments: Array[Dictionary] = []


func is_available() -> bool:
	return status == "available"


func find_apparatus(apparatus_id: String) -> Dictionary:
	for item in apparatus:
		if str(item.get("id", "")) == apparatus_id:
			return item
	return {}


func find_experiment(experiment_id: String) -> Dictionary:
	for item in experiments:
		if str(item.get("id", "")) == experiment_id:
			return item
	return {}


func apparatus_in(category: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for item in apparatus:
		if category == "" or str(item.get("category", "")) == category:
			out.append(item)
	return out


func default_props(def: Dictionary) -> Dictionary:
	var out: Dictionary = {}
	for p in def.get("props", []):
		out[str(p.get("key", ""))] = p.get("value", 0.0)
	return out


func find_reagent(reagent_id: String) -> Dictionary:
	for item in reagents:
		if str(item.get("id", "")) == reagent_id:
			return item
	return {}


## 描述容器内所盛物质（化学等带药品库的板块覆写）；state_id 为空表示空容器。
func describe_content(state_id: String) -> Dictionary:
	if state_id == "":
		return {"name": "空容器", "note": "", "effect": "", "color": Color("#E2E8F0"), "parts": []}
	return {"name": state_id, "note": "", "effect": "", "color": Color("#E2E8F0"), "parts": [state_id]}


## 把药品加入容器：返回 {"state", "changed", "note", "effect"}；默认不支持混合。
func mix_content(current_state: String, reagent_id: String) -> Dictionary:
	return {"state": current_state, "changed": false, "note": "当前板块不支持药品混合", "effect": ""}


## 是否在未运行前也创建求解器并显示一次叠加层预览（如化学容器现象、光学光路）；
## 默认对有药品库的板块开启，光学等其他需要实时预览的板块可覆写返回 true。
func supports_preview() -> bool:
	return not reagents.is_empty()


func create_solver(_experiment: Dictionary, _nodes: Array) -> RefCounted:
	return null


## 教学能力（P5）· 步骤自动判定：可覆写，返回与 experiment.steps 对齐的数组，每项
## {"done": bool, "hint": String}（hint 为未达成时的操作提示；缺项按未达成处理）。
## ctx 由实验台提供（通用字段）：nodes / running / started / readings / series / wires / left_mode / solver。
func step_checks(_experiment: Dictionary, _ctx: Dictionary) -> Array:
	return []


## 教学能力（P5）· 一键示例演示动作脚本：可覆写，返回由实验台依次执行的动作数组。
## 动作类型：{"action":"toast","text":...}、{"action":"left_mode","mode":"reagents"}、
## {"action":"select","def":id,"index":0}、{"action":"set_prop","def":id,"key":k,"value":v,"index":0}、
## {"action":"move","def":id,"pos":Vector2,"index":0}、{"action":"mix","def":id,"reagent":rid,"index":0}、
## {"action":"run"}、{"action":"pause"}、{"action":"tab","tab":"steps|records|props"}、{"action":"wait","seconds":0.6}。
func demo_plan(_experiment: Dictionary) -> Array:
	return []


## 教学目录（v0.9.0）· 教材同步顺序：可覆写，按教学进度返回章节名数组（对应 experiment.chapter）。
## 未列出的章节按实验声明顺序追加在后；实验库「教材目录」视图据此分章节展示。
func chapter_order() -> Array:
	return []
