class_name OpticsModule
extends LabModule
## 光学实验室板块（v0.5.0）：光源、凸透镜、光屏与光具座；凸透镜成像规律求解器 OpticsSolver。


func _init() -> void:
	id = "optics"
	name = "光学实验室"
	short_name = "光学"
	tagline = "光具座、凸透镜、光屏……让光线在屏幕上成像"
	description = "面向中学物理的光学虚拟实验室：拖拽光源、凸透镜与光屏，调节焦距与位置，实时观察三条特殊光线、像的大小与虚实，并自动记录物距、像距、放大率等数据。"
	icon = "res://assets/icons/optics.svg"
	accent = Color("#7C3AED")
	status = "available"
	categories = ["光学元件", "光具座"]
	_build_apparatus()
	_build_experiments()


func _build_apparatus() -> void:
	apparatus = [
		{
			"id": "light_source",
			"name": "光源",
			"category": "光学元件",
			"icon": "res://assets/apparatus/light_source.svg",
			"size": Vector2(110, 140),
			"desc": "发光的箭头形物体，作为凸透镜成像的「物」。放在凸透镜左侧，物高 h 可调（1–8 cm），物距由它与凸透镜的水平距离决定。",
			"props": [
				{"key": "height", "label": "物高", "type": "float", "value": 4.0, "min": 1.0, "max": 8.0, "step": 0.5, "unit": "cm"},
			],
		},
		{
			"id": "convex_lens",
			"name": "凸透镜",
			"category": "光学元件",
			"icon": "res://assets/apparatus/convex_lens.svg",
			"size": Vector2(130, 150),
			"desc": "中间厚、边缘薄的透镜，对光线有会聚作用。焦距 f 可调（5–30 cm），平行于主光轴的光线经它折射后会聚于另一侧的焦点 F′。",
			"props": [
				{"key": "focal", "label": "焦距 f", "type": "float", "value": 10.0, "min": 5.0, "max": 30.0, "step": 1.0, "unit": "cm"},
			],
		},
		{
			"id": "screen",
			"name": "光屏",
			"category": "光学元件",
			"icon": "res://assets/apparatus/screen.svg",
			"size": Vector2(112, 130),
			"desc": "白色光屏，用来承接凸透镜所成的实像。把它放在凸透镜右侧并移动到像的位置，屏上的像最清晰；虚像不能用光屏承接。",
			"props": [],
		},
		{
			"id": "optical_bench",
			"name": "光具座",
			"category": "光具座",
			"icon": "res://assets/apparatus/optical_bench.svg",
			"size": Vector2(640, 128),
			"desc": "带刻度的导轨，用来安放光源、凸透镜和光屏。1 小格 = 1 cm，每 5 cm 一处长刻度（琥珀色圆点）；拖动各器材即可改变物距与像距。",
			"props": [],
		},
	]


func supports_preview() -> bool:
	return true


func create_solver(_experiment: Dictionary, params_nodes: Array) -> RefCounted:
	for n in params_nodes:
		if n is ApparatusNode and str(n.def_id) in ["light_source", "convex_lens"]:
			return OpticsSolver.new()
	return null


