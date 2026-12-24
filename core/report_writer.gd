class_name ZPReport
extends RefCounted
## 教学能力（P5）· 实验报告导出：把实验台当前状态整理为自包含的 HTML 与 Markdown 报告。
## 通用层只认识报告数据结构（标题、板块、步骤完成情况、器材参数、数据记录、曲线），不出现任何学科公式或名词。
##
## data 字段：
##   title / module / chapter / summary / generated_at / exports(Array[String] 外部说明)
##   student: {school, class, name}（可选，v0.8.0 实验信息抬头）
##   steps: Array[{index:int, text:String, done:bool, auto:bool, hint:String}]
##   apparatus: Array[{name:String, category:String, pos:String, props:Array[{label,value,unit}]}]
##   readings: Array[{t:float, item:String, value:float, unit:String}]
##   series: Dictionary（与 LabSolver.series() 相同结构，可为空）


static func escape_html(text: String) -> String:
	return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")


## 步骤完成度等级（v0.8.0）：报告与实验台步骤页共用同一套等级文案。
static func grade_for(percent: int) -> String:
	if percent >= 100:
		return "优秀"
	if percent >= 80:
		return "良好"
	if percent >= 60:
		return "合格"
	return "待完成"


## 步骤评分：完成度百分比即百分制得分，附等级与评语。
static func score_of(steps: Array) -> Dictionary:
	var total := steps.size()
	var done := 0
	for st in steps:
		if st is Dictionary and bool((st as Dictionary).get("done", false)):
			done += 1
	if total == 0:
		return {"done": 0, "total": 0, "percent": 0, "points": 0, "grade": "—", "comment": "该实验暂无步骤数据。"}
	var percent := int(round(100.0 * float(done) / float(total)))
	var grade := grade_for(percent)
	var comment := ""
	if percent >= 100:
		comment = "全部步骤已完成，实验操作完整、观察与记录规范，可结合图像与数据撰写实验结论。"
	elif percent >= 80:
		comment = "大部分步骤已完成，请对照提示补全剩余步骤，并复查数据记录与图像。"
	elif percent >= 60:
		comment = "已完成主要步骤，请继续完成剩余探究环节后再导出报告。"
	else:
		comment = "实验尚在起步阶段，建议按步骤提示逐项完成后再导出报告。"
	return {"done": done, "total": total, "percent": percent, "points": percent, "grade": grade, "comment": comment}


static func _fmt(v: float, decimals: int = 2) -> String:
	return ("%." + str(decimals) + "f") % v


