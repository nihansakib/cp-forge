import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { LangSpec, SANITIZE_FLAGS, substitute } from './config';
import { privateTempFile, runProcess } from './runner';

export interface Prepared {
  lang: LangSpec;
  vars: Record<string, string>;
  /** Command that runs the solution. */
  runCmd: string[];
  /** True when runCmd[0] is the freshly built native binary. */
  native: boolean;
}

export interface CompileResult {
  ok: boolean;
  /** Compiler output (errors / warnings). */
  output: string;
  /** Nothing was compiled: interpreted language, or the cached build was still valid. */
  skipped: boolean;
  /** A new binary was produced by this call. */
  fresh: boolean;
  timeMs: number;
  prepared: Prepared;
  /** Paths the compiler may mention for the user's source (for diagnostics). */
  sourceAliases: string[];
  /** The compiler could not be started (not installed, or not on PATH). */
  missing?: boolean;
}

export interface CompileOptions {
  storageDir: string;
  sanitize: boolean;
  /** Directory holding our <bits/stdc++.h>, used when the compiler lacks one. */
  shimIncludeDir?: string;
  signal?: AbortSignal;
  /** C++ with <bits/stdc++.h>: use a precompiled copy of it (built once per compiler and flags). */
  fastCompile?: boolean;
}

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

const sha = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

