import * as http from 'http';
import * as https from 'https';
import * as zlib from 'zlib';
import { ComplexityHint, complexityHint, statementText } from './complexity';
import { LeetCodeInfo, linesPerExample, parseMeta } from './leetcode';

/**
 * Import a problem (name, limits, samples) from a judge site by link or ID.
 *
 * Sites that serve their pages to normal HTTP clients are read directly. Sites behind a browser
 * check (Cloudflare "Just a moment...") are never worked around: the problem is opened in the
 * browser instead, where Competitive Companion can send it to CP Forge's listener.
 */

export interface ImportedProblem {
  /** Site id, e.g. "atcoder". */
  site: string;
  siteName: string;
  name: string;
  group?: string;
  url: string;
  /** milliseconds */
  timeLimit?: number;
  /** megabytes */
  memoryLimit?: number;
  interactive?: boolean;
  tests: { input: string; output: string }[];
  /** LeetCode: the function to call, and the code templates. */
  leetcode?: LeetCodeInfo;
  /** What the constraints point to, when the statement has them. */
  complexity?: ComplexityHint;
}

/**
 * direct:  the page is downloaded and read.
 * try:     downloaded when the site allows it, otherwise opened in the browser.
 * browser: always opened in the browser (the site blocks non-browser clients or needs JavaScript).
 */
export type SiteMode = 'direct' | 'try' | 'browser';

/** What the panel needs to show the site picker. */
export interface SiteInfo {
  id: string;
  name: string;
  mode: SiteMode;
  /** An ID (or link) the user could type. */
  example: string;
  /** Domains that belong to the site; sub-domains match too. */
  hosts: string[];
}

export interface HttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}
export interface RequestInit {
  method?: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, string>;
}
export type Getter = ((url: string, init?: RequestInit) => Promise<HttpResponse>) & {
  /** Give up on the first browser check instead of asking again (a browser is ready to take over). */
  once?: boolean;
};

export class ImportError extends Error {}

/** The problem has to be opened in a browser (and sent with Competitive Companion). */
export class BrowserNeeded extends Error {
  constructor(
    readonly site: SiteInfo | undefined,
    readonly url: string,
    readonly reason: 'blocked' | 'browser' | 'unknown',
  ) {
    super(
      reason === 'blocked'
        ? `${site?.name ?? 'The site'} only lets browsers in.`
        : reason === 'browser'
          ? `${site?.name ?? 'This site'} can only be read in a browser.`
          : 'CP Forge does not know this site.',
    );
  }
}

/** The link when it is an http(s) URL; anything else (command:, file:, javascript:, vscode:) is dropped. */
export function webUrl(u: string | undefined): string | undefined {
  if (!u) return undefined;
  try {
    const p = new URL(u);
    return p.protocol === 'http:' || p.protocol === 'https:' ? u : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------- HTTP

export const USER_AGENT = 'CP-Forge (VS Code extension; problem import)';
const MAX_BODY = 16 * 1024 * 1024;

/** GET with redirects, gzip/deflate/br and a timeout. Uses VS Code's proxy settings (node http). */
export function httpGet(url: string, timeoutMs = 15000, redirects = 5): Promise<HttpResponse> {
  return httpRequest(url, {}, timeoutMs, redirects);
}

/** GET or POST (for APIs such as LeetCode's) with redirects, decompression and a timeout. */
export function httpRequest(url: string, init: RequestInit = {}, timeoutMs = 15000, redirects = 5): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      reject(new ImportError(`Not a valid link: ${url}`));
      return;
    }
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : undefined;
    if (!mod) {
      reject(new ImportError(`Only http and https links work: ${url}`));
      return;
    }
    const req = mod.request(
      u,
      {
        method: init.method ?? 'GET',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en',
          'Accept-Encoding': 'gzip, deflate, br',
          ...(init.body !== undefined ? { 'Content-Length': String(Buffer.byteLength(init.body)) } : {}),
          ...init.headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirects <= 0) {
            reject(new ImportError(`${u.host} redirected too many times.`));
            return;
          }
          httpRequest(new URL(res.headers.location, u).toString(), init, timeoutMs, redirects - 1).then(resolve, reject);
          return;
        }
        const enc = String(res.headers['content-encoding'] ?? '').toLowerCase();
        let stream: NodeJS.ReadableStream = res;
        if (enc === 'gzip' || enc === 'x-gzip') stream = res.pipe(zlib.createGunzip());
        else if (enc === 'deflate') stream = res.pipe(zlib.createInflate());
        else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress());
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BODY) req.destroy(new ImportError(`The page from ${u.host} is too large.`));
          else chunks.push(c);
        });
        stream.on('end', () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
        stream.on('error', (e) => reject(new ImportError(`Could not read the answer from ${u.host}: ${e.message}`)));
      },
    );
    req.on('timeout', () => req.destroy(new ImportError(`${u.host} did not answer within ${Math.round(timeoutMs / 1000)} s.`)));
    req.on('error', (e) => reject(e instanceof ImportError ? e : new ImportError(`Could not reach ${u.host}: ${e.message}`)));
    req.end(init.body);
  });
}

/** A browser check page (Cloudflare and similar), or a plain refusal of non-browser clients. */
function isBlocked(r: HttpResponse): boolean {
  if (r.headers['cf-mitigated'] === 'challenge') return true;
  if (r.status !== 403 && r.status !== 503) return false;
  return r.status === 403 || /just a moment|cf-chl|challenge-platform|attention required/i.test(r.body);
}

/**
 * Waits before asking again when a site answers with a browser check. Codeforces shows its check
 * only now and then, so a plain request a moment later often gets the page. The check itself is
 * never answered or worked around: after these tries the problem opens in the browser.
 */
export const blockedRetryDelaysMs = [1500, 3500];

async function fetchText(get: Getter, site: SiteInfo, url: string): Promise<string> {
  let r = await get(url);
  for (const ms of get.once ? [] : blockedRetryDelaysMs) {
    if (!isBlocked(r)) break;
    await new Promise((done) => setTimeout(done, ms));
    r = await get(url);
  }
  if (isBlocked(r)) throw new BrowserNeeded(site, url, 'blocked');
  if (r.status === 404) throw new ImportError(`${site.name} has no such problem (404). Check the link or ID.`);
  if (r.status === 429) throw new ImportError(`${site.name} says too many requests. Wait a minute and try again.`);
  if (r.status >= 400) throw new ImportError(`${site.name} answered with HTTP ${r.status}.`);
  return r.body;
}

