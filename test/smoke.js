// Smoke tests for the parts of CP Forge that don't need VS Code.
// Run with: npm test
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const out = path.join(__dirname, '..', 'out');
const { check, lineDiff } = require(path.join(out, 'checker'));
const { runProcess, parseBsdTime } = require(path.join(out, 'runner'));
const { compile, warmUp, macHeaderInfo } = require(path.join(out, 'compiler'));
const { DEFAULT_LANGUAGES, mergeLanguages, findLanguage, findGnuCpp, chooseCppCompiler, compilerLabel } = require(path.join(out, 'config'));
const { judge, hardLimit } = require(path.join(out, 'judge'));
const { renderTemplate } = require(path.join(out, 'templates'));
const { CompanionServer } = require(path.join(out, 'companion'));
const storage = require(path.join(out, 'storage'));
const { sanitizeName } = storage;
const sites = require(path.join(out, 'sites'));
sites.blockedRetryDelaysMs.splice(0, Infinity, 0, 0); // ask again at once in tests
const zlib = require('zlib');
const vm = require('vm');
const TOKEN_HEX = '0123456789abcdef0123456789abcdef';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cpforge-test-'));
const storageDir = path.join(work, 'storage');
const shimIncludeDir = path.join(__dirname, '..', 'resources', 'include');
const cpp = DEFAULT_LANGUAGES.find((l) => l.id === 'cpp');
const py = DEFAULT_LANGUAGES.find((l) => l.id === 'python');
const tok = { mode: 'token', epsilon: 1e-6 };
const isWin = process.platform === 'win32';
/** Peak memory needs BSD time (macOS) or GNU time (Linux). */
const canMeasureMemory = !isWin && fs.existsSync('/usr/bin/time');

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n      ${String(e && e.stack ? e.stack : e).split('\n').slice(0, 4).join('\n      ')}`);
  }
}
function write(name, src) {
  const f = path.join(work, name);
  fs.writeFileSync(f, src);
  return f;
}
async function build(name, src, opts = {}) {
  const f = write(name, src);
  const cr = await compile(f, findLanguage(f, DEFAULT_LANGUAGES), { storageDir, sanitize: false, shimIncludeDir, ...opts });
  assert.ok(cr.ok, 'compile failed:\n' + cr.output);
  await warmUp(cr);
  return cr;
}
async function runJudge(cr, input, expected, extra = {}) {
  const tl = extra.timeLimit ?? 1000;
  const r = await runProcess(cr.prepared.runCmd, { input, timeoutMs: hardLimit(tl), measureMemory: true, bigStack: true });
  return judge(r, expected, { timeLimit: tl, checker: extra.checker ?? tok, memoryLimitMB: extra.memoryLimitMB });
}

(async () => {
  console.log('checker');
  await test('token checker ignores whitespace layout', () => {
    assert.ok(check('1 2\n3\n', '1\n2 3', tok));
    assert.ok(!check('1 2 3', '1 2 4', tok));
  });
  await test('ignore-case checker', () => {
    assert.ok(check('YES', 'yes', { ...tok, mode: 'nocase' }));
    assert.ok(!check('YES', 'yes', tok));
  });
  await test('float checker uses epsilon', () => {
    const f = { mode: 'float', epsilon: 1e-6 };
    assert.ok(check('0.3333333', '0.33333334', f));
    assert.ok(!check('0.333', '0.334', f));
    assert.ok(check('1e9', '1000000000.0001', f)); // relative error
  });
  await test('exact checker keeps line structure, ignores trailing spaces', () => {
    const e = { mode: 'exact', epsilon: 0 };
    assert.ok(check('a b\nc\n', 'a b  \nc\n\n', e));
    assert.ok(!check('a b\nc', 'a\nb c', e));
  });
  await test('lineDiff marks wrong and missing lines', () => {
    assert.deepStrictEqual(lineDiff('1\n2\n3\n', '1\n5\n', tok), [1, 2]);
  });
  await test('BSD time report is split from program stderr', () => {
    const s = 'debug line\npartial        0.01 real         0.00 user         0.00 sys\n             1327104  maximum resident set size\n      0  page faults\n';
    const p = parseBsdTime(s);
    assert.strictEqual(p.stderr, 'debug line\npartial');
    assert.strictEqual(p.memKB, 1296);
  });

  console.log('\ncompiling & judging (C++)');
  if (process.platform === 'darwin') {
    await test('macOS header probe', async () => {
      const info = await macHeaderInfo('g++', shimIncludeDir);
      console.log(`      header fix: ${info.headerFixApplied}, bits shim: ${info.bitsShimApplied}`);
    });
  }
  const sumSrc = '#include <bits/stdc++.h>\nusing namespace std;\nint main(){int t;cin>>t;while(t--){long long a,b;cin>>a>>b;cerr<<"dbg "<<a<<"\\n";cout<<a+b<<"\\n";}}';
  let sum;
  await test('compiles #include <bits/stdc++.h>', async () => {
    sum = await build('sum.cpp', sumSrc);
  });
  await test('second compile is served from cache', async () => {
    const f = path.join(work, 'sum.cpp');
    const cr = await compile(f, cpp, { storageDir, sanitize: false, shimIncludeDir });
    assert.ok(cr.ok && cr.skipped);
  });
  await test('AC with time + memory, stderr kept separately', async () => {
    const r = await runJudge(sum, '2\n1 2\n3 4\n', '3\n7\n');
    assert.strictEqual(r.verdict, 'AC', JSON.stringify(r));
    if (canMeasureMemory) assert.ok(r.memKB > 0, 'memory measured');
    assert.ok(r.timeMs < (isWin ? 1000 : 200), `first run should be fast after warm-up, got ${r.timeMs} ms`);
    assert.strictEqual(r.stderr.replace(/\r\n/g, '\n').trim(), 'dbg 1\ndbg 3'); // Windows writes \r\n
    console.log(`      ${r.timeMs} ms, ${r.memKB ? (r.memKB / 1024).toFixed(1) + ' MB' : 'memory not measured here'}`);
  });
  await test('WA with line diff', async () => {
    const r = await runJudge(sum, '2\n1 2\n3 4\n', '3\n8\n');
    assert.strictEqual(r.verdict, 'WA');
    assert.deepStrictEqual(r.diff, [1]);
  });
  await test('TLE on infinite loop (process killed)', async () => {
    const cr = await build('loop.cpp', 'int main(){volatile long long x=0; while(true) x++;}');
    const t0 = Date.now();
    const r = await runJudge(cr, '', '', { timeLimit: 300 });
    assert.strictEqual(r.verdict, 'TLE');
    assert.ok(Date.now() - t0 < 3000, 'killed quickly');
  });
  await test('RE on segfault with explanation', async () => {
    const cr = await build('seg.cpp', '#include <cstdio>\nint* volatile p = nullptr;\nint main(){fprintf(stderr,"about to crash\\n"); *p=1;}');
    const r = await runJudge(cr, '', '1');
    assert.strictEqual(r.verdict, 'RE');
    assert.match(r.message, /SIGSEGV|SIGBUS|Access violation/);
    assert.strictEqual(r.stderr.trim(), 'about to crash');
  });
  await test('division by zero: RE (silently 0 on ARM unless Sanitize is on)', async () => {
    const src = '#include <cstdio>\nint main(){int a,b; scanf("%d %d",&a,&b); printf("%d",a/b);}';
    const plain = await runJudge(await build('fpe.cpp', src), '1 0', '1');
    if (process.arch === 'arm64') assert.strictEqual(plain.verdict, 'WA');
    else assert.strictEqual(plain.verdict, 'RE');
    if (isWin) return; // no sanitizers with MinGW
    const san = await runJudge(await build('fpe_san.cpp', src, { sanitize: true }), '1 0', '1', { timeLimit: 5000 });
    assert.strictEqual(san.verdict, 'RE');
    assert.match(san.message, /division by zero/);
    console.log(`      plain: ${plain.verdict}, sanitize: ${san.message.split('\n').pop()}`);
  });
  await test('MLE when over the memory limit', async () => {
    const cr = await build('mem.cpp', '#include <vector>\n#include <cstdio>\nint main(){std::vector<int> v(40000000,1); long long s=0; for(int x:v) s+=x; printf("%lld",s);}');
    const r = await runJudge(cr, '', '40000000', { memoryLimitMB: 64 });
    assert.strictEqual(r.verdict, canMeasureMemory ? 'MLE' : 'AC', JSON.stringify(r.message));
  });
  await test('deep recursion (2,000,000 levels) works thanks to the big stack', async () => {
    const cr = await build('deep.cpp', '#include <cstdio>\nint f(int n){volatile char b[64]; b[0]=1; return n==0?0:f(n-1)+b[0];}\nint main(){printf("%d\\n", f(2000000));}');
    const r = await runJudge(cr, '', '2000000', { timeLimit: 3000 });
    assert.strictEqual(r.verdict, 'AC', JSON.stringify(r).slice(0, 400));
  });
  await test('compile errors are reported', async () => {
    const f = write('bad.cpp', 'int main(){ return x; }');
    const cr = await compile(f, cpp, { storageDir, sanitize: false, shimIncludeDir });
    assert.ok(!cr.ok);
    assert.match(cr.output, /bad\.cpp:1:\d+: error/);
  });
  await test('sanitizer catches out-of-bounds write', async () => {
    if (isWin) return; // no sanitizers with MinGW
    const cr = await build('oob.cpp', '#include <bits/stdc++.h>\nint main(){std::vector<int> a(5); int i; std::cin>>i; a[i]=7; std::cout<<a[0];}', { sanitize: true });
    const r = await runJudge(cr, '10', '0', { timeLimit: 5000 });
    assert.strictEqual(r.verdict, 'RE', JSON.stringify(r).slice(0, 400));
    assert.match(r.message, /out of bounds|overflow|attempt to subscript/);
    console.log(`      ${r.message.split('\n').slice(-1)[0].slice(0, 90)}`);
  });

  console.log('\nPython');
  await test('python AC and traceback on error', async () => {
    const f = write('p.py', 'n=int(input())\nprint(n*2)\n');
    const cr = await compile(f, py, { storageDir, sanitize: false });
    // Generous limit: Python's first start on a cold Windows machine can take over a second.
    let r = await runJudge(cr, '21\n', '42', { timeLimit: 5000 });
    assert.strictEqual(r.verdict, 'AC', r.message);
    r = await runJudge(cr, 'abc\n', '42', { timeLimit: 5000 });
    assert.strictEqual(r.verdict, 'RE');
    assert.match(r.message, /ValueError/);
  });

  console.log('\nstress loop');
  await test('finds the bug: wrong max (starts at 0) vs brute', async () => {
    const sol = await build('st.cpp', '#include <bits/stdc++.h>\nint main(){int n;std::cin>>n;int m=0;for(int i=0;i<n;i++){int x;std::cin>>x;m=std::max(m,x);}std::cout<<m;}');
    const brute = await build('st__brute.py', 'n=int(input())\nprint(max(map(int,input().split())))\n');
    const gen = await build('st__gen.py', 'import random,sys\nrandom.seed(int(sys.argv[1]))\nn=random.randint(1,4)\nprint(n)\nprint(*[random.randint(-5,5) for _ in range(n)])\n');
    let found = 0;
    for (let i = 1; i <= 200 && !found; i++) {
      const g = await runProcess([...gen.prepared.runCmd, String(i)], { timeoutMs: 5000 });
      const b = await runProcess(brute.prepared.runCmd, { input: g.stdout, timeoutMs: 5000 });
      const s = await runProcess(sol.prepared.runCmd, { input: g.stdout, timeoutMs: 2000 });
      if (!check(b.stdout, s.stdout, tok)) found = i;
    }
    assert.ok(found > 0, 'should find a counterexample');
    console.log(`      counterexample at seed ${found}`);
  });

  console.log('\nproblems');
  await test('file names from problem names', () => {
    assert.strictEqual(sanitizeName('A. Watermelon'), 'A_Watermelon');
    assert.strictEqual(sanitizeName('../../etc/passwd'), 'etc_passwd');
  });
  await test('new files are empty unless a template file is set', () => {
    assert.strictEqual(renderTemplate('cpp', { problemName: 'B. Test' }, {}), '');
    assert.strictEqual(renderTemplate('python', { problemName: 'B. Test' }, { python: path.join(work, 'missing.py') }), '');
  });
  await test('template drops empty placeholder comment lines', () => {
    const tpl = write('tpl.cpp', '/**\n * ${problemName}\n * ${url}\n */\nint main() {}\n');
    const t = renderTemplate('cpp', { problemName: 'B. Test' }, { cpp: tpl });
    assert.ok(t.includes(' * B. Test'));
    assert.ok(!t.includes('${url}'));
    assert.ok(!/\n \* \n/.test(t));
  });
  await test('user language override merges', () => {
    const langs = mergeLanguages({ python: { run: ['pypy3', '${file}'] } });
    assert.deepStrictEqual(langs.find((l) => l.id === 'python').run, ['pypy3', '${file}']);
  });
  await test('Competitive Companion payload is received', async () => {
    const got = await new Promise((resolve, reject) => {
      const srv = new CompanionServer(
        (p) => {
          srv.stop();
          resolve(p);
        },
        () => {
          if (srv.error) reject(new Error(srv.error));
          if (srv.listening) {
            const body = JSON.stringify({ name: 'A. Watermelon', group: 'Codeforces', url: 'https://codeforces.com/problemset/problem/4/A', timeLimit: 1000, memoryLimit: 64, tests: [{ input: '8\n', output: 'YES\n' }] });
            const req = http.request({ host: '127.0.0.1', port: srv.port, method: 'POST', headers: { 'Content-Type': 'application/json' } });
            req.on('error', reject);
            req.end(body);
          }
        },
      );
      srv.start(27199);
    });
    assert.strictEqual(got.name, 'A. Watermelon');
    assert.strictEqual(got.tests.length, 1);
  });

  console.log('\nimport from sites (offline)');
  const { parsers } = sites;
  await test('pre text: <br>, per-line divs, entities, leading newline', () => {
    assert.strictEqual(sites.preText('\n1 &lt; 2<br />3&amp;4  \n\n'), '1 < 2\n3&4\n');
    assert.strictEqual(sites.preText('<div class="test-example-line">5</div><div class="test-example-line">6 7</div>'), '5\n6 7\n');
    assert.strictEqual(sites.preText(''), '');
  });
  await test('Codeforces page is parsed', () => {
    const html = `<table class="rtable"><tr><th class="left"><a style="color: black" href="/contest/4">Codeforces Beta Round 4 (Div. 2 Only)</a></th></tr></table>
      <div class="problem-statement"><div class="header"><div class="title">A. Watermelon</div>
      <div class="time-limit"><div class="property-title">time limit per test</div>1 second</div>
      <div class="memory-limit"><div class="property-title">memory limit per test</div>64 megabytes</div></div>
      <div class="sample-tests"><div class="sample-test">
      <div class="input"><div class="title">Input</div><pre><div class="test-example-line test-example-line-even test-example-line-0">2</div><div class="test-example-line test-example-line-odd test-example-line-1">1 &lt; 8</div></pre></div>
      <div class="output"><div class="title">Output</div><pre>YES<br />NO</pre></div></div></div></div>`;
    const p = parsers.codeforces(html);
    assert.strictEqual(p.name, 'A. Watermelon');
    assert.strictEqual(p.group, 'Codeforces Beta Round 4 (Div. 2 Only)');
    assert.strictEqual(p.timeLimit, 1000);
    assert.strictEqual(p.memoryLimit, 64);
    assert.strictEqual(p.interactive, false);
    assert.deepStrictEqual(p.tests, [{ input: '2\n1 < 8\n', output: 'YES\nNO\n' }]);
  });
  await test('AtCoder page is parsed (English, and old Japanese-only layout)', () => {
    const html = `<title>B - Sum</title><a class="contest-title" href="/contests/abc1">AtCoder Beginner Contest 1</a>
      Time Limit: 2.5 sec / Memory Limit: 1024 MiB
      <span class="lang-ja"><h3>入力例 1</h3><pre>9</pre></span>
      <span class="lang-en"><h3>Sample Input 1</h3><pre>1 2
