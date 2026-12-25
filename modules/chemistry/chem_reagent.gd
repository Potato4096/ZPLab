class_name ChemReagent
extends RefCounted
const ChemIon = preload("res://modules/chemistry/chem_ion.gd")
## 化学试剂对象基类。
##
## 每种试剂（酸 / 碱 / 盐 / 金属 / 水 / 指示剂）都是独立对象，带自己的现实属性（形态、颜色、离子组成、
## 溶解性、产气速率、指示剂变色表 …）。反应由 ChemRules 按通用规则动态推导，不在试剂里写死「和谁会反应」。

var id := ""
var name := ""
var formula := ""
var role := ""            # 界面分类：酸 / 碱 / 盐 / 金属 / 水 / 指示剂
var kind := "liquid"      # 形态：liquid / solid
var color := Color("#E2E8F0")
var desc := ""
var note := ""
var state_name := ""      # 单独盛装在容器中时的显示名（缺省用 name）
var state_note := ""      # 单独盛装时的说明（缺省用 note）
var gas_rate := 0.0       # 产气反应速率基准
var ph := 7.0             # 该物质水溶液的大致 pH（强酸 ~1、强碱 ~13、中性 7；由性质参数直接给出）
var solubility := 36.0    # 溶解度参数（g / 100 g 水，室温近似参考；默认 36 参考 NaCl）
var solid_name := ""      # 析出 / 蒸干后晶体的名称（缺省由名称派生）


func _init(cfg: Dictionary) -> void:
	id = str(cfg.get("id", ""))
	name = str(cfg.get("name", ""))
	formula = str(cfg.get("formula", ""))
	role = str(cfg.get("role", role))
	kind = str(cfg.get("kind", kind))
	color = cfg.get("color", color)
	desc = str(cfg.get("desc", ""))
	note = str(cfg.get("note", ""))
	state_name = str(cfg.get("state_name", ""))
	state_note = str(cfg.get("state_note", ""))
	gas_rate = float(cfg.get("gas_rate", 0.0))
	ph = float(cfg.get("ph", 7.0))
	solubility = float(cfg.get("solubility", 36.0))
	solid_name = str(cfg.get("solid_name", ""))


## 化学类别：acid / base / salt / metal / water / indicator。
func chem_type() -> String:
	return ""


func is_acid() -> bool:
	return chem_type() == "acid"


func is_base() -> bool:
	return chem_type() == "base"


func is_salt() -> bool:
	return chem_type() == "salt"


func is_metal() -> bool:
	return chem_type() == "metal"


func is_indicator() -> bool:
	return chem_type() == "indicator"


func is_water() -> bool:
	return chem_type() == "water"


## 水溶液酸碱性：acid / base / neutral（默认中性；盐可按水解规则覆盖）。
func nature() -> String:
	return "neutral"


## 在水中的溶解性（默认可溶）。
func is_soluble() -> bool:
	return true


## 电离出的阳离子；没有则为 null。
func cation() -> ChemIon:
	return null


## 电离出的阴离子；没有则为 null。
func anion() -> ChemIon:
	return null


func effective_state_name() -> String:
	return state_name if state_name != "" else name


func effective_state_note() -> String:
	return state_note if state_note != "" else note


## 单独盛装时的叠加层现象：金属显示金属光泽，其它固体显示固体，液体无特殊现象。
func single_effect() -> String:
	if is_metal():
		return "metal"
	if kind == "solid":
		return "solid"
	return ""


## 给界面（药品卡片 / 搜索结果）使用的展示字段。
func to_def() -> Dictionary:
	var out := {
		"id": id, "name": name, "formula": formula, "role": role, "kind": kind,
		"color": color, "desc": desc, "note": note,
	}
	if state_name != "":
		out["state_name"] = state_name
	if state_note != "":
		out["state_note"] = state_note
	return out