// ---------------------------------------------------------------------------- HTML helpers

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  times: '×',
  le: '≤',
  ge: '≥',
  ne: '≠',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Text of an HTML fragment on one line (titles, contest names). */
export function inlineText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Text of a <pre> block's inner HTML: line breaks from <br> and per-line <div>s (Codeforces), tags
 * removed, entities decoded, trailing spaces dropped, ends with one newline.
 */
export function preText(inner: string): string {
  const s = decodeEntities(
    inner
      .replace(/\r\n?/g, '\n')
      .replace(/^\n/, '') // HTML ignores a newline right after <pre>
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(div|p|li)>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  );
  return normalizeText(s);
}

/** Plain text sample (from JSON): unify line endings, drop trailing spaces, end with one newline. */
export function normalizeText(s: string): string {
  const lines = s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t ]+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.length ? lines.join('\n') + '\n' : '';
}

function first(html: string, re: RegExp): string | undefined {
  const m = html.match(re);
  return m ? m[1] : undefined;
}

function all(html: string, re: RegExp): string[] {
  return [...html.matchAll(re)].map((m) => m[1]);
}

function zip(inputs: string[], outputs: string[]): { input: string; output: string }[] {
  return inputs.map((inp, i) => ({ input: preText(inp), output: preText(outputs[i] ?? '') }));
}

/** Pairs "Sample Input N" with "Sample Output N" by number (regexes capture [number, pre]). */
function numbered(html: string, inRe: RegExp, outRe: RegExp): { input: string; output: string }[] {
  const ins = new Map<number, string>();
  const outs = new Map<number, string>();
  for (const m of html.matchAll(inRe)) if (!ins.has(Number(m[1]))) ins.set(Number(m[1]), m[2]);
  for (const m of html.matchAll(outRe)) if (!outs.has(Number(m[1]))) outs.set(Number(m[1]), m[2]);
  return [...ins.keys()]
    .sort((a, b) => a - b)
    .map((k) => ({ input: preText(ins.get(k)!), output: preText(outs.get(k) ?? '') }));
}

function seconds(s: string | undefined): number | undefined {
  const n = s === undefined ? NaN : parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : undefined;
}

/** A limit written as a number and a unit in any language: "2 seconds", "2 секунды", "500 ms", "1 гигабайт". */
function limitIn(text: string | undefined, kind: 'time' | 'memory'): number | undefined {
  const m = text?.match(/([\d]+(?:[.,]\d+)?)\s*([^\s\d<]*)/);
  if (!m) return undefined;
  const unit = m[2].toLowerCase();
  if (kind === 'time') {
    const ms = /^(?:ms|мс|milli|милли|mili|毫)/.test(unit);
    return ms ? Math.round(parseFloat(m[1].replace(',', '.'))) || undefined : seconds(m[1]);
  }
  return megabytes(m[1].replace(',', '.'), /^(?:g|г|ギ|기|吉)/.test(unit) ? 'GB' : /^(?:k|к|キ|킬|千)/.test(unit) ? 'KB' : 'MB');
}

/**
 * Words that head the interaction section of an interactive problem, in the languages statements
 * are written in (judges translate the section titles along with the statement).
 */
const INTERACTION = /interact|взаимодейств|взаємод|interacci|interaç|interazion|interakt|interakc|etkileşim|交互|互動|インタラクティブ|対話|인터랙|상호\s*작용|tương tác|تفاعل|ইন্টারঅ্যাক্ট|इंटरैक्ट/i;

function megabytes(n: string | undefined, unit = 'MB'): number | undefined {
  const v = n === undefined ? NaN : parseFloat(n);
  if (!Number.isFinite(v) || v <= 0) return undefined;
  if (/^k/i.test(unit)) return Math.max(1, Math.round(v / 1024));
  if (/^g/i.test(unit)) return Math.round(v * 1024);
  return Math.round(v); // MB and MiB are treated alike, as judges do
}

type Parsed = Omit<ImportedProblem, 'site' | 'siteName' | 'url'>;

// ---------------------------------------------------------------------------- parsers