function javaMainClass(src: string): string {
  const pub = /public\s+(?:final\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(src);
  if (pub) return pub[1];
  const any = /\bclass\s+([A-Za-z_$][\w$]*)/.exec(src);
  return any ? any[1] : 'Main';
}

export function buildDirFor(storageDir: string, file: string): string {
  return path.join(storageDir, 'build', sha(path.resolve(file)).slice(0, 16));
}

// ---------------------------------------------------------------------------------------------
// macOS: header fixes, decided once per compiler by actually trying to compile.
// ---------------------------------------------------------------------------------------------

export interface MacHeaderInfo {
  /** The toolchain's C++ headers are shadowed by a stray folder; we add -nostdinc++ -isystem <sdk>. */
  headerFixApplied: boolean;
  /** The compiler has no <bits/stdc++.h>; we supply ours with -I. */
  bitsShimApplied: boolean;
  flags: string[];
}

const macCache = new Map<string, Promise<MacHeaderInfo>>();

async function probe(compiler: string, flags: string[], code: string): Promise<boolean> {
  const tmp = privateTempFile('probe') + '.cpp';
  fs.writeFileSync(tmp, code);
  try {
    const r = await runProcess([compiler, '-x', 'c++', '-std=c++17', ...flags, '-fsyntax-only', tmp], { timeoutMs: 30000 });
    return !r.spawnError && !r.timedOut && r.code === 0;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function computeMacHeaderInfo(compiler: string, shimDir?: string): Promise<MacHeaderInfo> {
  const info: MacHeaderInfo = { headerFixApplied: false, bitsShimApplied: false, flags: [] };
  if (!(await probe(compiler, [], '#include <iostream>\n#include <vector>\nint main(){}\n'))) {
    const sdk = (await runProcess(['xcrun', '--show-sdk-path'], { timeoutMs: 15000 })).stdout.trim();
    const inc = sdk ? path.join(sdk, 'usr', 'include', 'c++', 'v1') : '';
    if (inc && fs.existsSync(path.join(inc, 'iostream'))) {
      const fix = ['-nostdinc++', '-isystem', inc];
      if (await probe(compiler, fix, '#include <iostream>\nint main(){}\n')) {
        info.flags.push(...fix);
        info.headerFixApplied = true;
      }
    }
  }
  if (shimDir && !(await probe(compiler, info.flags, '#include <bits/stdc++.h>\nint main(){}\n'))) {
    const withShim = [...info.flags, '-I', shimDir];
    if (await probe(compiler, withShim, '#include <bits/stdc++.h>\nint main(){}\n')) {
      info.flags = withShim;
      info.bitsShimApplied = true;
    }
  }
  return info;
}

export function macHeaderInfo(compiler: string, shimDir?: string): Promise<MacHeaderInfo> {
  let p = macCache.get(compiler);
  if (!p) {
    p = computeMacHeaderInfo(compiler, shimDir);
    macCache.set(compiler, p);
  }
  return p;
}

// ---------------------------------------------------------------------------------------------
// Precompiled <bits/stdc++.h>: parsing it is most of the compile time of a small solution.
// ---------------------------------------------------------------------------------------------

const kindCache = new Map<string, Promise<{ kind: 'clang' | 'gcc'; version: string } | undefined>>();
const pchBuilds = new Map<string, Promise<boolean>>();
const pchBroken = new Set<string>();

function compilerKind(compiler: string) {
  let p = kindCache.get(compiler);
  if (!p) {
    p = runProcess([compiler, '--version'], { timeoutMs: 15000 }).then((r) => {
      const v = (r.stdout + r.stderr).trim();
      if (r.spawnError || r.code !== 0) return undefined;
      return { kind: /clang/i.test(v) ? ('clang' as const) : /gcc|g\+\+|free software foundation/i.test(v) ? ('gcc' as const) : undefined, version: v.split('\n')[0] };
    }).then((x) => (x && x.kind ? { kind: x.kind, version: x.version } : undefined));
    kindCache.set(compiler, p);
  }
  return p;
}

/**
 * Flags to add so the compiler uses a precompiled <bits/stdc++.h>, building it the first time.
 * Empty when it cannot be used (unknown compiler, the build failed): then compiling works as usual.
 */
async function precompiledHeader(args: string[], vars: Record<string, string>, storageDir: string, signal?: AbortSignal): Promise<string[]> {
  const compiler = args[0];
  const info = await compilerKind(compiler);
  if (!info) return [];
  // The flags that shape the headers: everything but the source, the output and linker flags.
  const flags: string[] = [];
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === vars.file) continue;
    if (a === '-o') {
      i++;
      continue;
    }
    if (a.startsWith('-Wl,') || a.startsWith('-l') || a.startsWith('-L') || a === '-c') continue;
    flags.push(a);
  }
  const hash = sha(JSON.stringify([compiler, info.version, flags])).slice(0, 16);
  if (pchBroken.has(hash)) return [];
  const dir = path.join(storageDir, 'pch', hash);
  const header = path.join(dir, 'cpforge-pch.hpp');
  const pch = header + (info.kind === 'clang' ? '.pch' : '.gch');
  if (!fs.existsSync(pch)) {
    let build = pchBuilds.get(hash);
    if (!build) {
      build = (async () => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(header, '#include <bits/stdc++.h>\n');
        const tmp = `${pch}.${process.pid}.tmp`;
        const r = await runProcess([compiler, ...flags, '-x', 'c++-header', header, '-o', tmp], { timeoutMs: 120000, signal });
        if (r.spawnError || r.timedOut || r.aborted || r.code !== 0) {
          fs.rmSync(tmp, { force: true });
          return false;
        }
        fs.renameSync(tmp, pch);
        return true;
      })();
      pchBuilds.set(hash, build);
      void build.finally(() => pchBuilds.delete(hash));
    }
    if (!(await build)) {
      pchBroken.add(hash);
      return [];
    }
  }
  return info.kind === 'clang' ? ['-include-pch', pch] : ['-include', header];
}

/** Forget a precompiled header the compiler refused (headers changed since it was built). */
function dropPrecompiledHeader(pchArgs: string[]) {
  const file = pchArgs[0] === '-include-pch' ? pchArgs[1] : `${pchArgs[1]}.gch`;
  fs.rmSync(file, { force: true });
}

// ---------------------------------------------------------------------------------------------

export function prepare(file: string, lang: LangSpec, storageDir: string): Prepared {
  const outDir = buildDirFor(storageDir, file);
  const exe = path.join(outDir, 'solution' + (isWin ? '.exe' : ''));
  const vars: Record<string, string> = {
    file,
    dir: path.dirname(file),
    base: path.basename(file, path.extname(file)),
    exe,
    outDir,
    mainClass: 'Main',
    javaSource: file,
  };
  if (lang.id === 'java') {
    // javac insists that a public class lives in <ClassName>.java, but CP files are named after
    // the problem. Compile a copy with the right name instead.
    const cls = javaMainClass(fs.readFileSync(file, 'utf8'));
    vars.mainClass = cls;
    vars.javaSource = path.join(outDir, cls + '.java');
  }
  const runCmd = substitute(lang.run, vars);
  return { lang, vars, runCmd, native: runCmd[0] === exe };
}