## 自绘折线图 SVG（支持负值 y，如虚像像距；more 为同图对比的附加曲线，legend 为图例）；点数不足返回空串。
static func chart_svg(series: Dictionary, width: int = 520, height: int = 200) -> String:
	var points: Array = series.get("points", [])
	if points.size() < 2:
		return ""
	var def_color: Color = series.get("color", Color("#2563EB"))
	var lines: Array = [{"points": points, "color": def_color}]
	for m in series.get("more", []):
		if m is Dictionary and (m.get("points", []) as Array).size() >= 2:
			lines.append({"points": m.get("points", []), "color": m.get("color", Color("#EA580C"))})
	var left := 46.0
	var right := float(width) - 16.0
	var top := 30.0
	var bottom := float(height) - 34.0
	var x_min := INF
	var x_max := -INF
	var y_min := 0.0
	var y_max := 0.0001
	for ln in lines:
		for p in ln.get("points", []):
			var pt: Vector2 = p
			x_min = minf(x_min, pt.x)
			x_max = maxf(x_max, pt.x)
			y_min = minf(y_min, pt.y)
			y_max = maxf(y_max, pt.y)
	if not is_finite(x_min) or not is_finite(x_max):
		return ""
	if x_max - x_min < 0.0001:
		x_max = x_min + 1.0
	var x_pad := (x_max - x_min) * 0.06
	x_min = maxf(0.0, x_min - x_pad)
	x_max += x_pad
	var y_span := y_max - y_min
	if y_span < 0.0001:
		y_span = 1.0
	y_max += y_span * 0.14
	if y_min < -0.0001:
		y_min -= y_span * 0.10
	var unit := str(series.get("unit", ""))
	var x_label := str(series.get("x_label", "t"))
	var x_unit := str(series.get("x_unit", "s"))
	var y_label := str(series.get("y_label", "v"))
	var out := PackedStringArray()
	out.append('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img">' % [width, height, width, height])
	out.append('<rect x="0" y="0" width="%d" height="%d" rx="12" fill="#F8FAFC" stroke="#E2E8F0"/>' % [width, height])
	out.append('<text x="14" y="19" font-size="12" font-weight="700" fill="#0F172A">%s</text>' % escape_html(str(series.get("title", "图像"))))
	var legend: Array = series.get("legend", [])
	if not legend.is_empty():
		var lx := float(width) - 16.0
		for i in range(legend.size() - 1, -1, -1):
			var it: Dictionary = legend[i]
			var lc: Color = it.get("color", def_color)
			var lhex := "#" + lc.to_html(false)
			var lbl := str(it.get("label", ""))
			var tw := float(lbl.length()) * 11.0
			lx -= tw
			out.append('<text x="%.1f" y="18" font-size="11" fill="#475569">%s</text>' % [lx, escape_html(lbl)])
			lx -= 16.0
			out.append('<line x1="%.1f" y1="14" x2="%.1f" y2="14" stroke="%s" stroke-width="2.4"/>' % [lx, lx + 10.0, lhex])
			out.append('<circle cx="%.1f" cy="14" r="2.4" fill="%s"/>' % [lx + 5.0, lhex])
			lx -= 12.0
	for i in 5:
		var gy := lerpf(bottom, top, float(i) / 4.0)
		out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#E2E8F0" stroke-width="1"/>' % [left, gy, right, gy])
		out.append('<text x="6" y="%.1f" font-size="10" fill="#94A3B8">%s</text>' % [gy + 3.0, _fmt(lerpf(y_min, y_max, float(i) / 4.0), 1)])
	if y_min < -0.0001 and y_max > 0.0001:
		var zy := lerpf(bottom, top, (0.0 - y_min) / (y_max - y_min))
		out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#CBD5E1" stroke-width="1.2"/>' % [left, zy, right, zy])
	out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#94A3B8" stroke-width="1.5"/>' % [left, top, left, bottom])
	out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#94A3B8" stroke-width="1.5"/>' % [left, bottom, right, bottom])
	for ln in lines:
		var hex := "#" + (ln.get("color", def_color) as Color).to_html(false)
		var coords := PackedStringArray()
		var dots := PackedStringArray()
		for p in ln.get("points", []):
			var pt2: Vector2 = p
			var sx := lerpf(left, right, clampf((pt2.x - x_min) / (x_max - x_min), 0.0, 1.0))
			var sy := lerpf(bottom, top, clampf((pt2.y - y_min) / (y_max - y_min), 0.0, 1.0))
			coords.append("%.1f,%.1f" % [sx, sy])
			dots.append('<circle cx="%.1f" cy="%.1f" r="2.6" fill="%s"/>' % [sx, sy, hex])
		out.append('<polyline fill="none" stroke="%s" stroke-width="2.2" points="%s"/>' % [hex, " ".join(coords)])
		out.append_array(dots)
	var y_title := y_label if unit == "" else "%s / %s" % [y_label, unit]
	out.append('<text x="%.1f" y="%d" font-size="10" fill="#64748B">%s   %s ~ %s %s</text>' % [left, height - 10, escape_html(y_title), _fmt(x_min, 1), _fmt(x_max, 1), escape_html(x_unit)])
	out.append('<text x="%.1f" y="%d" font-size="10" fill="#64748B">%s</text>' % [right - 70.0, height - 10, escape_html(x_label)])
	out.append('</svg>')
	return "\n".join(out)


## 实验日期（v0.19.0）：data.experiment_date 优先（如 2026-12-24），否则取生成时间的日期部分。
static func experiment_date_of(data: Dictionary) -> String:
	var d := str(data.get("experiment_date", "")).strip_edges()
	if d != "":
		return d
	var gen_at := str(data.get("generated_at", ""))
	return gen_at.substr(0, 10) if gen_at.length() >= 10 else gen_at


