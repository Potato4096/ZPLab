class_name ChemFormula
extends RefCounted
const ChemIon = preload("res://modules/chemistry/chem_ion.gd")
const ChemReagent = preload("res://modules/chemistry/chem_reagent.gd")
## 化学式与化学方程式工具：由离子电荷自动写出正盐 / 碱 / 酸式盐化学式，并自动配平复分解、置换、
## 中和、金属与酸、碳酸盐与酸等反应方程式（按原子与电荷守恒，不依赖具体药品名）。

const SUB_DIGITS := "₀₁₂₃₄₅₆₇₈₉"


static func gcd(a: int, b: int) -> int:
	var x := absi(a)
	var y := absi(b)
	while y != 0:
		var t := x % y
		x = y
		y = t
	return x if x > 0 else 1


static func sub(n: int) -> String:
	if n <= 1:
		return ""
	var out := ""
	for ch in str(n):
		out += SUB_DIGITS[int(ch)]
	return out


static func coef(n: int) -> String:
	if n <= 1:
		return ""
	return str(n)


## 正盐中阳离子 / 阴离子个数：Vector2i(阳离子数, 阴离子数)。
static func formula_counts(cation_charge: int, anion_charge: int) -> Vector2i:
	var g := gcd(cation_charge, anion_charge)
	return Vector2i(anion_charge / g, cation_charge / g)


## 写离子片段：多原子离子（SO₄、NO₃、OH …）个数大于 1 时加括号，如 (NO₃)₂。
static func ion_part(ion: ChemIon, count: int) -> String:
	if count <= 1:
		return ion.element
	if ion.polyatomic:
		return "(" + ion.element + ")" + sub(count)
	return ion.element + sub(count)


static func salt_formula(cat: ChemIon, an: ChemIon) -> String:
	var cnt := formula_counts(cat.charge, an.charge)
	return ion_part(cat, cnt.x) + ion_part(an, cnt.y)


static func hydroxide_formula(cat: ChemIon) -> String:
	if cat.charge <= 1:
		return cat.element + "OH"
	return cat.element + "(OH)" + sub(cat.charge)


static func carbonate_formula(cat: ChemIon) -> String:
	var g := gcd(cat.charge, 2)
	var kc := 2 / g
	var mc := cat.charge / g
	var part := "CO₃"
	if mc > 1:
		part = "(CO₃)" + sub(mc)
	return cat.element + sub(kc) + part


## 酸式盐（如 NaHSO₄）：阳离子 + H_(酸根电荷 − 1) + 酸根。
static func acid_salt_formula(cat: ChemIon, an: ChemIon) -> String:
	if an.charge <= 1:
		return salt_formula(cat, an)
	return cat.element + "H" + sub(an.charge - 1) + an.element


## 复分解反应通式配平：
## 反应物1(M1_m1c A1_a1c) + 反应物2(M2_m2c A2_a2c) → 产物12(M1_p12m A2_p12a) + 产物21(M2_p21m A1_p21a)。
static func balance_double_displacement(m1c: int, a1c: int, m2c: int, a2c: int,
		p12m: int, p12a: int, p21m: int, p21a: int) -> Array:
	for k1 in range(1, 9):
		for k2 in range(1, 9):
			var m1 := k1 * m1c
			var a1 := k1 * a1c
			var m2 := k2 * m2c
			var a2 := k2 * a2c
			if p12m <= 0 or p12a <= 0 or p21m <= 0 or p21a <= 0:
				continue
			if m1 % p12m != 0 or a2 % p12a != 0:
				continue
			var u12 := m1 / p12m
			if u12 < 1 or a2 / p12a != u12:
				continue
			if m2 % p21m != 0 or a1 % p21a != 0:
				continue
			var u21 := m2 / p21m
			if u21 < 1 or a1 / p21a != u21:
				continue
			var g := gcd(gcd(k1, k2), gcd(u12, u21))
			return [k1 / g, k2 / g, u12 / g, u21 / g]
	return []


static func eq_metal_acid(metal_ion: ChemIon, acid: ChemReagent, acid_anion: ChemIon) -> String:
	var c := metal_ion.charge
	var a := acid_anion.charge
	var g := gcd(c, a)
	var n := (2 * g) / gcd(c * a, 2 * g)
	var metal_coef := n * a / g
	var acid_coef := n * c / g
	var salt_coef := n
	var h2_coef := n * c * a / (2 * g)
	var gg := gcd(gcd(metal_coef, acid_coef), gcd(salt_coef, h2_coef))
	metal_coef /= gg
	acid_coef /= gg
	salt_coef /= gg
	h2_coef /= gg
	return "%s%s + %s%s → %s%s + %sH₂↑" % [
		coef(metal_coef), metal_ion.element,
		coef(acid_coef), acid.formula,
		coef(salt_coef), salt_formula(metal_ion, acid_anion),
		coef(h2_coef)]