export const parsers = {
  codeforces(html: string): Parsed {
    const start = html.indexOf('class="problem-statement"');
    // A problem that does not exist (or a private gym) redirects to another page without a statement.
    if (start < 0) {
      throw new ImportError('Codeforces shows no problem at this link. Check the contest number and the problem letter; a private gym needs you to log in, so open it in your browser and use Competitive Companion.');
    }
    const body = html.slice(start);
    const title = first(body, /<div class="title">([\s\S]*?)<\/div>/);
    // Sections of their own (not Input, Output, Examples or Note): Interaction, Scoring.
    const own = all(body, /<div><div class="section-title">([\s\S]*?)<\/div>/g).map(inlineText);
    return {
      name: title ? inlineText(title) : '',
      group: inlineText(first(html, /<th class="left"[^>]*>\s*<a[^>]*href="[^"]*\/(?:contest|gym)\/\d+"[^>]*>([\s\S]*?)<\/a>/) ?? '') || 'Codeforces',
      // By the boxes' classes, so a statement in any language (the account's, or a gym's) reads the same.
      timeLimit: limitIn(first(body, /class="time-limit"><div class="property-title">[\s\S]*?<\/div>([^<]*)/), 'time'),
      memoryLimit: limitIn(first(body, /class="memory-limit"><div class="property-title">[\s\S]*?<\/div>([^<]*)/), 'memory'),
      // An interactive problem has an Interaction section, and no Output section in most statements.
      interactive: own.some((t) => INTERACTION.test(t)) || (own.length > 0 && !body.includes('class="output-specification"') && body.includes('class="input-specification"')),
      tests: zip(
        all(body, /<div class="input">[\s\S]*?<pre[^>]*>([\s\S]*?)<\/pre>/gi),
        all(body, /<div class="output">[\s\S]*?<pre[^>]*>([\s\S]*?)<\/pre>/gi),
      ),
    };
  },

  atcoder(html: string): Parsed {
    // "<h3>Sample Input 1</h3><pre>"; old contests put a <section> in between.
    const sample = (heading: string) => new RegExp(String.raw`<h3>\s*${heading}\s*(\d+)\s*<\/h3>\s*(?:<(?!\/?(?:pre|h3)\b)[^>]*>\s*)*<pre[^>]*>([\s\S]*?)<\/pre>`, 'gi');
    let tests = numbered(html, sample('Sample Input'), sample('Sample Output'));
    // Old contests have only a Japanese statement.
    if (!tests.length) tests = numbered(html, sample('入力例'), sample('出力例'));
    const mem = html.match(/(?:Memory Limit|メモリ制限)\s*:\s*([\d.]+)\s*(KiB|KB|MiB|MB|GiB|GB)/i);
    return {
      name: inlineText(first(html, /<title>([\s\S]*?)<\/title>/i) ?? '').replace(/\s*-\s*AtCoder\s*$/i, ''),
      group: inlineText(first(html, /class="contest-title"[^>]*>([\s\S]*?)<\/a>/) ?? '') || 'AtCoder',
      timeLimit: seconds(first(html, /(?:Time Limit|実行時間制限)\s*:\s*([\d.]+)\s*sec/i)),
      memoryLimit: mem ? megabytes(mem[1], mem[2]) : undefined,
      interactive: /This is an interactive (?:task|problem)|インタラクティブな問題/i.test(html),
      tests,
    };
  },

  codechef(json: any, contest: string | undefined): Parsed {
    if (!json || json.status !== 'success') {
      throw new ImportError(`CodeChef: ${(json && (json.message || json.error)) || 'the problem was not found. Check the code.'}`);
    }
    let tests: { input: string; output: string }[] = [];
    const cases = json.problemComponents?.sampleTestCases;
    if (Array.isArray(cases)) {
      tests = cases
        .filter((c: any) => c && !c.isDeleted)
        .map((c: any) => ({ input: normalizeText(String(c.input ?? '')), output: normalizeText(String(c.output ?? '')) }));
    }
    if (!tests.length && typeof json.body === 'string') {
      // Older problems: samples are in the statement, as <pre> blocks or ``` fences after a heading.
      const block = String.raw`(?:<pre[^>]*>([\s\S]*?)<\/pre>|\x60\x60\x60[^\n]*\n([\s\S]*?)\x60\x60\x60)`;
      const pick = (word: string) =>
        [...json.body.matchAll(new RegExp(String.raw`(?:Sample|Example)\s*${word}[\s\S]*?` + block, 'gi'))].map((m: RegExpMatchArray) =>
          m[1] !== undefined ? m[1] : (m[2] ?? '').replace(/</g, '&lt;'),
        );
      tests = zip(pick('Input'), pick('Output'));
    }
    const text = JSON.stringify(json.problemComponents ?? json.body ?? '');
    return {
      name: String(json.problem_name || json.problem_code || '').trim(),
      group: contest && contest !== 'PRACTICE' ? `CodeChef ${contest}` : 'CodeChef',
      timeLimit: seconds(String(json.max_timelimit ?? '')),
      interactive: /\binteractive problem\b/i.test(text),
      tests,
    };
  },

  cses(html: string): Parsed {
    // "<ul class="task-constraints"><li><b>Time limit:</b> 1.00 s</li><li><b>Memory limit:</b> 512 MB</li>"
    const limits = all(first(html, /class="task-constraints">([\s\S]*?)<\/ul>/) ?? '', /<\/b>([^<]*)/g);
    let tests = zip(all(html, /<p>\s*Input:\s*<\/p>\s*<pre[^>]*>([\s\S]*?)<\/pre>/gi), all(html, /<p>\s*Output:\s*<\/p>\s*<pre[^>]*>([\s\S]*?)<\/pre>/gi));
    if (!tests.length) {
      // Labels in another language: the statement's <pre> blocks come in input, output pairs.
      const pres = all(first(html, /<div class="md">([\s\S]*)/) ?? '', /<pre[^>]*>([\s\S]*?)<\/pre>/gi);
      if (pres.length >= 2 && pres.length % 2 === 0) tests = zip(pres.filter((_, i) => i % 2 === 0), pres.filter((_, i) => i % 2 === 1));
    }
    return {
      name: inlineText(first(html, /<title>([\s\S]*?)<\/title>/i) ?? '').replace(/^CSES\s*-\s*/i, ''),
      group: 'CSES Problem Set',
      timeLimit: limitIn(limits[0] ?? first(html, /<b>Time limit:<\/b>([^<]*)/i), 'time'),
      memoryLimit: limitIn(limits[1] ?? first(html, /<b>Memory limit:<\/b>([^<]*)/i), 'memory'),
      interactive: /interactive problem/i.test(html),
      tests,
    };
  },

  kattis(html: string): Parsed {
    const tests: { input: string; output: string }[] = [];
    let interactive = false;
    for (const table of html.match(/<table class="sample"[\s\S]*?<\/table>/gi) ?? []) {
      if (/Sample Interaction|Read<\/th>|Write<\/th>/i.test(table)) {
        interactive = true;
        continue;
      }
      const pres = all(table, /<pre[^>]*>([\s\S]*?)<\/pre>/gi);
      if (pres.length >= 2) tests.push({ input: preText(pres[0]), output: preText(pres[1]) });
    }
    return {
      name: inlineText(first(html, /<h1[^>]*class="[^"]*book-page-heading[^"]*"[^>]*>([\s\S]*?)<\/h1>/i) ?? first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? ''),
      group: 'Kattis',
      timeLimit: seconds(first(html, /CPU Time limit<\/span>\s*<span[^>]*>\s*([\d.]+)\s*seconds?/i)),
      memoryLimit: megabytes(first(html, /Memory limit<\/span>\s*<span[^>]*>\s*(\d+)\s*MB/i)),
      interactive: interactive || /<h2>\s*Interaction\s*<\/h2>/i.test(html),
      tests,
    };
  },

  timus(html: string): Parsed {
    const table = first(html, /<table class="sample">([\s\S]*?)<\/table>/i) ?? '';
    const pres = all(table, /<pre[^>]*>([\s\S]*?)<\/pre>/gi);
    const tests: { input: string; output: string }[] = [];
    for (let i = 0; i + 1 < pres.length; i += 2) tests.push({ input: preText(pres[i]), output: preText(pres[i + 1]) });
    return {
      name: inlineText(first(html, /class="problem_title"[^>]*>([\s\S]*?)<\/h2>/i) ?? ''),
      group: 'Timus Online Judge',
      // English and Russian pages ("Ограничение времени: 1.0 секунды").
      timeLimit: limitIn(first(html, /(?:Time limit|Ограничение времени):([^<]*)/i), 'time'),
      memoryLimit: limitIn(first(html, /(?:Memory limit|Ограничение памяти):([^<]*)/i), 'memory'),
      tests,
    };
  },

  toph(html: string): Parsed {
    const cpu = html.match(/CPU\s+([\d.]+)\s*(ms|s)\b/);
    const contest = first(html, /href=["']?\/contests\/[^"'\s>]+["']?[^>]*>([^<]+)<\/a>/);
    return {
      name: inlineText(first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? ''),
      group: contest ? `Toph - ${inlineText(contest)}` : 'Toph',
      timeLimit: cpu ? (cpu[2] === 'ms' ? Math.round(parseFloat(cpu[1])) : seconds(cpu[1])) : undefined,
      memoryLimit: megabytes(first(html, /Memory\s+(\d+)\s*MB/)),
      interactive: /interactive problem/i.test(html),
      tests: numbered(
        html,
        /<pre[^>]*\bid=["']?preSample(\d+)Input["']?[^>]*>([\s\S]*?)<\/pre>/gi,
        /<pre[^>]*\bid=["']?preSample(\d+)Output["']?[^>]*>([\s\S]*?)<\/pre>/gi,
      ),
    };
  },

  baekjoon(html: string, id: string): Parsed {
    const info = first(html, /<table[^>]*id="problem-info"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/) ?? '';
    const cells = all(info, /<td[^>]*>([\s\S]*?)<\/td>/g).map(inlineText);
    const title = inlineText(first(html, /id="problem_title"[^>]*>([\s\S]*?)<\/span>/) ?? '');
    return {
      name: title ? `${id}. ${title}` : '',
      group: 'Baekjoon',
      // "1 초" in Korean, "1 second" on the English site.
      timeLimit: limitIn(cells[0], 'time'),
      memoryLimit: limitIn(cells[1], 'memory'),
      interactive: /interactive|인터랙티브/i.test(first(html, /<section id="problem_tags"[\s\S]*?<\/section>/) ?? '') || /class="problem-label[^"]*">인터랙티브/.test(html),
      tests: numbered(
        html,
        /<pre[^>]*id="sample-input-(\d+)"[^>]*>([\s\S]*?)<\/pre>/g,
        /<pre[^>]*id="sample-output-(\d+)"[^>]*>([\s\S]*?)<\/pre>/g,
      ),
    };
  },

  yukicoder(html: string): Parsed {
    const h = html.match(/<h3>\s*No\.(\d+)\s*<span>([\s\S]*?)<\/span>/);
    return {
      name: h
        ? `No.${h[1]} ${inlineText(h[2])}`
        : inlineText(first(html, /<title>([\s\S]*?)<\/title>/i) ?? '').replace(/\s*-\s*yukicoder\s*$/i, ''),
      group: 'yukicoder',
      timeLimit: seconds(first(html, /実行時間制限\s*:\s*1ケース\s*([\d.]+)\s*秒/)),
      memoryLimit: megabytes(first(html, /メモリ制限\s*:\s*(\d+)\s*MB/)),
      interactive: /リアクティブ問題/.test(html),
      tests: zip(all(html, /<h6>\s*入力\s*<\/h6>\s*<pre[^>]*>([\s\S]*?)<\/pre>/g), all(html, /<h6>\s*出力\s*<\/h6>\s*<pre[^>]*>([\s\S]*?)<\/pre>/g)),
    };
  },
};

// ---------------------------------------------------------------------------- sites

interface SiteDef extends SiteInfo {
  /** Problem page for what the user typed: an ID, or a link (`u`) on this site. */
  page(q: string, u: URL | undefined): string | undefined;
  /** For IDs that need a lookup (LeetCode problem numbers). */
  resolve?(q: string, get: Getter): Promise<string | undefined>;
  /** Reads the problem; absent for browser-only sites. */
  load?(page: string, get: Getter): Promise<Parsed>;
}

// ---------------------------------------------------------------------------- LeetCode

async function leetGraphql(get: Getter, site: SiteInfo, query: string, variables: Record<string, unknown>, referer: string): Promise<any> {
  const r = await get('https://leetcode.com/graphql', {
    method: 'POST',
    body: JSON.stringify({ query, variables }),
    headers: { 'Content-Type': 'application/json', Referer: referer },
  });
  if (isBlocked(r) || r.status === 429) throw new ImportError(`${site.name} did not answer the request right now (HTTP ${r.status}). Try again in a minute.`);
  if (r.status >= 400) throw new ImportError(`${site.name} answered with HTTP ${r.status}.`);
  let j: any;
  try {
    j = JSON.parse(r.body);
  } catch {
    throw new ImportError(`${site.name} sent something that is not a problem. Try again in a moment.`);
  }
  if (j.errors?.length) throw new ImportError(`${site.name}: ${j.errors[0].message ?? 'the problem was not found'}.`);
  return j.data;
}

/** Text of LeetCode's statement HTML, one line per paragraph or line break. */
function leetText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|pre|li|h\d)>/gi, '\n').replace(/<[^>]*>/g, ''));
}

