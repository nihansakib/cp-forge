import { spawn, spawnSync, ChildProcess } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

let privateTmp: string | undefined;
/**
 * A fresh path inside a folder only this user can open (mkdtemp makes it 0700), so another user
 * on a shared /tmp cannot plant a symlink where a report will be written.
 */
export function privateTempFile(prefix: string): string {
  if (!privateTmp || !fs.existsSync(privateTmp)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpforge-'));
    if (!privateTmp) process.once('exit', () => privateTmp && fs.rmSync(privateTmp, { recursive: true, force: true }));
    privateTmp = dir;
  }
  return path.join(privateTmp, `${prefix}-${crypto.randomBytes(8).toString('hex')}`);
}

let extraPath: string[] = [];
/**
 * Folders put first on PATH for every program CP Forge starts: compilers found where an installer
 * put them before VS Code saw the new PATH (and, on Windows, the folder with MinGW's DLLs).
 */
export function setExtraPath(dirs: string[]): void {
  extraPath = [...new Set(dirs.filter(Boolean))];
}

export function childEnv(extra: string[] = extraPath): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, CPFORGE_LOCAL: '1' };
  if (extra.length) {
    // Windows spells it "Path"; a copied env object is case sensitive.
    const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    env[key] = [...extra, env[key] ?? ''].filter(Boolean).join(path.delimiter);
  }
  return env;
}

export interface RunOptions {
  cwd?: string;
  input?: string;
  timeoutMs: number;
  /** Wrap the process with /usr/bin/time to get peak memory (macOS / Linux). */
  measureMemory?: boolean;
  /** stdout larger than this kills the process (output limit exceeded). */
  maxOutputBytes?: number;
  signal?: AbortSignal;
  /** Linux: raise the stack limit to the hard limit first (the judges allow deep recursion). */
  bigStack?: boolean;
  /** Environment for the program (default: CP Forge's, with the found tool folders on PATH). */
  env?: NodeJS.ProcessEnv;
  /** Leave stdin open for the caller (interactive problems) instead of writing `input` and closing it. */
  keepStdinOpen?: boolean;
  /** Called once the process has been started, with its pipes. */
  onSpawn?: (child: ChildProcess) => void;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: NodeJS.Signals | null;
  timeMs: number;
  timedOut: boolean;
  outputLimit: boolean;
  aborted: boolean;
  memKB?: number;
  /** Set when the program could not be started at all (e.g. command not found). */
  spawnError?: string;
}

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
const TIME_BIN = '/usr/bin/time';
const DEFAULT_MAX_OUTPUT = 64 * 1024 * 1024;

let gnuTimeOk: boolean | undefined;
function memoryWrapperAvailable(): boolean {
  if (isWin || !fs.existsSync(TIME_BIN)) return false;
  if (isMac) return true; // BSD time with -l
  if (gnuTimeOk === undefined) {
    // busybox `time` has no -f/-o; make sure this is GNU time.
    const r = spawnSync(TIME_BIN, ['-f', '%M', '-o', os.devNull, 'true'], { timeout: 3000 });
    gnuTimeOk = r.status === 0;
  }
  return gnuTimeOk;
}

/** Signal number -> name, for GNU time which reports "Command terminated by signal 11". */
function signalName(num: number): NodeJS.Signals | null {
  for (const [name, n] of Object.entries(os.constants.signals)) if (n === num) return name as NodeJS.Signals;
  return null;
}

/**
 * BSD time (macOS) appends its report to stderr:
 *        0.01 real         0.00 user         0.00 sys
 *             1327104  maximum resident set size
 * Split it off so the program's own stderr stays clean.
 */
export function parseBsdTime(stderr: string): { stderr: string; memKB?: number } {
  const re = / *\d+\.\d+ real +\d+\.\d+ user +\d+\.\d+ sys\n/g;
  let last: RegExpExecArray | null = null;
  for (let m = re.exec(stderr); m; m = re.exec(stderr)) last = m;
  if (!last) return { stderr };
  const report = stderr.slice(last.index);
  const mem = /(\d+) +maximum resident set size/.exec(report);
  const own = stderr.slice(0, last.index).replace(/time: command terminated abnormally\n?$/, '');
  return { stderr: own, memKB: mem ? Math.round(Number(mem[1]) / 1024) : undefined };
}

