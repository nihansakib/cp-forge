import * as fs from 'fs';
import * as path from 'path';

/**
 * The algorithm library: tested snippets in resources/library/<lang>/<id>.<ext>, each starting
 * with metadata comments (`// @name ...`, `# @name ...` in Python):
 *
 *   @name, @category, @tags, @usage (repeatable), @complexity, @requires (ids), @compilers (gcc)
 *
 * Inserted code is marked with `// [cpf] <id>: ...` so a second insert knows what the file
 * already has, skips it, and puts new code after it (dependencies first).
 */

export type LibLang = 'cpp' | 'python';

export interface Algorithm {
  id: string;
  lang: LibLang;
  name: string;
  category: string;
  tags: string[];
  usage: string[];
  complexity: string;
  requires: string[];
  /** Compilers the code needs ("gcc" for pb_ds); empty: any. */
  compilers: string[];
  code: string;
}

export interface Library {
  lang: LibLang;
  list: Algorithm[];
  byId: Map<string, Algorithm>;
}

export interface TextInsert {
  offset: number;
  text: string;
}

export interface InsertPlan {
  edits: TextInsert[];
  /** Algorithms inserted, dependencies first. */
  added: Algorithm[];
  /** Line (in the new text) of the first inserted marker, to reveal it. */
  revealLine: number;
}

export const CATEGORY_ORDER = [
  'Data structures',
  'Graphs',
  'Trees',
  'Strings',
  'Math',
  'Geometry',
  'DP and techniques',
  'Input, output and debugging',
];

const EXT: Record<LibLang, string> = { cpp: '.cpp', python: '.py' };
const COMMENT: Record<LibLang, string> = { cpp: '//', python: '#' };

export function libLangFor(file: string): LibLang | undefined {
  const ext = path.extname(file).toLowerCase();
  if (['.cpp', '.cc', '.cxx', '.c++', '.h', '.hpp', '.hh', '.hxx'].includes(ext)) return 'cpp';
  if (ext === '.py') return 'python';
  return undefined;
}

export function parseAlgorithm(id: string, lang: LibLang, text: string): Algorithm {
  const c = COMMENT[lang];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const meta: Record<string, string[]> = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = new RegExp(`^${c === '//' ? '\\/\\/' : '#'}\\s*@(\\w+)\\s?(.*)$`).exec(lines[i]);
    if (!m) break;
    (meta[m[1]] ??= []).push(m[2].trim());
  }
  while (i < lines.length && !lines[i].trim()) i++;
  const code = lines.slice(i).join('\n').replace(/\s+$/, '');
  const one = (k: string) => (meta[k] ?? []).join(' ').trim();
  const words = (k: string) => one(k).split(/[\s,]+/).filter(Boolean);
  const a: Algorithm = {
    id,
    lang,
    name: one('name') || id,
    category: one('category') || 'Other',
    tags: words('tags'),
    usage: meta.usage ?? [],
    complexity: one('complexity'),
    requires: words('requires'),
    compilers: words('compilers'),
    code,
  };
  if (!/^\w+$/.test(id)) throw new Error(`bad library id "${id}"`);
  if (!code) throw new Error(`library entry ${id} has no code`);
  return a;
}

function categoryRank(c: string): number {
  const i = CATEGORY_ORDER.indexOf(c);
  return i === -1 ? CATEGORY_ORDER.length : i;
}

/** Reads resources/library/<lang>. A missing folder gives an empty library. */
export function loadLibrary(root: string, lang: LibLang): Library {
  const dir = path.join(root, lang);
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(EXT[lang]));
  } catch {
    /* no library for this language */
  }
  const list = files.map((f) => parseAlgorithm(path.basename(f, EXT[lang]), lang, fs.readFileSync(path.join(dir, f), 'utf8')));
  list.sort((a, b) => categoryRank(a.category) - categoryRank(b.category) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const byId = new Map(list.map((a) => [a.id, a] as const));
  for (const a of list)
    for (const r of a.requires) if (!byId.has(r)) throw new Error(`library entry ${a.id} requires unknown ${r}`);
  return { lang, list, byId };
}

/** The text inserted for one algorithm: a marker line, how to use it, the code. */
export function blockFor(a: Algorithm): string {
  const c = COMMENT[a.lang];
  const head = `${c} [cpf] ${a.id}: ${a.name}${a.complexity && a.complexity !== '-' ? `, ${a.complexity}` : ''}`;
  return [head, ...a.usage.map((u) => `${c} ${u}`), a.code].join('\n');
}

