class_name ZPPalette
extends RefCounted
## ZPLab 色板常量。所有界面颜色优先从这里取，避免页面里散落硬编码色值。

# 基础底色与面板
const BG := Color("#EEF2F7")
const PANEL := Color("#FFFFFF")
const PANEL_SOFT := Color("#F8FAFC")
const NAVY := Color("#0F1B2D")
const NAVY_SOFT := Color("#1B2C45")
const NAVY_LINE := Color("#2A3D59")

# 品牌与学科
const AMBER := Color("#F59E0B")
const AMBER_LIGHT := Color("#FBBF24")
const AMBER_DARK := Color("#D97706")
const AMBER_SOFT := Color("#FEF3C7")
const AMBER_SOFT_2 := Color("#FFFBEB")
const PHYSICS := Color("#2563EB")
const PHYSICS_SOFT := Color("#DBEAFE")
const CHEMISTRY := Color("#10B981")
const CHEMISTRY_SOFT := Color("#D1FAE5")
const DANGER := Color("#DC2626")
const DANGER_SOFT := Color("#FEE2E2")
# v0.11.0：学习进度「已完成」语义色（与化学绿区分，用于进度徽标）
const SUCCESS := Color("#059669")
const SUCCESS_SOFT := Color("#D1FAE5")

# 文字三级
const TEXT := Color("#172033")
const TEXT_2 := Color("#5C6B80")
const TEXT_3 := Color("#93A1B5")
const ON_DARK := Color("#F8FAFC")
const ON_DARK_2 := Color("#9FB0C6")

# 描边与画布
const BORDER := Color("#DDE5EF")
const BORDER_STRONG := Color("#C7D2E0")
const CANVAS_BG := Color("#F8FAFC")
const GRID_MINOR := Color("#E6ECF4")
const GRID_MAJOR := Color("#D3DDE9")
const SHADOW := Color(0.059, 0.106, 0.176, 0.07)
const SHADOW_STRONG := Color(0.059, 0.106, 0.176, 0.16)

# 圆角规范
const RADIUS_CARD := 16
const RADIUS_BUTTON := 10
const RADIUS_CANVAS := 14


static func alpha(color: Color, a: float) -> Color:
	return Color(color.r, color.g, color.b, a)
