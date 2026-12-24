class_name ChemReaction
extends RefCounted
## 一次化学反应的计算结果（由 ChemRules 按现实规则动态生成，不预先写死）。
## 包含：现象名称、溶液颜色、叠加层效果、说明与配平后的化学方程式。

var name := ""
var color := Color("#E2E8F0")
var effect := ""          # "" / bubbles / precipitate / copper
var note := ""
var kind := ""            # bubbles / precipitate / copper / neutral / stage1 / single / indicator / none
var gas_rate := 0.0
var gas_name := "CO₂"
var precip_color := Color("#2563EB")
var reacted := false
var equation := ""


func _init(cfg: Dictionary = {}) -> void:
	if cfg.is_empty():
		return
	name = str(cfg.get("name", name))
	color = cfg.get("color", color)
	effect = str(cfg.get("effect", effect))
	note = str(cfg.get("note", note))
	kind = str(cfg.get("kind", kind))
	gas_rate = float(cfg.get("gas_rate", gas_rate))
	gas_name = str(cfg.get("gas_name", gas_name))
	precip_color = cfg.get("precip_color", precip_color)
	reacted = bool(cfg.get("reacted", reacted))
	equation = str(cfg.get("equation", equation))


## 转成求解器 / 界面使用的状态信息字典。
func to_info() -> Dictionary:
	return {
		"name": name, "color": color, "effect": effect, "note": note, "kind": kind,
		"gas_rate": gas_rate, "gas_name": gas_name, "precip_color": precip_color,
		"reacted": reacted,
	}
