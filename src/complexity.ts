/**
 * Which time complexity the problem's constraints point to: "n ≤ 2·10⁵ → O(n log n)".
 *
 * Read from the statement text (raw TeX as Codeforces / AtCoder / CSES serve it, LeetCode's
 * <sup> powers, or plain text): the biggest size variable (n, m, q, |s|, nums.length…) with an
 * upper bound, mapped with the usual table (about 10⁸ simple steps per second).
 */

export interface ComplexityHint {
  /** The size it is based on, as written: "n", "N", "|s|", "nums.length". */
  name: string;
  bound: number;
  /** e.g. "O(n log n)" */
  fits: string;
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', le: '≤', leq: '≤', ge: '≥', nbsp: ' ', thinsp: ' ', middot: '·', times: '×', minus: '-', quot: '"', apos: "'" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

/** Statement HTML (or text) → plain text with powers as ^ and indexes as _. */
export function statementText(html: string): string {
  return decode(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, '^{$1}')
      .replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, '_{$1}')
      .replace(/<br\s*\/?>|<\/(p|div|li|pre|h\d|tr)>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  );
}

const SUPERSCRIPT: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

/** TeX and typography → one spelling: ≤, ·, ^, plain digits. */
function normalize(text: string): string {
  let s = text
    .replace(/\$+/g, ' ')
    .replace(/\\(?:leqslant|leq|le)(?![a-z])|<=|⩽|≦/g, '≤')
    .replace(/\\(?:cdot|times|ast)(?![a-z])|[×⋅∗*]/g, '·')
    .replace(/[−–]/g, '-')
    .replace(/\\(?:left|right|mathrm|mathit|text|operatorname|displaystyle|textstyle)(?![a-z])/g, '')
    .replace(/\\(?:,|;|!|:| )|~/g, ' ')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^' + [...m].map((c) => SUPERSCRIPT[c]).join(''))
    .replace(/\{,\}/g, '.')
    .replace(/\^\s*\{\s*([^{}]*?)\s*\}/g, '^$1')
    .replace(/_\s*\{\s*([^{}]*?)\s*\}/g, '_$1')
    .replace(/[{}]/g, ' ')
    .replace(/\\sum(?![a-z])/g, ' sum ')
    .replace(/[    - ]/g, ' ');
  // Thousands separators: "100 000", "200,000" (a comma only without a space after it).
  for (let i = 0; i < 3; i++) s = s.replace(/(\d) (\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d{3})(?![\d.])/g, '$1$2');
  return s;
}

const NUM = String.raw`-?\d+(?:\.\d+)?(?:\s*·\s*10\s*\^\s*-?\d+|\s*\^\s*\d+|[eE]\d+)?`;
const VAR = String.raw`\|[A-Za-z]\w*\||[A-Za-z]\w*(?:\.(?:length|size)(?:\(\))?)?(?:_\w+|\[\w+\])?`;
const TERM = String.raw`(?:${NUM}|${VAR}(?:\s*,\s*(?:${VAR}))*)`;
const CHAIN = new RegExp(String.raw`${TERM}(?:\s*≤\s*${TERM})+`, 'g');
const SUM = new RegExp(
  String.raw`sum\s+of\s+(?:all\s+)?(?:the\s+)?(?:values\s+of\s+)?(${VAR})\b[^.≤]{0,80}?(?:does\s+not\s+exceed|doesn't\s+exceed|not\s+exceed|is\s+at\s+most|at\s+most|≤)\s*(${NUM})`,
  'gi',
);

export function parseNumber(raw: string): number | undefined {
  const s = raw.replace(/\s+/g, '');
  let m = /^(-?\d+(?:\.\d+)?)·10\^(-?\d+)$/.exec(s);
  if (m) return Number(m[1]) * 10 ** Number(m[2]);
  m = /^(-?\d+)\^(\d+)$/.exec(s);
  if (m) return Number(m[1]) ** Number(m[2]);
  m = /^(-?\d+(?:\.\d+)?)[eE](\d+)$/.exec(s);
  if (m) return Number(m[1]) * 10 ** Number(m[2]);
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** Sizes, in the order they are preferred; t / T count test cases and are never used. */
function sizeRank(name: string): number {
  if (/^\|\w+\|$/.test(name) || /\.(length|size)(\(\))?$/.test(name)) return 2;
  if (/^[nmqNMQ]$/.test(name)) return 2;
  if (/^[kK]$/.test(name)) return 1;
  return 0;
}

/** Every size variable with its biggest upper bound. */
export function findBounds(text: string): Map<string, number> {
  const s = normalize(text);
  const direct = new Map<string, number>();
  const put = (map: Map<string, number>, name: string, v: number) => {
    if (sizeRank(name) && v >= 1 && (!map.has(name) || map.get(name)! < v)) map.set(name, v);
  };
  for (const m of s.matchAll(CHAIN)) {
    const terms = m[0].split('≤').map((t) => t.trim());
    for (let i = 0; i < terms.length; i++) {
      if (parseNumber(terms[i]) !== undefined) continue;
      // The first number to the right is the upper bound ("k ≤ n ≤ 10^5": both are ≤ 10^5).
      let bound: number | undefined;
      for (let j = i + 1; j < terms.length && bound === undefined; j++) bound = parseNumber(terms[j]);
      if (bound === undefined) continue;
      for (const v of terms[i].split(',')) put(direct, v.trim(), bound);
    }
  }
  // "the sum of n over all test cases does not exceed 2·10^5": used when n has no bound of its own.
  for (const m of s.matchAll(SUM)) {
    const v = parseNumber(m[2]);
    if (v !== undefined && !direct.has(m[1])) put(direct, m[1], v);
  }
  return direct;
}

/** The usual table: what tends to pass for an input of this size in a second or two. */
export function fitsFor(n: number): string {
  if (n <= 11) return 'O(n!)';
  if (n <= 23) return 'O(2ⁿ·n)';
  if (n <= 45) return 'O(2^(n/2))';
  if (n <= 120) return 'O(n⁴)';
  if (n <= 600) return 'O(n³)';
  if (n <= 1e4) return 'O(n²)';
  if (n <= 5e4) return 'O(n√n)';
  if (n <= 1e6) return 'O(n log n)';
  if (n <= 1e8) return 'O(n)';
  if (n <= 1e12) return 'O(√n)';
  return 'O(log n)';
}

export function complexityHint(text: string): ComplexityHint | undefined {
  const bounds = findBounds(text);
  let best: { name: string; bound: number; rank: number } | undefined;
  for (const [name, bound] of bounds) {
    const rank = sizeRank(name);
    if (!best || rank > best.rank || (rank === best.rank && bound > best.bound)) best = { name, bound, rank };
  }
  return best ? { name: best.name, bound: best.bound, fits: fitsFor(best.bound) } : undefined;
}

const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 200000 → "2·10⁵", 100000 → "10⁵", 5000 → "5000". */
export function prettyBound(n: number): string {
  if (n < 1e4 || !Number.isFinite(n)) return String(n);
  const k = Math.floor(Math.log10(n) + 1e-9);
  const a = Math.round((n / 10 ** k) * 100) / 100;
  if (Math.abs(a * 10 ** k - n) > n * 1e-9) return String(n);
  const pow = [...String(k)].map((d) => SUP_DIGITS[Number(d)]).join('');
  return a === 1 ? `10${pow}` : `${a}·10${pow}`;
}
