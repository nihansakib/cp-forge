import { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { describeExit } from './judge';
import { killTree, runProcess, RunResult } from './runner';
import { TestResult } from './types';

/**
 * Interactive problems: the solution and an interactor talk through pipes.
 *
 * The protocol is testlib's, so Codeforces / Polygon interactors work unchanged:
 *   interactor <input file> <output file> <answer file>
 * The interactor's stdout goes to the solution's stdin and the solution's stdout to the
 * interactor's stdin. Exit code 0 = accepted, 1 = wrong answer, 2 = presentation error,
 * 3 = the interactor failed; whatever it writes to stderr is shown with the verdict.
 * The test's Input is the interactor's input file (e.g. the hidden number), its Expected output
 * the answer file (may be empty).
 */

export interface InteractiveOptions {
  cwd: string;
  /** The interactor's input file. */
  input: string;
  /** The interactor's answer file. */
  answer: string;
  /** The solution is stopped after this long. */
  timeoutMs: number;
  /** Where the three files are written. */
  workDir: string;
  /** Makes the file names unique when tests run in parallel. */
  tag: string;
  signal?: AbortSignal;
  measureMemory?: boolean;
  bigStack?: boolean;
  /** How long the solution may keep running after the interactor has finished. */
  graceMs?: number;
}

export interface InteractiveRun {
  sol: RunResult;
  interactor: RunResult;
  /** "> " lines written by the solution, "< " lines written by the interactor, as they arrived. */
  transcript: string;
  /** The interactor finished while the solution was still running. */
  interactorFirst: boolean;
  /** ...and the solution did not exit within the grace period, so it was stopped. */
  solStopped: boolean;
}

const MAX_LINES = 400;
const MAX_LINE_CHARS = 300;

/** The conversation, line by line; a line split across two writes is joined again. */
export class Transcript {
  private lines: string[] = [];
  private partial = { '>': '', '<': '' };
  private dropped = 0;

  add(dir: '>' | '<', chunk: string): void {
    const parts = (this.partial[dir] + chunk).split('\n');
    this.partial[dir] = parts.pop() ?? '';
    for (const l of parts) this.push(dir, l);
  }

  private push(dir: '>' | '<', line: string) {
    if (this.lines.length >= MAX_LINES) {
      this.dropped++;
      return;
    }
    const l = line.replace(/\r$/, '');
    this.lines.push(`${dir} ${l.length > MAX_LINE_CHARS ? `${l.slice(0, MAX_LINE_CHARS)}…` : l}`);
  }

  text(): string {
    for (const d of ['>', '<'] as const) {
      if (this.partial[d]) this.push(d, this.partial[d]);
      this.partial[d] = '';
    }
    return this.lines.join('\n') + (this.dropped ? `\n… ${this.dropped} more line${this.dropped > 1 ? 's' : ''}` : '');
  }
}

export async function runInteractive(solCmd: string[], interactorCmd: string[], o: InteractiveOptions): Promise<InteractiveRun> {
  fs.mkdirSync(o.workDir, { recursive: true });
  const files = ['input', 'output', 'answer'].map((k) => path.join(o.workDir, `${o.tag}.${k}.txt`));
  fs.writeFileSync(files[0], o.input);
  fs.writeFileSync(files[1], '');
  fs.writeFileSync(files[2], o.answer);

  const log = new Transcript();
  // Filled in by runProcess as soon as each program starts.
  const kid: { sol?: ChildProcess; inter?: ChildProcess } = {};
  let solDone = false;
  let interDone = false;
  let interactorFirst = false;
  let solStopped = false;
  let grace: NodeJS.Timeout | undefined;
  const send = (to: ChildProcess | undefined, d: Buffer) => {
    if (to?.stdin && !to.stdin.destroyed && to.stdin.writable) to.stdin.write(d);
  };
  try {
    // The interactor may take a little longer than the solution: it answers every query.
    const interP = runProcess([...interactorCmd, ...files], {
      cwd: o.cwd,
      timeoutMs: o.timeoutMs + 5000,
      signal: o.signal,
      keepStdinOpen: true,
      onSpawn: (c) => (kid.inter = c),
    });
    const solP = runProcess(solCmd, {
      cwd: o.cwd,
      timeoutMs: o.timeoutMs,
      signal: o.signal,
      keepStdinOpen: true,
      onSpawn: (c) => (kid.sol = c),
      measureMemory: o.measureMemory,
      bigStack: o.bigStack,
    });
    const { sol: sc, inter: ic } = kid;
    sc?.stdout?.on('data', (d: Buffer) => {
      log.add('>', d.toString('utf8'));
      send(ic, d);
    });
    ic?.stdout?.on('data', (d: Buffer) => {
      log.add('<', d.toString('utf8'));
      send(sc, d);
    });
    // One side closing its output is end of input for the other.
    let solOutputClosed = false;
    sc?.stdout?.on('end', () => {
      solOutputClosed = true;
      ic?.stdin?.end();
    });
    ic?.stdout?.on('end', () => sc?.stdin?.end());

    const interR = interP.then((r) => {
      interDone = true;
      if (!solDone) {
        // On Windows a killed solution's pipes close a little before its exit is reported; an
        // interactor that ended because the solution's output closed did not finish first.
        if (!solOutputClosed) interactorFirst = true;
        sc?.stdin?.end();
        grace = setTimeout(() => {
          if (!solDone && sc) {
            solStopped = true;
            killTree(sc);
          }
        }, o.graceMs ?? 1000);
      }
      return r;
    });
    const solR = solP.then((r) => {
      solDone = true;
      if (grace) clearTimeout(grace);
      if (!interDone) ic?.stdin?.end();
      return r;
    });
    const [sol, interactor] = await Promise.all([solR, interR]);
    return { sol, interactor, transcript: log.text(), interactorFirst, solStopped };
  } finally {
    if (grace) clearTimeout(grace);
    for (const f of files) fs.rmSync(f, { force: true });
  }
}

/** The solution died because the interactor had already closed the pipe: not its fault. */
function brokenPipe(r: RunResult): boolean {
  return r.signal === 'SIGPIPE' || /BrokenPipeError|Broken pipe|EPIPE/.test(r.stderr);
}

const FLUSH_HINT = 'Flush after every line you print: cout << endl, fflush(stdout), print(..., flush=True), System.out.flush().';

export function interactiveVerdict(r: InteractiveRun, o: { timeLimit: number; memoryLimitMB?: number }): TestResult {
  const { sol, interactor } = r;
  const said = (interactor.stderr.trim() || '').split('\n').slice(0, 6).join('\n').slice(0, 600);
  const base: TestResult = {
    verdict: 'AC',
    stdout: sol.stdout,
    stderr: sol.stderr,
    timeMs: Math.round(sol.timeMs),
    memKB: sol.memKB,
    exitCode: sol.code,
    signal: sol.signal,
    transcript: r.transcript,
  };
  const res = (verdict: TestResult['verdict'], message?: string): TestResult => ({ ...base, verdict, message });

  if (sol.aborted || interactor.aborted) return res('SKIP', 'Stopped.');
  if (interactor.spawnError) return res('RE', `Could not start the interactor: ${interactor.spawnError}`);
  if (sol.spawnError) return res('RE', `Could not start the program: ${sol.spawnError}`);
  if (sol.outputLimit) return res('OLE', 'Printed more than 64 MB. Infinite loop that prints?');
  if (sol.timedOut) {
    return res(
      'TLE',
      r.interactorFirst
        ? `Still running after ${Math.round(sol.timeMs)} ms (limit ${o.timeLimit} ms).`
        : `Still running after ${Math.round(sol.timeMs)} ms (limit ${o.timeLimit} ms) while the interactor waited too. If your program was waiting for an answer, the query may not have been sent: ${FLUSH_HINT}`,
    );
  }

  const crashed = !r.solStopped && (!!sol.signal || sol.code !== 0) && !(r.interactorFirst && brokenPipe(sol));
  if (interactor.timedOut) return crashed ? res('RE', describeExit(sol)) : res('RE', 'The interactor ran too long and was stopped. Is it waiting for input your program never sends?');
  if (interactor.signal) return res('RE', `The interactor crashed (${interactor.signal}).${said ? `\n${said}` : ''}`);
  if (interactor.code === 3) return res('RE', `The interactor failed (exit code 3): a bug in the interactor or the test.${said ? `\n${said}` : ''}`);

  const wrong = interactor.code !== 0;
  // A crash that happened first explains the interactor's complaint ("unexpected end of file").
  if (crashed && !(wrong && r.interactorFirst)) return res('RE', describeExit(sol));
  if (wrong) {
    const what = interactor.code === 1 ? 'wrong answer' : interactor.code === 2 ? 'presentation error' : `exit code ${interactor.code}`;
    return res('WA', `Interactor (${what}): ${said || 'no message'}`);
  }
  if (r.solStopped) return res('TLE', 'The interactor had finished, but your program kept running and was stopped. Does it exit after its last answer?');
  if (sol.timeMs > o.timeLimit) return res('TLE', `Took ${Math.round(sol.timeMs)} ms, limit is ${o.timeLimit} ms (including the interactor's time).`);
  if (o.memoryLimitMB && sol.memKB && sol.memKB > o.memoryLimitMB * 1024) {
    return res('MLE', `Used ${(sol.memKB / 1024).toFixed(1)} MB, limit is ${o.memoryLimitMB} MB.`);
  }
  return res('AC', said ? `Interactor: ${said}` : undefined);
}

/** The starting point for <name>__interactor.cpp. */
export function interactorTemplate(problemName: string): string {
  return `// Interactor for ${problemName.replace(/[\r\n]+/g, ' ')}
//
// CP Forge runs it as:  interactor <input file> <output file> <answer file>
//   argv[1]  the test's Input (the hidden data, e.g. the secret number)
//   argv[3]  the test's Expected output (may be empty)
//   stdout   goes to your solution's stdin: flush after every line (endl)
//   stdin    is what your solution prints
//   exit     0 = accepted, 1 = wrong answer, 3 = the interactor itself failed
//   stderr   is shown with the verdict
// testlib.h interactors (registerInteraction) from Codeforces / Polygon work as they are.
//
// Example: guess a number in 1..n with at most 30 queries "? x"; each answer is "<", ">" or "=";
// the solution finishes with "! x". A test's Input is "n secret", for example: 100 42
#include <bits/stdc++.h>
using namespace std;

[[noreturn]] static void finish(int code, const string &message) {
    cerr << message << endl;
    exit(code);
}

int main(int argc, char *argv[]) {
    if (argc < 2) finish(3, "usage: interactor <input file> <output file> <answer file>");
    ifstream test(argv[1]);
    long long n, secret;
    if (!(test >> n >> secret)) finish(3, "the test's Input should be: n secret");

    cout << n << endl;  // tell the solution n (endl also flushes)
    for (int queries = 0;;) {
        string op;
        long long x;
        if (!(cin >> op >> x)) finish(1, "your program stopped before giving an answer");
        if (op == "!") {
            if (x == secret) finish(0, "ok, found " + to_string(x) + " in " + to_string(queries) + " queries");
            finish(1, "you answered " + to_string(x) + ", the number was " + to_string(secret));
        }
        if (op != "?") finish(1, "expected \\"? x\\" or \\"! x\\", got \\"" + op + "\\"");
        if (++queries > 30) finish(1, "more than 30 queries");
        cout << (secret < x ? "<" : secret > x ? ">" : "=") << endl;
    }
}
`;
}
