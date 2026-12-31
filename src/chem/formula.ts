/**
 * 化学式解析与元素原子量。
 * 纯计算、无 DOM 依赖：把化学式（支持括号与水合物“·”）解析为元素原子计数，
 * 并据此计算摩尔质量，供物质库与化学引擎复用。
 */

/** 常用元素的相对原子质量（IUPAC 常规值，用于中学阶段计算）。 */
export const ATOMIC_WEIGHTS: Readonly<Record<string, number>> = {
  H: 1.008,
  He: 4.0026,
  Li: 6.94,
  Be: 9.0122,
  B: 10.81,
  C: 12.011,
  N: 14.007,
  O: 15.999,
  F: 18.998,
  Ne: 20.18,
  Na: 22.99,
  Mg: 24.305,
  Al: 26.982,
  Si: 28.085,
  P: 30.974,
  S: 32.06,
  Cl: 35.45,
  Ar: 39.948,
  K: 39.098,
  Ca: 40.078,
  Sc: 44.956,
  Ti: 47.867,
  V: 50.942,
  Cr: 51.996,
  Mn: 54.938,
  Fe: 55.845,
  Co: 58.933,
  Ni: 58.693,
  Cu: 63.546,
  Zn: 65.38,
  Ga: 69.723,
  Ge: 72.63,
  As: 74.922,
  Se: 78.971,
  Br: 79.904,
  Kr: 83.798,
  Rb: 85.468,
  Sr: 87.62,
  Ag: 107.87,
  Cd: 112.41,
  Sn: 118.71,
  Sb: 121.76,
  Te: 127.6,
  I: 126.9,
  Xe: 131.29,
  Cs: 132.91,
  Ba: 137.33,
  La: 138.91,
  W: 183.84,
  Pt: 195.08,
  Au: 196.97,
  Hg: 200.59,
  Tl: 204.38,
  Pb: 207.2,
  Bi: 208.98,
  U: 238.03,
};

/** 物质中各元素的原子数，如 { H: 2, O: 1 }。 */
export type ElementCounts = Record<string, number>;

export function isElementSymbol(symbol: string): boolean {
  return Object.prototype.hasOwnProperty.call(ATOMIC_WEIGHTS, symbol);
}

export function atomicWeightOf(symbol: string): number | undefined {
  return ATOMIC_WEIGHTS[symbol];
}

interface Cursor {
  index: number;
}

function readMultiplier(text: string, cursor: Cursor): number {
  const start = cursor.index;
  while (cursor.index < text.length && text.charCodeAt(cursor.index) >= 48 && text.charCodeAt(cursor.index) <= 57) {
    cursor.index += 1;
  }
  if (cursor.index === start) return 1;
  const value = Number.parseInt(text.slice(start, cursor.index), 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`化学式 "${text}" 中的角标必须为正整数`);
  }
  return value;
}

function addCounts(target: ElementCounts, source: ElementCounts, factor: number): void {
  for (const [symbol, count] of Object.entries(source)) {
    target[symbol] = (target[symbol] ?? 0) + count * factor;
  }
}

function parseSequence(text: string, cursor: Cursor, insideGroup: boolean): ElementCounts {
  const counts: ElementCounts = {};
  while (cursor.index < text.length) {
    const ch = text[cursor.index] as string;
    if (ch === ')') {
      if (!insideGroup) throw new Error(`化学式 "${text}" 有多余的右括号`);
      // 不消费右括号，交给调用方核对并跳过
      return counts;
    }
    if (ch === '(') {
      cursor.index += 1;
      const inner = parseSequence(text, cursor, true);
      if (cursor.index >= text.length || text[cursor.index] !== ')') {
        throw new Error(`化学式 "${text}" 缺少右括号`);
      }
      cursor.index += 1;
      const multiplier = readMultiplier(text, cursor);
      addCounts(counts, inner, multiplier);
      continue;
    }
    if (ch >= 'A' && ch <= 'Z') {
      let symbol = ch;
      cursor.index += 1;
      while (cursor.index < text.length) {
        const next = text[cursor.index] as string;
        if (next < 'a' || next > 'z') break;
        symbol += next;
        cursor.index += 1;
      }
      if (!isElementSymbol(symbol)) throw new Error(`化学式 "${text}" 含有未知元素 ${symbol}`);
      const count = readMultiplier(text, cursor);
      counts[symbol] = (counts[symbol] ?? 0) + count;
      continue;
    }
    throw new Error(`化学式 "${text}" 含有无法识别的内容 "${ch}"`);
  }
  if (insideGroup) throw new Error(`化学式 "${text}" 缺少右括号`);
  return counts;
}

/**
 * 解析化学式得到元素原子数，支持括号与结晶水（如 Ca(OH)2、Al2(SO4)3、CuSO4·5H2O）。
 * 输入非法或含未知元素时抛出错误。
 */
export function parseFormula(formula: string): ElementCounts {
  if (typeof formula !== 'string') throw new Error('化学式必须为字符串');
  const text = formula.trim();
  if (text.length === 0) throw new Error('化学式不能为空');
  const total: ElementCounts = {};
  const parts = text.split('·');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part.length === 0) throw new Error(`化学式 "${formula}" 含有空的水合物分段`);
    const cursor: Cursor = { index: 0 };
    const multiplier = readMultiplier(part, cursor);
    if (cursor.index >= part.length) throw new Error(`化学式 "${formula}" 缺少物质部分`);
    const counts = parseSequence(part, cursor, false);
    if (cursor.index !== part.length) throw new Error(`化学式 "${formula}" 无法完整解析`);
    addCounts(total, counts, multiplier);
  }
  return total;
}

/** 由元素原子数计算摩尔质量（g/mol）。 */
export function molarMassOf(composition: Readonly<Record<string, number>>): number {
  let total = 0;
  for (const [symbol, count] of Object.entries(composition)) {
    const weight = atomicWeightOf(symbol);
    if (weight === undefined) throw new Error(`未知元素 ${symbol}`);
    total += weight * count;
  }
  return total;
}

/** 直接由化学式计算摩尔质量（g/mol）。 */
export function formulaMolarMass(formula: string): number {
  return molarMassOf(parseFormula(formula));
}
