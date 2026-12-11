import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { ProblemData } from './types';

/** Testcases live next to the solution: <dir>/.cpforge/<file name>.json */
export function dataFile(src: string): string {
  return path.join(path.dirname(src), '.cpforge', path.basename(src) + '.json');
}

export function newId(): string {
  return crypto.randomBytes(6).toString('hex');
}

/** Inputs and outputs bigger than this live in their own files: <dir>/.cpforge/<file>.data/<id>.in|.ans */
export const BIG_TEST_BYTES = 256 * 1024;

export function bigDataDir(src: string): string {
  return path.join(path.dirname(src), '.cpforge', path.basename(src) + '.data');
}

/** What each big-test file holds now, so unchanged tests are not written again. */
const written = new Map<string, string>();

const FIELDS = [
  ['input', 'in'],
  ['output', 'ans'],
] as const;

export function load(src: string): ProblemData | undefined {
  try {
    const d = JSON.parse(fs.readFileSync(dataFile(src), 'utf8'));
    if (!d || !Array.isArray(d.tests)) return undefined;
    // A link saved by an older version could keep the browser's one-time import token.
    if (typeof d.url === 'string') d.url = d.url.replace(/#cpforge[^#]*$/, '');
    const dir = bigDataDir(src);
    const text = (t: any, field: 'input' | 'output'): string => {
      const ref = t[`${field}File`];
      if (typeof ref === 'string' && /^[\w.-]+$/.test(ref)) {
        try {
          const p = path.join(dir, ref);
          const v = fs.readFileSync(p, 'utf8');
          written.set(p, v);
          return v;
        } catch {
          return '';
        }
      }
      return typeof t[field] === 'string' ? t[field] : '';
    };
    d.tests = d.tests.map((t: any) => ({
      id: typeof t.id === 'string' && /^[\w-]+$/.test(t.id) ? t.id : newId(),
      input: text(t, 'input'),
      output: text(t, 'output'),
      ...(t.sample ? { sample: true } : {}),
    }));
    d.version = 1;
    if (typeof d.name !== 'string') d.name = path.basename(src, path.extname(src));
    return d as ProblemData;
  } catch {
    return undefined;
  }
}

/**
 * Saves the problem. Big inputs/outputs go to files of their own and are only rewritten when they
 * change, so editing one small test of a problem with 50 MB of tests stays instant.
 */
export function save(src: string, data: ProblemData): void {
  const f = dataFile(src);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const dir = bigDataDir(src);
  const used = new Set<string>();
  const tests = data.tests.map((t) => {
    const out: Record<string, unknown> = { ...t };
    for (const [field, ext] of FIELDS) {
      const v = t[field];
      if (v.length <= BIG_TEST_BYTES) continue;
      const name = `${t.id}.${ext}`;
      const p = path.join(dir, name);
      if (written.get(p) !== v || !fs.existsSync(p)) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(p, v);
        written.set(p, v);
      }
      out[field] = '';
      out[`${field}File`] = name;
      used.add(name);
    }
    return out;
  });
  // Files of deleted tests, or of tests that became small.
  try {
    for (const n of fs.readdirSync(dir)) {
      if (used.has(n)) continue;
      fs.rmSync(path.join(dir, n), { force: true });
      written.delete(path.join(dir, n));
    }
    if (!used.size) fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* no big tests */
  }
  fs.writeFileSync(f, JSON.stringify({ ...data, tests }, null, 2));
}

/** Cyrillic letters (Russian, Ukrainian, Kazakh: common on Codeforces) in Latin, for file names. */
const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ә: 'a', ғ: 'gh', қ: 'q',
  ң: 'ng', ө: 'o', ұ: 'u', ү: 'u', һ: 'h', ў: 'u', ј: 'j', љ: 'lj', њ: 'nj', ћ: 'c', ђ: 'dj', џ: 'dz', ѓ: 'g', ќ: 'k', ѕ: 'dz',
};

/** Greek letters (after accents are taken off), and Latin letters that have no accent to take off. */
const OTHER: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x',
  ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
  ß: 'ss', æ: 'ae', ø: 'o', œ: 'oe', đ: 'd', ð: 'd', ł: 'l', þ: 'th', ı: 'i', ħ: 'h', ŋ: 'ng',
};

function spell(ch: string, table: Record<string, string>): string {
  const low = ch.toLowerCase();
  const t = table[low];
  if (t === undefined) return ch;
  return ch !== low && t ? t[0].toUpperCase() + t.slice(1) : t;
}

/** The name in Latin letters where there is a spelling for them; other scripts are left as they are. */
function latin(name: string): string {
  return name
    .replace(/[\u0400-\u04ff]/g, (ch) => spell(ch, CYRILLIC))
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\x00-\x7f]/g, (ch) => spell(ch, OTHER));
}

/**
 * How many of the name's letters a file name loses (a script with no Latin spelling here, such as
 * Japanese, Chinese, Korean, Arabic or Bengali), and how many Latin letters it keeps.
 */
export function letterLoss(name: string): { lost: number; kept: number } {
  const l = latin(name);
  return { lost: (l.match(/[^\x00-\x7f]/gu) ?? []).filter((c) => /[\p{L}\p{N}]/u.test(c)).length, kept: (l.match(/[A-Za-z]/g) ?? []).length };
}

/** "A. Watermelon" -> "A_Watermelon", "B. Димаш" -> "B_Dimash" (safe as a file name on every OS). */
export function sanitizeName(name: string): string {
  const base = latin(name)
    .replace(/[^\w]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
  // Windows cannot create files with these names, whatever the extension.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? base + '_' : base;
}

/**
 * The file name for a problem (or a contest's folder). A name mostly in a script that has no
 * Latin spelling here keeps what it can (the letter, numbers, Latin words) and gets `tag`, the
 * problem's or contest's id from its link, so the file still says which problem it is.
 */
export function fileBase(name: string, tag?: string): string {
  const base = sanitizeName(name);
  const id = tag ? sanitizeName(tag) : '';
  const { lost, kept } = letterLoss(name);
  // Enough of it is left ("2023_AtCoder_Beginner_Contest_300"), or the id is already in it ("No_1").
  if (!id || lost <= kept || base.toLowerCase().split('_').includes(id.toLowerCase())) return base;
  return sanitizeName(base ? `${base}_${id}` : id);
}