/** Kills a process started by runProcess, with everything it started. */
export function killTree(child: ChildProcess) {
  if (child.pid === undefined) return;
  try {
    if (isWin) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL'); // whole process group (time + program)
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

export function runProcess(cmd: string[], opts: RunOptions): Promise<RunResult> {
  return new Promise((resolve) => {
    let argv = cmd;
    // Linux gives programs an 8 MB stack: raise it the way the shell's "ulimit -s" does.
    if (opts.bigStack && process.platform === 'linux' && fs.existsSync('/bin/sh')) {
      argv = ['/bin/sh', '-c', 'ulimit -s unlimited 2>/dev/null || ulimit -s "$(ulimit -H -s)" 2>/dev/null; exec "$@"', 'sh', ...cmd];
    }
    let memFile: string | undefined;
    const wrapped = !!opts.measureMemory && memoryWrapperAvailable();
    if (wrapped) {
      if (isMac) argv = [TIME_BIN, '-l', ...argv];
      else {
        memFile = privateTempFile('mem');
        argv = [TIME_BIN, '-f', '%M', '-o', memFile, ...argv];
      }
    }

    const result: RunResult = {
      stdout: '',
      stderr: '',
      code: null,
      signal: null,
      timeMs: 0,
      timedOut: false,
      outputLimit: false,
      aborted: false,
    };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const start = process.hrtime.bigint();
    let child: ChildProcess;
    try {
      child = spawn(argv[0], argv.slice(1), {
        cwd: opts.cwd,
        detached: !isWin, // own process group so a timeout can kill everything
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        // Lets a program tell it runs in CP Forge (e.g. the LeetCode runner in Python solutions).
        env: opts.env ?? childEnv(),
      });
    } catch (e) {
      result.spawnError = String(e);
      resolve(result);
      return;
    }

    const kill = () => killTree(child);
    const timer = setTimeout(() => {
      result.timedOut = true;
      kill();
    }, opts.timeoutMs);
    const onAbort = () => {
      result.aborted = true;
      kill();
    };
    if (opts.signal) {
      if (opts.signal.aborted) onAbort();
      else opts.signal.addEventListener('abort', onAbort);
    }

    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outLen = 0;
    let errLen = 0;
    const cap = opts.maxOutputBytes ?? DEFAULT_MAX_OUTPUT;
    child.stdout!.on('data', (d: Buffer) => {
      outLen += d.length;
      if (outLen > cap) {
        if (!result.outputLimit) {
          result.outputLimit = true;
          kill();
        }
      } else out.push(d);
    });
    child.stderr!.on('data', (d: Buffer) => {
      errLen += d.length;
      if (errLen <= cap) err.push(d);
    });
    child.stdin!.on('error', () => {
      /* program exited without reading all input: fine */
    });
    if (!opts.keepStdinOpen) child.stdin!.end(opts.input ?? '');
    opts.onSpawn?.(child);

    child.on('error', (e: NodeJS.ErrnoException) => {
      result.spawnError = e.code === 'ENOENT' ? `command not found: ${argv[0]}` : e.message;
      finish();
    });

    child.on('close', (code, signal) => {
      if (finished) return;
      result.timeMs = Number(process.hrtime.bigint() - start) / 1e6;
      result.stdout = Buffer.concat(out).toString('utf8');
      result.stderr = Buffer.concat(err).toString('utf8');
      result.code = code;
      result.signal = signal;

      if (wrapped && isMac) {
        const parsed = parseBsdTime(result.stderr);
        result.stderr = parsed.stderr;
        result.memKB = parsed.memKB;
        const nf = /^time: (.+): (No such file or directory|Permission denied)\s*$/m.exec(result.stderr);
        if (code === 127 && nf) result.spawnError = `${nf[2]}: ${nf[1]}`;
      } else if (wrapped && memFile) {
        try {
          const report = fs.readFileSync(memFile, 'utf8');
          const kb = report.trim().split('\n').pop();
          if (kb && /^\d+$/.test(kb.trim())) result.memKB = Number(kb.trim());
          const sig = /terminated by signal (\d+)/.exec(report);
          if (sig) {
            result.signal = signalName(Number(sig[1]));
            result.code = null;
          }
          fs.unlinkSync(memFile);
        } catch {
          /* no report */
        }
        if (code === 127 && /^time: cannot run/m.test(result.stderr)) result.spawnError = `command not found: ${cmd[0]}`;
      }
      if (code === 127 && argv[0] === '/bin/sh' && /not found|No such file/.test(result.stderr) && !result.spawnError) {
        result.spawnError = `command not found: ${cmd[0]}`;
      }
      finish();
    });
  });
}
