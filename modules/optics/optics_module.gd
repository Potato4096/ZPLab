class_name OpticsModule
extends LabModule
const OpticsSolver = preload("res://modules/optics/optics_solver.gd")
## 光学实验室板块（v0.5.0；v0.14.0 光学二期；v0.16.0 光学三期）：光源、凸透镜、凹透镜、平面镜、光屏、光具座、
## 量角器与激光笔；凸透镜 / 凹透镜成像、平面镜成像与光的反射定律求解器 OpticsSolver。


func _init() -> void:
	id = "optics"
	name = "光学实验室"
	short_name = "光学"
	tagline = "光具座、凸透镜、凹透镜、平面镜……让光线在屏幕上成像"
	description = "面向中学物理的光学虚拟实验室：拖拽光源、凸透镜、凹透镜、平面镜与光屏，调节焦距与位置，实时观察特殊光线、像的大小与虚实，并自动记录物距、像距、放大率等数据。"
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
			"desc": "发光的箭头形物体，作为凸透镜、凹透镜成像的「物」，也可放在平面镜前作为物体。物高 h 可调（1–8 cm），物距由它与透镜 / 镜面的水平距离决定。",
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
			"id": "concave_lens",
			"name": "凹透镜",
			"category": "光学元件",
			"icon": "res://assets/apparatus/concave_lens.svg",
			"size": Vector2(130, 150),
			"desc": "中间薄、边缘厚的透镜，对光线有发散作用。焦距 f 可调（5–30 cm）；无论物距多大，都成正立、缩小的虚像，像距总小于焦距。",
			"props": [
				{"key": "focal", "label": "焦距 f", "type": "float", "value": 10.0, "min": 5.0, "max": 30.0, "step": 1.0, "unit": "cm"},
			],
		},
		{
			"id": "plane_mirror",
			"name": "平面镜",
			"category": "光学元件",
			"icon": "res://assets/apparatus/plane_mirror.svg",
			"size": Vector2(130, 150),
			"desc": "竖直放置的平面镜。物体在镜前（左侧）时，镜后成与物关于镜面对称、正立等大的虚像：像距 = 物距，像与物的连线垂直于镜面，虚像不能用光屏承接。",
			"props": [],
		},
		{
			"id": "protractor",
			"name": "量角器",
			"category": "光学元件",
			"icon": "res://assets/apparatus/protractor.svg",
			"size": Vector2(196, 196),
			"desc": "半圆刻度盘：直边紧贴平面镜、圆心对准入射点 O，零刻度线就是过 O 垂直于镜面的法线。它与平面镜放在同一位置时，可直接读出每条光线与法线的夹角（入射角 i、反射角 r）。",
			"props": [],
		},
		{
			"id": "laser_pen",
			"name": "激光笔",
			"category": "光学元件",
			"icon": "res://assets/apparatus/laser_pen.svg",
			"size": Vector2(120, 96),
			"desc": "可调入射角的激光光源：入射角 i 在 10°–80° 之间可调，入射光与反射光分居法线两侧。打开「光路可逆」后，让光沿原来反射光线的反方向射入，反射光会沿原来入射光线的方向射出。",
			"props": [
				{"key": "angle", "label": "入射角", "type": "float", "value": 40.0, "min": 10.0, "max": 80.0, "step": 5.0, "unit": "°"},
				{"key": "reverse", "label": "光路可逆", "type": "bool", "value": false},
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
		if n is ApparatusNode and str(n.def_id) in ["light_source", "convex_lens", "concave_lens", "plane_mirror", "laser_pen"]:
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
		{
			"id": "concave_lens_imaging",
			"title": "探究凹透镜成像的规律",
			"chapter": "光学 · 透镜及其应用",
			"difficulty": "进阶",
			"minutes": 20,
			"tags": ["光学", "凹透镜", "发散作用", "实验探究"],
			"summary": "凹透镜焦距 f = 10 cm。把光源放在距凹透镜不同距离处，观察平行主光轴的光线经凹透镜后发散、反向延长线过同侧焦点 F，无论物距多大都成正立、缩小的虚像。",
			"steps": [
				"观察初始装置：光源在凹透镜（f = 10 cm）左侧 30 cm 处，光屏放在凹透镜右侧。",
				"点击「运行」：平行于主光轴的光线经凹透镜后向外发散，反向延长线过同侧焦点 F；过光心的光线传播方向不改变。",
				"把光源移到距凹透镜 10 cm（u = f）处：v = −5.0 cm、m = 0.50，成正立、缩小的虚像，光屏承接不到。",
				"把光源移到 u = 20 cm 处：像距增大到 6.7 cm，但始终小于焦距 f，像仍然正立、缩小；在记录页查看 u–v 数据与图像。",
			],
			"layout": [
				{"def": "optical_bench", "pos": Vector2(0, 132), "props": {}},
				{"def": "light_source", "pos": Vector2(-240, 40), "props": {"height": 4.0}},
				{"def": "concave_lens", "pos": Vector2(0, 40), "props": {"focal": 10.0}},
				{"def": "screen", "pos": Vector2(160, 40), "props": {}},
			],
		},
		{
			"id": "plane_mirror_imaging",
			"title": "探究平面镜成像的特点",
			"chapter": "光学 · 光现象",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["光学", "平面镜成像", "虚像", "实验探究"],
			"summary": "把光源放在竖直平面镜前，观察镜后正立、等大的虚像：像与物到镜面的距离相等，像与物的连线垂直于镜面，像与物大小相等；把光屏放在镜后也承接不到像。",
			"steps": [
				"观察初始装置：光源（物）在平面镜前 20 cm 处，光屏放在平面镜后 30 cm 处。",
				"点击「运行」：从物体顶端射向镜面的光线经反射后，反射光线的反向延长线交于镜后，成正立、等大的虚像，像距 = 物距 = 20 cm。",
				"把光源拖到距镜面 10 cm 和 30 cm 处：像距始终等于物距，像与物等大（m = 1.00），像与物的连线始终垂直于镜面。",
				"光屏放在镜后也承接不到像——平面镜成的是虚像；在记录页查看数据与 u–v 图像。",
			],
			"layout": [
				{"def": "optical_bench", "pos": Vector2(0, 132), "props": {}},
				{"def": "light_source", "pos": Vector2(-160, 40), "props": {"height": 4.0}},
				{"def": "plane_mirror", "pos": Vector2(0, 40), "props": {}},
				{"def": "screen", "pos": Vector2(240, 40), "props": {}},
			],
		},
		{
			"id": "law_of_reflection",
			"title": "探究光的反射定律",
			"chapter": "光学 · 光现象",
			"difficulty": "入门",
			"minutes": 15,
			"tags": ["光学", "光的反射", "反射定律", "光路可逆", "实验探究"],
			"summary": "把平面镜竖直放置，量角器直边紧贴镜面、零刻度线对准法线，激光笔发出的光经镜面 O 点反射。改变入射角 i，观察反射光线与入射光线始终分居法线两侧、反射角 r 始终等于入射角 i；再打开「光路可逆」，验证反射光沿原路返回。",
			"steps": [
				"观察初始装置：平面镜竖直放在实验台上，量角器直边紧贴镜面、圆心对准入射点 O，激光笔以 i = 40° 的入射角射向 O 点。",
				"点击顶栏「运行」：橙色为入射光线，紫色为反射光线，过 O 点垂直于镜面的虚线是法线。反射光线与入射光线分居法线两侧，r = i = 40°。",
				"选中激光笔，在属性面板把入射角调小到 20°：入射角与反射角同步变为 20°，反射光线始终与入射光线关于法线对称。",
				"再把入射角调大到 60°（或 70°）：r 仍等于 i；切到记录页查看（i, r）数据表与「入射角–反射角图像」。",
				"打开激光笔属性中的「光路可逆」：让光沿原来反射光线的反方向射回 O 点，反射光恰好沿原来入射光线的方向射出——光的反射现象中光路可逆。",
			],
			"layout": [
				{"def": "protractor", "pos": Vector2(64, 72), "props": {}},
				{"def": "plane_mirror", "pos": Vector2(64, 72), "props": {}},
				{"def": "laser_pen", "pos": Vector2(-105, -41), "props": {"angle": 40.0, "reverse": false}},
			],
		},
	]


## 教学能力（P5）· 步骤自动判定：复用运行中的 OpticsSolver，未运行时创建临时求解器按当前装置判定。
## 教材同步顺序（v0.16.0）：认识器材 → 光的反射定律 / 平面镜成像（光现象）→ 凸透镜成像规律 / 凹透镜成像 / 焦距测量（透镜及其应用）。
func chapter_order() -> Array:
	return ["光学 · 入门", "光学 · 光现象", "光学 · 透镜及其应用"]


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
		"concave_lens_imaging":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：凹透镜焦距 f = 10 cm，对光线有发散作用"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "u = 30 cm：折射光线的反向延长线过同侧焦点 F，成正立、缩小的虚像（v = −7.5 cm）"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-80, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "u = f = 10 cm：v = −5.0 cm，m = 0.50，仍是正立、缩小的虚像"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-160, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "u = 20 cm：像距增大到 6.7 cm，但始终小于焦距 f"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页已累积多组 u、v、m 数据与 u–v 图像"},
			]
		"plane_mirror_imaging":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：平面镜成像——光源（物）在镜前 20 cm 处"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "像在镜后 20 cm 处：正立、等大的虚像，像距 = 物距，光屏承接不到"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-80, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "物距 10 cm → 像距 10 cm，像与物仍然等大（m = 1.00）"},
				{"action": "wait", "seconds": 0.9},
				{"action": "move", "def": "light_source", "pos": Vector2(-240, 40)},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "物距 30 cm → 像距 30 cm：像与物始终关于镜面对称"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示完成：记录页已累积多组 u、v、m 数据与 u–v 图像"},
			]
		"law_of_reflection":
			return [
				{"action": "tab", "tab": "steps"},
				{"action": "toast", "text": "演示：平面镜 + 量角器 + 激光笔，入射角 i = 40°"},
				{"action": "wait", "seconds": 1.0},
				{"action": "run"},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "反射光线与入射光线分居法线两侧，r = i = 40°"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "laser_pen", "key": "angle", "value": 20.0},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "入射角调到 20°：反射角同步变为 20°，反射光线仍关于法线对称"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "laser_pen", "key": "angle", "value": 60.0},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "入射角调到 60°：r = i = 60°，仍分居法线两侧"},
				{"action": "wait", "seconds": 0.9},
				{"action": "set_prop", "def": "laser_pen", "key": "reverse", "value": true},
				{"action": "wait", "seconds": 0.9},
				{"action": "toast", "text": "光路可逆：沿反射光反向射入，反射光沿原入射光方向射出"},
				{"action": "tab", "tab": "records"},
				{"action": "wait", "seconds": 1.3},
				{"action": "pause"},
				{"action": "tab", "tab": "steps"},
			]
	return []