/** "[1, 2], [3]" → "[1,2],[3]": LeetCode prints values without spaces (outside strings). */
export function compactLeetValue(s: string): string {
  let out = '';
  let str = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' && s[i - 1] !== '\\') str = !str;
    if (!str && /\s/.test(c)) continue;
    out += c;
  }
  return out;
}

export function parseLeetQuestion(q: any): Parsed {
  if (!q) throw new ImportError('LeetCode has no such problem. Check the link or the name.');
  if (!q.content) throw new ImportError('This is a LeetCode Premium problem: its statement is not public.');
  if (typeof q.metaData !== 'string') throw new ImportError('LeetCode did not send the function of this problem.');
  const meta = parseMeta(q.metaData);
  const per = linesPerExample(meta);
  const lines = String(q.exampleTestcases ?? '').replace(/\r/g, '').split('\n');
  const outputs = [...leetText(q.content).matchAll(/^\s*Output:?\s*(.*\S)\s*$/gim)].map((m) => compactLeetValue(m[1]));
  const tests: { input: string; output: string }[] = [];
  if (lines.length % per === 0) {
    for (let i = 0; i + per <= lines.length; i += per) {
      const k = i / per;
      tests.push({ input: lines.slice(i, i + per).join('\n') + '\n', output: outputs[k] ? outputs[k] + '\n' : '' });
    }
  }
  const snippets: Record<string, string> = {};
  for (const c of q.codeSnippets ?? []) if (c && typeof c.langSlug === 'string' && typeof c.code === 'string') snippets[c.langSlug] = c.code;
  return {
    name: `${q.questionFrontendId}. ${q.title}`,
    group: q.difficulty ? `LeetCode · ${q.difficulty}` : 'LeetCode',
    tests,
    leetcode: { slug: String(q.titleSlug), meta, snippets },
  };
}

