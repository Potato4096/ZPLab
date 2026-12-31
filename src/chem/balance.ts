/**
 * 元素守恒自动配平：不使用人工编写的反应方程式，而是对反应物与产物的元素组成矩阵
 * 求零空间（精确有理数高斯消元），由符号约束确定配平系数。
 * 同时提供由物质库标准生成吉布斯自由能 / 生成焓计算反应标准 ΔG° 与 ΔH° 的辅助。
 */

import { getSubstance, type Substance } from '../data/substances';

export interface SpeciesComposition {
  id: string;
  /** 化学式解析得到的元素原子数。 */
  composition: Readonly<Record<string, number>>;
}

export interface BalancedTerm {
  id: string;
  /** 正整数配平系数，全式为最简整数比。 */
  coefficient: number;
}

export interface BalancedReaction {
  reactants: BalancedTerm[];
  products: BalancedTerm[];
}

export type BalanceFailureReason =
  | 'empty'
  | 'unknown-substance'
  | 'invalid'
  | 'no-solution'
  | 'non-unique'
  | 'sign-conflict';

export type BalanceResult =
  | { ok: true; reaction: BalancedReaction }
  | { ok: false; reason: BalanceFailureReason };

interface Fraction {
  /** 分子，分母始终为正。 */
  n: bigint;
  d: bigint;
}

