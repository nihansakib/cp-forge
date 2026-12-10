import { check, CheckOptions, lineDiff } from './checker';
import { RunResult } from './runner';
import { TestResult } from './types';

const SIGNAL_HINTS: Record<string, string> = {
  SIGSEGV: 'Segmentation fault: array index out of bounds, null/dangling pointer, or stack overflow from very deep recursion.',
  SIGBUS: 'Bus error: invalid memory access (often out of bounds or stack overflow).',
  SIGABRT: 'Aborted: a failed assert(), an uncaught exception (e.g. vector::at out of range, bad_alloc), or a sanitizer/library check.',
  SIGFPE: 'Floating point exception: integer division or modulo by zero.',
  SIGILL: 'Illegal instruction: often a non-void function that does not return a value (undefined behaviour).',
  SIGTRAP: 'Trap: undefined behaviour the compiler turned into a crash (null pointer, missing return, out of bounds), or a failed runtime check. Turn on Sanitize for details.',
  SIGKILL: 'Killed: probably ran out of memory.',
};

/** Hard kill a bit after the time limit so slow solutions still report how slow they are. */
export function hardLimit(tl: number): number {
  return Math.round(tl * 1.5 + 500);
}

/** Windows reports crashes as NTSTATUS exit codes instead of signals. */
const WINDOWS_CRASHES: Record<number, string> = {
  0xc0000005: 'Access violation (like SIGSEGV): array index out of bounds or a null/dangling pointer.',
  0xc00000fd: 'Stack overflow: recursion too deep.',
  0xc0000094: 'Integer division by zero (like SIGFPE).',
  0xc0000409: 'Stack buffer overrun, or abort() / a failed assert().',
  0xc000001d: 'Illegal instruction: often a non-void function that does not return a value.',
  0xc0000374: 'Heap corruption: writing outside an allocated array.',
};

export function describeExit(r: RunResult): string {
  const cause = runtimeCause(r.stderr);
  if (cause) return `${cause}\n${r.signal ? r.signal : `Exit code ${r.code}`}`;
  if (r.signal) return `${r.signal}. ${SIGNAL_HINTS[r.signal] ?? ''}`.trim();
  const ntstatus = r.code !== null && r.code !== undefined ? r.code >>> 0 : 0;
  if (WINDOWS_CRASHES[ntstatus]) return `${WINDOWS_CRASHES[ntstatus]} (exit code 0x${ntstatus.toString(16).toUpperCase()})`;
  return `Exited with code ${r.code}. A non-zero exit means an uncaught exception, exit(1), or main() returning non-zero.`;
}

/** Pull the most useful line out of a crash report (sanitizers, STL debug mode, assert, Python, Java). */
function runtimeCause(stderr: string): string | undefined {
  const patterns: [RegExp, (m: RegExpExecArray) => string][] = [
    [/([^\s:]+:\d+:\d+): runtime error: ([^\n]*)/, (m) => `${m[2]}  (at ${m[1].split(/[\\/]/).pop()})`],
    [/SUMMARY: (?:AddressSanitizer|LeakSanitizer): ([^\n]*)/, (m) => m[1]],
    [/([^\s:]+:\d+): libc\+\+ Hardening assertion .*? failed: ([^\n]*)/, (m) => `${m[2]}  (in ${m[1].split('/').pop()})`],
    [/Error: (attempt to [^\n]*)/, (m) => m[1]],
    [/(Assertion[^\n]*failed[^\n]*)/, (m) => m[1]],
    [/Exception in thread "main" ([^\n]*)/, (m) => m[1]],
    [/\n(\w+(?:Error|Exception)\b[^\n]*)\s*$/, (m) => m[1]],
  ];
  for (const [re, fmt] of patterns) {
    const m = re.exec(stderr);
    if (m) return fmt(m).trim().slice(0, 300);
  }
  return undefined;
}

export interface JudgeOptions {
  timeLimit: number;
  memoryLimitMB?: number;
  checker: CheckOptions;
}

export function judge(r: RunResult, expected: string, o: JudgeOptions): TestResult {
  const base: TestResult = {
    verdict: 'AC',
    stdout: r.stdout,
    stderr: r.stderr,
    timeMs: Math.round(r.timeMs),
    memKB: r.memKB,
    exitCode: r.code,
    signal: r.signal,
  };
  if (r.aborted) return { ...base, verdict: 'SKIP', message: 'Stopped.' };
  if (r.spawnError) return { ...base, verdict: 'RE', message: `Could not start the program: ${r.spawnError}` };
  if (r.outputLimit) return { ...base, verdict: 'OLE', message: 'Printed more than 64 MB. Infinite loop that prints?' };
  if (r.timedOut) {
    return { ...base, verdict: 'TLE', message: `Still running after ${hardLimit(o.timeLimit)} ms and was stopped (limit ${o.timeLimit} ms). Infinite loop, or too slow?` };
  }
  if (r.signal || r.code !== 0) return { ...base, verdict: 'RE', message: describeExit(r) };
  if (r.timeMs > o.timeLimit) return { ...base, verdict: 'TLE', message: `Took ${Math.round(r.timeMs)} ms, limit is ${o.timeLimit} ms.` };
  if (o.memoryLimitMB && r.memKB && r.memKB > o.memoryLimitMB * 1024) {
    return { ...base, verdict: 'MLE', message: `Used ${(r.memKB / 1024).toFixed(1)} MB, limit is ${o.memoryLimitMB} MB.` };
  }
  if (!expected.trim()) return { ...base, verdict: 'RAN' };
  if (check(expected, r.stdout, o.checker)) return base;
  return { ...base, verdict: 'WA', diff: lineDiff(expected, r.stdout, o.checker) };
}

/** Re-check a finished result after the expected output or checker changed. */
export function recheck(res: TestResult, expected: string, checker: CheckOptions): TestResult {
  if (!['AC', 'WA', 'RAN'].includes(res.verdict)) return res;
  if (res.transcript !== undefined) return res; // decided by the interactor on the next run
  if (checker.mode === 'custom') return res; // decided by the checker program on the next run
  if (!expected.trim()) return { ...res, verdict: 'RAN', diff: undefined };
  if (check(expected, res.stdout, checker)) return { ...res, verdict: 'AC', diff: undefined };
  return { ...res, verdict: 'WA', diff: lineDiff(expected, res.stdout, checker) };
}