/** Browser-only site: a link on its domain is used as is; an ID goes through `fromId`. */
function browserSite(id: string, name: string, hosts: string[], example: string, fromId?: (q: string) => string | undefined): SiteDef {
  return { id, name, mode: 'browser', hosts, example, page: (q, u) => (u ? u.toString() : fromId?.(q)) };
}

const SITE_DEFS: SiteDef[] = [
  {
    id: 'codeforces',
    name: 'Codeforces',
    mode: 'try',
    hosts: ['codeforces.com'],
    example: '4A, 1900/B or a link',
    page(q, u) {
      if (u) {
        const p = u.pathname;
        let m = p.match(/^\/(contest|gym)\/(\d+)\/problem\/(\w+)/i);
        if (m) return `https://${u.host}/${m[1].toLowerCase()}/${m[2]}/problem/${m[3].toUpperCase()}`;
        m = p.match(/^\/problemset\/problem\/(\d+)\/(\w+)/i);
        if (m) return `https://${u.host}/problemset/problem/${m[1]}/${m[2].toUpperCase()}`;
        m = p.match(/^\/group\/(\w+)\/contest\/(\d+)\/problem\/(\w+)/i);
        if (m) return `https://${u.host}/group/${m[1]}/contest/${m[2]}/problem/${m[3].toUpperCase()}`;
        return undefined;
      }
      const m = q.match(/^(\d+)\s*[/\s-]?\s*([a-z]\d?)$/i);
      if (!m) return undefined;
      return `https://codeforces.com/${Number(m[1]) >= 100000 ? 'gym' : 'contest'}/${m[1]}/problem/${m[2].toUpperCase()}`;
    },
    async load(page, get) {
      return parsers.codeforces(await fetchText(get, this, page + '?locale=en'));
    },
  },
  {
    id: 'atcoder',
    name: 'AtCoder',
    mode: 'direct',
    hosts: ['atcoder.jp'],
    example: 'abc300_a or a link',
    page(q, u) {
      if (u) {
        const m = u.pathname.match(/^\/contests\/([\w-]+)\/tasks\/([\w-]+)/);
        return m ? `https://atcoder.jp/contests/${m[1]}/tasks/${m[2]}` : undefined;
      }
      const m = q.match(/^([a-z]+\d+)\s*[_/\s-]?\s*([a-z]\d?|\d+)$/i);
      if (!m) return undefined;
      const contest = m[1].toLowerCase();
      return `https://atcoder.jp/contests/${contest}/tasks/${contest}_${m[2].toLowerCase()}`;
    },
    async load(page, get) {
      return parsers.atcoder(await fetchText(get, this, page + '?lang=en'));
    },
  },
  {
    id: 'codechef',
    name: 'CodeChef',
    mode: 'direct',
    hosts: ['codechef.com'],
    example: 'FLOW001, START100A/ABC or a link',
    page(q, u) {
      const m = u ? u.pathname.match(/^\/(?:([\w-]+)\/)?problems\/([\w-]+)/i) : q.match(/^(?:([\w-]+)\/)?([\w-]+)$/);
      if (!m) return undefined;
      const contest = m[1] && m[1].toUpperCase() !== 'PRACTICE' ? m[1].toUpperCase() + '/' : '';
      return `https://www.codechef.com/${contest}problems/${m[2].toUpperCase()}`;
    },
    async load(page, get) {
      const m = new URL(page).pathname.match(/^\/(?:([\w-]+)\/)?problems\/([\w-]+)/)!;
      const contest = m[1] ?? 'PRACTICE';
      const text = await fetchText(get, this, `https://www.codechef.com/api/contests/${contest}/problems/${m[2]}`);
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new ImportError('CodeChef sent something that is not a problem. Try again in a moment.');
      }
      return parsers.codechef(json, m[1]);
    },
  },
  {
    id: 'cses',
    name: 'CSES',
    mode: 'direct',
    hosts: ['cses.fi'],
    example: '1068 or a link',
    page(q, u) {
      const id = u ? first(u.pathname, /^\/problemset\/(?:task|view)\/(\d+)/) : first(q, /^(\d+)$/);
      return id ? `https://cses.fi/problemset/task/${id}` : undefined;
    },
    async load(page, get) {
      return parsers.cses(await fetchText(get, this, page));
    },
  },
  {
    id: 'toph',
    name: 'Toph',
    mode: 'direct',
    hosts: ['toph.co'],
    example: 'add-them-up or a link',
    page(q, u) {
      const id = u ? first(u.pathname, /^\/p\/([\w-]+)/) : first(q, /^([\w-]+)$/);
      return id ? `https://toph.co/p/${id.toLowerCase()}` : undefined;
    },
    async load(page, get) {
      return parsers.toph(await fetchText(get, this, page));
    },
  },
  {
    id: 'kattis',
    name: 'Kattis',
    mode: 'direct',
    hosts: ['kattis.com'],
    example: 'different or a link',
    page(q, u) {
      if (u) {
        const id = first(u.pathname, /\/problems\/([\w.-]+)/);
        return id ? `https://${u.host}/problems/${id}` : undefined;
      }
      return /^[\w.-]+$/.test(q) ? `https://open.kattis.com/problems/${q.toLowerCase()}` : undefined;
    },
    async load(page, get) {
      return parsers.kattis(await fetchText(get, this, page));
    },
  },
  {
    id: 'timus',
    name: 'Timus',
    mode: 'direct',
    hosts: ['acm.timus.ru', 'timus.online'],
    example: '1000 or a link',
    page(q, u) {
      const num = u ? u.searchParams.get('num') : q;
      const space = (u && u.searchParams.get('space')) || '1';
      return num && /^\d+$/.test(num) && /^\d+$/.test(space) ? `https://acm.timus.ru/problem.aspx?space=${space}&num=${num}` : undefined;
    },
    async load(page, get) {
      return parsers.timus(await fetchText(get, this, page + '&locale=en'));
    },
  },
  {
    id: 'yukicoder',
    name: 'yukicoder',
    mode: 'direct',
    hosts: ['yukicoder.me'],
    example: '1 or a link',
    page(q, u) {
      const n = u ? first(u.pathname, /^\/problems\/no\/(\d+)/) : first(q, /^(?:no\.?\s*)?(\d+)$/i);
      return n ? `https://yukicoder.me/problems/no/${n}` : undefined;
    },
    async load(page, get) {
      return parsers.yukicoder(await fetchText(get, this, page));
    },
  },
  {
    id: 'leetcode',
    name: 'LeetCode',
    mode: 'direct',
    hosts: ['leetcode.com'],
    example: 'two-sum, 1 or a link',
    page(q, u) {
      if (u) {
        const slug = first(u.pathname, /^\/problems\/([\w-]+)/);
        return slug ? `https://leetcode.com/problems/${slug.toLowerCase()}/` : undefined;
      }
      return /^[a-z0-9]+(-[a-z0-9]+)+$|^[a-z]+$/i.test(q) ? `https://leetcode.com/problems/${q.toLowerCase()}/` : undefined;
    },
    async resolve(q, get) {
      if (!/^\d+$/.test(q)) return undefined;
      const data = await leetGraphql(
        get,
        this,
        'query q($f: QuestionListFilterInput) { list: questionList(categorySlug: "", limit: 20, skip: 0, filters: $f) { data { questionFrontendId titleSlug } } }',
        { f: { searchKeywords: q } },
        'https://leetcode.com/problemset/',
      );
      const hit = (data?.list?.data ?? []).find((x: any) => String(x.questionFrontendId) === q);
      if (!hit) throw new ImportError(`LeetCode has no problem number ${q}.`);
      return `https://leetcode.com/problems/${hit.titleSlug}/`;
    },
    async load(page, get) {
      const slug = first(page, /\/problems\/([\w-]+)/)!;
      const data = await leetGraphql(
        get,
        this,
        'query q($s: String!) { question(titleSlug: $s) { questionFrontendId title titleSlug difficulty isPaidOnly content exampleTestcases metaData codeSnippets { langSlug code } } }',
        { s: slug },
        page,
      );
      return parseLeetQuestion(data?.question);
    },
  },
  {
    id: 'baekjoon',
    name: 'Baekjoon',
    mode: 'direct',
    hosts: ['acmicpc.net'],
    example: '1000 or a link',
    page(q, u) {
      const id = u ? first(u.pathname, /^\/problem\/(\d+)/) : first(q, /^(\d+)$/);
      return id ? `https://www.acmicpc.net/problem/${id}` : undefined;
    },
    async load(page, get) {
      return parsers.baekjoon(await fetchText(get, this, page), first(page, /(\d+)$/) ?? '');
    },
  },
  // Sites below block non-browser clients or build the page with JavaScript. Competitive
  // Companion reads them in the browser.
  browserSite('lightoj', 'LightOJ', ['lightoj.com'], 'sum-of-consecutive-integers or a link', (q) =>
    /^[\w-]+$/.test(q) ? `https://lightoj.com/problem/${q.toLowerCase()}` : undefined,
  ),
  browserSite('spoj', 'SPOJ', ['spoj.com'], 'TEST or a link', (q) => (/^\w+$/.test(q) ? `https://www.spoj.com/problems/${q.toUpperCase()}/` : undefined)),
  browserSite('vjudge', 'Virtual Judge', ['vjudge.net'], 'CodeForces-4A or a link', (q) =>
    /^[\w]+-[\w.-]+$/.test(q) ? `https://vjudge.net/problem/${q}` : undefined,
  ),
  browserSite('hackerrank', 'HackerRank', ['hackerrank.com'], 'solve-me-first or a link', (q) =>
    /^[\w-]+$/.test(q) ? `https://www.hackerrank.com/challenges/${q.toLowerCase()}/problem` : undefined,
  ),
  browserSite('hackerearth', 'HackerEarth', ['hackerearth.com'], 'a link'),
  browserSite('uva', 'UVa Online Judge', ['onlinejudge.org', 'uva.onlinejudge.org'], 'a link'),
  browserSite('dmoj', 'DMOJ', ['dmoj.ca'], 'aplusb or a link', (q) => (/^\w+$/.test(q) ? `https://dmoj.ca/problem/${q}` : undefined)),
  browserSite('eolymp', 'Eolymp', ['eolymp.com'], '1 or a link', (q) => (/^\d+$/.test(q) ? `https://basecamp.eolymp.com/en/problems/${q}` : undefined)),
  browserSite('beecrowd', 'beecrowd', ['beecrowd.com', 'beecrowd.com.br'], '1000 or a link', (q) =>
    /^\d+$/.test(q) ? `https://judge.beecrowd.com/en/problems/view/${q}` : undefined,
  ),
  browserSite('luogu', 'Luogu', ['luogu.com.cn', 'luogu.com'], 'P1001 or a link', (q) => (/^\w+$/.test(q) ? `https://www.luogu.com.cn/problem/${q.toUpperCase()}` : undefined)),
  browserSite('usaco', 'USACO', ['usaco.org'], '1363 or a link', (q) =>
    /^\d+$/.test(q) ? `https://usaco.org/index.php?page=viewproblem2&cpid=${q}` : undefined,
  ),
  browserSite('aizu', 'Aizu Online Judge', ['u-aizu.ac.jp'], 'ITP1_1_A or a link', (q) =>
    /^\w+$/.test(q) ? `https://onlinejudge.u-aizu.ac.jp/problems/${q.toUpperCase()}` : undefined,
  ),
  browserSite('librarychecker', 'Library Checker', ['judge.yosupo.jp'], 'aplusb or a link', (q) =>
    /^\w+$/.test(q) ? `https://judge.yosupo.jp/problem/${q}` : undefined,
  ),
  browserSite('acwing', 'AcWing', ['acwing.com'], '1 or a link', (q) => (/^\d+$/.test(q) ? `https://www.acwing.com/problem/content/${q}/` : undefined)),
  browserSite('nowcoder', 'NowCoder', ['nowcoder.com'], 'a link'),
  browserSite('libreoj', 'LibreOJ', ['loj.ac'], '1 or a link', (q) => (/^\d+$/.test(q) ? `https://loj.ac/p/${q}` : undefined)),
  browserSite('uoj', 'UOJ', ['uoj.ac'], '1 or a link', (q) => (/^\d+$/.test(q) ? `https://uoj.ac/problem/${q}` : undefined)),
  browserSite('tlx', 'TLX (TOKI)', ['tlx.toki.id'], 'a link'),
  browserSite('hydro', 'Hydro', ['hydro.ac'], 'a link'),
  browserSite('pta', 'PTA', ['pintia.cn'], 'a link'),
  browserSite('codedrills', 'CodeDrills', ['codedrills.io'], 'a link'),
];