func _build_experiments() -> void:
	experiments = [		{
			"id": "intro_optics",
			"title": "认识光学实验器材",
			"chapter": "光学 · 入门",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["光学", "入门", "器材认知", "凸透镜"],
			"summary": "认识光具座、光源、凸透镜和光屏。初始装置 u = 2f = 30 cm，点击运行观察三条特殊光线与倒立、等大的实像。",
			"steps": [
				"观察初始装置：光具座上依次放着光源、凸透镜（f = 15 cm）和光屏，光具座 1 小格 = 1 cm。",
				"点击顶栏「运行」，画布出现三条特殊光线：平行主光轴的光线过焦点、过光心的光线不偏折、过焦点的光线平行射出。",
				"光屏距透镜 30 cm，正好在像的位置，光屏上出现清晰的倒立、等大实像（u = v = 2f）。",
				"选中光源或光屏拖动，或选中凸透镜改变焦距，观察像距、像的大小怎样跟着变化；在记录页查看数据与 u–v 图像。",
			],
			"layout": [
				{"def": "optical_bench", "pos": Vector2(0, 132), "props": {}},
				{"def": "light_source", "pos": Vector2(-240, 40), "props": {"height": 4.0}},
				{"def": "convex_lens", "pos": Vector2(0, 40), "props": {"focal": 15.0}},
				{"def": "screen", "pos": Vector2(240, 40), "props": {}},
			],
		},
		{
			"id": "convex_lens_imaging",
			"title": "探究凸透镜成像的规律",
			"chapter": "光学 · 透镜及其应用",
			"difficulty": "进阶",
			"minutes": 25,
			"tags": ["光学", "凸透镜成像", "实验探究"],
			"summary": "凸透镜焦距 f = 10 cm，改变光源到透镜的距离 u，分别探究 u > 2f、u = 2f、f < u < 2f、u = f、u < f 五种情况的成像特点，并把每次的数据记入 u–v 图像。",
			"steps": [
				"初始 u = 30 cm（> 2f = 20 cm），光屏在 15 cm 处：光屏上成倒立、缩小的实像。",
				"点击「运行」，把光源向右拖到距透镜 20 cm（u = 2f）处，再把光屏拖到 20 cm 处：成倒立、等大的实像。",
				"把光源拖到距透镜 15 cm（f < u < 2f）处，移动光屏找到清晰的像：倒立、放大的实像，像距 v > 2f。",
				"把光源拖到 10 cm（u = f）处：折射光线平行射出，不成像；再拖到 5 cm（u < f）处，观察与物同侧的正立、放大虚像。",
				"在记录页查看物距 u、像距 v、放大率 m 的数据表与 u–v 图像，并导出 CSV 对比结论。",
			],
			"layout": [
				{"def": "optical_bench", "pos": Vector2(0, 132), "props": {}},
				{"def": "light_source", "pos": Vector2(-240, 40), "props": {"height": 4.0}},
				{"def": "convex_lens", "pos": Vector2(0, 40), "props": {"focal": 10.0}},
				{"def": "screen", "pos": Vector2(120, 40), "props": {}},
			],
		},
		{
			"id": "measure_focal",
			"title": "测定凸透镜的焦距",
			"chapter": "光学 · 透镜及其应用",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["光学", "焦距测量", "实验探究"],
			"summary": "把光源固定在距透镜 30 cm 处，移动光屏直到屏上的像最清晰，读出像距 v，代入 1/f = 1/u + 1/v 算出焦距，并与透镜标称焦距对比。",
			"steps": [
				"观察初始装置：光源距透镜 30 cm（u = 30 cm），光屏放在距透镜 10 cm 处（像模糊）。",
				"点击「运行」，向右拖动光屏（或选中光屏在属性面板调节），观察光屏上的像从模糊逐渐变清晰再变模糊。",
				"当光屏上的像最清晰时停下，读出光屏到透镜的距离 v，记录此时的 u 与 v。",
				"代入 1/f = 1/u + 1/v 求出焦距 f，与凸透镜属性中的焦距比较；在记录页查看多次测量数据与 u–v 图像并导出 CSV。",
			],
			"layout": [
				{"def": "optical_bench", "pos": Vector2(0, 132), "props": {}},
				{"def": "light_source", "pos": Vector2(-240, 40), "props": {"height": 4.0}},
				{"def": "convex_lens", "pos": Vector2(0, 40), "props": {"focal": 12.0}},
				{"def": "screen", "pos": Vector2(80, 40), "props": {}},
			],
		},
	]


## 教学能力（P5）· 步骤自动判定：复用运行中的 OpticsSolver，未运行时创建临时求解器按当前装置判定。
## 教材同步顺序（v0.9.0）：认识器材 → 凸透镜成像规律（焦距测量与规律探究同章）。
func chapter_order() -> Array:
	return ["光学 · 入门", "光学 · 透镜及其应用"]


func step_checks(experiment: Dictionary, ctx: Dictionary) -> Array:
	var s: OpticsSolver = null
	var cand: Variant = ctx.get("solver")
	if cand is OpticsSolver:
		s = cand as OpticsSolver
	if s == null or s.nodes.size() != (ctx.get("nodes", []) as Array).size():
		s = OpticsSolver.new()
		s.setup(self, experiment, ctx.get("nodes", []))
	return s.step_checks(str(experiment.get("id", "")), ctx)


## 教学能力（P5）· 一键示例演示脚本。
func demo_plan(experiment: Dictionary) -> Array:
	match str(experiment.get("id", "")):
		"intro_optics":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：观察光具座上的光源、凸透镜（f = 15 cm）和光屏"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 1.0},
				{"action": "toast", "text": "三条特殊光线会聚：u = v = 2f = 30 cm，光屏上成清晰、倒立、等大的实像"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-320, 40)},
				{"action": "move", "def": "screen", "pos": Vector2(192, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "把光源移到 u = 40 cm：v = 24 cm，m = 0.60，光屏上成倒立、缩小的实像"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页已累积多组 u、v、m 数据与 u–v 图像"},
			]
		"convex_lens_imaging":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：焦距 f = 10 cm，依次探究凸透镜成像的五种情形"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 0.8},
				{"action": "toast", "text": "① u = 30 cm > 2f：v = 15 cm，光屏上成倒立、缩小的实像"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-160, 40)},
				{"action": "move", "def": "screen", "pos": Vector2(160, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "② u = 2f = 20 cm：v = 20 cm，倒立、等大的实像"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-120, 40)},
				{"action": "move", "def": "screen", "pos": Vector2(240, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "③ f < u < 2f：v = 30 cm > 2f，倒立、放大的实像"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-80, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "④ u = f = 10 cm：折射光线平行射出，不成像"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-40, 40)},
				{"action": "move", "def": "screen", "pos": Vector2(120, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "⑤ u < f：同侧正立、放大的虚像（虚线箭头，光屏承接不到）"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "toast", "text": "演示完成：记录页已累积 u–v 数据与图像"},
			]
		"measure_focal":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：测定凸透镜焦距（光源固定在 u = 30 cm，光屏初始在 10 cm 处，像模糊）"},
				{"action": "wait", "seconds": 1.1},
				{"action": "select", "def": "screen"},
				{"action": "run"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "screen", "pos": Vector2(160, 40)},
				{"action": "wait", "seconds": 1.0},
				{"action": "toast", "text": "光屏移到 v = 20 cm 处像最清晰：1/f = 1/30 + 1/20 = 1/12，测得 f = 12 cm"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
			]
	return []