## 碳酸盐 + 酸 → 盐 + H₂O + CO₂。按 H / C / 阳离子 / 酸根 守恒搜索最小整数系数。
## 设碳酸盐 M_kc(CO₃)_mc（kc = 2/g0，mc = c/g0），酸 H_aA，正盐 M_sm A_sa：
##   H：a·k2 = 2·k4；C：mc·k1 = k4；阳离子：kc·k1 = sm·k3；酸根：k2 = sa·k3。
static func eq_carbonate_acid(carb: ChemReagent, carb_cation: ChemIon, acid: ChemReagent, acid_anion: ChemIon) -> String:
	var c := carb_cation.charge
	var a := acid_anion.charge
	var g0 := gcd(c, 2)
	var kc := 2 / g0
	var mc := c / g0
	var g := gcd(c, a)
	var sm := a / g
	var sa := c / g
	for k2 in range(1, 25):
		var twice_h := a * k2
		if twice_h % 2 != 0:
			continue
		var k4 := twice_h / 2
		if k4 % mc != 0:
			continue
		var k1 := k4 / mc
		if k2 % sa != 0:
			continue
		var k3 := k2 / sa
		if kc * k1 != sm * k3:
			continue
		var gg := gcd(gcd(k1, k2), gcd(k3, k4))
		k1 /= gg
		k2 /= gg
		k3 /= gg
		k4 /= gg
		return "%s%s + %s%s → %s%s + %sH₂O + %sCO₂↑" % [
			coef(k1), carbonate_formula(carb_cation),
			coef(k2), acid.formula,
			coef(k3), salt_formula(carb_cation, acid_anion),
			coef(k4), coef(k4)]
	return ""


static func eq_carbonate_stage1(carb: ChemReagent, carb_cation: ChemIon, acid: ChemReagent, acid_anion: ChemIon) -> String:
	var bi := carb_cation.element + "HCO₃"
	return "%s + %s → %s + %s" % [carb.formula, acid.formula, bi, acid_salt_formula(carb_cation, acid_anion)]


static func eq_neutralize(acid: ChemReagent, acid_anion: ChemIon, base: ChemReagent, base_cation: ChemIon) -> String:
	var a := acid_anion.charge
	var c := base_cation.charge
	var g := gcd(a, c)
	var p := c / g
	var q := a / g
	var water := p * a
	var gg := gcd(gcd(p, q), water)
	p /= gg
	q /= gg
	water /= gg
	return "%s%s + %s%s → %s + %sH₂O" % [
		coef(p), acid.formula,
		coef(q), base.formula,
		salt_formula(base_cation, acid_anion), coef(water)]


static func eq_base_salt(base: ChemReagent, base_cation: ChemIon, salt: ChemReagent,
		salt_cation: ChemIon, salt_anion: ChemIon) -> String:
	var c1 := base_cation.charge
	var c2 := salt_cation.charge
	var a := salt_anion.charge
	var base_cnt := formula_counts(c1, 1)
	var salt_cnt := formula_counts(c2, a)
	var p12 := formula_counts(c1, a)
	var p21 := formula_counts(c2, 1)
	var co := balance_double_displacement(base_cnt.x, base_cnt.y, salt_cnt.x, salt_cnt.y, p12.x, p12.y, p21.x, p21.y)
	if co.size() < 4:
		return ""
	return "%s%s + %s%s → %s%s + %s%s↓" % [
		coef(int(co[0])), base.formula,
		coef(int(co[1])), salt.formula,
		coef(int(co[2])), salt_formula(base_cation, salt_anion),
		coef(int(co[3])), hydroxide_formula(salt_cation)]


static func eq_carbonate_salt(carb: ChemReagent, carb_cation: ChemIon, salt: ChemReagent,
		salt_cation: ChemIon, salt_anion: ChemIon) -> String:
	var c1 := carb_cation.charge
	var c2 := salt_cation.charge
	var a := salt_anion.charge
	var cnt1 := formula_counts(c1, 2)
	var cnt2 := formula_counts(c2, a)
	var p12 := formula_counts(c1, a)
	var p21 := formula_counts(c2, 2)
	var co := balance_double_displacement(cnt1.x, cnt1.y, cnt2.x, cnt2.y, p12.x, p12.y, p21.x, p21.y)
	if co.size() < 4:
		return ""
	return "%s%s + %s%s → %s%s + %s%s↓" % [
		coef(int(co[0])), carb.formula,
		coef(int(co[1])), salt.formula,
		coef(int(co[2])), salt_formula(carb_cation, salt_anion),
		coef(int(co[3])), carbonate_formula(salt_cation)]


static func eq_displacement(metal_ion: ChemIon, salt: ChemReagent,
		salt_cation: ChemIon, salt_anion: ChemIon) -> String:
	var c1 := metal_ion.charge
	var c2 := salt_cation.charge
	var a := salt_anion.charge
	var lcm := c1 * c2 / gcd(c1, c2)
	var m1 := lcm / c1
	var m2 := lcm / c2
	var salt2_cnt := formula_counts(c2, a)
	var salt1_cnt := formula_counts(c1, a)
	if m2 % salt2_cnt.x != 0 or m1 % salt1_cnt.x != 0:
		return ""
	var k2 := m2 / salt2_cnt.x
	var k1 := m1 / salt1_cnt.x
	var gg := gcd(gcd(m1, m2), gcd(k1, k2))
	m1 /= gg
	m2 /= gg
	k1 /= gg
	k2 /= gg
	return "%s%s + %s%s → %s%s + %s%s" % [
		coef(m1), metal_ion.element,
		coef(k2), salt.formula,
		coef(k1), salt_formula(metal_ion, salt_anion),
		coef(m2), salt_cation.element]
