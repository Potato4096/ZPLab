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


func create_solver(_experiment: Dictionary, _nodes: Array) -> RefCounted:
	return null
