import { CheckerMode } from './types';

export interface CheckOptions {
  mode: CheckerMode;
  epsilon: number;
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function tokens(s: string): string[] {
  return s.split(/\s+/).filter(Boolean);
}

/** Lines with \r removed, trailing spaces stripped and trailing blank lines dropped. */
export function normalizeLines(s: string): string[] {
  const lines = s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function tokenEqual(a: string, b: string, o: CheckOptions): boolean {
  if (a === b) return true;
  if (o.mode === 'nocase') return a.toLowerCase() === b.toLowerCase();
  if (o.mode === 'float' && NUMBER.test(a) && NUMBER.test(b)) {
    const x = Number(a);
    const y = Number(b);
    const d = Math.abs(x - y);
    return d <= o.epsilon || d <= o.epsilon * Math.max(Math.abs(x), Math.abs(y));
  }
  return false;
}

function lineEqual(a: string, b: string, o: CheckOptions): boolean {
  if (o.mode === 'exact') return a === b;
  const ta = tokens(a);
  const tb = tokens(b);
  return ta.length === tb.length && ta.every((t, i) => tokenEqual(t, tb[i], o));
}

/** ASCII whitespace, as \s means it for the outputs judges compare. */
const isWs = (c: number) => c === 32 || (c >= 9 && c <= 13);

/** The next line of `s` from `pos`: [start, end without trailing spaces, start of the next line]. */
function nextLine(s: string, pos: number): [number, number, number] | null {
  if (pos >= s.length) return null;
  let e = s.indexOf('\n', pos);
  if (e < 0) e = s.length;
  let end = e;
  while (end > pos && isWs(s.charCodeAt(end - 1))) end--;
  return [pos, end, e + 1];
}

function sameText(a: string, as: number, ae: number, b: string, bs: number, be: number): boolean {
  if (ae - as !== be - bs) return false;
  for (let k = 0; k < ae - as; k++) if (a.charCodeAt(as + k) !== b.charCodeAt(bs + k)) return false;
  return true;
}

/** Whitespace-separated tokens compared in place: no arrays, so outputs of many MB are quick. */
function checkTokens(a: string, b: string, o: CheckOptions): boolean {
  let i = 0;
  let j = 0;
  const na = a.length;
  const nb = b.length;
  for (;;) {
    while (i < na && isWs(a.charCodeAt(i))) i++;
    while (j < nb && isWs(b.charCodeAt(j))) j++;
    if (i >= na || j >= nb) return i >= na && j >= nb;
    const si = i;
    const sj = j;
    while (i < na && !isWs(a.charCodeAt(i))) i++;
    while (j < nb && !isWs(b.charCodeAt(j))) j++;
    if (sameText(a, si, i, b, sj, j)) continue;
    if (o.mode === 'token' || !tokenEqual(a.slice(si, i), b.slice(sj, j), o)) return false;
  }
}

/** Lines compared in place, ignoring trailing spaces, \r and blank lines at the end. */
function checkLines(a: string, b: string): boolean {
  let i = 0;
  let j = 0;
  for (;;) {
    const la = nextLine(a, i);
    const lb = nextLine(b, j);
    if (!la || !lb) {
      // What is left on the longer side must be blank lines only.
      let rest = la ? la : lb;
      const s = la ? a : b;
      while (rest) {
        if (rest[1] > rest[0]) return false;
        rest = nextLine(s, rest[2]);
      }
      return true;
    }
    if (!sameText(a, la[0], la[1], b, lb[0], lb[1])) return false;
    i = la[2];
    j = lb[2];
  }
}

/** True when `received` should be accepted for `expected`. */
export function check(expected: string, received: string, o: CheckOptions): boolean {
  return o.mode === 'exact' ? checkLines(expected, received) : checkTokens(expected, received, o);
}

/** Lines of `s` up to `limit` (without splitting the whole text). */
function firstLines(s: string, limit: number): string[] {
  const out: string[] = [];
  for (let l = nextLine(s, 0); l && out.length < limit; l = nextLine(s, l[2])) out.push(s.slice(l[0], l[1]));
  return out;
}

function countLines(s: string): number {
  let n = 0;
  for (let l = nextLine(s, 0); l; l = nextLine(s, l[2])) n++;
  return n;
}

/**
 * Line indexes (0-based) where the received output differs from the expected one.
 * Indexes past the end of the received output mean lines are missing.
 * Only the part of the output the panel shows (`shownBytes`) is compared, so a wrong answer on a
 * huge output is reported at once.
 */
export function lineDiff(expected: string, received: string, o: CheckOptions, shownBytes = 64 * 1024): number[] {
  const shown = (s: string) => countLines(s.length > shownBytes ? s.slice(0, shownBytes) : s);
  const limit = received.length > shownBytes ? shown(received) : Math.max(shown(expected), countLines(received));
  const a = firstLines(expected, limit);
  const b = firstLines(received, limit);
  while (a.length && a[a.length - 1] === '' && a.length >= b.length) a.pop();
  while (b.length && b[b.length - 1] === '' && b.length > a.length) b.pop();
  const bad: number[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!lineEqual(a[i] ?? '', b[i] ?? '', o) || (a[i] === undefined) !== (b[i] === undefined)) bad.push(i);
  }
  return bad;
}