/** Ids of library code already in a file. */
export function present(text: string): Set<string> {
  const ids = new Set<string>();
  for (const m of text.matchAll(/^[ \t]*(?:\/\/|#)[ \t]*\[cpf\][ \t]+(\w+)/gm)) ids.add(m[1]);
  return ids;
}

/** What to insert for `id`: its dependencies first, nothing already in `have`. */
export function resolve(lib: Library, id: string, have: Set<string> = new Set()): Algorithm[] {
  const out: Algorithm[] = [];
  const state = new Map<string, 1 | 2>();
  const visit = (x: string) => {
    if (have.has(x) || state.get(x) === 2) return;
    if (state.get(x) === 1) throw new Error(`library dependency cycle at ${x}`);
    const a = lib.byId.get(x);
    if (!a) throw new Error(`unknown library entry ${x}`);
    state.set(x, 1);
    a.requires.forEach(visit);
    state.set(x, 2);
    out.push(a);
  };
  visit(id);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Where the code goes
// ---------------------------------------------------------------------------------------------

/** Brace depth at the start of every line (C++), ignoring comments, strings and characters. */
function braceDepths(lines: string[]): number[] {
  const depth: number[] = [];
  let d = 0;
  let block = false;
  for (const line of lines) {
    depth.push(d);
    let q: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (block) {
        if (ch === '*' && line[i + 1] === '/') block = false, i++;
      } else if (q) {
        if (ch === '\\') i++;
        else if (ch === q) q = null;
      } else if (ch === '/' && line[i + 1] === '/') break;
      else if (ch === '/' && line[i + 1] === '*') block = true, i++;
      else if (ch === '"' || ch === "'") q = ch;
      else if (ch === '{') d++;
      else if (ch === '}') d = Math.max(0, d - 1);
    }
  }
  return depth;
}

/** Index of the last line of the library block whose marker is at `start`. */
function blockEnd(lines: string[], start: number, lang: LibLang): number {
  const depth = lang === 'cpp' ? braceDepths(lines) : lines.map(() => 0);
  let pp = 0; // #if nesting opened inside the block
  let last = start;
  for (let i = start + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (lang === 'cpp' && depth[i] === 0) {
      if (/^#\s*if/.test(t)) pp++;
      else if (/^#\s*endif/.test(t)) pp = Math.max(0, pp - 1);
    }
    if (!t) {
      if (depth[i] === 0 && pp === 0) break;
      continue;
    }
    last = i;
  }
  return last;
}

/** Last line of the file's preamble (includes, using, defines, constants, imports), or -1. */
function preambleEnd(lines: string[], lang: LibLang): number {
  let last = -1;
  let inComment = false;
  let inParens = false; // Python: from x import (a,\n b)
  let continued = false; // C++: preprocessor line ending in a backslash
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (lang === 'cpp') {
      if (continued) {
        last = i;
        continued = t.endsWith('\\');
        continue;
      }
      if (inComment) {
        if (t.includes('*/')) inComment = false;
        continue;
      }
      if (!t || t.startsWith('//')) continue;
      if (t.startsWith('/*')) {
        inComment = !t.includes('*/');
        continue;
      }
      if (t.startsWith('#')) {
        last = i;
        continued = t.endsWith('\\');
        continue;
      }
      if (t.endsWith(';') && /^(using\s|typedef\s|namespace\s+\w+\s*=|template\s*<[^{]*>\s*using\s|(static\s+)?(const|constexpr)\s)/.test(t)) {
        last = i;
        continue;
      }
      break;
    } else {
      if (inParens) {
        last = i;
        if (t.includes(')')) inParens = false;
        continue;
      }
      if (!t || t.startsWith('#')) continue;
      if (/^(import\s|from\s+\S+\s+import\s)/.test(t)) {
        last = i;
        inParens = t.includes('(') && !t.includes(')');
        continue;
      }
      if (/^(sys\.\w+\(.*\)|input\s*=.*)$/.test(t)) {
        last = i;
        continue;
      }
      break;
    }
  }
  return last;
}

function skeleton(lang: LibLang, blocks: string): string {
  if (lang === 'cpp')
    return `#include <bits/stdc++.h>\nusing namespace std;\n\n${blocks}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n`;
  return `import sys\n\n${blocks}\n\n\ndef main():\n    pass\n\n\nmain()\n`;
}

/**
 * Edits that add `algos` (from `resolve`) to a file: after the code CP Forge inserted before,
 * else after the includes / imports at the top. An empty file gets a whole program; a C++ file
 * without includes gets <bits/stdc++.h>, one without `using namespace std;` gets it.
 */
export function planInsert(docText: string, lang: LibLang, algos: Algorithm[]): InsertPlan {
  if (!algos.length) return { edits: [], added: [], revealLine: 0 };
  const eol = docText.includes('\r\n') ? '\r\n' : '\n';
  const fix = (s: string) => (eol === '\n' ? s : s.replace(/\n/g, eol));
  const blocks = algos.map(blockFor).join('\n\n');
  if (!docText.trim()) {
    const text = skeleton(lang, blocks);
    return { edits: [{ offset: 0, text: fix(text) }], added: algos, revealLine: lineOf(text, '[cpf]') };
  }
  const lines = docText.split(/\r?\n/);
  const starts: number[] = [];
  for (let i = 0, off = 0; i < lines.length; i++) {
    starts.push(off);
    off += lines[i].length + (i < lines.length - 1 ? (docText[off + lines[i].length] === '\r' ? 2 : 1) : 0);
  }
  const offsetAfterLine = (i: number) => (i + 1 < lines.length ? starts[i + 1] : docText.length);

  const edits: TextInsert[] = [];
  let header = '';
  if (lang === 'cpp') {
    const hasInclude = lines.some((l) => /^\s*#\s*include\b/.test(l));
    const hasStd = lines.some((l) => /^\s*using\s+namespace\s+std\s*;/.test(l));
    if (!hasInclude) header = '#include <bits/stdc++.h>\n' + (hasStd ? '' : 'using namespace std;\n');
    else if (!hasStd) {
      let lastInclude = -1;
      lines.forEach((l, i) => /^\s*#\s*include\b/.test(l) && (lastInclude = i));
      const at = offsetAfterLine(lastInclude);
      edits.push({ offset: at, text: (at === docText.length && !docText.endsWith('\n') ? '\n' : '') + 'using namespace std;\n' });
    }
  }

  // after the last library block, else after the preamble
  let markerLine = -1;
  lines.forEach((l, i) => /^\s*(?:\/\/|#)\s*\[cpf\]\s+\w+/.test(l) && (markerLine = i));
  let after = markerLine >= 0 ? blockEnd(lines, markerLine, lang) : preambleEnd(lines, lang);
  if (after < 0 && lang === 'python') {
    // keep a shebang / coding line first
    let i = 0;
    while (i < lines.length && /^#(!|.*coding[:=])/.test(lines[i])) i++;
    after = i - 1;
  }

  let text: string;
  let offset: number;
  if (after < 0) {
    offset = 0;
    text = (header ? header + '\n' : '') + blocks + '\n' + (lines[0].trim() ? '\n' : '');
    header = '';
  } else {
    offset = offsetAfterLine(after);
    const atEnd = after === lines.length - 1;
    const next = atEnd ? undefined : lines[after + 1];
    const needNl = atEnd && !/\n$/.test(docText) ? '\n' : '';
    text = needNl + (lines[after].trim() ? '\n' : '') + blocks + '\n' + (next !== undefined && next.trim() ? '\n' : '');
  }
  if (header) edits.push({ offset: 0, text: header + '\n' });
  // one insert per offset (the header and the code at the top of a file without a preamble)
  const same = edits.find((e) => e.offset === offset);
  if (same) same.text += text;
  else edits.push({ offset, text });
  edits.sort((a, b) => a.offset - b.offset);
  for (const e of edits) e.text = fix(e.text);
  const result = applyInserts(docText, edits);
  return { edits, added: algos, revealLine: lineOf(result, `[cpf] ${algos[0].id}:`) };
}

function lineOf(text: string, needle: string): number {
  const at = text.indexOf(needle);
  return at < 0 ? 0 : text.slice(0, at).split('\n').length - 1;
}

/** Applies inserts (offsets in the original text). */
export function applyInserts(text: string, edits: TextInsert[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.offset - a.offset)) out = out.slice(0, e.offset) + e.text + out.slice(e.offset);
  return out;
}

/** Whether a C++ compile command is (Apple) clang, which lacks the GCC-only parts (pb_ds). */
export function isClangCommand(cmd: string): boolean {
  const base = path.basename(cmd).toLowerCase();
  if (base.includes('clang')) return true;
  if (/^g\+\+-\d+(\.exe)?$/.test(base) || /gcc|mingw/.test(cmd.toLowerCase())) return false;
  return process.platform === 'darwin' && /^(g\+\+|c\+\+)$/.test(base);
}

/** Text the QuickPick and completions search: name, id, tags, category. */
export function searchText(a: Algorithm): string {
  return [a.name, a.id, a.category, ...a.tags].join(' ');
}