export const SITES: SiteInfo[] = SITE_DEFS.map(({ id, name, mode, example, hosts }) => ({ id, name, mode, example, hosts }));

export function siteForHost(hostname: string): SiteInfo | undefined {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  return SITE_DEFS.find((s) => s.hosts.some((d) => h === d || h.endsWith('.' + d)));
}

/** "https://…" or "atcoder.jp/contests/…" → URL; IDs (no domain) → undefined. */
export function asUrl(q: string): URL | undefined {
  const s = /^https?:\/\//i.test(q) ? q : /^[\w-]+(\.[\w-]+)+\/\S*$/.test(q) ? 'https://' + q : undefined;
  if (!s) return undefined;
  try {
    return new URL(s);
  } catch {
    return undefined;
  }
}

/** Maps a site's verdict text to CP Forge's short verdicts (for colors). */
export function verdictCode(text: string): string | undefined {
  const s = text.trim().toLowerCase();
  if (/^(accepted|ac)\b|pretests passed|^correct|^ok\b/.test(s)) return 'AC';
  if (/wrong answer|^wa\b/.test(s)) return 'WA';
  if (/time limit|idleness|^tle\b/.test(s)) return 'TLE';
  if (/memory limit|^mle\b/.test(s)) return 'MLE';
  if (/output limit|^ole\b/.test(s)) return 'OLE';
  if (/compil|^ce\b/.test(s)) return 'CE';
  if (/runtime error|^re\b|^rte\b|denial|security/.test(s)) return 'RE';
  return undefined;
}