function absBig(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function gcdBig(a: bigint, b: bigint): bigint {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function lcmBig(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return absBig((a / gcdBig(a, b)) * b);
}

function makeFraction(n: bigint, d: bigint = 1n): Fraction {
  if (d === 0n) throw new Error('分数分母不能为 0');
  let num = n;
  let den = d;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  if (num === 0n) return { n: 0n, d: 1n };
  const g = gcdBig(num, den);
  return { n: num / g, d: den / g };
}

function subFraction(a: Fraction, b: Fraction): Fraction {
  return makeFraction(a.n * b.d - b.n * a.d, a.d * b.d);
}

function mulFraction(a: Fraction, b: Fraction): Fraction {
  return makeFraction(a.n * b.n, a.d * b.d);
}

function divFraction(a: Fraction, b: Fraction): Fraction {
  if (b.n === 0n) throw new Error('不能除以 0');
  return makeFraction(a.n * b.d, a.d * b.n);
}

function negFraction(a: Fraction): Fraction {
  return { n: -a.n, d: a.d };
}

const ZERO: Fraction = { n: 0n, d: 1n };
const ONE: Fraction = { n: 1n, d: 1n };

function isZero(fraction: Fraction): boolean {
  return fraction.n === 0n;
}

function isValidComposition(composition: Readonly<Record<string, number>>): boolean {
  const entries = Object.entries(composition);
  if (entries.length === 0) return false;
  for (const [symbol, count] of entries) {
    if (symbol.length === 0) return false;
    if (!Number.isInteger(count) || count <= 0) return false;
  }
  return true;
}

function buildMatrix(reactants: readonly SpeciesComposition[], products: readonly SpeciesComposition[]): {
  matrix: Fraction[][];
  columns: number;
} | null {
  if (![...reactants, ...products].every((species) => isValidComposition(species.composition))) return null;
  const elements: string[] = [];
  const seen = new Set<string>();
  for (const species of [...reactants, ...products]) {
    for (const symbol of Object.keys(species.composition)) {
      if (seen.has(symbol)) continue;
      seen.add(symbol);
      elements.push(symbol);
    }
  }
  const columns = reactants.length + products.length;
  const matrix: Fraction[][] = elements.map(() => Array.from({ length: columns }, () => ZERO));
  const all = [...reactants, ...products];
  for (let col = 0; col < columns; col += 1) {
    const species = all[col] as SpeciesComposition;
    for (let row = 0; row < elements.length; row += 1) {
      const count = species.composition[elements[row] as string] ?? 0;
      matrix[row]![col] = makeFraction(BigInt(count));
    }
  }
  return { matrix, columns };
}

/** 精确有理数 RREF，返回零空间的一组基（每个自由变量对应一个向量）。 */
function nullspaceBasis(input: Fraction[][], columns: number): { rank: number; basis: Fraction[][] } {
  const rows = input.length;
  const matrix = input.map((row) => row.slice());
  const pivotCols: number[] = [];
  let pivotRow = 0;
  for (let col = 0; col < columns && pivotRow < rows; col += 1) {
    let selected = -1;
    for (let row = pivotRow; row < rows; row += 1) {
      if (!isZero(matrix[row]![col] as Fraction)) {
        selected = row;
        break;
      }
    }
    if (selected < 0) continue;
    if (selected !== pivotRow) {
      const tmp = matrix[selected] as Fraction[];
      matrix[selected] = matrix[pivotRow] as Fraction[];
      matrix[pivotRow] = tmp;
    }
    const pivotValue = matrix[pivotRow]![col] as Fraction;
    for (let c = col; c < columns; c += 1) {
      matrix[pivotRow]![c] = divFraction(matrix[pivotRow]![c] as Fraction, pivotValue);
    }
    for (let row = 0; row < rows; row += 1) {
      if (row === pivotRow) continue;
      const factor = matrix[row]![col] as Fraction;
      if (isZero(factor)) continue;
      for (let c = col; c < columns; c += 1) {
        matrix[row]![c] = subFraction(
          matrix[row]![c] as Fraction,
          mulFraction(factor, matrix[pivotRow]![c] as Fraction),
        );
      }
    }
    pivotCols.push(col);
    pivotRow += 1;
  }

  const pivotSet = new Set(pivotCols);
  const freeCols: number[] = [];
  for (let col = 0; col < columns; col += 1) {
    if (!pivotSet.has(col)) freeCols.push(col);
  }

  const basis: Fraction[][] = [];
  for (const freeCol of freeCols) {
    const vector: Fraction[] = Array.from({ length: columns }, () => ZERO);
    vector[freeCol] = ONE;
    for (let row = 0; row < pivotCols.length; row += 1) {
      const pivotCol = pivotCols[row] as number;
      vector[pivotCol] = negFraction(matrix[row]![freeCol] as Fraction);
    }
    basis.push(vector);
  }
  return { rank: pivotCols.length, basis };
}

function toIntegerCoefficients(vector: readonly Fraction[]): number[] | null {
  let common = 1n;
  for (const value of vector) common = lcmBig(common, value.d);
  const integers = vector.map((value) => absBig(value.n * (common / value.d)));
  let divisor = 0n;
  for (const value of integers) divisor = gcdBig(divisor, value);
  if (divisor === 0n) return null;
  const result: number[] = [];
  for (const value of integers) {
    const reduced = value / divisor;
    if (reduced > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    result.push(Number(reduced));
  }
  return result;
}

/**
 * 对给定的反应物组成与产物组成求配平系数。
 * 零空间维数为 1 且方向符号一致时返回最简整数系数；多解、无解或方向矛盾时给出原因。
 */
export function balanceSpecies(
  reactants: readonly SpeciesComposition[],
  products: readonly SpeciesComposition[],
): BalanceResult {
  if (reactants.length === 0 || products.length === 0) return { ok: false, reason: 'empty' };
  const built = buildMatrix(reactants, products);
  if (!built) return { ok: false, reason: 'invalid' };
  const { matrix, columns } = built;
  const { basis } = nullspaceBasis(matrix, columns);
  if (basis.length === 0) return { ok: false, reason: 'no-solution' };
  if (basis.length > 1) return { ok: false, reason: 'non-unique' };

  const reactantCount = reactants.length;
  const signOk = (vector: readonly Fraction[]): boolean =>
    vector.slice(0, reactantCount).every((value) => value.n < 0n) &&
    vector.slice(reactantCount).every((value) => value.n > 0n);

  let vector = basis[0] as Fraction[];
  if (!signOk(vector)) vector = vector.map(negFraction);
  if (!signOk(vector)) return { ok: false, reason: 'sign-conflict' };

  const coefficients = toIntegerCoefficients(vector);
  if (!coefficients) return { ok: false, reason: 'invalid' };

  return {
    ok: true,
    reaction: {
      reactants: reactants.map((species, index) => ({
        id: species.id,
        coefficient: coefficients[index] as number,
      })),
      products: products.map((species, offset) => ({
        id: species.id,
        coefficient: coefficients[reactantCount + offset] as number,
      })),
    },
  };
}

/** 按物质库 id 配平反应，如 `balanceReaction(['h2', 'o2'], ['water'])`。 */
export function balanceReaction(reactants: readonly string[], products: readonly string[]): BalanceResult {
  if (reactants.length === 0 || products.length === 0) return { ok: false, reason: 'empty' };
  const toSpecies = (id: string): SpeciesComposition | null => {
    const substance: Substance | undefined = getSubstance(id);
    return substance ? { id, composition: substance.composition } : null;
  };
  const reactantSpecies: SpeciesComposition[] = [];
  for (const id of reactants) {
    const species = toSpecies(id);
    if (!species) return { ok: false, reason: 'unknown-substance' };
    reactantSpecies.push(species);
  }
  const productSpecies: SpeciesComposition[] = [];
  for (const id of products) {
    const species = toSpecies(id);
    if (!species) return { ok: false, reason: 'unknown-substance' };
    productSpecies.push(species);
  }
  return balanceSpecies(reactantSpecies, productSpecies);
}

/** 便捷入口：配平成功返回反应，否则返回 null。 */
export function balanceReactionOrNull(
  reactants: readonly string[],
  products: readonly string[],
): BalancedReaction | null {
  const result = balanceReaction(reactants, products);
  return result.ok ? result.reaction : null;
}

function formulaLabel(id: string): string {
  return getSubstance(id)?.formula ?? id;
}

/** 把配平结果格式化为方程式，如 "2H2 + O2 → 2H2O"。 */
export function formatBalancedReaction(reaction: BalancedReaction): string {
  const side = (terms: readonly BalancedTerm[]): string =>
    terms
      .map((term) => `${term.coefficient > 1 ? term.coefficient : ''}${formulaLabel(term.id)}`)
      .join(' + ');
  return `${side(reaction.reactants)} → ${side(reaction.products)}`;
}

/** 配平反应的各物质标准生成吉布斯自由能变化 ΔrG°（kJ/mol，298.15 K）。 */
export function standardGibbsChangeKJPerMol(reaction: BalancedReaction): number | null {
  return sumFormation(reaction, (substance) => substance.deltaGfKJPerMol);
}

/** 配平反应的各物质标准生成焓变化 ΔrH°（kJ/mol，298.15 K）。 */
export function standardEnthalpyChangeKJPerMol(reaction: BalancedReaction): number | null {
  return sumFormation(reaction, (substance) => substance.deltaHfKJPerMol);
}

function sumFormation(
  reaction: BalancedReaction,
  pick: (substance: Substance) => number,
): number | null {
  let total = 0;
  for (const [sign, terms] of [
    [-1, reaction.reactants],
    [1, reaction.products],
  ] as const) {
    for (const term of terms) {
      const substance = getSubstance(term.id);
      if (!substance) return null;
      total += sign * term.coefficient * pick(substance);
    }
  }
  return total;
}
