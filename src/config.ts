import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface LangSpec {
  id: string;
  name: string;
  extensions: string[];
  /** Arguments of the compile command (no shell). Omit for interpreted languages. */
  compile?: string[];
  run: string[];
  /** Line comment prefix, used for generated files. */
  comment: string;
}

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

// macOS gives the main thread only 8 MB of stack; deep DFS/recursion crashes long before
// it would on Codeforces. Ask the linker for 512 MB instead.
// Windows (MinGW) defaults to 1-2 MB: use 256 MB like Codeforces. Linux: the runner raises the
// limit with "ulimit -s" instead (stack size is not a link-time setting there).
const bigStack = isMac ? ['-Wl,-stack_size,0x20000000'] : isWin ? ['-Wl,--stack,268435456'] : [];

export const DEFAULT_LANGUAGES: LangSpec[] = [
  {
    id: 'cpp',
    name: 'C++',
    extensions: ['.cpp', '.cc', '.cxx'],
    compile: ['g++', '-std=c++17', '-O2', '-Wall', '-DLOCAL', ...bigStack, '${file}', '-o', '${exe}'],
    run: ['${exe}'],
    comment: '//',
  },
  {
    id: 'c',
    name: 'C',
    extensions: ['.c'],
    compile: ['gcc', '-std=c11', '-O2', '-Wall', '-DLOCAL', ...bigStack, '${file}', '-o', '${exe}', '-lm'],
    run: ['${exe}'],
    comment: '//',
  },
  {
    id: 'python',
    name: 'Python',
    extensions: ['.py'],
    run: [isWin ? 'python' : 'python3', '${file}'],
    comment: '#',
  },
  {
    id: 'java',
    name: 'Java',
    extensions: ['.java'],
    compile: ['javac', '-encoding', 'UTF-8', '-d', '${outDir}', '${javaSource}'],
    run: ['java', '-Xss512m', '-cp', '${outDir}', '${mainClass}'],
    comment: '//',
  },
  {
    id: 'kotlin',
    name: 'Kotlin',
    extensions: ['.kt'],
    compile: ['kotlinc', '${file}', '-include-runtime', '-d', '${outDir}/solution.jar'],
    run: ['java', '-Xss512m', '-jar', '${outDir}/solution.jar'],
    comment: '//',
  },
  {
    id: 'rust',
    name: 'Rust',
    extensions: ['.rs'],
    compile: ['rustc', '-O', '--edition', '2021', '${file}', '-o', '${exe}'],
    run: ['${exe}'],
    comment: '//',
  },
  {
    id: 'go',
    name: 'Go',
    extensions: ['.go'],
    compile: ['go', 'build', '-o', '${exe}', '${file}'],
    run: ['${exe}'],
    comment: '//',
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    extensions: ['.js'],
    run: ['node', '${file}'],
    comment: '//',
  },
];

/**
 * Extra flags for C/C++ when "Sanitize" is on: catches out-of-bounds, signed overflow,
 * use-after-free and division by zero (which silently returns 0 on ARM Macs instead of crashing).
 * The STL debug modes (libstdc++ / libc++) print a readable message for vector[] out of range.
 */
export const SANITIZE_FLAGS = [
  '-fsanitize=address,undefined',
  '-fno-sanitize-recover=all',
  '-fno-omit-frame-pointer',
  '-g',
  '-D_GLIBCXX_DEBUG',
  '-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_DEBUG',
];

export function mergeLanguages(overrides: Record<string, Partial<LangSpec>> | undefined): LangSpec[] {
  const langs = DEFAULT_LANGUAGES.map((l) => ({ ...l, ...(overrides?.[l.id] ?? {}), id: l.id }));
  for (const [id, o] of Object.entries(overrides ?? {})) {
    if (!langs.some((l) => l.id === id) && o.run && o.extensions) {
      langs.push({ id, name: o.name ?? id, extensions: o.extensions, compile: o.compile, run: o.run, comment: o.comment ?? '//' });
    }
  }
  return langs;
}

/** The newest GNU g++ from Homebrew (g++-16, g++-15, …), or undefined. Looked up once. */
let gnuCache: string | null | undefined;
/** Looks again next time (after an install). */
export function forgetGnuCpp(): void {
  gnuCache = undefined;
}
export function findGnuCpp(dirs?: string[]): string | undefined {
  const cached = !dirs;
  if (cached && gnuCache !== undefined) return gnuCache ?? undefined;
  dirs ??= ['/opt/homebrew/bin', '/usr/local/bin'];
  let best: { path: string; v: number } | undefined;
  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const n of names) {
      const m = /^g\+\+-(\d+)$/.exec(n);
      if (m && (!best || Number(m[1]) > best.v)) best = { path: path.join(dir, n), v: Number(m[1]) };
    }
  }
  if (cached) gnuCache = best ? best.path : null;
  return best?.path;
}

/** "GCC 16" for a GNU g++ path, "Apple clang" for macOS's g++/clang++, else the command's name. */
export function compilerLabel(cmd: string): string {
  const m = /g\+\+-(\d+)$/.exec(cmd);
  if (m) return `GCC ${m[1]}`;
  if (isMac && /^(g\+\+|clang\+\+|c\+\+)$/.test(path.basename(cmd))) return 'Apple clang';
  return path.basename(cmd);
}

/**
 * cpforge.cppCompiler: "auto" uses GNU g++ on macOS when Homebrew has one (it behaves like the
 * judges: fast cin, <bits/stdc++.h>, pb_ds), "default" keeps the plain g++ command, anything else
 * is the compiler to run. A compile command set in cpforge.languages always wins.
 */
export function chooseCppCompiler(langs: LangSpec[], setting: string, userSetCompile: boolean): LangSpec[] {
  if (userSetCompile || setting === 'default') return langs;
  let compiler: string | undefined;
  if (setting === 'auto' || !setting.trim()) compiler = isMac ? findGnuCpp() : undefined;
  else compiler = setting.trim();
  if (!compiler) return langs;
  return langs.map((l) => (l.id === 'cpp' && l.compile ? { ...l, compile: [compiler!, ...l.compile.slice(1)] } : l));
}

export function findLanguage(file: string, langs: LangSpec[]): LangSpec | undefined {
  const ext = path.extname(file).toLowerCase();
  return langs.find((l) => l.extensions.includes(ext));
}

export function substitute(args: string[], vars: Record<string, string>): string[] {
  return args.map((a) => a.replace(/\$\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m)));
}

export function expandHome(p: string): string {
  return p === '~' || p.startsWith('~/') ? path.join(os.homedir(), p.slice(1)) : p;
}