/** Where and how a solution for the problem at `url` is submitted. */
export interface SubmitTarget {
  /** Site id when the CP Forge browser extension fills in and sends the form itself. */
  auto?: 'codeforces' | 'atcoder' | 'cses';
  siteName: string;
  /** Page to open: the submit page when known, otherwise the problem page. */
  submitUrl: string;
  /** Problem as the submit form names it. */
  problem: { contest?: string; index?: string; task?: string; id?: string };
}

export function submitTarget(url: string): SubmitTarget | undefined {
  const u = asUrl(url);
  if (!u) return undefined;
  const info = siteForHost(u.hostname);
  const p = u.pathname;
  let m: RegExpMatchArray | null;
  switch (info?.id) {
    case 'codeforces': {
      // Submit on codeforces.com itself: that is where the user is logged in.
      if ((m = p.match(/^\/(contest|gym)\/(\d+)\/problem\/(\w+)/i))) {
        const kind = m[1].toLowerCase();
        return { auto: 'codeforces', siteName: 'Codeforces', submitUrl: `https://codeforces.com/${kind}/${m[2]}/submit`, problem: { contest: m[2], index: m[3].toUpperCase() } };
      }
      if ((m = p.match(/^\/problemset\/problem\/(\d+)\/(\w+)/i))) {
        return { auto: 'codeforces', siteName: 'Codeforces', submitUrl: `https://codeforces.com/contest/${m[1]}/submit`, problem: { contest: m[1], index: m[2].toUpperCase() } };
      }
      if ((m = p.match(/^\/group\/(\w+)\/contest\/(\d+)\/problem\/(\w+)/i))) {
        return { auto: 'codeforces', siteName: 'Codeforces', submitUrl: `https://codeforces.com/group/${m[1]}/contest/${m[2]}/submit`, problem: { contest: m[2], index: m[3].toUpperCase() } };
      }
      break;
    }
    case 'atcoder':
      if ((m = p.match(/^\/contests\/([\w-]+)\/tasks\/([\w-]+)/))) {
        return { auto: 'atcoder', siteName: 'AtCoder', submitUrl: `https://atcoder.jp/contests/${m[1]}/submit?taskScreenName=${m[2]}`, problem: { contest: m[1], task: m[2] } };
      }
      break;
    case 'cses':
      if ((m = p.match(/^\/problemset\/(?:task|view)\/(\d+)/))) {
        return { auto: 'cses', siteName: 'CSES', submitUrl: `https://cses.fi/problemset/submit/${m[1]}/`, problem: { id: m[1] } };
      }
      break;
    case 'codechef':
      if ((m = p.match(/^\/(?:([\w-]+)\/)?problems\/([\w-]+)/i))) {
        const contest = m[1] && m[1].toUpperCase() !== 'PRACTICE' ? `${m[1].toUpperCase()}/` : '';
        return { siteName: 'CodeChef', submitUrl: `https://www.codechef.com/${contest}submit/${m[2].toUpperCase()}`, problem: { id: m[2] } };
      }
      break;
    case 'kattis':
      if ((m = p.match(/\/problems\/([\w.-]+)/))) return { siteName: 'Kattis', submitUrl: `https://${u.host}/problems/${m[1]}/submit`, problem: { id: m[1] } };
      break;
    case 'timus': {
      const num = u.searchParams.get('num');
      if (num) return { siteName: 'Timus', submitUrl: `https://acm.timus.ru/submit.aspx?space=${u.searchParams.get('space') || '1'}&num=${num}`, problem: { id: num } };
      break;
    }
    case 'yukicoder':
      if ((m = p.match(/^\/problems\/no\/(\d+)/))) return { siteName: 'yukicoder', submitUrl: `https://yukicoder.me/problems/no/${m[1]}/submit`, problem: { id: m[1] } };
      break;
    case 'leetcode':
      if ((m = p.match(/^\/problems\/([\w-]+)/))) return { siteName: 'LeetCode', submitUrl: `https://leetcode.com/problems/${m[1]}/`, problem: { id: m[1] } };
      break;
    case 'baekjoon':
      if ((m = p.match(/^\/problem\/(\d+)/))) return { siteName: 'Baekjoon', submitUrl: `https://www.acmicpc.net/submit/${m[1]}`, problem: { id: m[1] } };
      break;
  }
  return { siteName: info?.name ?? u.hostname, submitUrl: u.toString(), problem: {} };
}

/**
 * Reads a problem from `siteId` by link or ID. A link on another known site wins over `siteId`.
 * Throws ImportError (show the message) or BrowserNeeded (open `url` in the browser).
 */