## 报告分页（v0.19.0）：把各内容块组装为带「第 n / N 页」页脚的 section.sheet 页面，打印时每页另起一张。
static func _wrap_pages(pages: Array, foot_prefix: String = "") -> Array:
	var total := pages.size()
	var out: Array = []
	for i in total:
		var body := PackedStringArray()
		var page: Variant = pages[i]
		if page is PackedStringArray or page is Array:
			for seg in page:
				body.append(str(seg))
		else:
			body.append(str(page))
		var foot := "第 %d / %d 页" % [i + 1, total]
		if foot_prefix != "":
			foot = foot_prefix + " · " + foot
		out.append('<section class="sheet" data-page="%d"><div class="sheet-body">%s</div><div class="sheet-foot">%s</div></section>' % [i + 1, "\n".join(body), escape_html(foot)])
	return out


static func build_html(data: Dictionary) -> String:
	var title := str(data.get("title", "实验报告"))
	var o := PackedStringArray()
	o.append('<!DOCTYPE html>')
	o.append('<html lang="zh-CN"><head><meta charset="utf-8">')
	o.append('<meta name="viewport" content="width=device-width, initial-scale=1">')
	o.append('<title>%s · 实验报告 · 扎啤实验室</title>' % escape_html(title))
	o.append('<style>')
	o.append('*{box-sizing:border-box}body{margin:0;background:#EEF2F7;color:#0F172A;font-family:"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;line-height:1.65}')
	o.append('.page{max-width:880px;margin:18px auto;padding:0 16px 30px}')
	o.append('.sheet{background:#fff;border:1px solid #E2E8F0;border-radius:18px;padding:24px 26px 12px;margin-top:16px;box-shadow:0 4px 16px rgba(15,23,42,.06)}')
	o.append('.sheet-foot{margin-top:16px;padding-top:10px;border-top:1px dashed #E2E8F0;text-align:right;font-size:11px;color:#94A3B8;letter-spacing:.04em}')
	o.append('.hero{background:#0F1B2D;color:#fff;border-radius:18px;padding:26px 28px}')
	o.append('.hero .brand{font-size:12px;letter-spacing:.12em;color:#FBBF24;font-weight:700}')
	o.append('.hero h1{margin:8px 0 6px;font-size:26px}')
	o.append('.hero .meta{font-size:13px;color:#CBD5E1}')
	o.append('.card{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:18px 20px;margin-top:16px}')
	o.append('h2{font-size:16px;margin:0 0 10px;display:flex;align-items:center;gap:8px}')
	o.append('h2:before{content:"";width:4px;height:16px;border-radius:2px;background:#F59E0B}')
	o.append('p{margin:6px 0;font-size:14px;color:#334155}')
	o.append('table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}')
	o.append('th{background:#F1F5F9;color:#475569;font-weight:600;text-align:left;padding:7px 10px;border-bottom:1px solid #E2E8F0}')
	o.append('td{padding:6px 10px;border-bottom:1px solid #EEF2F7;vertical-align:top}')
	o.append('tr.done td{background:#FFFBEB}')
	o.append('.tag{display:inline-block;font-size:12px;border-radius:999px;padding:1px 9px;margin-left:6px}')
	o.append('.tag.ok{background:#FEF3C7;color:#B45309}.tag.auto{background:#EDE9FE;color:#6D28D9}.tag.pending{background:#F1F5F9;color:#64748B}')
	o.append('.hint{display:block;color:#B45309;font-size:12px;margin-top:2px}')
	o.append('.chart{margin-top:10px}.chart svg{max-width:100%;height:auto}')
	o.append('.foot{margin-top:22px;text-align:center;color:#94A3B8;font-size:12px}')
	# v0.8.0：实验信息抬头、步骤评分与打印样式
	o.append('.info{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:14px 20px;margin-top:14px}')
	o.append('.info .k{font-size:11px;letter-spacing:.08em;color:#94A3B8}.info .v{font-size:14px;font-weight:600;color:#0F172A;margin-top:3px;min-height:20px;word-break:break-all}')
	o.append('.scoreline{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0 8px}')
	o.append('.score{display:inline-block;background:#FEF3C7;color:#B45309;border-radius:999px;padding:2px 12px;font-size:13px;font-weight:700}')
	o.append('.grade{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600;background:#EDE9FE;color:#6D28D9}')
	o.append('.bar{height:8px;border-radius:999px;background:#F1F5F9;overflow:hidden;margin:4px 0 8px}')
	o.append('.bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#F59E0B,#FBBF24)}')
	o.append('.comment{margin:2px 0 10px;font-size:13px;color:#475569}')
	# v0.19.0：页内卡片去边框，信息栏与页脚缩进贴合纸张
	o.append('.sheet .card{border:0;border-top:1px solid #EEF2F7;border-radius:0;padding:14px 0 0;margin-top:14px}')
	o.append('.sheet .info{margin-top:12px;border-radius:12px}')
	o.append('@page{size:A4;margin:12mm}')
	o.append('@media print{body{background:#fff}.page{max-width:none;margin:0;padding:0}.sheet{border:0;border-radius:0;box-shadow:none;margin:0;padding:0 0 8px;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}.card,.info,.hero{break-inside:avoid;box-shadow:none}}')
	o.append('</style></head><body><div class="page">')

	# 第 1 页：Hero + 实验信息抬头 + 实验概述 + 步骤评分
	var p1 := PackedStringArray()
	p1.append('<div class="hero"><div class="brand">扎啤实验室 ZPLab · 实验报告</div>')
	p1.append('<h1>%s</h1>' % escape_html(title))
	var meta_parts: Array = []
	if str(data.get("module", "")) != "":
		meta_parts.append(str(data.get("module", "")))
	if str(data.get("chapter", "")) != "":
		meta_parts.append(str(data.get("chapter", "")))
	meta_parts.append("生成时间 %s" % str(data.get("generated_at", "")))
	p1.append('<div class="meta">%s</div></div>' % escape_html(" · ".join(meta_parts)))
	# 实验信息抬头（v0.8.0）：学校 / 班级 / 姓名 / 实验日期，未填写显示「—」；实验日期 v0.19.0 可自定义
	var student: Dictionary = data.get("student", {}) if data.get("student", {}) is Dictionary else {}
	var exp_date := experiment_date_of(data)
	p1.append('<div class="info">')
	for pair in [["学 校", str(student.get("school", ""))], ["班 级", str(student.get("class", ""))], ["姓 名", str(student.get("name", ""))], ["实验日期", exp_date]]:
		var val_text := str(pair[1]) if str(pair[1]) != "" else "—"
		p1.append('<div><div class="k">%s</div><div class="v">%s</div></div>' % [escape_html(str(pair[0])), escape_html(val_text)])
	p1.append('</div>')
	# Summary
	if str(data.get("summary", "")) != "":
		p1.append('<div class="card"><h2>实验概述</h2><p>%s</p></div>' % escape_html(str(data.get("summary", ""))))
	# Steps
	var steps: Array = data.get("steps", [])
	var score := score_of(steps)
	p1.append('<div class="card"><h2>实验步骤与完成情况（%d / %d）</h2>' % [int(score.done), int(score.total)])
	p1.append('<div class="scoreline"><span class="score">评分 %d 分</span><span class="grade">%s</span><span style="font-size:12px;color:#64748B">完成度 %d%%</span></div>' % [int(score.points), escape_html(str(score.grade)), int(score.percent)])
	p1.append('<div class="bar"><div class="bar-fill" style="width:%d%%"></div></div>' % int(score.percent))
	p1.append('<p class="comment">评价：%s</p>' % escape_html(str(score.comment)))
	p1.append('<table><thead><tr><th style="width:56px">序号</th><th>步骤</th><th style="width:112px">状态</th></tr></thead><tbody>')
	for i in steps.size():
		var st: Dictionary = steps[i]
		var done := bool(st.get("done", false))
		var auto := bool(st.get("auto", false))
		var tag_markup := '<span class="tag ok">已完成</span>'
		if done and auto:
			tag_markup += '<span class="tag auto">自动判定</span>'
		elif not done:
			tag_markup = '<span class="tag pending">待完成</span>'
		var hint_html := ""
		if not done and str(st.get("hint", "")) != "":
			hint_html = '<span class="hint">提示：%s</span>' % escape_html(str(st.get("hint", "")))
		p1.append('<tr%s><td>%d</td><td>%s%s</td><td>%s</td></tr>' % [' class="done"' if done else "", i + 1, escape_html(str(st.get("text", ""))), hint_html, tag_markup])
	p1.append('</tbody></table></div>')

	# 第 2 页：实验装置与参数
	var p2 := PackedStringArray()
	var apparatus: Array = data.get("apparatus", [])
	p2.append('<div class="card"><h2>实验装置与参数（%d 件器材）</h2>' % apparatus.size())
	if apparatus.is_empty():
		p2.append('<p>当前画布上没有器材。</p>')
	else:
		p2.append('<table><thead><tr><th style="width:46px">#</th><th style="width:130px">器材</th><th style="width:110px">位置 (px)</th><th>参数</th></tr></thead><tbody>')
		for i in apparatus.size():
			var a: Dictionary = apparatus[i]
			var pstr := PackedStringArray()
			var props: Array = a.get("props", [])
			for p in props:
				var unit := str(p.get("unit", ""))
				var val := str(p.get("value", ""))
				pstr.append("%s：%s%s" % [str(p.get("label", "")), val, (" " + unit) if unit != "" else ""])
			var ptext := "；".join(pstr) if not pstr.is_empty() else "—"
			p2.append('<tr><td>%d</td><td>%s</td><td>%s</td><td>%s</td></tr>' % [i + 1, escape_html(str(a.get("name", ""))), escape_html(str(a.get("pos", ""))), escape_html(ptext)])
		p2.append('</tbody></table>')
	p2.append('</div>')

	# 第 3 页：数据记录与图像
	var p3 := PackedStringArray()
	var readings: Array = data.get("readings", [])
	p3.append('<div class="card"><h2>数据记录（%d 条）</h2>' % readings.size())
	var chart := chart_svg(data.get("series", {}))
	if chart != "":
		p3.append('<div class="chart">%s</div>' % chart)
	if readings.is_empty():
		p3.append('<p>尚未采集到数据。运行模拟后会自动记录。</p>')
	else:
		p3.append('<table><thead><tr><th style="width:56px">序号</th><th style="width:86px">时间 (s)</th><th>项目</th><th style="width:104px">数值</th><th style="width:64px">单位</th></tr></thead><tbody>')
		for i in readings.size():
			var r: Dictionary = readings[i]
			p3.append('<tr><td>%d</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>' % [i + 1, _fmt(float(r.get("t", 0.0)), 2), escape_html(str(r.get("item", ""))), _fmt(float(r.get("value", 0.0)), 3), escape_html(str(r.get("unit", "")))])
		p3.append('</tbody></table>')
	p3.append('</div>')

	# 第 4 页（可选）：说明
	var p4 := PackedStringArray()
	var notes: Array = data.get("notes", [])
	if not notes.is_empty():
		p4.append('<div class="card"><h2>说明</h2>')
		for n in notes:
			p4.append('<p>· %s</p>' % escape_html(str(n)))
		p4.append('</div>')

	# 分页组装（v0.19.0）：第 1 页 抬头 + 概述 + 步骤，第 2 页 装置，第 3 页 数据与图像，第 4 页 说明
	var pages: Array = [p1, p2, p3]
	if not p4.is_empty():
		pages.append(p4)
	o.append_array(_wrap_pages(pages, "扎啤实验室 ZPLab · 实验报告"))
	o.append('<div class="foot">由 扎啤实验室 ZPLab 自动生成 · 实验报告可直接打印或另存为 PDF</div>')
	o.append('</div></body></html>')
	return "\n".join(o)


