import * as fs from 'fs';
import * as path from 'path';
import { runProcess } from './runner';

/**
 * Custom checkers ("special judges") for problems that accept more than one answer.
 *
 * The protocol is testlib's, so Codeforces / Polygon checkers work unchanged:
 *   checker <input file> <output file> <answer file>
 * exit code 0 = accepted, 1 = wrong answer, 2 = presentation error, 3 = the checker failed;
 * whatever it writes to stderr (testlib: "ok 3 numbers", "wrong answer expected 3, found 4") is
 * shown with the verdict.
 */

export interface CheckerVerdict {
  verdict: 'AC' | 'WA' | 'RE';
  message: string;
}

/** Turns a finished checker run into a verdict. */
export function checkerVerdict(r: { code: number | null; signal: string | null; timedOut: boolean; spawnError?: string; stderr: string; stdout: string }): CheckerVerdict {
  const said = (r.stderr.trim() || r.stdout.trim()).split('\n').slice(0, 4).join('\n').slice(0, 400);
  if (r.spawnError) return { verdict: 'RE', message: `The checker could not start: ${r.spawnError}` };
  if (r.timedOut) return { verdict: 'RE', message: 'The checker ran for more than 10 s and was stopped.' };
  if (r.signal) return { verdict: 'RE', message: `The checker crashed (${r.signal}).${said ? `\n${said}` : ''}` };
  switch (r.code) {
    case 0:
      return { verdict: 'AC', message: said ? `Checker: ${said}` : '' };
    case 1:
      return { verdict: 'WA', message: `Checker: ${said || 'wrong answer'}` };
    case 2:
      return { verdict: 'WA', message: `Checker (presentation error): ${said || 'wrong output format'}` };
    case 3:
      return { verdict: 'RE', message: `The checker failed (exit code 3), a bug in the checker or the test.${said ? `\n${said}` : ''}` };
    default:
      return { verdict: 'WA', message: `Checker exit code ${r.code}.${said ? `\n${said}` : ''}` };
  }
}

/** Writes the three files and runs the checker on them. */
export async function runChecker(
  cmd: string[],
  data: { input: string; output: string; answer: string },
  workDir: string,
  tag: string,
  signal?: AbortSignal,
): Promise<CheckerVerdict> {
  fs.mkdirSync(workDir, { recursive: true });
  const files = ['input', 'output', 'answer'].map((k) => path.join(workDir, `${tag}.${k}.txt`));
  fs.writeFileSync(files[0], data.input);
  fs.writeFileSync(files[1], data.output);
  fs.writeFileSync(files[2], data.answer);
  try {
    const r = await runProcess([...cmd, ...files], { cwd: workDir, timeoutMs: 10000, signal });
    return checkerVerdict(r);
  } finally {
    for (const f of files) fs.rmSync(f, { force: true });
  }
}

/** The file "Create checker" writes: compares tokens until you change it. */
export function checkerTemplate(problemName: string): string {
  return `// CHECKER for ${problemName}
// Decides whether an output is correct. Use it when the problem accepts more than one answer
// ("print any of them"), or when the expected output is not a single fixed text.
//
// CP Forge runs:  checker <input> <your output> <expected output>
// Exit with 0 if the output is correct, 1 if it is wrong. What you write to stderr is shown
// next to the verdict. Checkers written with testlib.h (Codeforces, Polygon) work too.
#include <bits/stdc++.h>
using namespace std;

ifstream inf, ouf, ans;  // the test input, your program's output, the expected output

[[noreturn]] void accept(const string &why = "ok") { cerr << why; exit(0); }
[[noreturn]] void wrong(const string &why) { cerr << why; exit(1); }

int main(int argc, char *argv[]) {
    if (argc < 4) { cerr << "usage: checker input output answer"; return 3; }
    inf.open(argv[1]);
    ouf.open(argv[2]);
    ans.open(argv[3]);

    // As it is: the same tokens as the expected output (what the default checker does).
    // Replace this part for problems with many correct answers; an example follows below.
    string a, b;
    for (int k = 1;; k++) {
        bool hasA = bool(ans >> a), hasB = bool(ouf >> b);
        if (!hasA && !hasB) accept("ok, " + to_string(k - 1) + " tokens");
        if (!hasA) wrong("extra output: " + b);
        if (!hasB) wrong("the output ends early; expected " + a);
        if (a != b) wrong("token " + to_string(k) + ": expected " + a + ", got " + b);
    }

    /* Example, "print any i < j with a[i] + a[j] = s, or -1 if there is none":
    int n; long long s;
    inf >> n >> s;
    vector<long long> v(n);
    for (auto &x : v) inf >> x;
    long long jury; ans >> jury;                  // -1 when the jury found no pair
    long long i, j;
    if (!(ouf >> i)) wrong("no output");
    if (i == -1) { if (jury == -1) accept(); wrong("printed -1, but a pair exists"); }
    if (!(ouf >> j)) wrong("expected two indices");
    if (i < 1 || i >= j || j > n) wrong("bad indices");
    if (v[i - 1] + v[j - 1] != s) wrong("v[i] + v[j] is not s");
    accept();
    */
}
`;
}