export async function importProblem(
  siteId: string,
  query: string,
  get: Getter = (u, init) => httpRequest(u, init),
  opts: { retryBlocked?: boolean } = {},
): Promise<ImportedProblem> {
  const q = query.trim();
  if (!q) throw new ImportError('Paste a problem link or type its ID.');
  const u = asUrl(q);
  let site = SITE_DEFS.find((s) => s.id === siteId);
  if (u) {
    const byHost = siteForHost(u.hostname);
    if (!byHost) throw new BrowserNeeded(undefined, u.toString(), 'unknown');
    site = SITE_DEFS.find((s) => s.id === byHost.id);
  }
  if (!site) throw new ImportError('Choose a site.');
  const page = site.page(q, u) ?? (!u && site.resolve ? await site.resolve(q, get) : undefined);
  if (!page) {
    throw new ImportError(u ? `This ${site.name} link is not a problem page.` : `That does not look like a ${site.name} problem. Example: ${site.example}.`);
  }
  if (!site.load) throw new BrowserNeeded(site, page, 'browser');
  // The pages read on the way also give the constraints (complexity hint).
  const bodies: string[] = [];
  const reading: Getter = async (url, init) => {
    const r = await get(url, init);
    if (r.status < 400) bodies.push(r.body);
    return r;
  };
  reading.once = opts.retryBlocked === false;
  const p = await site.load(page, reading);
  if (!p.name) throw new ImportError(`Could not read the problem from ${site.name}. Its page may have changed; try Competitive Companion instead.`);
  return { site: site.id, siteName: site.name, url: page, ...p, complexity: hintFromPages(bodies) };
}

/**
 * A problem's link without what CP Forge or the browser added: the one-time token of an import
 * through the browser ("#cpforge-import=…", which Competitive Companion copies along) and the
 * language switches of Codeforces and AtCoder (`locale`, `lang`).
 */
export function cleanProblemUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (/^#cpforge/.test(u.hash)) u.hash = '';
    if (/(^|\.)codeforces\.com$|^atcoder\.jp$/.test(u.hostname)) {
      u.searchParams.delete('locale');
      u.searchParams.delete('lang');
    }
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * The same problem behind different links (Codeforces shows a contest problem under /problemset
 * too): host, path and the query that some judges need, without language switches or fragments.
 */
export function problemKey(url: string): string {
  try {
    const u = new URL(cleanProblemUrl(url)!);
    u.hash = '';
    let p = u.pathname.replace(/\/+$/, '');
    const m = /(^|\.)codeforces\.com$/.test(u.hostname) && p.match(/^\/problemset\/problem\/(\d+)\/(\w+)$/);
    if (m) p = `/contest/${m[1]}/problem/${m[2]}`;
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${p}${u.search}`.toLowerCase();
  } catch {
    return url;
  }
}

/**
 * What a judge's link alone tells about a problem (its letter and contest), for the form while the
 * page itself has to come from the browser. Undefined for links it cannot read.
 */
export function guessFromUrl(url: string): { name: string; group: string } | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  const p = u.pathname;
  let m: RegExpMatchArray | null;
  if (/(^|\.)codeforces\.com$/.test(u.hostname)) {
    if ((m = p.match(/^\/gym\/(\d+)\/problem\/(\w+)/))) return { name: m[2], group: `Codeforces Gym ${m[1]}` };
    if ((m = p.match(/^\/group\/\w+\/contest\/(\d+)\/problem\/(\w+)/))) return { name: m[2], group: `Codeforces Group Contest ${m[1]}` };
    if ((m = p.match(/^\/(?:contest\/(\d+)\/problem|problemset\/problem\/(\d+))\/(\w+)/))) return { name: m[3], group: `Codeforces Contest ${m[1] ?? m[2]}` };
  }
  if (u.hostname === 'atcoder.jp' && (m = p.match(/^\/contests\/([\w-]+)\/tasks\/([\w-]+)$/))) {
    return { name: m[2].split('_').pop()!.toUpperCase(), group: `AtCoder ${m[1].toUpperCase()}` };
  }
  if (u.hostname === 'cses.fi' && (m = p.match(/\/task\/(\d+)/))) return { name: `Task ${m[1]}`, group: 'CSES Problem Set' };
  return undefined;
}

/**
 * The id of a problem's contest (Codeforces, AtCoder: the name already has the letter) or of the
 * problem itself (elsewhere), from its link: added to a file name whose script has no Latin
 * spelling. "codeforces.com/gym/104114/problem/A" → "104114", "atcoder.jp/contests/abc001/tasks/abc001_1"
 * → "abc001", "toph.co/p/add-them-up" → "add-them-up".
 */
export function linkTag(url: string | undefined): string | undefined {
  let u: URL;
  try {
    u = new URL(url ?? '');
  } catch {
    return undefined;
  }
  const p = u.pathname;
  let m: RegExpMatchArray | null;
  if (/(^|\.)codeforces\.com$/.test(u.hostname) && (m = p.match(/^\/(?:gym|contest|problemset\/problem|group\/\w+\/contest)\/(\d+)/))) return m[1];
  if (u.hostname === 'atcoder.jp' && (m = p.match(/^\/contests\/([\w-]+)/))) return m[1];
  const seg = p.split('/').filter(Boolean).pop();
  if (seg && !/\.\w+$/.test(seg)) return decodeURIComponent(seg);
  for (const v of u.searchParams.values()) if (/^\w+$/.test(v) && /\d/.test(v) && v !== '1') return v;
  return undefined;
}

/**
 * Reads a problem from a page that the user's own browser loaded: when a site shows CP Forge a
 * browser check, Import opens the problem in the browser and the CP Forge Submit extension sends
 * the page back. `url` is the page CP Forge opened (never taken from the browser); the same parser
 * as Import reads the HTML, and nothing else is downloaded.
 */
export async function importFromPage(url: string, html: string): Promise<ImportedProblem> {
  const want = new URL(url);
  return importProblem('', url, async (u) => {
    const got = new URL(u);
    if (got.host !== want.host || got.pathname !== want.pathname) throw new ImportError('This problem needs more than the page your browser sent.');
    return { status: 200, headers: {}, body: html };
  });
}

/** Every string inside a JSON value (LeetCode's statement comes inside JSON). */
function jsonStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) jsonStrings(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) jsonStrings(x, out);
  return out;
}

function hintFromPages(bodies: string[]): ComplexityHint | undefined {
  const text = bodies
    .map((b) => {
      if (!/^\s*[[{]/.test(b)) return b;
      try {
        return jsonStrings(JSON.parse(b)).join('\n');
      } catch {
        return b;
      }
    })
    .join('\n');
  return complexityHint(statementText(text));
}

/**
 * The complexity hint for a problem that came without its statement (Competitive Companion):
 * reads the problem page the way Import does. undefined = the page could not be read (blocked,
 * browser-only site, offline); null = read, but no constraints were found.
 */
export async function complexityFor(url: string, get: Getter = (u, init) => httpRequest(u, init)): Promise<ComplexityHint | null | undefined> {
  try {
    return (await importProblem('', url, get)).complexity ?? null;
  } catch {
    return undefined;
  }
}