static func build_markdown(data: Dictionary) -> String:
	var title := str(data.get("title", "实验报告"))
	var o := PackedStringArray()
	o.append("# %s · 实验报告" % title)
	o.append("")
	var meta: Array = []
	if str(data.get("module", "")) != "":
		meta.append("板块：%s" % str(data.get("module", "")))
	if str(data.get("chapter", "")) != "":
		meta.append("章节：%s" % str(data.get("chapter", "")))
	meta.append("生成时间：%s" % str(data.get("generated_at", "")))
	o.append("> 扎啤实验室 ZPLab ｜ %s" % " ｜ ".join(meta))
	var student_md: Dictionary = data.get("student", {}) if data.get("student", {}) is Dictionary else {}
	var stu_parts: Array = []
	if str(student_md.get("school", "")) != "":
		stu_parts.append("学校：%s" % str(student_md.get("school", "")))
	if str(student_md.get("class", "")) != "":
		stu_parts.append("班级：%s" % str(student_md.get("class", "")))
	if str(student_md.get("name", "")) != "":
		stu_parts.append("姓名：%s" % str(student_md.get("name", "")))
	stu_parts.append("实验日期：%s" % experiment_date_of(data))
	if not stu_parts.is_empty():
		o.append(">")
		o.append("> %s" % " ｜ ".join(stu_parts))
	o.append("")
	if str(data.get("summary", "")) != "":
		o.append("## 实验概述")
		o.append("")
		o.append(str(data.get("summary", "")))
		o.append("")
	var steps: Array = data.get("steps", [])
	var score := score_of(steps)
	o.append("## 实验步骤与完成情况（%d / %d）" % [int(score.done), int(score.total)])
	o.append("")
	o.append("- 评分：**%d / 100**（%s，完成度 %d%%）" % [int(score.points), str(score.grade), int(score.percent)])
	o.append("- 评价：%s" % str(score.comment))
	o.append("")
	for i in steps.size():
		var st: Dictionary = steps[i]
		var done := bool(st.get("done", false))
		var auto := bool(st.get("auto", false))
		var mark := "x" if done else " "
		var suffix := "（自动判定）" if done and auto else ""
		o.append("%d. [%s] %s%s" % [i + 1, mark, str(st.get("text", "")), suffix])
		if not done and str(st.get("hint", "")) != "":
			o.append("   - 提示：%s" % str(st.get("hint", "")))
	o.append("")
	var apparatus: Array = data.get("apparatus", [])
	o.append("## 实验装置与参数（%d 件器材）" % apparatus.size())
	o.append("")
	if apparatus.is_empty():
		o.append("当前画布上没有器材。")
	else:
		o.append("| # | 器材 | 位置 (px) | 参数 |")
		o.append("| --- | --- | --- | --- |")
		for i in apparatus.size():
			var a: Dictionary = apparatus[i]
			var pstr := PackedStringArray()
			for p in a.get("props", []):
				var unit := str(p.get("unit", ""))
				pstr.append("%s：%s%s" % [str(p.get("label", "")), str(p.get("value", "")), (" " + unit) if unit != "" else ""])
			o.append("| %d | %s | %s | %s |" % [i + 1, str(a.get("name", "")), str(a.get("pos", "")), "；".join(pstr) if not pstr.is_empty() else "—"])
	o.append("")
	var readings: Array = data.get("readings", [])
	o.append("## 数据记录（%d 条）" % readings.size())
	o.append("")
	var series: Dictionary = data.get("series", {})
	if not (series.get("points", []) as Array).is_empty():
		var extra := (series.get("more", []) as Array).size()
		var extra_note := "，同图含 %d 条对比曲线" % extra if extra > 0 else ""
		o.append("> 图像：%s（%d 个数据点%s，见 HTML 报告中的折线图）" % [str(series.get("title", "")), (series.get("points", []) as Array).size(), extra_note])
		o.append("")
	if readings.is_empty():
		o.append("尚未采集到数据。运行模拟后会自动记录。")
	else:
		o.append("| 序号 | 时间 (s) | 项目 | 数值 | 单位 |")
		o.append("| --- | --- | --- | --- | --- |")
		for i in readings.size():
			var r: Dictionary = readings[i]
			o.append("| %d | %s | %s | %s | %s |" % [i + 1, _fmt(float(r.get("t", 0.0)), 2), str(r.get("item", "")), _fmt(float(r.get("value", 0.0)), 3), str(r.get("unit", ""))])
	o.append("")
	for n in data.get("notes", []):
		o.append("> %s" % str(n))
	o.append("")
	o.append("---")
	o.append("由 扎啤实验室 ZPLab 自动生成。")
	return "\n".join(o)


## 写出 HTML + Markdown 报告；返回 {"ok": bool, "html": path, "md": path, "error": String}。
static func export_report(data: Dictionary, dir: String, base_name: String) -> Dictionary:
	DirAccess.make_dir_recursive_absolute(dir)
	var html_path := "%s/%s.html" % [dir, base_name]
	var md_path := "%s/%s.md" % [dir, base_name]
	var fh := FileAccess.open(html_path, FileAccess.WRITE)
	if fh == null:
		return {"ok": false, "html": "", "md": "", "error": "无法写入 HTML 报告"}
	fh.store_string(build_html(data))
	fh.close()
	var fm := FileAccess.open(md_path, FileAccess.WRITE)
	if fm == null:
		return {"ok": false, "html": html_path, "md": "", "error": "无法写入 Markdown 报告"}
	fm.store_string(build_markdown(data))
	fm.close()
	return {"ok": true, "html": html_path, "md": md_path, "error": ""}