export async function compile(file: string, lang: LangSpec, o: CompileOptions): Promise<CompileResult> {
  const prepared = prepare(file, lang, o.storageDir);
  const { vars } = prepared;
  const sourceAliases = [path.resolve(file), path.resolve(vars.javaSource)];
  const base = { prepared, sourceAliases };
  if (!lang.compile || lang.compile.length === 0) {
    return { ...base, ok: true, output: '', skipped: true, fresh: false, timeMs: 0 };
  }

  fs.mkdirSync(vars.outDir, { recursive: true });
  const src = fs.readFileSync(file, 'utf8');
  let args = substitute(lang.compile, vars);
  let pchArgs: string[] = [];
  if (lang.id === 'cpp' || lang.id === 'c') {
    // GNU g++ on macOS has no sanitizers: Sanitize builds use Apple clang (the plain g++ command).
    if (o.sanitize && isMac && lang.id === 'cpp' && /g\+\+-\d+$/.test(args[0])) args = ['g++', ...args.slice(1)];
    const extra: string[] = [];
    if (isMac && lang.id === 'cpp') extra.push(...(await macHeaderInfo(args[0], o.shimIncludeDir)).flags);
    if (o.sanitize) extra.push(...SANITIZE_FLAGS);
    args = [args[0], ...extra, ...args.slice(1)];
    // Only for sources that include <bits/stdc++.h> themselves: otherwise the precompiled
    // header could hide a missing #include that the judge would report.
    if (o.fastCompile && lang.id === 'cpp' && /^\s*#\s*include\s*<bits\/stdc\+\+\.h>/m.test(src)) {
      pchArgs = await precompiledHeader(args, vars, o.storageDir, o.signal);
    }
  }
  const plain = args;
  if (pchArgs.length) args = [args[0], ...pchArgs, ...args.slice(1)];

  // Skip the compiler when neither the source nor the command changed since the last good build.
  const key = sha(src + '\0' + JSON.stringify(args));
  const metaFile = path.join(vars.outDir, 'meta.json');
  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (meta.key === key && (!args.includes(vars.exe) || fs.existsSync(vars.exe))) {
      return { ...base, ok: true, output: meta.output ?? '', skipped: true, fresh: false, timeMs: 0 };
    }
  } catch {
    /* no cache yet */
  }
  fs.rmSync(metaFile, { force: true });
  if (lang.id === 'java') fs.writeFileSync(vars.javaSource, src);

  let r = await runProcess(args, { cwd: path.dirname(file), timeoutMs: 60000, signal: o.signal });
  if (pchArgs.length && r.code !== 0 && !r.aborted && /precompiled|\.pch\b|\.gch\b|PCH/.test(r.stdout + r.stderr)) {
    // The headers changed since the precompiled copy was made: rebuild it next time, compile plainly now.
    dropPrecompiledHeader(pchArgs);
    r = await runProcess(plain, { cwd: path.dirname(file), timeoutMs: 60000, signal: o.signal });
  }
  let output = (r.stdout + r.stderr).trim();
  if (r.spawnError) {
    output = `Could not start the compiler "${args[0]}" (${r.spawnError}).\nRun "CP Forge: Set Up This Computer" to install it automatically, or set its path in the cpforge.languages setting.`;
  } else if (r.aborted) {
    output = 'Compilation stopped.';
  } else if (r.timedOut) {
    output = 'Compilation took longer than 60 s and was stopped.\n' + output;
  }
  const ok = !r.spawnError && !r.timedOut && !r.aborted && r.code === 0;
  if (ok) fs.writeFileSync(metaFile, JSON.stringify({ key, output }));
  return { ...base, ok, output, skipped: false, fresh: ok, timeMs: r.timeMs, missing: !!r.spawnError };
}

/**
 * macOS checks every new binary the first time it runs, adding ~300 ms to whichever test runs
 * first. Run it once with empty input so the reported times are real.
 */
export async function warmUp(cr: CompileResult): Promise<void> {
  if (!isMac || !cr.fresh || !cr.prepared.native) return;
  await runProcess(cr.prepared.runCmd, { input: '', timeoutMs: 1500, maxOutputBytes: 1024 * 1024 });
}