</pre><h3>Sample Output 1</h3><pre>3
</pre><h3>Sample Input 2</h3><pre>5 5</pre><h3>Sample Output 2</h3><pre>10</pre></span>`;
    const p = parsers.atcoder(html);
    assert.strictEqual(p.name, 'B - Sum');
    assert.strictEqual(p.group, 'AtCoder Beginner Contest 1');
    assert.strictEqual(p.timeLimit, 2500);
    assert.strictEqual(p.memoryLimit, 1024);
    assert.deepStrictEqual(p.tests, [{ input: '1 2\n', output: '3\n' }, { input: '5 5\n', output: '10\n' }]);
    const old = parsers.atcoder(`<title>A - 積雪深差</title><div class="part"><h3>入力例 1</h3>\n<section>\n<pre class="prettyprint linenums">\n15\n10\n</pre></section></div>
      <div class="part"><h3>出力例 1</h3>\n<section>\n<pre class="prettyprint linenums">\n5\n</pre></section></div>`);
    assert.deepStrictEqual(old.tests, [{ input: '15\n10\n', output: '5\n' }]);
  });
  await test('Kattis, Toph and CodeChef are parsed', () => {
    const k = parsers.kattis(`<h1 class="book-page-heading">A Different Problem
      </h1><span class="info_label">CPU Time limit</span>\n<span class="x">1 second</span>
      <span class="info_label">Memory limit</span>\n<span class="x">1024 MB</span>
      <table class="sample" summary="sample data"><tr><th>Sample Input 1</th><th>Sample Output 1</th></tr>
      <tr><td><pre>\n10 12\n</pre></td><td><pre>\n2\n</pre></td></tr></table>`);
    assert.deepStrictEqual([k.name, k.timeLimit, k.memoryLimit, k.tests], ['A Different Problem', 1000, 1024, [{ input: '10 12\n', output: '2\n' }]]);
    assert.strictEqual(parsers.kattis('<h1>Guess</h1><h2>Interaction</h2>').interactive, true);
    const t = parsers.toph(`<h1>Add Them Up</h1><span class=text title="X"><a href=/contests/training/first-step>First Step Contest</a></span>
      <span class=text>CPU 1.5s</span><span class=text>Memory 512 MB</span>
      <pre id=preSample0Input>4 5\n</pre><pre id=preSample0Output>9\n</pre>`);
    assert.deepStrictEqual([t.name, t.group, t.timeLimit, t.memoryLimit, t.tests], ['Add Them Up', 'Toph - First Step Contest', 1500, 512, [{ input: '4 5\n', output: '9\n' }]]);
    const c = parsers.codechef({ status: 'success', problem_name: 'ATM', max_timelimit: '0.5', problemComponents: { sampleTestCases: [{ input: '30 120.00', output: '89.50', isDeleted: false }, { input: 'x', output: 'y', isDeleted: true }] } }, undefined);
    assert.deepStrictEqual([c.name, c.timeLimit, c.tests], ['ATM', 500, [{ input: '30 120.00\n', output: '89.50\n' }]]);
    assert.throws(() => parsers.codechef({ status: 'error', message: 'Problem does not exist' }), /Problem does not exist/);
  });

  const fakeGet = (pages) => async (url) => {
    const hit = Object.keys(pages).find((k) => url.startsWith(k));
    if (!hit) throw new Error('unexpected fetch ' + url);
    return { status: 200, headers: {}, ...pages[hit] };
  };
  await test('links and IDs resolve to the right problem page', async () => {
    const urls = [];
    const record = async (url) => {
      urls.push(url);
      return { status: 200, headers: {}, body: '<title>X</title><div class="problem-statement"><div class="title">X</div></div><h3>No.1 <span>X</span></h3><h1>X</h1><h2 class="problem_title">X</h2>' };
    };
    const cases = [
      ['codeforces', '4a', 'https://codeforces.com/contest/4/problem/A?locale=en'],
      ['codeforces', '1900 / B1', 'https://codeforces.com/contest/1900/problem/B1?locale=en'],
      ['codeforces', '104114A', 'https://codeforces.com/gym/104114/problem/A?locale=en'],
      ['atcoder', 'https://codeforces.com/problemset/problem/1/a', 'https://codeforces.com/problemset/problem/1/A?locale=en'],
      ['codeforces', 'ABC300 a', null],
      ['atcoder', 'ABC300 a', 'https://atcoder.jp/contests/abc300/tasks/abc300_a?lang=en'],
      ['atcoder', 'atcoder.jp/contests/arc100/tasks/arc100_b?lang=ja', 'https://atcoder.jp/contests/arc100/tasks/arc100_b?lang=en'],
      ['cses', 'https://cses.fi/problemset/task/1068/', 'https://cses.fi/problemset/task/1068'],
      ['timus', '1000', 'https://acm.timus.ru/problem.aspx?space=1&num=1000&locale=en'],
      ['yukicoder', 'No.12', 'https://yukicoder.me/problems/no/12'],
      ['toph', 'Add-Them-Up', 'https://toph.co/p/add-them-up'],
      ['kattis', 'https://open.kattis.com/contests/abc/problems/hello', 'https://open.kattis.com/problems/hello'],
    ];
    for (const [site, q, want] of cases) {
      urls.length = 0;
      if (want === null) {
        await assert.rejects(sites.importProblem(site, q, record), sites.ImportError, `${site} ${q}`);
        continue;
      }
      await sites.importProblem(site, q, record);
      assert.strictEqual(urls[0], want, `${site} ${q}`);
    }
    const cc = await sites.importProblem('codechef', 'start100a/abc', fakeGet({ 'https://www.codechef.com/api/contests/START100A/problems/ABC': { body: JSON.stringify({ status: 'success', problem_name: 'Abc' }) } }));
    assert.strictEqual(cc.url, 'https://www.codechef.com/START100A/problems/ABC');
    assert.strictEqual(cc.group, 'CodeChef START100A');
  });
  await test('a browser check that goes away is asked again, quietly', async () => {
    const page = '<div class="problem-statement"><div class="title">A. Watermelon</div></div>';
    let calls = 0;
    const flaky = async () => (++calls < 3 ? { status: 403, headers: {}, body: '<title>Just a moment...</title>' } : { status: 200, headers: {}, body: page });
    const p = await sites.importProblem('codeforces', '4A', flaky);
    assert.strictEqual(p.name, 'A. Watermelon');
    assert.strictEqual(calls, 3);
    calls = -10; // blocked on every try: three requests, then the browser
    await assert.rejects(sites.importProblem('codeforces', '4A', flaky), (e) => e instanceof sites.BrowserNeeded && e.reason === 'blocked');
    assert.strictEqual(calls, -7);
    calls = -10; // with CP Forge Submit connected the browser takes over after one request
    await assert.rejects(sites.importProblem('codeforces', '4A', flaky, { retryBlocked: false }), (e) => e instanceof sites.BrowserNeeded && e.reason === 'blocked');
    assert.strictEqual(calls, -9);
  });
  await test('problem links lose the import token and language switches; one problem, one key', () => {
    assert.strictEqual(sites.cleanProblemUrl(`https://codeforces.com/gym/422752/problem/A?locale=en#cpforge-import=${TOKEN_HEX}:27121`), 'https://codeforces.com/gym/422752/problem/A');
    assert.strictEqual(sites.cleanProblemUrl('https://atcoder.jp/contests/abc300/tasks/abc300_a?lang=en'), 'https://atcoder.jp/contests/abc300/tasks/abc300_a');
    // Other sites keep their query (Timus needs it), and other fragments stay.
    assert.strictEqual(sites.cleanProblemUrl('https://acm.timus.ru/problem.aspx?space=1&num=1000'), 'https://acm.timus.ru/problem.aspx?space=1&num=1000');
    assert.strictEqual(sites.cleanProblemUrl('https://example.com/p#section'), 'https://example.com/p#section');
    assert.strictEqual(sites.cleanProblemUrl(undefined), undefined);
    assert.strictEqual(sites.problemKey('https://codeforces.com/problemset/problem/1900/B'), sites.problemKey('https://codeforces.com/contest/1900/problem/B?locale=en'));
    assert.notStrictEqual(sites.problemKey('https://codeforces.com/gym/422752/problem/B'), sites.problemKey('https://codeforces.com/gym/422753/problem/B'));
    // A saved link with an old token is cleaned when it is read.
    const src = path.join(work, 'tokened', 'A.cpp');
    fs.mkdirSync(path.join(work, 'tokened', '.cpforge'), { recursive: true });
    fs.writeFileSync(path.join(work, 'tokened', '.cpforge', 'A.cpp.json'), JSON.stringify({ version: 1, name: 'A', url: `https://codeforces.com/gym/1/problem/A?locale=en#cpforge-import=${TOKEN_HEX}:27121`, tests: [] }));
    assert.strictEqual(storage.load(src).url, 'https://codeforces.com/gym/1/problem/A?locale=en');
  });
  await test('the link alone gives the letter and the contest', () => {
    const g = (u) => JSON.stringify(sites.guessFromUrl(u));
    assert.strictEqual(g('https://codeforces.com/gym/422752/problem/A?locale=en'), '{"name":"A","group":"Codeforces Gym 422752"}');
    assert.strictEqual(g('https://codeforces.com/contest/1900/problem/B1'), '{"name":"B1","group":"Codeforces Contest 1900"}');
    assert.strictEqual(g('https://codeforces.com/problemset/problem/4/A'), '{"name":"A","group":"Codeforces Contest 4"}');
    assert.strictEqual(g('https://codeforces.com/group/abcDEF/contest/12345/problem/C'), '{"name":"C","group":"Codeforces Group Contest 12345"}');
    assert.strictEqual(g('https://atcoder.jp/contests/abc300/tasks/abc300_a?lang=en'), '{"name":"A","group":"AtCoder ABC300"}');
    assert.strictEqual(g('https://cses.fi/problemset/task/1068'), '{"name":"Task 1068","group":"CSES Problem Set"}');
    assert.strictEqual(sites.guessFromUrl('https://example.com/x'), undefined);
    assert.strictEqual(sites.guessFromUrl('not a link'), undefined);
  });
  await test('a page sent back by the browser is read like an import', async () => {
    const html = `<table><tr><th class="left"><a href="/contest/4">Codeforces Beta Round 4 (Div. 2 Only)</a></th></tr></table>
      <div class="problem-statement"><div class="title">A. Watermelon</div>
      <div class="time-limit"><div class="property-title">time limit per test</div>1 second</div>
      <div class="input"><pre>8</pre></div><div class="output"><pre>YES</pre></div><p>$$$1 \\le w \\le 100$$$</p></div>`;
    const p = await sites.importFromPage('https://codeforces.com/contest/4/problem/A?locale=en', html);
    assert.strictEqual(p.name, 'A. Watermelon');
    assert.strictEqual(p.url, 'https://codeforces.com/contest/4/problem/A');
    assert.strictEqual(p.timeLimit, 1000);
    assert.deepStrictEqual(p.tests, [{ input: '8\n', output: 'YES\n' }]);
    await assert.rejects(sites.importFromPage('https://codeforces.com/contest/4/problem/A?locale=en', '<p>Just a moment...</p>'), sites.ImportError);
    // A page in Russian (the account's language) reads the same.
    const ru = `<table><tr><th class="left"><a href="/gym/422752">Beginners Contest</a></th></tr></table>
      <div class="problem-statement"><div class="header"><div class="title">B. Перестановка</div>
      <div class="time-limit"><div class="property-title">ограничение по времени на тест</div>2 секунды</div>
      <div class="memory-limit"><div class="property-title">ограничение по памяти на тест</div>256 мегабайт</div></div>
      <div class="sample-test"><div class="input"><div class="title">входные данные</div><pre>6
5 4 5 6 1 3
</pre></div>
      <div class="output"><div class="title">выходные данные</div><pre>3
</pre></div>
      <div class="input"><div class="title">входные данные</div><pre>4
3 2 4 1
</pre></div>
      <div class="output"><div class="title">выходные данные</div><pre>2
</pre></div></div></div>`;
    const r = await sites.importFromPage('https://codeforces.com/gym/422752/problem/B', ru);
    assert.deepStrictEqual([r.name, r.group, r.timeLimit, r.memoryLimit], ['B. Перестановка', 'Beginners Contest', 2000, 256]);
    assert.deepStrictEqual(r.tests, [{ input: '6\n5 4 5 6 1 3\n', output: '3\n' }, { input: '4\n3 2 4 1\n', output: '2\n' }]);
  });
  await test('statements in any language: limits, interaction and samples', () => {
    const cf = (title, tl, ml, sections) =>
      sites.parsers.codeforces(`<div class="problem-statement"><div class="header"><div class="title">${title}</div>
      <div class="time-limit"><div class="property-title">x</div>${tl}</div>
      <div class="memory-limit"><div class="property-title">y</div>${ml}</div></div>
      <div><p>legend</p></div>${sections}
      <div class="sample-tests"><div class="section-title">z</div><div class="sample-test"><div class="input"><pre>1</pre></div><div class="output"><pre>2</pre></div></div></div></div>`);
    const input = '<div class="input-specification"><div class="section-title">i</div><p>n</p></div>';
    const output = '<div class="output-specification"><div class="section-title">o</div><p>n</p></div>';
    const own = (t) => `<div><div class="section-title">${t}</div><p>q</p></div>`;
    // Russian, Chinese, Spanish and Vietnamese interaction sections; units in those languages.
    for (const [title, tl, ml, sec, want] of [
      ['E. Интервью', '2 секунды', '256 мегабайт', input + own('Протокол взаимодействия'), [2000, 256, true]],
      ['A. 猜数', '1 秒', '512 兆字节', input + own('交互'), [1000, 512, true]],
      ['B. Adivina', '0,5 segundos', '1 gigabyte', input + own('Interacción'), [500, 1024, true]],
      ['C. Đoán số', '1.5 giây', '256 megabyte', input + output + own('Tương tác'), [1500, 256, true]],
      ['D. Сумма', '1 секунда', '64 мегабайта', input + output + own('Система оценки'), [1000, 64, false]],
      ['F. Ohne', '3 Sekunden', '256 Megabyte', input + output, [3000, 256, false]],
      ['G. Ascunsă', '1 secundă', '256 megaocteți', input + own('Comunicare'), [1000, 256, true]], // no Output section: interactive in any language
    ]) {
      const p = cf(title, tl, ml, sec);
      assert.deepStrictEqual([p.name, p.timeLimit, p.memoryLimit, !!p.interactive], [title, ...want], title);
      assert.deepStrictEqual(p.tests, [{ input: '1\n', output: '2\n' }], title);
    }
    // AtCoder: a statement only in Japanese, interactive.
    const at = sites.parsers.atcoder(`<title>D - 数当て</title><span class="lang-ja"><p>実行時間制限: 2 sec / メモリ制限: 1024 MiB</p>
      <p>この問題はインタラクティブな問題です。</p><h3>入力例 1</h3><pre>3</pre><h3>出力例 1</h3><pre>4</pre></span>`);
    assert.deepStrictEqual([at.name, at.timeLimit, at.memoryLimit, !!at.interactive, at.tests], ['D - 数当て', 2000, 1024, true, [{ input: '3\n', output: '4\n' }]]);
    // CSES with the labels in another language reads the samples by order.
    const cs = sites.parsers.cses(`<title>CSES - Weird Algorithm</title><ul class="task-constraints"><li><b>Aikaraja:</b> 1.00 s</li><li><b>Muistiraja:</b> 512 MB</li></ul>
      <div class="md"><p>Esimerkki</p><p>Syöte:</p><pre>3</pre><p>Tuloste:</p><pre>3 10 5</pre></div>`);
    assert.deepStrictEqual([cs.name, cs.timeLimit, cs.memoryLimit, cs.tests], ['Weird Algorithm', 1000, 512, [{ input: '3\n', output: '3 10 5\n' }]]);
    // Timus in Russian.
    const tm = sites.parsers.timus(`<h2 class="problem_title">1000. A+B Problem</h2><div class="problem_limits">Ограничение времени: 1.0 секунды<br>Ограничение памяти: 64 МБ<br></div>
      <table class="sample"><tr><td><pre>1 5</pre></td><td><pre>6</pre></td></tr></table>`);
    assert.deepStrictEqual([tm.timeLimit, tm.memoryLimit, tm.tests], [1000, 64, [{ input: '1 5\n', output: '6\n' }]]);
    // Baekjoon, Korean site and English site.
    const bj = (tl, ml) => sites.parsers.baekjoon(`<span id="problem_title">두 수</span><table id="problem-info"><thead></thead><tbody><tr><td>${tl}</td><td>${ml}</td></tr></tbody></table>`, '1000');
    assert.deepStrictEqual([bj('2 초', '128 MB').timeLimit, bj('0.5 seconds', '512 MB').timeLimit, bj('1 초 (추가 시간 없음)', '1024 MB').memoryLimit], [2000, 500, 1024]);
  });
  await test('blocked and browser-only sites ask to open the browser', async () => {
    const blocked = fakeGet({ 'https://codeforces.com/': { status: 403, body: '<title>Just a moment...</title>' } });
    await assert.rejects(sites.importProblem('codeforces', '4A', blocked), (e) => e instanceof sites.BrowserNeeded && e.reason === 'blocked' && e.url.startsWith('https://codeforces.com/contest/4/problem/A'));
    await assert.rejects(sites.importProblem('cses', 'https://www.spoj.com/problems/TEST/', blocked), (e) => e instanceof sites.BrowserNeeded && e.reason === 'browser' && e.site.id === 'spoj');
    await assert.rejects(sites.importProblem('spoj', 'test', blocked), (e) => e instanceof sites.BrowserNeeded && e.url === 'https://www.spoj.com/problems/TEST/');
    await assert.rejects(sites.importProblem('cses', 'https://example.com/p/1', blocked), (e) => e instanceof sites.BrowserNeeded && e.reason === 'unknown');
    // A gym that does not exist redirects to the home page: no statement, so no fake problem.
    const home = fakeGet({ 'https://codeforces.com/': { body: '<div class="roundbox"><div class="title">Codeforces Round 1140 (Div. 3)</div></div>' } });
    await assert.rejects(sites.importProblem('codeforces', 'https://codeforces.com/gym/420000/problem/A', home), (e) => e instanceof sites.ImportError && /no problem at this link/.test(e.message));
    const missing = fakeGet({ 'https://cses.fi/': { status: 404, body: '' } });
    await assert.rejects(sites.importProblem('cses', '99999', missing), /no such problem/);
    await assert.rejects(sites.importProblem('cses', '  ', missing), /Paste a problem link/);
    for (const s of sites.SITES) assert.ok(s.id && s.name && s.example && s.hosts.length, s.id);
  });
  await test('http client follows redirects and unzips', async () => {
    const srv = http.createServer((req, res) => {
      if (req.url === '/old') res.writeHead(302, { Location: '/new' }).end();
      else res.writeHead(200, { 'Content-Encoding': 'gzip' }).end(zlib.gzipSync('<p>ok ✓</p>'));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const r = await sites.httpGet(`http://127.0.0.1:${srv.address().port}/old`);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.body, '<p>ok ✓</p>');
    } finally {
      srv.close();
    }
  });

  console.log('\nsecurity');
  await test('the local server: loopback only, no web pages, no DNS rebinding', async () => {
    const got = [];
    const until = async (fn, what, ms) => {
      for (const t0 = Date.now(); !fn(); await new Promise((r) => setTimeout(r, 25))) if (Date.now() - t0 > ms) throw new Error('timed out: ' + what);
    };
    // Routes may answer later (the import route parses a page first).
    const srv = new CompanionServer((p) => got.push(p.name), () => {}, async (m, p) => (p === '/cpforge/late' ? new Promise((r) => setTimeout(() => r({ status: 202 }), 50)) : { status: 200, body: { ok: true } }));
    srv.start(27196);
    await until(() => srv.listening || srv.error, 'listening', 5000);
    assert.ok(srv.listening, srv.error);
    const addrs = [srv.server.address().address, srv.extra && srv.extra.listening ? srv.extra.address().address : '::1'];
    assert.ok(addrs.every((a) => a === '127.0.0.1' || a === '::1'), `bound to ${addrs}`);
    const req = (method, p, headers, body) =>
      new Promise((resolve, reject) => {
        const r = http.request({ host: '127.0.0.1', port: 27196, method, path: p, headers }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        });
        r.on('error', reject);
        r.end(body);
      });
    const problem = (name) => JSON.stringify({ name, url: 'https://codeforces.com/contest/1/problem/A', tests: [] });
    try {
      assert.strictEqual(await req('POST', '/', { Origin: 'https://evil.example', 'Content-Type': 'text/plain' }, problem('from a web page')), 403);
      assert.strictEqual(await req('POST', '/', { Host: 'evil.example:27196' }, problem('rebinding')), 403);
      assert.strictEqual(await req('GET', '/cpforge/ping', { Host: 'evil.example:27196', Origin: 'chrome-extension://x' }), 403);
      assert.strictEqual(await req('POST', '/cpforge/late', { Origin: 'chrome-extension://abcdef' }, '{}'), 202);
      assert.strictEqual(await req('POST', '/', { Origin: 'chrome-extension://abcdef' }, problem('Competitive Companion')), 200);
      assert.strictEqual(await req('POST', '/', { Origin: 'moz-extension://abcdef', Host: 'localhost:27196' }, problem('Firefox')), 200);
      await until(() => got.length === 2, 'problems', 3000);
      assert.deepStrictEqual(got, ['Competitive Companion', 'Firefox']);
    } finally {
      srv.stop();
    }
  });
  await test('the live link to CP Forge Submit: extensions only, pings answered, messages delivered', async () => {
    const { readFrame, wsFrame } = require(path.join(out, 'companion'));
    const until = async (fn, what, ms = 3000) => {
      for (const t0 = Date.now(); !fn(); await new Promise((r) => setTimeout(r, 20))) if (Date.now() - t0 > ms) throw new Error('timed out: ' + what);
    };
    let statuses = 0;
    const srv = new CompanionServer(() => {}, () => statuses++);
    srv.start(27197);
    await until(() => srv.listening || srv.error, 'listening', 5000);
    /** A raw WebSocket client: the handshake, masked frames out, server frames in. */
    const open = (headers, p = '/cpforge/ws') =>
      new Promise((resolve, reject) => {
        const key = crypto.randomBytes(16).toString('base64');
        const sock = net.connect(27197, '127.0.0.1');
        const c = { sock, key, head: '', frames: [], closed: false, buf: Buffer.alloc(0) };
        sock.on('data', (chunk) => {
          c.buf = Buffer.concat([c.buf, chunk]);
          if (!c.head) {
            const end = c.buf.indexOf('\r\n\r\n');
            if (end < 0) return;
            c.head = c.buf.subarray(0, end).toString();
            c.buf = c.buf.subarray(end + 4);
            resolve(c);
          }
          while (c.buf.length >= 2 && c.buf.length >= 2 + (c.buf[1] & 127)) {
            const n = c.buf[1] & 127;
            c.frames.push({ op: c.buf[0] & 15, text: c.buf.subarray(2, 2 + n).toString() });
            c.buf = c.buf.subarray(2 + n);
          }
        });
        sock.on('close', () => {
          c.closed = true;
          resolve(c);
        });
        sock.on('error', reject);
        const host = headers.some((h) => /^Host:/i.test(h)) ? [] : ['Host: 127.0.0.1:27197'];
        sock.write([`GET ${p} HTTP/1.1`, ...host, 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13', ...headers, '', ''].join('\r\n'));
      });
    const frame = (op, text, masked = true) => {
      const data = Buffer.from(text);
      const mask = crypto.randomBytes(4);
      const f = Buffer.alloc((masked ? 6 : 2) + data.length);
      f[0] = 0x80 | op;
      f[1] = (masked ? 0x80 : 0) | data.length;
      if (masked) mask.copy(f, 2);
      for (let i = 0; i < data.length; i++) f[(masked ? 6 : 2) + i] = masked ? data[i] ^ mask[i & 3] : data[i];
      return f;
    };
    try {
      // Web pages (their own Origin), no Origin, another path and another Host are refused.
      for (const [headers, p] of [[['Origin: https://evil.example']], [[]], [['Origin: chrome-extension://abc'], '/cpforge/other']]) {
        const c = await open(headers, p);
        assert.match(c.head, /^HTTP\/1\.1 403/, `${headers} ${p}`);
        c.sock.destroy();
      }
      const rebind = await open(['Origin: chrome-extension://abc', 'Host: evil.example:27197']);
      assert.match(rebind.head, /^HTTP\/1\.1 403/);
      rebind.sock.destroy();
      assert.strictEqual(srv.browsers, 0);
      const c = await open(['Origin: chrome-extension://abcdef']);
      assert.match(c.head, /^HTTP\/1\.1 101/);
      const accept = crypto.createHash('sha1').update(c.key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      assert.ok(c.head.includes(`Sec-WebSocket-Accept: ${accept}`), 'accept key');
      await until(() => srv.browsers === 1, 'connected');
      const before = statuses;
      c.sock.write(frame(0x1, '{"type":"hello","version":"0.5.2"}'));
      await until(() => srv.browserVersions[0] === '0.5.2', 'version from hello');
      assert.ok(statuses > before, 'the panel hears about it');
      c.sock.write(frame(0x1, '{"type":"alive"}'));
      c.sock.write(frame(0x9, 'beat'));
      await until(() => c.frames.length === 1, 'pong');
      assert.deepStrictEqual(c.frames[0], { op: 0xa, text: 'beat' });
      assert.strictEqual(srv.tell({ type: 'import', token: TOKEN_HEX, url: 'https://codeforces.com/gym/422752/problem/A' }), 1);
      await until(() => c.frames.length === 2, 'job');
      assert.strictEqual(c.frames[1].op, 0x1);
      assert.deepStrictEqual(JSON.parse(c.frames[1].text), { type: 'import', token: TOKEN_HEX, url: 'https://codeforces.com/gym/422752/problem/A' });
      // Closing is answered and the browser is gone.
      c.sock.write(frame(0x8, ''));
      await until(() => c.closed && srv.browsers === 0, 'closed');
      assert.strictEqual(c.frames[2].op, 0x8);
      // An unmasked frame (not from a browser) ends the connection.
      const bad = await open(['Origin: moz-extension://abcdef']);
      await until(() => srv.browsers === 1, 'second connected');
      bad.sock.write(frame(0x1, 'hi', false));
      await until(() => bad.closed && srv.browsers === 0, 'dropped');
      assert.strictEqual(srv.tell({ type: 'import' }), 0);
      // A browser that just hangs up (no close frame) is gone too.
      const quit = await open(['Origin: chrome-extension://abcdef']);
      await until(() => srv.browsers === 1, 'third connected');
      quit.sock.end();
      await until(() => srv.browsers === 0, 'hung up');
      // Frames split across reads, and the limits.
      const whole = frame(0x1, 'split');
      assert.strictEqual(readFrame(whole.subarray(0, 4)), undefined);
      assert.deepStrictEqual([readFrame(whole).op, readFrame(whole).data.toString(), readFrame(whole).size], [1, 'split', whole.length]);
      assert.strictEqual(readFrame(Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0, 0, 0, 1])), null);
      assert.strictEqual(readFrame(Buffer.from([0x01, 0x80, 0, 0, 0, 0])), null, 'fragments are refused');
      assert.deepStrictEqual([...wsFrame(1, Buffer.alloc(200)).subarray(0, 4)], [0x81, 126, 0, 200]);
      assert.strictEqual(wsFrame(1, Buffer.alloc(70000)).length, 70010);
    } finally {
      srv.stop();
    }
  });
  await test('a second VS Code window waits for the port and takes it over', async () => {
    const until = async (fn, what, ms = 3000) => {
      for (const t0 = Date.now(); !fn(); await new Promise((r) => setTimeout(r, 25))) if (Date.now() - t0 > ms) throw new Error('timed out: ' + what);
    };
    const first = new CompanionServer(() => {}, () => {}, async () => ({ status: 200, body: { ok: true, app: 'CP Forge' } }));
    first.start(27195);
    await until(() => first.listening, 'first window listening');
    let statuses = 0;
    const second = new CompanionServer(() => {}, () => statuses++, async () => ({ status: 200, body: { ok: true, app: 'CP Forge' } }));
    second.start(27195);
    try {
      await until(() => second.otherWindow, 'other window seen');
      assert.deepStrictEqual([second.listening, second.error], [false, 'Another VS Code window has port 27195']);
      const seen = statuses;
      first.stop();
      await until(() => second.listening, 'took the port over', 8000);
      assert.deepStrictEqual([second.otherWindow, second.error], [false, undefined]);
      assert.strictEqual(statuses, seen + 1, 'the panel heard once, not at every try');
    } finally {
      first.stop();
      second.stop();
    }
    // A port held by something else (cph) is reported as such, with no retries.
    const other = http.createServer((q, r) => r.end('cph'));
    await new Promise((r) => other.listen(27194, '127.0.0.1', r));
    const third = new CompanionServer(() => {}, () => {});
    third.start(27194);
    try {
      await until(() => third.error, 'busy');
      await new Promise((r) => setTimeout(r, 200));
      assert.deepStrictEqual([third.otherWindow, third.error], [false, 'Port 27194 is busy (cph or another tool is using it)']);
    } finally {
      third.stop();
      other.close();
    }
  });
  await test('problems from the local server are cleaned before use', () => {
    const { cleanProblem } = require(path.join(out, 'companion'));
    assert.strictEqual(cleanProblem(null), undefined);
    assert.strictEqual(cleanProblem({ name: '  ', tests: [] }), undefined);
    assert.strictEqual(cleanProblem({ name: 'A', tests: 'x' }), undefined);
    const p = cleanProblem({
      name: 'A. Test',
      group: 7,
      url: 'https://codeforces.com/contest/1/problem/A',
      timeLimit: '<img src=x onerror=alert(1)>',
      memoryLimit: '256',
      interactive: 'yes',
      tests: [{ input: '1\n', output: '2\n' }, null, { input: 5 }],
      batch: { id: 'b', size: 2 },
      extra: 'dropped',
    });
    assert.deepStrictEqual(p, {
      name: 'A. Test',
      group: undefined,
      url: 'https://codeforces.com/contest/1/problem/A',
      interactive: false,
      timeLimit: undefined,
      memoryLimit: 256,
      tests: [{ input: '1\n', output: '2\n' }, { input: '', output: '' }],
      batch: { id: 'b', size: 2 },
    });
  });
  await test('file names stay inside the folder and work on Windows', () => {
    assert.strictEqual(storage.sanitizeName('../../etc/passwd'), 'etc_passwd');
    assert.strictEqual(storage.sanitizeName('A. Watermelon'), 'A_Watermelon');
    assert.strictEqual(storage.sanitizeName('C:\\Windows\\x'), 'C_Windows_x');
    // Cyrillic titles (Codeforces gyms) become readable Latin names instead of just the letter.
    assert.strictEqual(storage.sanitizeName('B. Димаш и его работа'), 'B_Dimash_i_ego_rabota');
    assert.strictEqual(storage.sanitizeName('C. Щука и Ёжик'), 'C_Shchuka_i_Ezhik');
    assert.strictEqual(storage.sanitizeName('D. Қазақ тілі'), 'D_Qazaq_tili');
    assert.strictEqual(storage.sanitizeName('CON'), 'CON_');
    assert.strictEqual(storage.sanitizeName('com1'), 'com1_');
    assert.strictEqual(storage.sanitizeName('Console'), 'Console');
  });
  await test('file names for problem names in any script', () => {
    const f = (name, url) => storage.fileBase(name, sites.linkTag(url));
    for (const [name, url, want] of [
      ['A. Watermelon', 'https://codeforces.com/contest/4/problem/A', 'A_Watermelon'],
      ['B. Димаш и его работа', 'https://codeforces.com/gym/104114/problem/B', 'B_Dimash_i_ego_rabota'],
      ['Γ. Άθροισμα', 'https://codeforces.com/gym/104114/problem/G', 'G_Athroisma'],
      ['Đường đi ngắn nhất', 'https://oj.vnoi.info/problem/qbschool', 'Duong_di_ngan_nhat'],
      ['Pokémon Straße', 'https://open.kattis.com/problems/x', 'Pokemon_Strasse'],
      ['A. Ｆｕｌｌｗｉｄｔｈ', 'https://atcoder.jp/contests/abc300/tasks/abc300_a', 'A_Fullwidth'],
      // Scripts with no Latin spelling here: the letter, and the contest or problem from the link.
      ['A - 積雪深差', 'https://atcoder.jp/contests/abc001/tasks/abc001_1', 'A_abc001'],
      ['A. 你好世界', 'https://codeforces.com/gym/104114/problem/A', 'A_104114'],
      ['A. 你好世界', 'https://codeforces.com/group/AbCd/contest/5/problem/A', 'A_5'],
      ['যোগফল', 'https://toph.co/p/add-them-up', 'add_them_up'],
      ['مسألة', 'https://acm.timus.ru/problem.aspx?space=1&num=1001', '1001'],
      ['1000. 두 수의 합', 'https://www.acmicpc.net/problem/1000', '1000'], // the id is already in it
      ['No.1 道のり', 'https://yukicoder.me/problems/no/1', 'No_1'],
      ['A - 積雪深差', undefined, 'A'],
    ]) assert.strictEqual(f(name, url), want, name);
    // A contest's folder: enough Latin left, or the id.
    assert.strictEqual(storage.fileBase('ユニークビジョンプログラミングコンテスト2023 春 (AtCoder Beginner Contest 300)', 'abc300'), '2023_AtCoder_Beginner_Contest_300');
    assert.strictEqual(storage.fileBase('第一届程序设计竞赛', '104114'), '104114');
    assert.deepStrictEqual(storage.letterLoss('A - 積雪深差'), { lost: 4, kept: 1 });
  });
  await test('only http(s) links are opened or stored', () => {
    for (const ok of ['https://codeforces.com/contest/1/problem/A', 'http://acm.timus.ru/problem.aspx?num=1']) assert.strictEqual(sites.webUrl(ok), ok);
    for (const bad of ['command:workbench.action.terminal.new', 'file:///etc/passwd', 'javascript:alert(1)', 'vscode://x', 'not a link', '']) assert.strictEqual(sites.webUrl(bad), undefined, bad);
  });
  await test('Windows crash codes are explained', () => {
    const { describeExit } = require(path.join(out, 'judge'));
    const r = (code) => describeExit({ code, signal: null, stderr: '', stdout: '' });
    assert.match(r(3221225477), /Access violation/);
    assert.match(r(-1073741571), /Stack overflow/);
    assert.match(r(3221225620), /division by zero/);
    assert.match(r(1), /Exited with code 1/);
  });

  console.log('\nautomatic setup');
  const setup = require(path.join(out, 'setup'));
  const fakeMachine = (o) => ({ env: {}, home: '/home/u', exists: () => false, list: () => [], run: async () => ({ ok: false, out: '' }), ...o });
  await test('Windows: finds a fresh winget GCC and the Python behind "py", before PATH knows them', async () => {
    const local = 'C:\\Users\\u\\AppData\\Local';
    const pkgs = local + '\\Microsoft\\WinGet\\Packages';
    const gccDir = pkgs + '\\BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe\\mingw64\\bin';
    const pyDir = local + '\\Programs\\Python\\Python313';
    const m = fakeMachine({
      os: 'win32',
      env: { LOCALAPPDATA: local, ProgramFiles: 'C:\\Program Files', USERPROFILE: 'C:\\Users\\u' },
      home: 'C:\\Users\\u',
      list: (d) => (d === pkgs ? ['BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe', 'Other.App'] : []),
      exists: (p) => p === gccDir || p === gccDir + '\\g++.exe',
      run: async (cmd, args, extra) => {
        if (cmd === gccDir + '\\g++.exe') return { ok: true, out: 'g++.exe (MinGW-W64 x86_64-ucrt-posix-seh, built by Brecht Sanders, r3) 16.1.0\n' };
        if (cmd === 'py') return { ok: true, out: pyDir + '\\python.exe\r\n' };
        if (cmd === pyDir + '\\python.exe') return { ok: true, out: 'Python 3.13.1\r\n' };
        if (cmd === 'python') return { ok: false, out: 'Python was not found; run without arguments to install from the Microsoft Store' };
        return { ok: false, out: '' };
      },
    });
    const st = await setup.detect(m, setup.toolsFor('win32', ['cpp', 'python']));
    assert.deepStrictEqual(
      st.map((s) => [s.id, s.ok, s.version, s.dir]),
      [
        ['cpp', true, 'g++ 16.1.0', gccDir],
        ['python', true, 'Python 3.13.1', pyDir],
      ],
    );
    assert.deepStrictEqual(setup.pathDirs(st), [gccDir, pyDir]);
  });
  await test('macOS without the command line tools: never runs the g++/python3 stubs that open an installer', async () => {
    const ran = [];
    const m = fakeMachine({ os: 'darwin', xcodeTools: false, run: async (cmd) => (ran.push(cmd), { ok: false, out: '' }) });
    const st = await setup.detect(m, setup.toolsFor('darwin', ['cpp', 'python']), () => undefined);
    assert.ok(!ran.includes('g++') && !ran.includes('python3'), ran.join(','));
    assert.deepStrictEqual(st.map((s) => [s.id, s.ok]), [['cpp', false], ['gcc', false], ['python', false]]);
  });
  await test('install plans for every platform', async () => {
    const apt = setup.installPlan('linux', 'apt', ['cpp', 'python', 'time']);
    assert.deepStrictEqual(apt.commands, ['sudo apt-get update', 'sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential python3 time']);
    assert.ok(apt.asksPassword && !apt.needsWinget);
    assert.deepStrictEqual(setup.installPlan('linux', 'apt', ['cpp'], { isRoot: true }).commands, ['apt-get update', 'env DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential']);
    assert.deepStrictEqual(setup.installPlan('linux', 'pacman', ['cpp', 'java']).commands, ['sudo pacman -Syu --needed --noconfirm gcc jdk-openjdk']);
    assert.deepStrictEqual(setup.installPlan('linux', 'dnf', ['cpp', 'go']).commands, ['sudo dnf install -y gcc-c++ golang']);
    assert.deepStrictEqual(setup.installPlan('linux', 'zypper', ['cpp', 'python']).commands, ['sudo zypper --non-interactive install gcc-c++ python3']);
    assert.deepStrictEqual(setup.installPlan('linux', 'apk', ['cpp'], { isRoot: true }).commands, ['apk add --no-cache build-base']);
    assert.deepStrictEqual(setup.installPlan('linux', undefined, ['cpp']).manual, [{ id: 'cpp', url: 'https://gcc.gnu.org/install/binaries.html' }]);
    const win = setup.installPlan('win32', 'winget', ['cpp', 'python', 'rust']);
    assert.deepStrictEqual(win.commands, [
      'winget install --exact --id BrechtSanders.WinLibs.POSIX.UCRT --accept-source-agreements --accept-package-agreements',
      'winget install --exact --id Python.Python.3.13 --accept-source-agreements --accept-package-agreements',
    ]);
    assert.deepStrictEqual(win.manual, [{ id: 'rust', url: 'https://rustup.rs' }]);
    assert.strictEqual(win.shell, 'powershell');
    assert.ok(!win.needsWinget);
    const noWinget = setup.installPlan('win32', undefined, ['cpp', 'python']);
    assert.deepStrictEqual(noWinget.commands, []);
    assert.strictEqual(noWinget.needsWinget, true, 'Windows without winget: offer App Installer first');
    assert.ok(!setup.installPlan('win32', undefined, ['rust']).needsWinget, 'winget would not help for rust');
    assert.deepStrictEqual(noWinget.manual.map((x) => x.url), ['https://winlibs.com', 'https://www.python.org/downloads/']);
    assert.deepStrictEqual(setup.installPlan('darwin', undefined, ['cpp']).commands, ['xcode-select --install']);
    const fresh = setup.installPlan('darwin', undefined, ['cpp', 'gcc', 'python']);
    assert.strictEqual(fresh.commands.length, 2);
    assert.match(fresh.commands[0], /Homebrew\/install\/HEAD\/install\.sh/);
    assert.match(fresh.commands[1], /install gcc$/);
    assert.deepStrictEqual(fresh.installs.sort(), ['cpp', 'gcc', 'python']);
    assert.deepStrictEqual(setup.installPlan('darwin', 'brew', ['gcc', 'java'], { xcodeTools: true }).commands, ['brew install gcc openjdk']);
  });
  await test('package manager detection and the terminal script', async () => {
    assert.strictEqual(await setup.packageManager(fakeMachine({ os: 'linux', env: { PATH: '/usr/local/bin:/usr/bin' }, exists: (p) => p === '/usr/bin/apt-get' })), 'apt');
    assert.strictEqual(await setup.packageManager(fakeMachine({ os: 'linux', env: { PATH: '/usr/bin' }, exists: (p) => p === '/usr/bin/pacman' })), 'pacman');
    assert.strictEqual(await setup.packageManager(fakeMachine({ os: 'linux', env: { PATH: '/usr/bin' } })), undefined);
    assert.strictEqual(await setup.packageManager(fakeMachine({ os: 'win32', run: async (c) => ({ ok: c === 'winget', out: 'v1.9' }) })), 'winget');
    // a winget installed while VS Code runs: found in App Installer's folder, not only on the old PATH
    const seen = [];
    await setup.packageManager(fakeMachine({ os: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, run: async (c, a, extra) => (seen.push(extra), { ok: false, out: '' }) }));
    assert.deepStrictEqual(seen, [['C:\\Users\\u\\AppData\\Local\\Microsoft\\WindowsApps']]);
    assert.strictEqual(await setup.packageManager(fakeMachine({ os: 'darwin', exists: (p) => p === '/opt/homebrew/bin/brew' })), 'brew');
    const sh = setup.installScript(setup.installPlan('linux', 'apt', ['cpp']));
    assert.match(sh, /set -e/);
    assert.match(sh, /^  sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential$/m);
    assert.match(sh, /Set Up This Computer again/);
    const ps = setup.installScript({ ...setup.installPlan('win32', 'winget', ['cpp']), commands: ["winget install it's"] });
    assert.match(ps, /Write-Host '> winget install it''s'/);
    assert.match(ps, /^winget install it's$/m);
  });
  await test('first start on a computer: setup dialog; later: a notification; ready said once', () => {
    const step = (o) => setup.startupStep({ missing: 0, readyShown: false, asked: false, dismissed: false, ...o });
    assert.strictEqual(step({}), 'ready');
    assert.strictEqual(step({ readyShown: true }), 'quiet');
    assert.strictEqual(step({ missing: 2 }), 'dialog');
    assert.strictEqual(step({ missing: 2, asked: true }), 'notification');
    assert.strictEqual(step({ missing: 1, asked: true, dismissed: true }), 'quiet');
  });
  await test('settings that hold paths stay on their computer (Settings Sync skips them)', () => {
    const props = require(path.join(__dirname, '..', 'package.json')).contributes.configuration.properties;
    for (const k of ['cpforge.languages', 'cpforge.cppCompiler', 'cpforge.problemsFolder', 'cpforge.templates']) assert.strictEqual(props[k].scope, 'machine-overridable', k);
    for (const k of ['cpforge.timeLimit', 'cpforge.checker', 'cpforge.defaultLanguage']) assert.ok(!props[k].scope, `${k} syncs`);
  });
  await test('found tool folders go first on PATH for every program', async () => {
    const { childEnv, setExtraPath, runProcess } = require(path.join(out, 'runner'));
    const env = childEnv(['/opt/x/bin']);
    const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
    assert.ok(env[key].startsWith('/opt/x/bin' + path.delimiter), env[key]);
    assert.strictEqual(Object.keys(env).filter((k) => k.toUpperCase() === 'PATH').length, 1);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpf-path-'));
    const tool = path.join(dir, isWin ? 'cpforge-fake-tool.cmd' : 'cpforge-fake-tool');
    if (!isWin) {
      fs.writeFileSync(tool, '#!/bin/sh\necho found-it\n', { mode: 0o755 });
      setExtraPath([dir]);
      try {
        const r = await runProcess(['cpforge-fake-tool'], { timeoutMs: 5000 });
        assert.strictEqual(r.stdout.trim(), 'found-it');
      } finally {
        setExtraPath([]);
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    assert.strictEqual(setup.versionLabel('g++', 'Apple clang version 17.0.0 (clang-1700.0.13.5)\nTarget: arm64'), 'Apple clang 17.0.0');
    assert.strictEqual(setup.versionLabel('go', 'go version go1.26.5 darwin/arm64'), 'go 1.26.5');
    assert.strictEqual(setup.versionLabel('python3', 'Python 3.12.4'), 'Python 3.12.4');
  });
  await test('this computer: C++ is found', async () => {
    const m = {
      os: isWin ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux',
      env: process.env,
      home: os.homedir(),
      run: async (cmd, args) => {
        const r = await require(path.join(out, 'runner')).runProcess([cmd, ...args], { timeoutMs: 15000 });
        return { ok: !r.spawnError && r.code === 0, out: r.stdout || r.stderr };
      },
      exists: (p) => fs.existsSync(p),
      list: (d) => { try { return fs.readdirSync(d); } catch { return []; } },
    };
    const [cpp] = await setup.detect(m, setup.toolsFor(m.os, ['cpp']).filter((t) => t.id === 'cpp'));
    assert.ok(cpp.ok, 'no C++ compiler found');
    console.log(`      (${cpp.version}${cpp.dir ? ' in ' + cpp.dir : ''})`);
  });

  console.log('\nbig tests');
  await test('the in-place checker agrees with a plain split-and-compare on random outputs', () => {
    // Reference: what the checker did before (split into arrays).
    const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    const toks = (s) => s.split(/[ \t\n\r\f\v]+/).filter(Boolean);
    const teq = (a, b, m) => a === b || (m === 'nocase' && a.toLowerCase() === b.toLowerCase()) || (m === 'float' && NUM.test(a) && NUM.test(b) && (Math.abs(+a - +b) <= 1e-6 || Math.abs(+a - +b) <= 1e-6 * Math.max(Math.abs(+a), Math.abs(+b))));
    const lines = (s) => { const l = s.replace(/\r\n?/g, '\n').split('\n').map((x) => x.replace(/[ \t\n\r\f\v]+$/, '')); while (l.length && l[l.length - 1] === '') l.pop(); return l; };
    const ref = (a, b, m) => {
      if (m === 'exact') { const x = lines(a), y = lines(b); return x.length === y.length && x.every((v, i) => v === y[i]); }
      const x = toks(a), y = toks(b);
      return x.length === y.length && x.every((v, i) => teq(v, y[i], m));
    };
    let seed = 7;
    const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
    const pieces = ['1', '2', '10', '-3', '1.5', '1.5000001', 'YES', 'yes', 'abc', ' ', '  ', '\n', '\r\n', '\t', '\n\n'];
    const gen = () => Array.from({ length: rnd(12) }, () => pieces[rnd(pieces.length)]).join('');
    for (let k = 0; k < 4000; k++) {
      const a = gen();
      const b = rnd(3) ? a.replace(/ +/g, () => pieces[9 + rnd(6)]) : gen();
      for (const mode of ['token', 'nocase', 'float', 'exact']) {
        assert.strictEqual(check(a, b, { mode, epsilon: 1e-6 }), ref(a, b, mode), `${mode}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
      }
    }
  });
  await test('a wrong answer on a huge output is found and marked at once', () => {
    const n = 300000;
    const ans = Array.from({ length: n }, (_, i) => String(i * 7)).join('\n') + '\n';
    const wrongFirst = 'x' + ans.slice(1);
    const t0 = Date.now();
    assert.strictEqual(check(ans, ans, tok), true);
    assert.strictEqual(check(ans, wrongFirst, tok), false);
    assert.deepStrictEqual(lineDiff(ans, wrongFirst, tok), [0]);
    const lastLine = ans.lastIndexOf('\n', ans.length - 2) + 1;
    const wrongLast = ans.slice(0, lastLine) + '-1\n';
    assert.strictEqual(check(ans, wrongLast, tok), false, 'a difference at the very end is still a wrong answer');
    assert.deepStrictEqual(lineDiff(ans, wrongLast, tok), [], 'outside the shown part, nothing is marked');
    assert.deepStrictEqual(lineDiff('1\n2\n3\n', '1\n', tok), [1, 2], 'missing lines');
    assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  });
  await test('big tests are stored in files of their own, rewritten only when they change', () => {
    const src = write('bigstore.cpp', '');
    const big = 'x'.repeat(400 * 1024) + '\n';
    const data = { version: 1, name: 'B', tests: [{ id: 'b1', input: big, output: big + 'y', sample: true }, { id: 's1', input: '1\n', output: '2\n' }] };
    storage.save(src, data);
    const dir = storage.bigDataDir(src);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['b1.ans', 'b1.in']);
    assert.ok(fs.statSync(storage.dataFile(src)).size < 2000, 'the JSON stays small');
    const before = fs.statSync(path.join(dir, 'b1.in')).mtimeMs;
    data.tests[1].output = '3\n';
    storage.save(src, data);
    assert.strictEqual(fs.statSync(path.join(dir, 'b1.in')).mtimeMs, before, 'unchanged big test not rewritten');
    const back = storage.load(src);
    assert.strictEqual(back.tests[0].input, big);
    assert.strictEqual(back.tests[0].output, big + 'y');
    assert.strictEqual(back.tests[1].output, '3\n');
    data.tests.shift();
    storage.save(src, data);
    assert.ok(!fs.existsSync(dir), 'files of deleted big tests removed');
  });
  await test('C++ compiler choice: GNU g++ from Homebrew when present, settings win', () => {
    const fake = path.join(work, 'fakebin');
    fs.mkdirSync(fake, { recursive: true });
    for (const n of ['g++-13', 'g++-15', 'gcc-15', 'g++']) fs.writeFileSync(path.join(fake, n), '');
    assert.strictEqual(findGnuCpp([fake]), path.join(fake, 'g++-15'));
    assert.strictEqual(findGnuCpp([path.join(work, 'nothing-here')]), undefined);
    const langs = DEFAULT_LANGUAGES;
    assert.strictEqual(chooseCppCompiler(langs, '/opt/x/g++-14', false).find((l) => l.id === 'cpp').compile[0], '/opt/x/g++-14');
    assert.strictEqual(chooseCppCompiler(langs, 'default', false).find((l) => l.id === 'cpp').compile[0], 'g++');
    assert.strictEqual(chooseCppCompiler(langs, '/opt/x/g++-14', true).find((l) => l.id === 'cpp').compile[0], 'g++', 'cpforge.languages wins');
    assert.strictEqual(compilerLabel('/opt/homebrew/bin/g++-16'), 'GCC 16');
  });
  const gnu = findGnuCpp();
  await test(`GNU g++ builds what judges accept (pb_ds, fast cin)${gnu ? '' : ' [skipped: no Homebrew GCC]'}`, async () => {
    if (!gnu) return;
    const gcpp = { ...cpp, compile: [gnu, ...cpp.compile.slice(1)] };
    const f = write('pbds.cpp', '#include <bits/stdc++.h>\n#include <ext/pb_ds/assoc_container.hpp>\nusing namespace __gnu_pbds;\nusing namespace std;\ntemplate<class T> using ordered_set = tree<T, null_type, less<T>, rb_tree_tag, tree_order_statistics_node_update>;\nint main(){ios::sync_with_stdio(false);cin.tie(nullptr);int n;cin>>n;ordered_set<long long> s;long long x;for(int i=0;i<n;i++){cin>>x;s.insert(x);}cout<<s.order_of_key(500000)<<"\\n";}\n');
    const cr = await compile(f, gcpp, { storageDir, sanitize: false, shimIncludeDir, fastCompile: true });
    assert.ok(cr.ok, cr.output);
    await warmUp(cr);
    const n = 300000;
    const input = `${n}\n` + Array.from({ length: n }, (_, i) => String((i * 7919) % 1000003)).join(' ') + '\n';
    const r = await runProcess(cr.prepared.runCmd, { input, timeoutMs: 10000 });
    const expect = new Set(Array.from({ length: n }, (_, i) => (i * 7919) % 1000003));
    assert.strictEqual(r.stdout.trim(), String([...expect].filter((v) => v < 500000).length));
    console.log(`      ${path.basename(gnu)}: ${n} numbers into an ordered_set in ${Math.round(r.timeMs)} ms`);
  });

  console.log('\ncustom checker');
  const cc = require(path.join(out, 'customchecker'));
  await test('checker exit codes become verdicts (testlib convention)', () => {
    const r = (code, stderr = '', o = {}) => cc.checkerVerdict({ code, signal: null, timedOut: false, stdout: '', stderr, ...o });
    assert.deepStrictEqual(r(0, 'ok 3 numbers'), { verdict: 'AC', message: 'Checker: ok 3 numbers' });
    assert.deepStrictEqual(r(1, 'wrong answer expected 3, found 4'), { verdict: 'WA', message: 'Checker: wrong answer expected 3, found 4' });
    assert.strictEqual(r(2).verdict, 'WA');
    assert.strictEqual(r(3, 'FAIL bad test').verdict, 'RE');
    assert.strictEqual(r(null, '', { timedOut: true }).verdict, 'RE');
  });
  await test('the template checker compares tokens; an "any order" checker accepts other answers', async () => {
    const tpl = await build('chk_tpl.cpp', cc.checkerTemplate('A. Test'));
    const dir = path.join(work, 'chk');
    let v = await cc.runChecker(tpl.prepared.runCmd, { input: '2\n', output: '1 2\n', answer: '1   2\n' }, dir, 't1');
    assert.strictEqual(v.verdict, 'AC', v.message);
    v = await cc.runChecker(tpl.prepared.runCmd, { input: '2\n', output: '2 1\n', answer: '1 2\n' }, dir, 't2');
    assert.strictEqual(v.verdict, 'WA');
    assert.match(v.message, /token 1: expected 1, got 2/);
    // A checker for "print the numbers in any order".
    const any = await build(
      'chk_any.cpp',
      '#include <bits/stdc++.h>\nusing namespace std;\nint main(int c,char**v){ifstream o(v[2]),a(v[3]);multiset<long long>x,y;long long t;while(o>>t)x.insert(t);while(a>>t)y.insert(t);if(x==y){cerr<<"ok";return 0;}cerr<<"different numbers";return 1;}\n',
    );
    v = await cc.runChecker(any.prepared.runCmd, { input: '', output: '3 1 2\n', answer: '1 2 3\n' }, dir, 't3');
    assert.strictEqual(v.verdict, 'AC');
    v = await cc.runChecker(any.prepared.runCmd, { input: '', output: '3 1 1\n', answer: '1 2 3\n' }, dir, 't4');
    assert.deepStrictEqual(v, { verdict: 'WA', message: 'Checker: different numbers' });
    assert.deepStrictEqual(fs.readdirSync(dir), [], 'temporary files removed');
  });

  console.log('\nfast compile');
  await test('a precompiled <bits/stdc++.h> is built once and makes compiling faster', async () => {
    const pchStorage = path.join(work, 'pch-storage');
    const src = (k) => `#include <bits/stdc++.h>\nusing namespace std;\nint main(){vector<int>v{${k},2,3};sort(v.begin(),v.end());cout<<v[0]<<"\\n";}\n`;
    const f = write('fast.cpp', src(9));
    const opts = { storageDir: pchStorage, sanitize: false, shimIncludeDir, fastCompile: true };
    const plainF = write('plain.cpp', src(8));
    const plain = await compile(plainF, cpp, { ...opts, fastCompile: false });
    assert.ok(plain.ok, plain.output);
    const first = await compile(f, cpp, opts); // does not wait: the precompiled header is built alongside
    assert.ok(first.ok, first.output);
    const pchFiles = () => fs.readdirSync(path.join(pchStorage, 'pch')).flatMap((d) => fs.readdirSync(path.join(pchStorage, 'pch', d)));
    for (const t0 = Date.now(); !pchFiles().some((n) => /\.(pch|gch)$/.test(n)); ) {
      assert.ok(Date.now() - t0 < 120000, `precompiled header made: ${pchFiles()}`);
      await new Promise((r) => setTimeout(r, 100));
    }
    fs.writeFileSync(f, src(7));
    const second = await compile(f, cpp, opts);
    assert.ok(second.ok, second.output);
    const r = await runProcess(second.prepared.runCmd, { input: '', timeoutMs: 5000 });
    assert.strictEqual(r.stdout.replace(/\r\n/g, '\n'), '2\n');
    console.log(`      plain ${Math.round(plain.timeMs)} ms, with the precompiled header ${Math.round(second.timeMs)} ms`);
    if (process.platform === 'darwin') assert.ok(second.timeMs < plain.timeMs, 'faster than a plain compile');
    // A damaged precompiled header: compiling still works (plainly) and it is rebuilt later.
    const pchDir = fs.readdirSync(path.join(pchStorage, 'pch')).map((d) => path.join(pchStorage, 'pch', d))[0];
    const pchFile = fs.readdirSync(pchDir).find((n) => /\.(pch|gch)$/.test(n));
    fs.writeFileSync(path.join(pchDir, pchFile), 'garbage');
    fs.writeFileSync(f, src(6));
    const third = await compile(f, cpp, opts);
    assert.ok(third.ok, third.output);
    assert.strictEqual((await runProcess(third.prepared.runCmd, { input: '', timeoutMs: 5000 })).stdout.replace(/\r\n/g, '\n'), '2\n');
  });

  await test('building ahead of a Run: shared with the Run, stopped by a newer source, warmed up once', async () => {
    const { warmUp } = require(path.join(out, 'compiler'));
    const store = path.join(work, 'ahead-storage');
    const src = (k) => `#include <cstdio>\nint main(){printf("%d\\n", ${k});}\n`;
    const f = write('ahead.cpp', src(1));
    const opts = { storageDir: store, sanitize: false, shimIncludeDir, fastCompile: false };
    // Saved, then Run at once: one build, the Run waits for it.
    const ahead = compile(f, cpp, { ...opts, background: true });
    const run = await compile(f, cpp, opts);
    assert.strictEqual(run, await ahead, 'the Run got the same build');
    assert.ok(run.ok && run.fresh, run.output);
    // Run again: nothing to compile.
    assert.ok((await compile(f, cpp, opts)).skipped);
    // Saved twice quickly: the older build stops, the newer one is the binary.
    fs.writeFileSync(f, src(2));
    const old = compile(f, cpp, { ...opts, background: true });
    await new Promise((r) => setTimeout(r, 20));
    fs.writeFileSync(f, src(3));
    const newer = await compile(f, cpp, { ...opts, background: true });
    const was = await old;
    assert.ok(newer.ok && (was.aborted || was.ok), `${was.output} / ${newer.output}`);
    assert.strictEqual((await runProcess(newer.prepared.runCmd, { input: '', timeoutMs: 5000 })).stdout.trim(), '3');
    // A Run's own build is not stopped by a build ahead of a newer source: that one waits.
    fs.writeFileSync(f, src(4));
    const own = compile(f, cpp, opts);
    await new Promise((r) => setTimeout(r, 20));
    fs.writeFileSync(f, src(5));
    const later = compile(f, cpp, { ...opts, background: true });
    assert.ok((await own).ok && !(await own).aborted, 'the Run finished its build');
    assert.ok((await later).ok);
    assert.strictEqual((await runProcess((await later).prepared.runCmd, { input: '', timeoutMs: 5000 })).stdout.trim(), '5');
    // Stop while waiting for a shared build: the Run stops, the build goes on.
    fs.writeFileSync(f, src(6));
    const shared = compile(f, cpp, { ...opts, background: true });
    const stop = new AbortController();
    const waiting = compile(f, cpp, { ...opts, signal: stop.signal });
    stop.abort();
    assert.ok((await waiting).aborted);
    assert.ok((await shared).ok);
    // The system's first-run check is done once per binary.
    const fake = { ...(await shared), fresh: true, prepared: { ...(await shared).prepared, runCmd: [process.execPath, '-e', `require('fs').appendFileSync(${JSON.stringify(path.join(work, 'warm.log'))}, 'x')`] } };
    fake.prepared.native = true;
    fs.rmSync(path.join(work, 'warm.log'), { force: true });
    await warmUp(fake);
    await warmUp(fake);
    await warmUp({ ...fake, fresh: false });
    const n = fs.existsSync(path.join(work, 'warm.log')) ? fs.readFileSync(path.join(work, 'warm.log'), 'utf8').length : 0;
    assert.strictEqual(n, process.platform === 'darwin' || process.platform === 'win32' ? 1 : 0);
  });

  console.log('\nLeetCode');
  const lc = require(path.join(out, 'leetcode'));
  const question = (o) => ({ questionFrontendId: '1', title: 'Two Sum', titleSlug: 'two-sum', difficulty: 'Easy', isPaidOnly: false, codeSnippets: [], ...o });
  await test('a LeetCode question becomes examples with LeetCode-style answers', () => {
    const p = sites.parseLeetQuestion(
      question({
        content: '<p><strong class="example">Example 1:</strong></p><pre><strong>Input:</strong> nums = [2,7,11,15], target = 9\n<strong>Output:</strong> [0, 1]\n<strong>Explanation:</strong> x</pre><div class="example-block"><p><strong>Input:</strong> <span class="example-io">nums = [3,3], target = 6</span></p><p><strong>Output:</strong> <span class="example-io">[0,1]</span></p></div>',
        exampleTestcases: '[2,7,11,15]\n9\n[3,3]\n6',
        metaData: JSON.stringify({ name: 'twoSum', params: [{ name: 'nums', type: 'integer[]' }, { name: 'target', type: 'integer' }], return: { type: 'integer[]' } }),
        codeSnippets: [{ langSlug: 'cpp', code: 'class Solution {};' }],
      }),
    );
    assert.strictEqual(p.name, '1. Two Sum');
    assert.strictEqual(p.group, 'LeetCode · Easy');
    assert.deepStrictEqual(p.tests, [{ input: '[2,7,11,15]\n9\n', output: '[0,1]\n' }, { input: '[3,3]\n6\n', output: '[0,1]\n' }]);
    assert.strictEqual(p.leetcode.meta.name, 'twoSum');
    assert.throws(() => sites.parseLeetQuestion(question({ content: null, isPaidOnly: true })), /Premium/);
  });

  /** Writes the LeetCode file with `solution` in place of the template, compiles it, runs every example. */
  const runLeet = async (lang, meta, solution, examples) => {
    const info = { slug: 'x', meta, snippets: { cpp: solution, python3: solution } };
    const made = lc.leetcodeSource(lang, info, { name: 'Test', url: 'https://leetcode.com/problems/x/' });
    assert.ok(made.runnable, 'runner made');
    const f = write(`lc_${Math.random().toString(36).slice(2)}.${lang === 'cpp' ? 'cpp' : 'py'}`, made.source);
    const cr = await compile(f, findLanguage(f, DEFAULT_LANGUAGES), { storageDir, sanitize: false, shimIncludeDir });
    assert.ok(cr.ok, 'compile failed:\n' + cr.output);
    await warmUp(cr);
    for (const [input, expected] of examples) {
      const r = await runProcess(cr.prepared.runCmd, { input, timeoutMs: 10000 });
      assert.strictEqual(r.stdout.trim(), expected, `${lang}: ${JSON.stringify(input)} → ${r.stdout}${r.stderr}`);
    }
    assert.ok(!/cpf/.test(lc.stripLocalRunner(made.source)), 'Submit copies the code without the runner');
  };
  const twoSum = { name: 'twoSum', params: [{ name: 'nums', type: 'integer[]' }, { name: 'target', type: 'integer' }], return: { type: 'integer[]' } };
  const depth = { name: 'maxDepth', params: [{ name: 'root', type: 'TreeNode' }], return: { type: 'integer' } };
  const reverse = { name: 'reverseString', params: [{ name: 's', type: 'character[]' }], return: { type: 'void' }, output: { paramindex: 0 } };
  const counter = { classname: 'Counter', ctor: { params: [{ name: 'start', type: 'integer' }] }, methods: [{ name: 'add', params: [{ name: 'x', type: 'integer' }], return: { type: 'void' } }, { name: 'get', params: [], return: { type: 'integer' } }] };
  await test('LeetCode runner in C++: arrays, trees, in-place answers, design classes', async () => {
    await runLeet('cpp', twoSum, 'class Solution {\npublic:\n    vector<int> twoSum(vector<int>& a, int t) { for (int i = 0; i < (int)a.size(); i++) for (int j = i + 1; j < (int)a.size(); j++) if (a[i] + a[j] == t) return {i, j}; return {}; }\n};', [['[2,7,11,15]\n9\n', '[0,1]'], ['[3,2,4]\n6\n', '[1,2]']]);
    await runLeet('cpp', depth, 'class Solution {\npublic:\n    int maxDepth(TreeNode* r) { return r ? 1 + max(maxDepth(r->left), maxDepth(r->right)) : 0; }\n};', [['[3,9,20,null,null,15,7]\n', '3'], ['[]\n', '0']]);
    await runLeet('cpp', reverse, 'class Solution {\npublic:\n    void reverseString(vector<char>& s) { reverse(s.begin(), s.end()); }\n};', [['["h","e","l","l","o"]\n', '["o","l","l","e","h"]']]);
    await runLeet('cpp', counter, 'class Counter {\n    int v;\npublic:\n    Counter(int start) : v(start) {}\n    void add(int x) { v += x; }\n    int get() { return v; }\n};', [['["Counter","add","get","add","get"]\n[[5],[2],[],[-10],[]]\n', '[null,null,7,null,-3]']]);
  });
  await test('LeetCode runner in Python: same problems, runs only under CP Forge', async () => {
    await runLeet('python', twoSum, 'class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        seen = {}\n        for i, x in enumerate(nums):\n            if target - x in seen:\n                return [seen[target - x], i]\n            seen[x] = i', [['[2,7,11,15]\n9\n', '[0,1]'], ['[3,2,4]\n6\n', '[1,2]']]);
    await runLeet('python', depth, 'class Solution:\n    def maxDepth(self, root: Optional[TreeNode]) -> int:\n        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right)) if root else 0', [['[3,9,20,null,null,15,7]\n', '3'], ['[]\n', '0']]);
    await runLeet('python', reverse, 'class Solution:\n    def reverseString(self, s: List[str]) -> None:\n        s.reverse()', [['["h","e","l","l","o"]\n', '["o","l","l","e","h"]']]);
    await runLeet('python', counter, 'class Counter:\n    def __init__(self, start: int):\n        self.v = start\n\n    def add(self, x: int) -> None:\n        self.v += x\n\n    def get(self) -> int:\n        return self.v', [['["Counter","add","get","add","get"]\n[[5],[2],[],[-10],[]]\n', '[null,null,7,null,-3]']]);
    // Outside CP Forge (as on LeetCode) the runner stays quiet.
    const made = lc.leetcodeSource('python', { slug: 'x', meta: twoSum, snippets: { python3: 'class Solution:\n    def twoSum(self, nums, target):\n        return [0, 1]' } }, { name: 'T' });
    const f = write('lc_quiet.py', made.source);
    const r = await runProcess([py.run[0], f], { input: '[2,7]\n9\n', timeoutMs: 10000 });
    assert.strictEqual(r.stdout.trim(), '[0,1]', 'runs under CP Forge');
    const quiet = require('child_process').spawnSync(py.run[0], [f], { input: '[2,7]\n9\n', env: { ...process.env, CPFORGE_LOCAL: '' } });
    assert.strictEqual(String(quiet.stdout).trim(), '', 'silent elsewhere');
  });
  await test('LeetCode problem numbers and Baekjoon pages', async () => {
    const calls = [];
    const get = async (url, init) => {
      calls.push(JSON.parse(init.body).variables);
      if (calls.length === 1) return { status: 200, headers: {}, body: JSON.stringify({ data: { list: { data: [{ questionFrontendId: '14', titleSlug: 'longest-common-prefix' }, { questionFrontendId: '146', titleSlug: 'lru-cache' }] } } }) };
      return { status: 200, headers: {}, body: JSON.stringify({ data: { question: question({ questionFrontendId: '146', title: 'LRU Cache', titleSlug: 'lru-cache', content: '<p>x</p>', exampleTestcases: '["LRUCache"]\n[[2]]', metaData: JSON.stringify({ classname: 'LRUCache', constructor: { params: [{ name: 'c', type: 'integer' }] }, methods: [] }) }) } }) };
    };
    const p = await sites.importProblem('leetcode', '146', get);
    assert.strictEqual(p.url, 'https://leetcode.com/problems/lru-cache/');
    assert.deepStrictEqual(calls[1], { s: 'lru-cache' });
    assert.strictEqual(p.leetcode.meta.classname, 'LRUCache');
    assert.deepStrictEqual(p.leetcode.meta.ctor, { params: [{ name: 'c', type: 'integer' }] });
    const b = sites.parsers.baekjoon(
      '<span id="problem_title">A+B</span><table class="table" id="problem-info"><thead><tr><th>시간 제한</th><th>메모리 제한</th></tr></thead><tbody><tr><td>2 초 </td><td>128 MB</td></tr></tbody></table><pre class="sampledata" id="sample-input-1">1 2\n</pre><pre class="sampledata" id="sample-output-1">3\n</pre>',
      '1000',
    );
    assert.deepStrictEqual([b.name, b.timeLimit, b.memoryLimit, b.tests], ['1000. A+B', 2000, 128, [{ input: '1 2\n', output: '3\n' }]]);
  });

  console.log('\nsubmit');
  await test('submit pages for each site', () => {
    const t = (u) => sites.submitTarget(u);
    assert.deepStrictEqual(t('https://codeforces.com/problemset/problem/71/A'), {
      auto: 'codeforces',
      siteName: 'Codeforces',
      submitUrl: 'https://codeforces.com/contest/71/submit',
      problem: { contest: '71', index: 'A' },
    });
    assert.strictEqual(t('https://codeforces.com/gym/104114/problem/b').submitUrl, 'https://codeforces.com/gym/104114/submit');
    assert.strictEqual(t('https://mirror.codeforces.com/contest/4/problem/A').submitUrl, 'https://codeforces.com/contest/4/submit');
    assert.deepStrictEqual(t('https://atcoder.jp/contests/abc300/tasks/abc300_a').problem, { contest: 'abc300', task: 'abc300_a' });
    assert.strictEqual(t('https://atcoder.jp/contests/abc300/tasks/abc300_a').submitUrl, 'https://atcoder.jp/contests/abc300/submit?taskScreenName=abc300_a');
    assert.strictEqual(t('https://cses.fi/problemset/task/1068').submitUrl, 'https://cses.fi/problemset/submit/1068/');
    assert.strictEqual(t('https://cses.fi/problemset/task/1068').auto, 'cses');
    assert.strictEqual(t('https://www.codechef.com/problems/FLOW001').auto, undefined);
    assert.strictEqual(t('https://www.codechef.com/problems/FLOW001').submitUrl, 'https://www.codechef.com/submit/FLOW001');
    assert.strictEqual(t('https://acm.timus.ru/problem.aspx?space=1&num=1000').submitUrl, 'https://acm.timus.ru/submit.aspx?space=1&num=1000');
    assert.strictEqual(t('https://example.com/p/1').submitUrl, 'https://example.com/p/1');
    for (const [text, code] of [['Accepted', 'AC'], ['AC', 'AC'], ['ACCEPTED', 'AC'], ['Pretests passed', 'AC'], ['Wrong answer on test 3', 'WA'], ['Time limit exceeded on test 12', 'TLE'],
      ['Memory limit exceeded on test 1', 'MLE'], ['Runtime error on test 2', 'RE'], ['Compilation error', 'CE'], ['RE', 'RE'], ['Hacked', undefined]]) {
      assert.strictEqual(sites.verdictCode(text), code, text);
    }
  });

  await test('the local server lets the browser extension in, not web pages', async () => {
    const calls = [];
    const srv = new CompanionServer(
      () => calls.push('problem'),
      () => {},
      (method, p, body) => (calls.push([method, p, body]), p === '/cpforge/submission/x' ? { status: 200, body: { code: 'int main(){}' } } : { status: 404 }),
    );
    await new Promise((resolve, reject) => {
      const s2 = srv;
      const orig = s2.start.bind(s2);
      orig(27197);
      const wait = () => (s2.listening ? resolve() : s2.error ? reject(new Error(s2.error)) : setTimeout(wait, 20));
      wait();
    });
    const req = (method, p, headers = {}, body) =>
      new Promise((resolve, reject) => {
        const r = http.request({ host: '127.0.0.1', port: 27197, method, path: p, headers }, (res) => {
          let d = '';
          res.on('data', (c) => (d += c));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
        });
        r.on('error', reject);
        r.end(body);
      });
    try {
      assert.strictEqual((await req('GET', '/cpforge/submission/x', { Origin: 'https://evil.example' })).status, 403);
      const ok = await req('GET', '/cpforge/submission/x', { Origin: 'chrome-extension://abcdefgh' });
      assert.strictEqual(ok.status, 200);
      assert.strictEqual(ok.headers['access-control-allow-origin'], 'chrome-extension://abcdefgh');
      assert.deepStrictEqual(JSON.parse(ok.body), { code: 'int main(){}' });
      assert.strictEqual((await req('POST', '/cpforge/report', { 'Content-Type': 'application/json' }, JSON.stringify({ token: 't', status: 'final' }))).status, 404);
      assert.deepStrictEqual(calls.at(-1), ['POST', '/cpforge/report', { token: 't', status: 'final' }]);
      await req('POST', '/', { 'Content-Type': 'application/json' }, JSON.stringify({ name: 'A', tests: [] }));
      assert.ok(calls.includes('problem'), 'Competitive Companion still works');
    } finally {
      srv.stop();
    }
  });

  const content = require(path.join(__dirname, '..', 'browser', 'content.js'));
  await test('browser extension: token marker and language choice', () => {
    assert.deepStrictEqual(content.parseMarker('https://cses.fi/problemset/submit/1068/#cpforge=0123456789abcdef0123456789abcdef:27121'), { token: '0123456789abcdef0123456789abcdef', port: 27121 });
    assert.strictEqual(content.parseMarker('https://codeforces.com/contest/71/submit#cpforge=0123456789abcdef0123456789abcdef%3A28000').port, 28000);
    assert.strictEqual(content.parseMarker('https://codeforces.com/contest/71/submit'), null);
    assert.deepStrictEqual(content.parseImportMarker(`https://codeforces.com/contest/4/problem/A?locale=en#cpforge-import=0123456789abcdef0123456789abcdef:27121`), { token: '0123456789abcdef0123456789abcdef', port: 27121 });
    assert.strictEqual(content.parseImportMarker('https://codeforces.com/contest/71/submit#cpforge=0123456789abcdef0123456789abcdef:27121'), null);
    const opts = (names) => names.map((text, i) => ({ text, value: String(i + 1) }));
    const cf = opts(['GNU GCC C11 5.1.0', 'GNU G++17 7.3.0', 'GNU G++20 13.2 (64 bit, winlibs)', 'GNU G++23 14.2 (64 bit, msys2)', 'Python 3.8.10', 'PyPy 3.10 (7.3.15, 64bit)', 'Java 21 64bit', 'JavaScript V8 4.8.0']);
    assert.strictEqual(content.pickOption(cf, content.LANGS.codeforces.cpp).text, 'GNU G++23 14.2 (64 bit, msys2)');
    assert.strictEqual(content.pickOption(cf, content.LANGS.codeforces.java).text, 'Java 21 64bit');
    assert.strictEqual(content.pickOption(cf, content.LANGS.codeforces.python, 'PyPy').text, 'PyPy 3.10 (7.3.15, 64bit)');
    assert.strictEqual(content.pickOption(cf, content.LANGS.codeforces.cpp, 'G\\+\\+ ?20').text, 'GNU G++20 13.2 (64 bit, winlibs)');
    const cses = opts(['Assembly', 'C', 'C++', 'Java', 'Node.js', 'Python2', 'Python3', 'Rust']);
    assert.strictEqual(content.pickOption(cses, content.LANGS.cses.cpp).text, 'C++');
    assert.strictEqual(content.pickOption(cses, content.LANGS.cses.python).text, 'Python3');
    assert.strictEqual(content.pickOption(opts(['C++11', 'C++17', 'C++20']), content.CSES_OPTIONS.cpp).text, 'C++20');
    assert.strictEqual(content.pickOption(opts(['Brainfuck']), content.LANGS.codeforces.cpp), null);
    // Which pages offer "Send to VS Code", and where their contest's problems are listed.
    const k = (u) => content.pageKind(u);
    assert.deepStrictEqual(k('https://codeforces.com/gym/422752/problem/A?locale=en'), { site: 'codeforces', kind: 'problem', contest: 'https://codeforces.com/gym/422752' });
    assert.deepStrictEqual(k('https://codeforces.com/problemset/problem/4/A'), { site: 'codeforces', kind: 'problem', contest: 'https://codeforces.com/contest/4' });
    assert.deepStrictEqual(k('https://codeforces.com/group/abcDEF/contest/12345/'), { site: 'codeforces', kind: 'contest', contest: 'https://codeforces.com/group/abcDEF/contest/12345' });
    assert.deepStrictEqual(k('https://atcoder.jp/contests/abc300/tasks/abc300_a'), { site: 'atcoder', kind: 'problem', contest: 'https://atcoder.jp/contests/abc300/tasks' });
    assert.deepStrictEqual(k('https://cses.fi/problemset/task/1068'), { site: 'cses', kind: 'problem', contest: null });
    for (const u of ['https://codeforces.com/contest/1900/submit', 'https://codeforces.com/', 'https://atcoder.jp/contests/abc300', 'https://cses.fi/problemset/', 'nonsense']) assert.strictEqual(k(u), null, u);
    assert.deepStrictEqual(
      content.problemLinks('https://codeforces.com/gym/422752', ['/gym/422752/problem/A', '/gym/422752/problem/A', '/gym/422752/problem/B?locale=ru', '/gym/422753/problem/C', '/gym/422752/submit', 'https://codeforces.com/gym/422752/problem/C', 'javascript:alert(1)']),
      ['https://codeforces.com/gym/422752/problem/A', 'https://codeforces.com/gym/422752/problem/B', 'https://codeforces.com/gym/422752/problem/C'],
    );
  });

  /**
   * Runs content.js in a fake page. The markup imitates the real sites (as far as is known without
   * logging in); this checks the extension's logic, not the sites' current markup.
   */
  const { JSDOM } = require('jsdom');
  const contentSrc = fs.readFileSync(path.join(__dirname, '..', 'browser', 'content.js'), 'utf8');
  const fakePage = (url, html, answers, fetchPage) => {
    const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { url, runScripts: 'outside-only', pretendToBeVisual: true });
    const sent = [];
    const listeners = [];
    dom.window.chrome = {
      runtime: {
        sendMessage: async (m) => {
          sent.push(m);
          return answers[m.type] ? answers[m.type](m) : { ok: true };
        },
        onMessage: { addListener: (f) => listeners.push(f) },
      },
    };
    if (fetchPage) dom.window.fetch = fetchPage;
    dom.window.eval(contentSrc);
    const ask = (msg) => new Promise((resolve) => listeners.forEach((f) => f(msg, {}, resolve)));
    return { dom, sent, doc: dom.window.document, ask };
  };
  const until = async (fn, what, ms = 8000) => {
    const t0 = Date.now();
    while (!fn()) {
      if (Date.now() - t0 > ms) throw new Error('timed out: ' + what);
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const TOKEN = '0123456789abcdef0123456789abcdef';
  const sub = { site: 'codeforces', problem: { contest: '71', index: 'A' }, code: 'int main(){return 0;}\n', language: 'cpp', fileName: 'A.cpp' };
  await test('panel: an imported problem fills the form, Create problem makes it', async () => {
    const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://panel.test/', runScripts: 'outside-only', pretendToBeVisual: true });
    const posted = [];
    dom.window.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} });
    dom.window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'panel.js'), 'utf8'));
    const meta = { sites: [{ id: 'codeforces', name: 'Codeforces', mode: 'import' }], languages: [{ id: 'cpp', name: 'C++', ext: '.cpp' }], defaultLanguage: 'cpp', folder: '/w', timeLimit: 2000, checker: 'token' };
    const msg = (data) => dom.window.dispatchEvent(new dom.window.MessageEvent('message', { data }));
    msg({ type: 'state', state: { file: null, server: { port: 27121, listening: true }, meta, formRequest: { mode: 'create', nonce: 1 } } });
    const patch = { name: 'A. Short Sort', group: 'Codeforces Round 898 (Div. 4)', url: 'https://codeforces.com/contest/1873/problem/A', timeLimit: 1000, memoryLimit: 256, tests: [{ input: '1\nabc\n', output: 'YES\n' }] };
    msg({ type: 'importResult', ok: true, site: 'codeforces', message: 'Imported from Codeforces: 1 sample. Check it, then click Create problem.', patch });
    const field = (k) => dom.window.document.querySelector(`[data-form="${k}"]`);
    assert.deepStrictEqual([field('name').value, field('group').value, field('url').value], [patch.name, patch.group, patch.url]);
    assert.strictEqual(posted.filter((m) => m.type === 'createProblem').length, 0, 'nothing created before Create problem');
    dom.window.document.querySelector('[data-act="formSubmit"]').click();
    const created = posted.filter((m) => m.type === 'createProblem');
    assert.strictEqual(created.length, 1, 'createProblem sent once');
    assert.strictEqual(created[0].form.name, 'A. Short Sort');
    assert.strictEqual(created[0].form.language, 'cpp');
    assert.deepStrictEqual(created[0].form.tests, patch.tests);
    // A failed import creates nothing.
    msg({ type: 'formResult', ok: true });
    msg({ type: 'state', state: { file: null, server: { port: 27121, listening: true }, meta, formRequest: { mode: 'create', nonce: 2 } } });
    msg({ type: 'importResult', ok: false, message: 'Codeforces shows no problem at this link.' });
    assert.strictEqual(posted.filter((m) => m.type === 'createProblem').length, 1);
    // Without CP Forge Submit: the link is filled in, and the note says how to set it up.
    const doc = dom.window.document;
    assert.ok(doc.querySelector('.footer [data-act="browserHelp"] .led.idle'), 'footer: browser not connected');
    msg({ type: 'importResult', ok: false, opened: true, site: 'codeforces', action: 'browserHelp', patch: { url: 'https://codeforces.com/gym/422752/problem/A' }, message: 'CP Forge Submit is not connected to VS Code.' });
    assert.strictEqual(doc.querySelector('[data-form="url"]').value, 'https://codeforces.com/gym/422752/problem/A');
    assert.ok(doc.querySelector('.note > span > [data-act="browserHelp"]'), 'set-up link inside the text, not a column of its own');
    assert.strictEqual(posted.filter((m) => m.type === 'createProblem').length, 1);
    msg({ type: 'state', state: { file: null, server: { port: 27121, listening: true, browsers: 1 }, meta, formRequest: { mode: 'create', nonce: 2 } } });
    assert.ok(doc.querySelector('.footer [data-act="browserHelp"] .led.on'), 'footer: browser connected');
    // While the browser fetches it, Import keeps spinning; then the form is filled.
    msg({ type: 'importResult', ok: false, pending: true, site: 'codeforces', message: 'Codeforces asked for a browser check: getting the problem through your browser…' });
    const button = () => dom.window.document.querySelector('[data-act="formImport"]');
    assert.ok(button().disabled && button().querySelector('.spinner'), 'spinner while the browser fetches');
    const createBtn = () => dom.window.document.querySelector('[data-act="formSubmit"]');
    assert.ok(createBtn().disabled, 'no half-filled problem while the import is under way');
    assert.strictEqual(posted.filter((m) => m.type === 'createProblem').length, 1);
    msg({ type: 'importResult', ok: true, open: true, site: 'codeforces', message: 'Imported from Codeforces through your browser: 1 sample.', patch: { ...patch, name: 'A. Binur' } });
    assert.ok(!button().disabled, 'Import works again');
    assert.strictEqual(field('name').value, 'A. Binur');
    assert.strictEqual(posted.filter((m) => m.type === 'createProblem').length, 1, 'still waits for Create problem');
    createBtn().click();
    const made = posted.filter((m) => m.type === 'createProblem');
    assert.deepStrictEqual([made.length, made[1].form.name], [2, 'A. Binur']);
    dom.window.close();
  });
  await test('browser extension: a problem Import opened is sent back to VS Code', async () => {
    const statement = '<div class="problem-statement"><div class="title">A. Watermelon</div><div class="input"><pre>8</pre></div></div>';
    const page = fakePage(`https://codeforces.com/contest/4/problem/A?locale=en#cpforge-import=${TOKEN}:27121`, statement, { import: () => ({ ok: true, name: 'A. Watermelon' }) });
    await until(() => page.sent.some((m) => m.type === 'import'), 'import sent');
    const m = page.sent.find((x) => x.type === 'import');
    assert.strictEqual(m.token, TOKEN);
    assert.strictEqual(m.port, 27121);
    assert.ok(m.html.includes('problem-statement') && m.html.includes('A. Watermelon'));
    assert.ok(!page.dom.window.location.href.includes('cpforge-import'), 'token removed from the address bar');
    await until(() => /is in VS Code now/.test(page.doc.getElementById('cpforge-banner')?.textContent || ''), 'banner');
    await until(() => page.sent.some((x) => x.type === 'closeTab'), 'tab closed once VS Code has it', 4000);
    page.dom.window.close();

    // When VS Code could not read it, the tab stays open with the reason.
    const refused = fakePage(`https://codeforces.com/contest/4/problem/D?locale=en#cpforge-import=${TOKEN}:27121`, statement, { import: () => ({ ok: false, error: 'This import has expired.' }) });
    await until(() => /expired/.test(refused.doc.getElementById('cpforge-banner')?.textContent || ''), 'error banner');
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(!refused.sent.some((x) => x.type === 'closeTab'));
    refused.dom.window.close();

    // Behind a browser check the statement appears later: it is sent once it is there.
    const late = fakePage(`https://codeforces.com/contest/4/problem/B?locale=en#cpforge-import=${TOKEN}:27121`, '<p>Checking your browser…</p>', { import: () => ({ ok: true, name: 'B. Late' }) });
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(!late.sent.some((x) => x.type === 'import'), 'not sent before the statement is there');
    late.doc.body.insertAdjacentHTML('beforeend', '<div class="problem-statement"><div class="title">B. Late</div></div>');
    await until(() => late.sent.some((x) => x.type === 'import'), 'sent after the check');
    late.dom.window.close();

    // A page without the token is left alone.
    const plain = fakePage('https://codeforces.com/contest/4/problem/C', statement, {});
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(!plain.sent.some((x) => x.type === 'import'));
    plain.dom.window.close();
  });
  await test('browser extension: "Send to VS Code" sends this problem from its page', async () => {
    const statement = '<div class="problem-statement"><div class="title">B. Димаш и его работа</div><div class="input"><pre>6</pre></div></div>';
    const page = fakePage('https://codeforces.com/gym/422752/problem/B', statement, { status: () => ({ ok: true, connected: true }), page: () => ({ ok: true, name: 'B. Димаш и его работа' }) });
    await until(() => page.doc.getElementById('cpforge-launcher'), 'button shown while VS Code is open');
    const root = page.doc.getElementById('cpforge-launcher').shadowRoot;
    assert.strictEqual(root.querySelector('.main').textContent.trim(), 'Send to VS Code');
    assert.ok(root.querySelector('.alt'), 'whole contest offered');
    root.querySelector('.main').click();
    await until(() => page.sent.some((m) => m.type === 'page'), 'page sent');
    const m = page.sent.find((x) => x.type === 'page');
    assert.strictEqual(m.url, 'https://codeforces.com/gym/422752/problem/B');
    assert.ok(m.html.includes('problem-statement') && !m.batch);
    await until(() => /is in VS Code now/.test(page.doc.getElementById('cpforge-banner')?.textContent || ''), 'banner');
    // The popup sees the page.
    const info = await page.ask({ type: 'cpforge-info' });
    assert.deepStrictEqual([info.kind, info.contest, info.title], ['problem', 'https://codeforces.com/gym/422752', 'B. Димаш и его работа']);
    page.dom.window.close();
    // No button while VS Code is closed, or when it is turned off; pages VS Code opened have their own job.
    for (const [status, url] of [[{ ok: true, connected: false }, 'https://codeforces.com/contest/4/problem/A'], [{ ok: true, connected: true, hideButton: true }, 'https://codeforces.com/contest/4/problem/A'], [{ ok: true, connected: true }, `https://codeforces.com/contest/4/problem/A#cpforge-import=${TOKEN}:27121`]]) {
      const p = fakePage(url, statement, { status: () => status, import: () => ({ ok: true, name: 'x' }) });
      await new Promise((r) => setTimeout(r, 300));
      assert.ok(!p.doc.getElementById('cpforge-launcher'), JSON.stringify(status) + url);
      p.dom.window.close();
    }
  });
  await test('browser extension: a whole contest goes to VS Code, one problem after another', async () => {
    const links = '<table class="problems"><tr><td><a href="/gym/422752/problem/A">A</a></td><td><a href="/gym/422752/problem/A">Binur</a></td></tr><tr><td><a href="/gym/422752/problem/B">B</a></td></tr><tr><td><a href="/gym/422752/problem/C">C</a></td></tr></table><a href="/gym/422752/submit">Submit</a>';
    const fetched = [];
    const fetchPage = async (url) => {
      fetched.push(url);
      const letter = String(url).split('/').pop();
      return { ok: letter !== 'C', status: letter === 'C' ? 403 : 200, text: async () => (letter === 'C' ? 'Just a moment...' : `<div class="problem-statement"><div class="title">${letter}. Task</div></div>`) };
    };
    const page = fakePage('https://codeforces.com/gym/422752', links, { status: () => ({ ok: true, connected: true }), page: (m) => ({ ok: true, name: m.url.split('/').pop() }) }, fetchPage);
    await until(() => page.doc.getElementById('cpforge-launcher'), 'button on the contest page');
    const root = page.doc.getElementById('cpforge-launcher').shadowRoot;
    assert.strictEqual(root.querySelector('.main').textContent.trim(), 'Send all 3 problems');
    const info = await page.ask({ type: 'cpforge-info' });
    assert.deepStrictEqual([info.kind, info.count], ['contest', 3]);
    root.querySelector('.main').click();
    await until(() => /of 3 problems are in VS Code/.test(page.doc.getElementById('cpforge-banner')?.textContent || ''), 'contest sent', 6000);
    const pages = page.sent.filter((x) => x.type === 'page');
    assert.deepStrictEqual(pages.map((x) => x.url), ['https://codeforces.com/gym/422752/problem/A', 'https://codeforces.com/gym/422752/problem/B']);
    assert.ok(pages.every((x) => x.batch && x.batch.size === 3 && x.batch.id === pages[0].batch.id), 'one batch: the language is asked once');
    assert.deepStrictEqual(fetched, ['https://codeforces.com/gym/422752/problem/A', 'https://codeforces.com/gym/422752/problem/B', 'https://codeforces.com/gym/422752/problem/C']);
    // The one the site held back is named, with the reason.
    assert.match(page.doc.getElementById('cpforge-banner').textContent, /2 of 3 problems.*\n.*C: Codeforces did not show the problem/s);
    page.dom.window.close();
  });
  await test('browser extension on Codeforces: fills in the form, submits, reports the verdict', async () => {
    const page = fakePage(
      `https://codeforces.com/contest/71/submit#cpforge=${TOKEN}:27121`,
      `<form class="submit-form" method="post" action="/contest/71/submit?csrf_token=x">
        <select name="submittedProblemIndex"><option value="">Choose problem</option><option value="A">A - Way Too Long Words</option><option value="B">B - Team</option></select>
        <select name="programTypeId"><option value="43">GNU GCC C11 5.1.0</option><option value="54">GNU G++17 7.3.0</option><option value="91">GNU G++23 14.2 (64 bit, msys2)</option><option value="31">Python 3.8.10</option></select>
        <textarea id="sourceCodeTextarea" name="source"></textarea>
        <input class="submit" id="singlePageSubmitButton" type="submit" value="Submit">
      </form>`,
      { fetch: () => ({ ok: true, sub }) },
    );
    let submitted = null;
    page.doc.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target.elements;
      submitted = { index: f.namedItem('submittedProblemIndex').value, lang: f.namedItem('programTypeId').value, source: f.namedItem('source').value };
    });
    await until(() => submitted, 'form submitted');
    assert.deepStrictEqual(submitted, { index: 'A', lang: '91', source: sub.code });
    assert.ok(!page.dom.window.location.href.includes('cpforge='), 'token removed from the address bar');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(page.sent.find((m) => m.type === 'fetch'))), { type: 'fetch', token: TOKEN, port: 27121 });
    assert.ok(page.sent.some((m) => m.type === 'stage' && m.stage === 'submitted'));
    assert.ok(page.sent.some((m) => m.type === 'report' && m.report.status === 'submitted'));
    page.dom.window.close();

    // The site then shows "My submissions": follow the verdict until judging ends.
    const status = fakePage(
      'https://codeforces.com/contest/71/my',
      `<table class="status-frame-datatable"><tr><th>#</th></tr>
        <tr data-submission-id="555"><td><a class="view-source" href="/contest/71/submission/555">555</a></td><td><a href="/contest/71/problem/A">A - Way Too Long Words</a></td>
        <td class="status-cell status-small status-verdict-cell" waiting="true"><span>Running on test 3</span></td><td class="time-consumed-cell">0 ms</td><td class="memory-consumed-cell">0 KB</td></tr>
        <tr data-submission-id="400"><td><a href="/contest/71/submission/400">400</a></td><td><a href="/contest/71/problem/B">B</a></td><td class="status-verdict-cell" waiting="false">Accepted</td></tr></table>`,
      { tracking: () => ({ ok: true, entry: { token: TOKEN, port: 27121, site: 'codeforces', problem: sub.problem, stage: 'submitted' } }) },
    );
    await until(() => status.sent.some((m) => m.type === 'report' && m.report.status === 'judging'), 'judging report');
    const cell = status.doc.querySelector('tr[data-submission-id="555"] .status-verdict-cell');
    cell.setAttribute('waiting', 'false');
    cell.innerHTML = '<span>Wrong answer on test 3</span>';
    status.doc.querySelector('tr[data-submission-id="555"] .time-consumed-cell').textContent = '46 ms';
    await until(() => status.sent.some((m) => m.type === 'report' && m.report.status === 'final'), 'final report');
    const fin = status.sent.find((m) => m.type === 'report' && m.report.status === 'final').report;
    assert.strictEqual(fin.verdict, 'Wrong answer on test 3');
    assert.strictEqual(fin.time, '46 ms');
    assert.strictEqual(fin.url, 'https://codeforces.com/contest/71/submission/555');
    status.dom.window.close();
  });
  await test('browser extension on AtCoder: task, language and code; verdict from "My submissions"', async () => {
    const asub = { site: 'atcoder', problem: { contest: 'abc300', task: 'abc300_b' }, code: 'print(1)\n', language: 'python', fileName: 'B.py' };
    const page = fakePage(
      `https://atcoder.jp/contests/abc300/submit?taskScreenName=abc300_b#cpforge=${TOKEN}:27121`,
      `<form class="form-horizontal" action="/contests/abc300/submit" method="POST">
        <select name="data.TaskScreenName"><option value="abc300_a">A</option><option value="abc300_b">B</option></select>
        <div id="select-lang-abc300_a"><select name="data.LanguageId"><option value="1">C++ 23 (gcc 12.2)</option></select></div>
        <div id="select-lang-abc300_b"><select name="data.LanguageId"><option value="5001">C++ 23 (gcc 12.2)</option><option value="5055">Python (CPython 3.11.4)</option><option value="5078">Python (PyPy 3.10-v7.3.12)</option></select></div>
        <textarea name="sourceCode"></textarea>
        <button type="submit" id="submit">Submit</button>
      </form>`,
      { fetch: () => ({ ok: true, sub: asub }) },
    );
    let submitted = null;
    page.doc.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      submitted = {
        task: page.doc.querySelector('[name="data.TaskScreenName"]').value,
        lang: page.doc.querySelector('#select-lang-abc300_b select').value,
        code: page.doc.querySelector('[name="sourceCode"]').value,
      };
    });
    await until(() => submitted, 'form submitted');
    assert.deepStrictEqual(submitted, { task: 'abc300_b', lang: '5055', code: 'print(1)\n' });
    page.dom.window.close();
    const status = fakePage(
      'https://atcoder.jp/contests/abc300/submissions/me',
      `<table><tbody><tr><td>2023-04-29</td><td><a href="/contests/abc300/tasks/abc300_b">B - Same Map</a></td><td>user</td><td>Python</td><td>200</td><td>20 Byte</td>
        <td class="text-center"><span class="label label-success" title="Accepted">AC</span></td><td>24 ms</td><td>9000 KiB</td><td><a href="/contests/abc300/submissions/41000000">Detail</a></td></tr></tbody></table>`,
      { tracking: () => ({ ok: true, entry: { token: TOKEN, port: 27121, site: 'atcoder', problem: asub.problem, stage: 'submitted' } }) },
    );
    await until(() => status.sent.some((m) => m.type === 'report' && m.report.status === 'final'), 'final report');
    const fin = status.sent.find((m) => m.type === 'report' && m.report.status === 'final').report;
    assert.deepStrictEqual([fin.verdict, fin.time, fin.memory, fin.url], ['Accepted', '24 ms', '9000 KiB', 'https://atcoder.jp/contests/abc300/submissions/41000000']);
    status.dom.window.close();
  });
  await test('browser extension: waits for a submit form the page builds late', async () => {
    const page = fakePage(`https://codeforces.com/contest/71/submit#cpforge=${TOKEN}:27121`, '<div id="root">Loading…</div>', { fetch: () => ({ ok: true, sub }) });
    let submitted = null;
    setTimeout(() => {
      page.doc.getElementById('root').innerHTML = `<form class="submit-form" action="/contest/71/submit">
        <select name="submittedProblemIndex"><option value="A">A</option></select>
        <select name="programTypeId"><option value="91">GNU G++23 14.2 (64 bit, msys2)</option></select>
        <textarea name="source"></textarea><input type="submit" id="singlePageSubmitButton" value="Submit"></form>`;
      page.doc.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitted = e.target.elements.namedItem('source').value;
      });
    }, 400);
    await until(() => submitted !== null, 'late form submitted');
    assert.strictEqual(submitted, sub.code);
    page.dom.window.close();
  });
  /** Loads background.js with a fake chrome object, fetch and WebSocket. */
  const loadBackground = (answer) => {
    const store = { local: {}, session: {} };
    const area = (name) => ({
      get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k in store[name]).map((k) => [k, store[name][k]])),
      set: async (o) => Object.assign(store[name], o),
      remove: async (k) => delete store[name][k],
    });
    const bg = { listener: null, badges: [], fetched: [], sockets: [], alarms: [], tabs: [], removed: [], focused: [], alarm: null, toTabs: [], command: null };
    const chromeFake = {
      storage: { local: area('local'), session: area('session') },
      runtime: {
        onMessage: { addListener: (f) => (bg.listener = f) },
        onStartup: { addListener() {} },
        onInstalled: { addListener() {} },
        getManifest: () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'browser', 'manifest.json'), 'utf8')),
      },
      tabs: {
        onRemoved: { addListener() {} },
        create: async (o) => (bg.tabs.push(o), { id: 9, windowId: 3 }),
        remove: async (id) => bg.removed.push(id),
        query: async () => [{ id: 5 }],
        sendMessage: async (id, m) => (bg.toTabs.push([id, m]), { ok: true }),
      },
      commands: { getAll: async () => [{ name: 'send-problem', shortcut: '⌥⇧F' }], onCommand: { addListener: (f) => (bg.command = f) } },
      windows: { update: async (id, o) => bg.focused.push([id, o.focused]) },
      alarms: { get: async () => undefined, create: (name, o) => bg.alarms.push([name, o.periodInMinutes]), onAlarm: { addListener: (f) => (bg.alarm = f) } },
      action: { setBadgeText: async (o) => bg.badges.push(o.text), setBadgeBackgroundColor: async () => {} },
      scripting: { executeScript: async () => [{ result: 1 }] },
    };
    class FakeSocket {
      constructor(url) {
        this.url = url;
        this.sent = [];
        this.readyState = 0;
        bg.sockets.push(this);
        setTimeout(() => {
          this.readyState = 1;
          if (this.onopen) this.onopen();
        }, 0);
      }
      send(d) {
        this.sent.push(d);
      }
      close() {
        this.readyState = 3;
        if (this.onclose) this.onclose();
      }
    }
    const fakeFetch = async (url, init) => {
      bg.fetched.push([url, init && init.method, init && init.body, init && init.credentials]);
      const a = answer(url, init);
      return { ok: a.ok !== false, status: a.status || 200, json: async () => a.body || {}, text: async () => a.text || '' };
    };
    const later = (f, ms) => setTimeout(f, ms).unref();
    const ctx = { chrome: chromeFake, fetch: fakeFetch, WebSocket: FakeSocket, URL, setTimeout: later, setInterval: () => 0, clearInterval() {}, module: { exports: {} }, console };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'browser', 'background.js'), 'utf8'), ctx);
    bg.ctx = ctx;
    bg.ask = (msg, tab) => new Promise((resolve) => bg.listener(msg, tab ? { tab: { id: 7 } } : {}, resolve));
    return bg;
  };
  await test('browser extension: Chrome gets no Firefox keys, the Firefox build gets its own', () => {
    // Chrome shows "Warnings" on chrome://extensions for keys it doesn't use in Manifest V3.
    const chrome = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'browser', 'manifest.json'), 'utf8'));
    assert.deepStrictEqual(chrome.background, { service_worker: 'background.js' });
    assert.ok(!('browser_specific_settings' in chrome), 'gecko settings only in the Firefox build');
    const { firefoxManifest } = require(path.join(__dirname, '..', 'scripts', 'package-browser.js'));
    const firefox = firefoxManifest(chrome);
    assert.deepStrictEqual(firefox.background, { scripts: ['background.js'] });
    assert.strictEqual(firefox.browser_specific_settings.gecko.id, 'cp-forge-submit@nihansakib.com');
    assert.deepStrictEqual({ ...firefox, background: chrome.background, browser_specific_settings: undefined },
      { ...chrome, browser_specific_settings: undefined }, 'everything else is the same');
  });
  await test('browser extension: Import fetches only problem pages of the three judges', () => {
    const jp = loadBackground(() => ({})).ctx.module.exports.judgePage;
    const page = (u) => jp(new URL(u));
    for (const [u, want] of [
      ['https://codeforces.com/gym/422752/problem/A?locale=en#x', 'https://codeforces.com/gym/422752/problem/A?locale=en'],
      ['https://codeforces.com/contest/1900/problem/B1', 'https://codeforces.com/contest/1900/problem/B1'],
      ['https://codeforces.com/problemset/problem/4/A?locale=ru&x=1', 'https://codeforces.com/problemset/problem/4/A?locale=ru'],
      ['https://codeforces.com/group/AbC-12/contest/5/problem/C', 'https://codeforces.com/group/AbC-12/contest/5/problem/C'],
      ['https://atcoder.jp/contests/abc300/tasks/abc300_a?lang=en', 'https://atcoder.jp/contests/abc300/tasks/abc300_a?lang=en'],
      ['https://cses.fi/problemset/task/1068/', 'https://cses.fi/problemset/task/1068'],
    ]) assert.strictEqual(page(u), want, u);
    for (const bad of [
      'http://codeforces.com/contest/4/problem/A',
      'https://codeforces.com.evil.example/contest/4/problem/A',
      'https://evil.example/codeforces.com/contest/4/problem/A',
      'https://user:pw@codeforces.com/contest/4/problem/A',
      'https://codeforces.com:8443/contest/4/problem/A',
      'https://m1.codeforces.com/contest/4/problem/A',
      'https://codeforces.com/settings/general',
      'https://codeforces.com/search?query=problem-statement',
      'https://codeforces.com/contest/4/problem/A/../../../settings',
      'https://codeforces.com/contest/4/problem/%2E%2E',
      'https://atcoder.jp/settings',
      'https://cses.fi/logout',
      'file:///etc/passwd',
    ]) assert.strictEqual(page(bad), null, bad);
    assert.strictEqual(page('https://codeforces.com/contest/4/problem/A?locale=en%26x'), 'https://codeforces.com/contest/4/problem/A', 'a language that is not two letters is left out');
  });
  await test('browser extension: toolbar badge per verdict, popup checks VS Code', async () => {
    const bg = loadBackground((url) => ({
      body: url.endsWith('/cpforge/ping') ? { ok: true, version: '0.4.0' } : url.endsWith('/cpforge/import') ? { ok: true, name: 'A. Watermelon' } : { code: 'x', site: 'codeforces', problem: { index: 'A' } },
    }));
    const { ctx, badges } = bg;
    const fetched = bg.fetched;
    const bf = ctx.module.exports.badgeFor;
    assert.deepStrictEqual(bf({ status: 'final', verdict: 'Accepted' })[0], 'AC');
    assert.deepStrictEqual(bf({ status: 'final', verdict: 'Wrong answer on test 3' })[0], 'WA');
    assert.deepStrictEqual(bf({ status: 'final', verdict: 'Time limit exceeded on test 9' })[0], 'TLE');
    assert.deepStrictEqual(bf({ status: 'judging', verdict: 'Running on test 2' })[0], '…');
    const ask = bg.ask;
    assert.strictEqual((await ask({ type: 'fetch', token: TOKEN, port: 27121 }, true)).ok, true);
    await ask({ type: 'stage', stage: 'submitted' }, true);
    await ask({ type: 'report', report: { status: 'final', verdict: 'Accepted', time: '46 ms' } }, true);
    assert.deepStrictEqual(badges, ['↑', 'AC']);
    const status = await ask({ type: 'popup-status' }, false);
    assert.deepStrictEqual([status.ok, status.connected, status.version, status.port, status.last.verdict], [true, true, '0.4.0', 27121, 'Accepted']);
    assert.strictEqual((await ask({ type: 'set-port', port: 70000 }, false)).ok, false);
    // A problem page Import opened goes to VS Code's import route with its token.
    const imp = await ask({ type: 'import', token: TOKEN, port: 27121, html: '<div class="problem-statement"></div>' }, true);
    assert.deepStrictEqual([imp.ok, imp.name], [true, 'A. Watermelon']);
    const [url, method, body] = fetched[fetched.length - 1];
    assert.deepStrictEqual([url, method, JSON.parse(body).token], ['http://127.0.0.1:27121/cpforge/import', 'POST', TOKEN]);
    assert.strictEqual((await ask({ type: 'import', token: TOKEN, port: 'x', html: '' }, true)).ok, false);
    // A page opened for Import closes itself once VS Code has the problem.
    assert.strictEqual((await ask({ type: 'closeTab' }, true)).ok, true);
    assert.deepStrictEqual(bg.removed, [7]);
    // A problem sent from its page goes to VS Code's page route, with its batch.
    const sent = await ask({ type: 'page', url: 'https://codeforces.com/gym/1/problem/A', html: '<div class="problem-statement"></div>', batch: { id: 'b1', size: 2 } }, true);
    assert.strictEqual(sent.ok, true);
    const [purl, pmethod, pbody] = fetched[fetched.length - 1];
    assert.deepStrictEqual([purl, pmethod, JSON.parse(pbody).batch], ['http://127.0.0.1:27121/cpforge/page', 'POST', { id: 'b1', size: 2 }]);
    // The page's button: shown while VS Code answers, unless turned off in the popup.
    assert.deepStrictEqual(JSON.parse(JSON.stringify(await ask({ type: 'status' }, true))), { ok: true, connected: true, hideButton: false });
    await ask({ type: 'set-hide-button', hide: true }, false);
    assert.strictEqual((await ask({ type: 'status' }, true)).hideButton, true);
    const pop = await ask({ type: 'popup-status' }, false);
    assert.deepStrictEqual([pop.hideButton, pop.shortcut], [true, '⌥⇧F']);
    // The keyboard shortcut asks the active tab to send its problem.
    await bg.command('send-problem');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bg.toTabs)), [[5, { type: 'cpforge-send', what: 'problem' }]]);
  });
  await test('browser extension: the live link gets a problem for Import without a tab, or opens one for a check', async () => {
    let page = { text: '<div class="problem-statement"><div class="title">A. Binur isn\'t stupid</div></div>' };
    const bg = loadBackground((url) => (url.startsWith('https://') ? page : { body: { ok: true } }));
    await until(() => bg.sockets.length === 1 && bg.sockets[0].sent.length === 1, 'link open');
    const ws = bg.sockets[0];
    assert.strictEqual(ws.url, 'ws://127.0.0.1:27121/cpforge/ws');
    const hello = JSON.parse(ws.sent[0]);
    assert.deepStrictEqual([hello.type, hello.version], ['hello', bg.ctx.chrome.runtime.getManifest().version]);
    await until(() => bg.alarms.length === 1, 'alarm');
    assert.deepStrictEqual(bg.alarms[0], ['cpforge-link', 0.5]);
    const job = (o) => ws.onmessage({ data: JSON.stringify({ type: 'import', token: TOKEN, url: 'https://codeforces.com/gym/422752/problem/A', ...o }) });
    const posts = () => bg.fetched.filter((f) => f[0] === 'http://127.0.0.1:27121/cpforge/import').map((f) => JSON.parse(f[2]));

    // The browser's own sign-in and checks pass: the page goes to VS Code, no tab opens.
    job();
    await until(() => posts().length === 1, 'page sent');
    const got = bg.fetched.find((f) => f[0] === 'https://codeforces.com/gym/422752/problem/A');
    assert.strictEqual(got[3], 'include', 'fetched with the browser\'s cookies');
    assert.deepStrictEqual([posts()[0].token, posts()[0].html], [TOKEN, page.text]);
    assert.strictEqual(bg.tabs.length, 0);

    // The site shows its check here too: the page opens for the user, and VS Code hears about it.
    page = { ok: false, status: 403, text: '<title>Just a moment...</title>' };
    job();
    await until(() => posts().length === 2, 'tab reported');
    assert.deepStrictEqual(posts()[1], { token: TOKEN, tab: true }); // parsed here, so plain objects
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bg.tabs)), [{ url: `https://codeforces.com/gym/422752/problem/A#cpforge-import=${TOKEN}:27121`, active: true }]);
    assert.deepStrictEqual(bg.focused, [[3, true]]);

    // Only judge pages, and only with a real token.
    const before = bg.fetched.length;
    job({ url: 'https://evil.example/settings' });
    job({ url: 'http://codeforces.com/gym/1/problem/A' });
    job({ token: 'x' });
    ws.onmessage({ data: 'not json' });
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(bg.fetched.length, before);

    // VS Code is asked first with a plain request (a refused WebSocket would show as an error).
    assert.strictEqual(bg.fetched[0][0], 'http://127.0.0.1:27121/cpforge/ping');
    // A new port reconnects; a closed link is opened again by the alarm.
    await bg.ask({ type: 'set-port', port: 28000 }, false);
    await until(() => bg.sockets.length === 2, 'reconnected');
    assert.deepStrictEqual([ws.readyState, bg.sockets[1].url], [3, 'ws://127.0.0.1:28000/cpforge/ws']);
    bg.sockets[1].close();
    bg.alarm({ name: 'cpforge-link' });
    await until(() => bg.sockets.length === 3, 'alarm reconnects');
    // Several wake-ups at once still open one link; without VS Code none is opened.
    bg.sockets[2].close();
    bg.alarm({ name: 'cpforge-link' });
    bg.alarm({ name: 'cpforge-link' });
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(bg.sockets.length, 4);
    // VS Code reloaded: the link comes back within moments, without waiting for the alarm.
    const n = bg.sockets.length;
    bg.sockets[n - 1].close();
    await until(() => bg.sockets.length === n + 1, 'back after a reload', 3000);
    const quiet = loadBackground(() => {
      throw new TypeError('Failed to fetch');
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepStrictEqual([quiet.fetched.length, quiet.sockets.length], [1, 0]);
  });
  await test('browser extension: a missing form and a login redirect are reported, not ignored', async () => {
    const empty = fakePage(`https://codeforces.com/contest/71/submit#cpforge=${TOKEN}:27121`, '<p>Please log in</p>', { fetch: () => ({ ok: true, sub }) });
    // The page gives up on the form after 8 s; leave room for a slow machine.
    await until(() => empty.sent.some((m) => m.type === 'report'), 'manual report', 15000);
    const r = empty.sent.find((m) => m.type === 'report').report;
    assert.strictEqual(r.status, 'manual');
    assert.match(r.message, /submit form was not found/);
    assert.match(empty.doc.getElementById('cpforge-banner').textContent, /clipboard/);
    empty.dom.window.close();
    const login = fakePage(`https://codeforces.com/enter?back=%2Fcontest%2F71%2Fsubmit#cpforge=${TOKEN}:27121`, '<form id="enterForm"></form>', { fetch: () => ({ ok: true, sub }) });
    await until(() => login.sent.some((m) => m.type === 'report'), 'login report');
    assert.match(login.sent.find((m) => m.type === 'report').report.message, /Log in to Codeforces/);
    login.dom.window.close();
  });

  console.log('\nalgorithm library');
  const lib = require(path.join(out, 'library'));
  const libRoot = path.join(__dirname, '..', 'resources', 'library');
  const libTestDir = path.join(__dirname, 'library');
  const cppLib = lib.loadLibrary(libRoot, 'cpp');
  const pyLib = lib.loadLibrary(libRoot, 'python');
  const PRELUDE = {
    cpp:
      '#include <bits/stdc++.h>\nusing namespace std;\n' +
      '#define CHECK(c) do { if (!(c)) { cerr << "CHECK failed line " << __LINE__ << ": " #c << endl; exit(1); } } while (0)\n' +
      'mt19937 trng(12345);\nint trand(int l, int r) { return uniform_int_distribution<int>(l, r)(trng); }\n\n',
    python: 'import sys\nimport random\ntrng = random.Random(12345)\n\n\ndef trand(l, r):\n    return trng.randint(l, r)\n\n\n',
  };
  /** A test file with its template (and `@also` ones) inserted the way the command inserts them. */
  function libProgram(L, id) {
    const ext = L.lang === 'cpp' ? '.cpp' : '.py';
    let doc = PRELUDE[L.lang] + fs.readFileSync(path.join(libTestDir, L.lang, id + ext), 'utf8');
    const also = [...doc.matchAll(/^(?:\/\/|#) @also (.+)$/gm)].flatMap((m) => m[1].trim().split(/\s+/));
    for (const x of [...also, id]) doc = lib.applyInserts(doc, lib.planInsert(doc, L.lang, lib.resolve(L, x, lib.present(doc))).edits);
    const stdin = [...doc.matchAll(/^(?:\/\/|#) @stdin ?(.*)$/gm)].map((m) => m[1] + '\n').join('');
    return { doc, stdin };
  }
  async function pool(items, n, fn) {
    const res = new Array(items.length);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(n, items.length) }, async () => {
        while (next < items.length) {
          const i = next++;
          res[i] = await fn(items[i]);
        }
      }),
    );
    return res;
  }
  /** null when the test printed OK, else what went wrong. */
  async function runLibTest(L, a, lang, tag) {
    const { doc, stdin } = libProgram(L, a.id);
    const f = write(`lib_${tag}_${a.id}${L.lang === 'cpp' ? '.cpp' : '.py'}`, doc);
    const cr = await compile(f, lang, { storageDir, sanitize: false, shimIncludeDir });
    if (!cr.ok) return `${a.id}: compile failed\n${cr.output.slice(0, 2000)}`;
    if (/warning:/.test(cr.output)) return `${a.id}: compiler warnings\n${cr.output.slice(0, 2000)}`;
    const r = await runProcess(cr.prepared.runCmd, { input: stdin, timeoutMs: 30000, bigStack: L.lang === 'cpp' });
    const text = r.stdout.trimEnd();
    if (r.code !== 0 || !/(^|\n)OK$/.test(text)) return `${a.id}: exit ${r.code}${r.timedOut ? ' (timed out)' : ''} ${r.spawnError ?? ''}\n${r.stderr.slice(0, 1500)}\n${text.slice(-300)}`;
    return null;
  }

  await test('library: every template has metadata, a known category and resolvable dependencies', () => {
    assert.ok(cppLib.list.length >= 45, `${cppLib.list.length} C++ templates`);
    for (const L of [cppLib, pyLib])
      for (const a of L.list) {
        assert.ok(a.name && a.name !== a.id, `${a.id}: @name`);
        assert.ok(lib.CATEGORY_ORDER.includes(a.category), `${a.id}: category ${a.category}`);
        assert.ok(a.usage.length && a.complexity && a.tags.length >= 2, `${a.id}: @usage, @complexity, @tags`);
        assert.ok(!/[^\x00-\x7f]/.test(lib.blockFor(a)), `${a.id}: ASCII only (some judges reject other bytes)`);
        lib.resolve(L, a.id);
      }
    assert.deepStrictEqual(lib.resolve(cppLib, 'two_sat').map((a) => a.id), ['scc', 'two_sat']);
    assert.deepStrictEqual(lib.resolve(cppLib, 'combinatorics', new Set(['modint'])).map((a) => a.id), ['combinatorics']);
    assert.deepStrictEqual([...lib.present('// [cpf] dsu: x\n  # [cpf] fenwick: y\n// cpf dsu2\n')], ['dsu', 'fenwick']);
    assert.strictEqual(lib.libLangFor('a/B.HPP'), 'cpp');
    assert.strictEqual(lib.libLangFor('x.py'), 'python');
    assert.strictEqual(lib.libLangFor('x.c'), undefined);
    assert.strictEqual(lib.isClangCommand('/usr/bin/clang++'), true);
    assert.strictEqual(lib.isClangCommand('/opt/homebrew/bin/g++-15'), false);
  });
  await test('library: insert into an empty file, after the includes, after earlier library code', () => {
    const one = (L, doc, id) => {
      const plan = lib.planInsert(doc, L.lang, lib.resolve(L, id, lib.present(doc)));
      if (!plan.added.length) return doc;
      const res = lib.applyInserts(doc, plan.edits);
      assert.match(res.split(/\r?\n/)[plan.revealLine], new RegExp(`\\[cpf\\] ${plan.added[0].id}:`));
      return res;
    };
    const empty = one(cppLib, '', 'dsu');
    assert.match(empty, /^#include <bits\/stdc\+\+\.h>\nusing namespace std;\n\n\/\/ \[cpf\] dsu: [^\n]+\n\/\/ DSU d\(n\);[^]*\n\nint main\(\) \{/);
    const user = '#include <bits/stdc++.h>\nusing namespace std;\n#define int long long\nconst int MOD = 1e9 + 7;\n\n// helper\nvoid solve() {}\n\nint32_t main() { solve(); }\n';
    const a = one(cppLib, user, 'kruskal');
    assert.ok(a.indexOf('[cpf] dsu') > a.indexOf('const int MOD') && a.indexOf('[cpf] dsu') < a.indexOf('[cpf] kruskal'), 'dependency first, after the preamble');
    assert.ok(a.indexOf('struct DSU') < a.indexOf('// helper'), 'before the user code');
    assert.match(a, /MOD = 1e9 \+ 7;\n\n\/\/ \[cpf\] dsu/);
    assert.match(a, /\n\n\/\/ helper\n/);
    const b = one(cppLib, a, 'lazy_segtree'); // has a blank-free struct with `private:`; goes after kruskal
    assert.ok(b.indexOf('[cpf] lazy_segtree') > b.indexOf('kruskal(int n') && b.indexOf('struct LazySegTree') < b.indexOf('// helper'));
    assert.strictEqual(one(cppLib, b, 'dsu'), b, 'already there: nothing to insert');
    assert.deepStrictEqual(lib.planInsert(b, 'cpp', lib.resolve(cppLib, 'dsu', lib.present(b))).edits, []);
    const noStd = one(cppLib, '#include <iostream>\nint main() {}\n', 'fenwick');
    assert.match(noStd, /^#include <iostream>\nusing namespace std;\n\n\/\/ \[cpf\] fenwick/);
    const bare = one(cppLib, 'int main() {}', 'sieve');
    assert.match(bare, /^#include <bits\/stdc\+\+\.h>\nusing namespace std;\n\n\/\/ \[cpf\] sieve[^]*\n\nint main\(\) \{\}$/);
    const crlf = one(cppLib, '#include <bits/stdc++.h>\r\nusing namespace std;\r\n\r\nint main() {}\r\n', 'dsu');
    assert.ok(!/[^\r]\n/.test(crlf), 'keeps CRLF line ends');
    if (pyLib.list.length) {
      const p = one(pyLib, '#!/usr/bin/env python3\nimport sys\nfrom math import (gcd,\n    lcm)\ninput = sys.stdin.readline\n\nn = int(input())\n', pyLib.list[0].id);
      assert.match(p, /input = sys\.stdin\.readline\n\n# \[cpf\] /);
      assert.match(one(pyLib, '', pyLib.list[0].id), /^import sys\n\n# \[cpf\] [^]*\n\n\ndef main\(\):\n    pass\n\n\nmain\(\)\n$/);
    }
  });
  await test('library: every template has a test', () => {
    for (const L of [cppLib, pyLib]) {
      const ext = L.lang === 'cpp' ? '.cpp' : '.py';
      const missing = L.list.filter((a) => !fs.existsSync(path.join(libTestDir, L.lang, a.id + ext))).map((a) => a.id);
      assert.deepStrictEqual(missing, [], `${L.lang} templates without a test in test/library/${L.lang}`);
      for (const f of fs.existsSync(path.join(libTestDir, L.lang)) ? fs.readdirSync(path.join(libTestDir, L.lang)) : [])
        assert.ok(L.byId.has(path.basename(f, ext)), `test without a template: ${f}`);
    }
  });
  const cppTargets = [{ tag: 'default', lang: cpp }];
  const gnuLib = process.platform === 'darwin' ? findGnuCpp() : undefined;
  if (gnuLib) cppTargets.push({ tag: 'gnu', lang: chooseCppCompiler(DEFAULT_LANGUAGES, gnuLib, false).find((l) => l.id === 'cpp') });
  for (const t of cppTargets) {
    const label = compilerLabel(t.lang.compile[0]);
    await test(`library: ${cppLib.list.length} C++ templates pass their brute-force tests (${label})`, async () => {
      const clang = lib.isClangCommand(t.lang.compile[0]);
      const list = cppLib.list.filter((a) => !(clang && a.compilers.includes('gcc')));
      const errs = (await pool(list, Math.max(2, Math.min(6, os.cpus().length)), (a) => runLibTest(cppLib, a, t.lang, t.tag))).filter(Boolean);
      assert.ok(!errs.length, `${errs.length} failed:\n` + errs.join('\n\n'));
    });
  }
  if (pyLib.list.length)
    await test(`library: ${pyLib.list.length} Python templates pass their tests`, async () => {
      const errs = (await pool(pyLib.list, 4, (a) => runLibTest(pyLib, a, py, 'py'))).filter(Boolean);
      assert.ok(!errs.length, `${errs.length} failed:\n` + errs.join('\n\n'));
    });

  console.log('interactive problems');
  const inter = require(path.join(out, 'interactive'));
  const { recheck } = require(path.join(out, 'judge'));
  const interDir = path.join(work, 'interactor');
  let interactor;
  await test('the interactor template compiles', async () => {
    interactor = await build('Guess__interactor.cpp', inter.interactorTemplate('Guess "the" Number\nX'));
  });
  const guessCpp = `#include <bits/stdc++.h>
using namespace std;
int main() { long long n; cin >> n; long long lo = 1, hi = n;
  while (lo < hi) { long long m = (lo + hi) / 2; cout << "? " << m << endl; string r; cin >> r;
    if (r == "=") { lo = hi = m; break; } if (r == "<") hi = m - 1; else lo = m + 1; }
  cout << "! " << lo << endl; }
`;
  const play = async (cmd, input, extra = {}) => {
    const tl = extra.timeLimit ?? 1000;
    const r = await inter.runInteractive(cmd, interactor.prepared.runCmd, { cwd: work, input, answer: '', timeoutMs: hardLimit(tl), workDir: interDir, tag: 't' + Math.random().toString(36).slice(2), ...extra });
    return inter.interactiveVerdict(r, { timeLimit: tl });
  };
  await test('interactive: a correct C++ solution is accepted, with the conversation', async () => {
    const sol = await build('guess.cpp', guessCpp);
    for (const input of ['100 42\n', '1 1\n', '1000000000 999999999\n']) {
      const v = await play(sol.prepared.runCmd, input);
      assert.strictEqual(v.verdict, 'AC', `${input}: ${v.message}`);
      assert.match(v.message, /^Interactor: ok, found/);
    }
    const v = await play(sol.prepared.runCmd, '100 42\n');
    const lines = v.transcript.split('\n');
    assert.strictEqual(lines[0], '< 100');
    assert.strictEqual(lines[1], '> ? 50');
    assert.strictEqual(lines[lines.length - 1], '> ! 42');
    assert.ok(lines.every((l) => /^[<>] /.test(l)), v.transcript);
    assert.deepStrictEqual(fs.readdirSync(interDir), [], 'temporary files are removed');
    // Editing the answer afterwards does not re-judge an interactive result.
    assert.strictEqual(recheck(v, 'something else', tok), v);
  });
  await test('interactive: Python, wrong answers, crashes and too many queries', async () => {
    const pyOk = write('guess.py', 'n = int(input())\nlo, hi = 1, n\nwhile lo < hi:\n    m = (lo + hi) // 2\n    print("?", m, flush=True)\n    r = input()\n    if r == "=":\n        lo = hi = m\n        break\n    if r == "<":\n        hi = m - 1\n    else:\n        lo = m + 1\nprint("!", lo, flush=True)\n');
    assert.strictEqual((await play([py.run[0], pyOk], '50 7\n', { timeLimit: 5000 })).verdict, 'AC');
    const wrong = await build('guess_wrong.cpp', '#include <bits/stdc++.h>\nint main() { long long n; std::cin >> n; std::cout << "! 7" << std::endl; }\n');
    const w = await play(wrong.prepared.runCmd, '100 42\n');
    assert.strictEqual(w.verdict, 'WA');
    assert.match(w.message, /Interactor \(wrong answer\): you answered 7, the number was 42/);
    const crash = await build('guess_crash.cpp', '#include <bits/stdc++.h>\nint main() { long long n; std::cin >> n; std::cout << "? 5" << std::endl; std::string r; std::cin >> r; std::abort(); }\n');
    assert.strictEqual((await play(crash.prepared.runCmd, '100 42\n')).verdict, 'RE');
    const spam = write('guess_spam.py', 'n = int(input())\nfor i in range(100000):\n    print("? 1", flush=True)\n');
    const sp = await play([py.run[0], spam], '100 42\n');
    assert.strictEqual(sp.verdict, 'WA', sp.message);
    assert.match(sp.message, /more than 30 queries/);
    assert.ok(sp.transcript.split('\n').length <= 401, 'the conversation is capped');
  });
  await test('interactive: a missing flush is a time limit with a hint, the interactor\'s faults are its own', async () => {
    const stuck = write('guess_noflush.py', 'import sys\nn = int(sys.stdin.readline())\nprint("? 1")\nr = sys.stdin.readline()\nprint("! 1")\n');
    const t = await play([py.run[0], stuck], '100 42\n', { timeLimit: 300 });
    assert.strictEqual(t.verdict, 'TLE');
    assert.match(t.message, /flush/i);
    const sol = await build('guess2.cpp', guessCpp);
    const bad = await play(sol.prepared.runCmd, 'not numbers\n');
    assert.strictEqual(bad.verdict, 'RE');
    assert.match(bad.message, /interactor failed \(exit code 3\)[\s\S]*n secret/);
    const none = await inter.runInteractive(sol.prepared.runCmd, [path.join(work, 'no-such-interactor')], { cwd: work, input: '1 1\n', answer: '', timeoutMs: 2000, workDir: interDir, tag: 'none' });
    assert.match(inter.interactiveVerdict(none, { timeLimit: 1000 }).message, /Could not start the interactor/);
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 200);
    const stopped = await inter.runInteractive([py.run[0], stuck], interactor.prepared.runCmd, { cwd: work, input: '100 42\n', answer: '', timeoutMs: 10000, workDir: interDir, tag: 'stop', signal: ac.signal });
    assert.strictEqual(inter.interactiveVerdict(stopped, { timeLimit: 1000 }).verdict, 'SKIP');
  });
  await test('interactive: a program that keeps running after the end is stopped', async () => {
    const linger = await build('guess_linger.cpp', guessCpp.replace(/cout << "! " << lo << endl; }\n$/, 'cout << "! " << lo << endl; volatile long long x = 0; for (;;) x++; }\n'));
    const v = await play(linger.prepared.runCmd, '100 42\n', { graceMs: 300 });
    assert.strictEqual(v.verdict, 'TLE');
    assert.match(v.message, /kept running/);
  });
  await test('interactive: the conversation joins lines split across writes', () => {
    const t = new inter.Transcript();
    t.add('<', '10');
    t.add('<', '0\n');
    t.add('>', '? 5');
    t.add('>', '0\r\n! 1');
    assert.strictEqual(t.text(), '< 100\n> ? 50\n> ! 1');
  });

  console.log('complexity hint');
  const cx = require(path.join(out, 'complexity'));
  const hintOf = (html) => {
    const h = cx.complexityHint(cx.statementText(html));
    return h ? `${h.name} ≤ ${cx.prettyBound(h.bound)} → ${h.fits}` : null;
  };
  await test('constraints are read from Codeforces, AtCoder, LeetCode and CSES statements', () => {
    const cases = [
      ['$$$1 \\le t \\le 10^4$$$ ... $$$1 \\le n \\le 2 \\cdot 10^5$$$, $$$1 \\le a_i \\le 10^9$$$. The sum of $$$n$$$ over all test cases does not exceed $$$2 \\cdot 10^5$$$.', 'n ≤ 2·10⁵ → O(n log n)'],
      ['<var>1 \\leq N, M \\leq 2\\times 10^5</var><var>1 \\leq A_i \\leq 10^9</var>', 'N ≤ 2·10⁵ → O(n log n)'],
      ['<code>1 &lt;= nums.length &lt;= 10<sup>5</sup></code><code>-10<sup>4</sup> &lt;= nums[i] &lt;= 10<sup>4</sup></code>', 'nums.length ≤ 10⁵ → O(n log n)'],
      ['<li>$1 \\le n \\le 2 \\cdot 10^5$</li>', 'n ≤ 2·10⁵ → O(n log n)'],
      ['(1&nbsp;&le;&nbsp;<i>n</i>&nbsp;&le;&nbsp;10<sup class="upper-index">5</sup>)', 'n ≤ 10⁵ → O(n log n)'],
      ['(2 ≤ n ≤ 100 000)', 'n ≤ 10⁵ → O(n log n)'],
      ['$$$1 \\le k \\le n \\le 5000$$$', 'n ≤ 5000 → O(n²)'],
      ['$$$1 \\le n \\le 18$$$', 'n ≤ 18 → O(2ⁿ·n)'],
      ['1 ≤ N ≤ 40', 'N ≤ 40 → O(2^(n/2))'],
      ['1 ≤ n ≤ 400', 'n ≤ 400 → O(n³)'],
      ['$$$1 \\le n \\le 10^{18}$$$', 'n ≤ 10¹⁸ → O(log n)'],
      ['a string s (1 ≤ |s| ≤ 10^6)', '|s| ≤ 10⁶ → O(n log n)'],
      ['The sum of n over all test cases does not exceed 3·10^5.', 'n ≤ 3·10⁵ → O(n log n)'],
      ['1 ≤ n ≤ 2·10⁵', 'n ≤ 2·10⁵ → O(n log n)'],
      ['n <= 1e7', 'n ≤ 10⁷ → O(n)'],
      ['<script>for (i = 0; n <= 100000000; i++) {}</script> 1 ≤ n ≤ 500', 'n ≤ 500 → O(n³)'],
      ['1 ≤ t ≤ 10^4, 1 ≤ a_i ≤ 10^9', null],
      ['Print hello world.', null],
    ];
    for (const [html, want] of cases) assert.strictEqual(hintOf(html), want, html);
    assert.deepStrictEqual([200000, 100000, 5000, 1e18, 150000, 123456].map(cx.prettyBound), ['2·10⁵', '10⁵', '5000', '10¹⁸', '1.5·10⁵', '123456']);
  });
  await test('import gives the hint; a blocked page gives none', async () => {
    const page = '<html><title>A</title><div class="problem-statement"><div class="title">A. Test</div><div class="time-limit">time limit per test2 seconds</div>$$$1 \\le n \\le 3 \\cdot 10^5$$$<div class="sample-test"><div class="input"><pre>1\n</pre></div><div class="output"><pre>1\n</pre></div></div></div></html>';
    const p = await sites.importProblem('codeforces', '4A', fakeGet({ 'https://codeforces.com/': { body: page } }));
    assert.deepStrictEqual(p.complexity, { name: 'n', bound: 300000, fits: 'O(n log n)' });
    assert.deepStrictEqual(await sites.complexityFor('https://codeforces.com/contest/4/problem/A', fakeGet({ 'https://codeforces.com/': { body: page } })), p.complexity);
    assert.strictEqual(await sites.complexityFor('https://codeforces.com/contest/4/problem/A', fakeGet({ 'https://codeforces.com/': { status: 403, body: '<title>Just a moment...</title>' } })), undefined);
    assert.strictEqual(await sites.complexityFor('https://www.spoj.com/problems/TEST/', fakeGet({})), undefined);
    assert.strictEqual(await sites.complexityFor('https://codeforces.com/contest/4/problem/A', fakeGet({ 'https://codeforces.com/': { body: page.replace(/\$\$\$.*?\$\$\$/, '') } })), null);
  });

  fs.rmSync(work, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
