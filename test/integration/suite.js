// End-to-end test inside a real VS Code window. Started by test/integration/run.sh.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vscode = require('vscode');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, timeout = 30000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error('timed out waiting for ' + what);
    await sleep(100);
  }
}

exports.run = async function () {
  const log = (s) => console.log('[cpforge-e2e] ' + s);
  const ext = vscode.extensions.getExtension('cpforge.cp-forge');
  assert.ok(ext, 'extension found');
  const api = await ext.activate();
  const ws = vscode.workspace.workspaceFolders[0].uri.fsPath;
  const port = vscode.workspace.getConfiguration('cpforge').get('port');

  await until(() => api.viewState().server.listening, 'companion listener');
  log(`listening on ${port}`);

  // 1. Competitive Companion sends a problem
  const payload = {
    name: 'A. Sum Of Pairs',
    group: 'Test Contest',
    url: 'https://example.com/problem/A',
    timeLimit: 1000,
    memoryLimit: 256,
    tests: [
      { input: '2\n1 2\n3 4\n', output: '3\n7\n' },
      { input: '1\n10 -4\n', output: '6\n' },
    ],
  };
  await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST' }, (res) => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('error', reject);
    req.end(JSON.stringify(payload));
  });
  const file = path.join(ws, 'A_Sum_Of_Pairs.cpp');
  await until(() => fs.existsSync(file) && api.viewState().fileName === 'A_Sum_Of_Pairs.cpp', 'problem file');
  const st0 = api.viewState();
  assert.strictEqual(st0.problem.tests.length, 2);
  assert.ok(fs.existsSync(path.join(ws, '.cpforge', 'A_Sum_Of_Pairs.cpp.json')));
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '', 'new file is empty');
  log('problem received, empty file + testcases saved');

  // 2. Write a buggy solution through the editor (unsaved) and run: runAll must save it first
  const editor = await until(() => {
    const e = vscode.window.activeTextEditor;
    return e && e.document.uri.fsPath === file ? e : null;
  }, 'problem file to open in the editor');
  const buggy = '#include <bits/stdc++.h>\nusing namespace std;\nint main(){int t;cin>>t;while(t--){int a,b;cin>>a>>b;cerr<<"a="<<a<<"\\n";cout<<a+b+(a>5)<<"\\n";}}\n';
  await editor.edit((e) => e.replace(new vscode.Range(0, 0, editor.document.lineCount, 0), buggy));
  await vscode.commands.executeCommand('cpforge.runAll');
  await until(() => {
    const s = api.viewState();
    return !s.busy && s.problem.tests.every((t) => s.results[t.id] && !['PENDING', 'RUNNING'].includes(s.results[t.id].verdict));
  }, 'run to finish', 60000);
  let s = api.viewState();
  const v = s.problem.tests.map((t) => s.results[t.id].verdict);
  assert.deepStrictEqual(v, ['AC', 'WA'], JSON.stringify(s.results));
  assert.ok(s.results[s.problem.tests[0].id].stderr.includes('a=1'), 'stderr captured');
  assert.ok(!editor.document.isDirty, 'file was saved before running');
  log(`run: ${v.join(', ')}  (time ${s.results[s.problem.tests[0].id].timeMs} ms, mem ${s.results[s.problem.tests[0].id].memKB} KB)`);

  // 3. Compile error shows up as an editor diagnostic
  await editor.edit((e) => e.insert(new vscode.Position(2, 0), 'int broken = ;\n'));
  await vscode.commands.executeCommand('cpforge.runAll');
  await until(() => !api.viewState().busy && api.viewState().compile && api.viewState().compile.ok === false, 'compile error');
  const diags = vscode.languages.getDiagnostics(editor.document.uri).filter((d) => d.source === 'CP Forge');
  assert.ok(diags.length > 0 && diags[0].range.start.line === 2, 'diagnostic on line 3: ' + JSON.stringify(diags));
  log(`compile error -> diagnostic on line ${diags[0].range.start.line + 1}: ${diags[0].message}`);
  await editor.edit((e) => e.delete(new vscode.Range(2, 0, 3, 0)));
  await editor.document.save();

  // 3b. Saving compiles ahead (cpforge.compileAhead): the error goes away by itself, and Run only runs the tests.
  await until(() => vscode.languages.getDiagnostics(editor.document.uri).filter((d) => d.source === 'CP Forge' && d.severity === vscode.DiagnosticSeverity.Error).length === 0, 'built ahead after the save', 60000);
  await new Promise((r) => setTimeout(r, 300)); // the macOS first-run check of the new binary
  const t0 = Date.now();
  await vscode.commands.executeCommand('cpforge.runAll');
  await until(() => {
    const x = api.viewState();
    return !x.busy && x.problem.tests.every((t) => x.results[t.id] && !['PENDING', 'RUNNING'].includes(x.results[t.id].verdict));
  }, 'run after the build ahead', 60000);
  s = api.viewState();
  assert.deepStrictEqual(s.problem.tests.map((t) => s.results[t.id].verdict), ['AC', 'WA']);
  assert.ok(s.compile.ok && s.compile.timeMs === 0, 'nothing compiled on Run: ' + JSON.stringify(s.compile));
  log(`compiled ahead on save: Run took ${Date.now() - t0} ms, no compile`);

  // 4. Opening a helper file (checker, interactor) keeps the panel on the main solution
  const helper = path.join(ws, 'A_Sum_Of_Pairs__checker.cpp');
  fs.writeFileSync(helper, 'int main() { return 0; }\n');
  await vscode.window.showTextDocument(vscode.Uri.file(helper));
  await sleep(300);
  assert.strictEqual(api.viewState().fileName, 'A_Sum_Of_Pairs.cpp');
  await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  fs.rmSync(helper);
  log('helper files map back to the main solution');

  // 5. Python file
  const pyFile = path.join(ws, 'b.py');
  fs.writeFileSync(pyFile, 'print(int(input())*2)\n');
  await vscode.window.showTextDocument(vscode.Uri.file(pyFile));
  await until(() => api.viewState().fileName === 'b.py', 'python file active');
  log('python file becomes current');

  // 6. Create Problem form: custom folder, language, limits, checker, samples
  await api.send({
    type: 'createProblem',
    form: {
      name: 'B. Custom Thing',
      group: 'My practice',
      url: '',
      language: 'python',
      folder: 'practice/day1',
      fileName: '',
      template: 'default',
      timeLimit: 1500,
      memoryLimit: 128,
      checker: 'nocase',
      tests: [{ input: '2\n', output: 'YES\n' }, { input: '', output: '' }],
    },
  });
  const custom = path.join(ws, 'practice', 'day1', 'B_Custom_Thing.py');
  await until(() => fs.existsSync(custom) && api.viewState().fileName === 'B_Custom_Thing.py', 'created problem');
  s = api.viewState();
  assert.strictEqual(s.problem.name, 'B. Custom Thing');
  assert.strictEqual(s.problem.group, 'My practice');
  assert.strictEqual(s.timeLimit, 1500);
  assert.strictEqual(s.problem.memoryLimit, 128);
  assert.strictEqual(s.checker, 'nocase');
  assert.strictEqual(s.problem.tests.length, 1, 'empty sample dropped');
  assert.strictEqual(fs.readFileSync(custom, 'utf8'), '', 'new python file is empty');
  const ed = await until(() => {
    const e = vscode.window.activeTextEditor;
    return e && e.document.uri.fsPath === custom ? e : null;
  }, 'created file opened');
  log(`created ${path.relative(ws, custom)} (cursor on line ${ed.selection.active.line + 1})`);

  fs.writeFileSync(custom, 'input()\nprint("yes")\n');
  await vscode.commands.executeCommand('workbench.action.files.revert');
  await vscode.commands.executeCommand('cpforge.runAll');
  await until(() => !api.viewState().busy && Object.values(api.viewState().results).some((r) => r.verdict === 'AC'), 'AC with nocase checker');
  log('nocase checker accepts "yes" for "YES"');

  // 7. Problem settings form: rename + switch checker -> result re-checked to WA
  await api.send({ type: 'updateProblem', form: { name: 'B. Renamed', url: 'https://example.com/b', group: '', timeLimit: 3000, memoryLimit: '', checker: 'token' } });
  s = api.viewState();
  assert.strictEqual(s.problem.name, 'B. Renamed');
  assert.strictEqual(s.problem.group, undefined);
  assert.strictEqual(s.problem.memoryLimit, undefined);
  assert.strictEqual(s.timeLimit, 3000);
  assert.strictEqual(Object.values(s.results)[0].verdict, 'WA');
  log('settings saved; switching to the strict checker re-judged the test as WA');

  // 8. Custom template file + blank template
  const tpl = path.join(ws, 'my-template.cpp');
  fs.writeFileSync(tpl, '// ${problemName} | ${group}\nint main() {}\n');
  await api.send({ type: 'createProblem', form: { name: 'C. From My Template', group: 'Gym', language: 'cpp', folder: '', template: 'file', templatePath: tpl, tests: [] } });
  const fromTpl = path.join(ws, 'C_From_My_Template.cpp');
  await until(() => fs.existsSync(fromTpl), 'templated file');
  assert.strictEqual(fs.readFileSync(fromTpl, 'utf8'), '// C. From My Template | Gym\nint main() {}\n');
  await api.send({ type: 'createProblem', form: { name: 'D', language: 'cpp', folder: 'blank', fileName: 'd_solution.cpp', template: 'blank', tests: [] } });
  const blank = path.join(ws, 'blank', 'd_solution.cpp');
  await until(() => fs.existsSync(blank), 'blank file');
  assert.strictEqual(fs.readFileSync(blank, 'utf8'), '');
  log('custom template file and blank template work; custom file name respected');

  // 9. Custom checker: created from the template, decides the verdict (and shows its message)
  await vscode.window.showTextDocument(vscode.Uri.file(file));
  await until(() => api.viewState().fileName === 'A_Sum_Of_Pairs.cpp', 'back on problem A');
  await api.send({ type: 'createChecker' });
  const checkerFile = path.join(ws, 'A_Sum_Of_Pairs__checker.cpp');
  await until(() => fs.existsSync(checkerFile) && api.viewState().checker === 'custom', 'checker created');
  assert.strictEqual(api.viewState().checkerFile, 'A_Sum_Of_Pairs__checker.cpp');
  await vscode.commands.executeCommand('workbench.action.closeEditorsInOtherGroups');
  await vscode.window.showTextDocument(vscode.Uri.file(file));
  fs.writeFileSync(checkerFile, '#include <bits/stdc++.h>\nint main(int c, char **v) { std::cerr << "the checker says no"; return 1; }\n');
  await api.send({ type: 'runAll' });
  await until(() => !api.viewState().busy && Object.values(api.viewState().results).every((r) => r.verdict === 'WA'), 'checker says WA', 60000);
  assert.ok(Object.values(api.viewState().results).every((r) => r.message === 'Checker: the checker says no'));
  fs.writeFileSync(checkerFile, '#include <bits/stdc++.h>\nint main(int c, char **v) { std::cerr << "fine"; return 0; }\n');
  await api.send({ type: 'runAll' });
  await until(() => !api.viewState().busy && Object.values(api.viewState().results).every((r) => r.verdict === 'AC'), 'checker says AC', 60000);
  await api.send({ type: 'setChecker', mode: 'token' });
  log('custom checker: created from the template, its exit code and message decide the verdict');

  // 10. Asking which language to solve a received problem in
  const send = (p) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST' }, (res) => {
        res.resume();
        res.on('end', resolve);
      });
      req.on('error', reject);
      req.end(JSON.stringify(p));
    });
  await vscode.workspace.getConfiguration('cpforge').update('askLanguage', true, vscode.ConfigurationTarget.Workspace);
  await send({ name: 'E. Pick Me', group: 'Test Contest', url: 'https://example.com/problem/E', tests: [{ input: '1\n', output: '1\n' }] });
  await sleep(1500); // the language list is open
  await vscode.commands.executeCommand('workbench.action.quickOpenSelectNext'); // C++ (default) → C
  await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
  await until(() => fs.existsSync(path.join(ws, 'E_Pick_Me.c')), 'E_Pick_Me.c');
  assert.ok(!fs.existsSync(path.join(ws, 'E_Pick_Me.cpp')), 'only the picked language');
  // Contest view: problems of the same contest in this folder, with their last result.
  await until(() => api.viewState().fileName === 'E_Pick_Me.c' && api.viewState().contest, 'contest view');
  const contest = api.viewState().contest;
  assert.strictEqual(contest.group, 'Test Contest');
  const labels = contest.problems.map((x) => x.label);
  assert.ok(labels.includes('A') && labels.includes('E'), JSON.stringify(labels));
  assert.strictEqual(contest.problems.find((x) => x.label === 'A').verdict, 'AC', 'A was solved above');
  assert.ok(contest.problems.find((x) => x.label === 'E').current);
  assert.ok(typeof contest.started === 'number');
  await send({ name: 'F. Skip Me', tests: [{ input: '1\n', output: '1\n' }] });
  await sleep(1500);
  await vscode.commands.executeCommand('workbench.action.closeQuickOpen'); // Esc
  await sleep(500);
  assert.ok(!fs.readdirSync(ws).some((n) => n.startsWith('F_Skip_Me')), 'Esc creates nothing');
  log('received problems ask for the language; Esc skips the problem');

  // 11. The browser extension's popup asks whether VS Code is there
  const ping = (origin) =>
    new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/cpforge/ping', headers: { Origin: origin } }, (res) => {
          let d = '';
          res.on('data', (c) => (d += c));
          res.on('end', () => resolve({ status: res.statusCode, body: d }));
        })
        .on('error', reject);
    });
  const pong = await ping('chrome-extension://abcdefghijklmnop');
  assert.strictEqual(pong.status, 200);
  assert.strictEqual(JSON.parse(pong.body).ok, true);
  assert.strictEqual((await ping('https://example.com')).status, 403, 'web pages are refused');
  log('the browser extension can see VS Code; web pages cannot');

  // Automatic setup: the compilers on this computer are found, the setup command is registered.
  const found = await vscode.commands.executeCommand('cpforge._toolStatus');
  const cppTool = found.find((t) => t.id === 'cpp');
  assert.ok(cppTool && cppTool.ok, 'C++ compiler found');
  assert.ok((await vscode.commands.getCommands(true)).includes('cpforge.setup'), 'setup command registered');
  assert.deepStrictEqual(api.viewState().missingTools, [], 'nothing missing on this computer');
  log(`setup: ${found.filter((t) => t.ok).map((t) => t.version).join(' · ')} found; setup command ready`);

  // Algorithm library: an empty file gets a whole program; dependencies come first; `cpf` completes.
  const libFile = path.join(ws, 'Lib_Check.cpp');
  fs.writeFileSync(libFile, '');
  const libDoc = await vscode.workspace.openTextDocument(libFile);
  await vscode.window.showTextDocument(libDoc);
  await until(() => api.viewState().fileName === 'Lib_Check.cpp', 'library file in the panel');
  assert.strictEqual(api.viewState().library, true, 'panel shows the library button');
  await vscode.commands.executeCommand('cpforge._insertAlgorithm', libDoc.uri, 'two_sat');
  assert.match(libDoc.getText(), /^#include <bits\/stdc\+\+\.h>\nusing namespace std;\n\n\/\/ \[cpf\] scc:[^]*\n\/\/ \[cpf\] two_sat:[^]*\nint main\(\) \{/);
  await vscode.commands.executeCommand('cpforge._insertAlgorithm', libDoc.uri, 'dsu');
  const libText = libDoc.getText();
  assert.ok(libText.indexOf('[cpf] dsu:') > libText.indexOf('struct TwoSat') && libText.indexOf('struct DSU') < libText.indexOf('int main()'));
  await vscode.commands.executeCommand('cpforge._insertAlgorithm', libDoc.uri, 'scc');
  assert.strictEqual(libDoc.getText(), libText, 'inserting what is already there changes nothing');
  const mainLine = libDoc.getText().split('\n').findIndex((l) => l.includes('cin.tie(nullptr);')) + 1;
  await vscode.window.activeTextEditor.edit((e) => e.insert(new vscode.Position(mainLine, 0), '    cpfseg\n'));
  const cpfList = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', libDoc.uri, new vscode.Position(mainLine, 10));
  const cpfLabels = cpfList.items.map((i) => (typeof i.label === 'string' ? i.label : i.label.label));
  assert.ok(cpfLabels.includes('cpfsegtree') && cpfLabels.includes('cpflazy_segtree'), 'cpf completions: ' + cpfLabels.slice(0, 5).join(', '));
  await vscode.commands.executeCommand('workbench.action.files.revert');
  log('algorithm library: whole program for an empty file, dependencies first, no duplicates, cpf completions');

  // Interactive problem: the interactor template judges a binary search; the hint comes from the data.
  const iFile = path.join(ws, 'I_Guess.cpp');
  fs.writeFileSync(
    iFile,
    '#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long n;cin>>n;long long lo=1,hi=n;while(lo<hi){long long m=(lo+hi)/2;cout<<"? "<<m<<endl;string r;cin>>r;if(r=="="){lo=hi=m;break;}if(r=="<")hi=m-1;else lo=m+1;}cout<<"! "<<lo<<endl;}\n',
  );
  fs.writeFileSync(
    path.join(ws, '.cpforge', 'I_Guess.cpp.json'),
    JSON.stringify({ version: 1, name: 'I. Guess', interactive: true, complexity: { name: 'n', bound: 1e9 }, tests: [{ id: 'g1', input: '100 42\n', output: '' }, { id: 'g2', input: '1000 1\n', output: '' }] }),
  );
  await vscode.window.showTextDocument(vscode.Uri.file(iFile));
  await until(() => api.viewState().fileName === 'I_Guess.cpp', 'interactive problem in the panel');
  assert.strictEqual(api.viewState().interactorFile, null);
  assert.deepStrictEqual(api.viewState().hint, { size: 'n ≤ 10⁹', fits: 'O(√n)' });
  await vscode.commands.executeCommand('cpforge.createInteractor');
  const iInter = path.join(ws, 'I_Guess__interactor.cpp');
  await until(() => fs.existsSync(iInter) && api.viewState().interactorFile === 'I_Guess__interactor.cpp', 'interactor created');
  assert.strictEqual(api.viewState().fileName, 'I_Guess.cpp', 'the interactor maps back to the solution');
  await vscode.commands.executeCommand('workbench.action.closeEditorsInOtherGroups');
  await vscode.window.showTextDocument(vscode.Uri.file(iFile));
  await vscode.commands.executeCommand('cpforge.runAll');
  await until(() => {
    const x = api.viewState();
    return !x.busy && x.problem.tests.every((t) => x.results[t.id] && !['PENDING', 'RUNNING'].includes(x.results[t.id].verdict));
  }, 'interactive run', 60000);
  s = api.viewState();
  assert.deepStrictEqual(s.problem.tests.map((t) => s.results[t.id].verdict), ['AC', 'AC'], JSON.stringify(s.results));
  assert.match(s.results.g1.transcript, /^< 100\n> \? 50\n/);
  assert.match(s.results.g1.message, /found 42/);
  log(`interactive: judged by the interactor (${s.results.g1.transcript.split('\n').length} lines of conversation); hint ${s.hint.size} → ${s.hint.fits}`);

  // Two problems whose names are only a letter (titles in Japanese) stay in two files.
  await vscode.workspace.getConfiguration('cpforge').update('askLanguage', false, vscode.ConfigurationTarget.Workspace);
  const post = (body) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST' }, (res) => {
        res.resume();
        res.on('end', resolve);
      });
      req.on('error', reject);
      req.end(JSON.stringify(body));
    });
  // A page without a title gives only the letter.
  const jp = (contest) => ({ name: 'A', group: `AtCoder ${contest}`, url: `https://atcoder.jp/contests/${contest}/tasks/${contest}_1?lang=en`, tests: [{ input: `${contest}\n`, output: '1\n' }] });
  await post(jp('abc001'));
  await until(() => api.viewState().fileName === 'A.cpp', 'first letter-only problem');
  await post(jp('abc002'));
  await until(() => api.viewState().fileName === 'A_2.cpp', 'second one in its own file');
  const a1 = JSON.parse(fs.readFileSync(path.join(ws, '.cpforge', 'A.cpp.json'), 'utf8'));
  const a2 = JSON.parse(fs.readFileSync(path.join(ws, '.cpforge', 'A_2.cpp.json'), 'utf8'));
  assert.deepStrictEqual([a1.url, a1.tests[0].input, a2.url, a2.tests[0].input], ['https://atcoder.jp/contests/abc001/tasks/abc001_1', 'abc001\n', 'https://atcoder.jp/contests/abc002/tasks/abc002_1', 'abc002\n']);
  // The same problem again updates its own file, even with its title now in Japanese; a Competitive Companion link with an import token is cleaned.
  await post({ ...jp('abc001'), name: 'A - 積雪深差', url: `https://atcoder.jp/contests/abc001/tasks/abc001_1#cpforge-import=${'0'.repeat(32)}:27121` });
  await until(() => api.viewState().problem?.name === 'A - 積雪深差', 'same problem, same file');
  assert.strictEqual(api.viewState().fileName, 'A.cpp');
  assert.ok(!fs.existsSync(path.join(ws, 'A_3.cpp')) && !fs.existsSync(path.join(ws, 'A_abc001.cpp')));
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(ws, '.cpforge', 'A.cpp.json'), 'utf8')).url, 'https://atcoder.jp/contests/abc001/tasks/abc001_1');
  // A new problem with a Japanese title: the letter and the contest.
  await post({ ...jp('abc003'), name: 'A - 予約' });
  await until(() => api.viewState().fileName === 'A_abc003.cpp', 'Japanese title named by its contest');
  log('names: another problem gets its own file (A_2.cpp), the same one reuses it in any language, a Japanese title becomes A_abc003; links are cleaned');

  // Problems sent from their page in the browser (CP Forge Submit's button): one, then a whole contest.
  const page = (body, origin = 'chrome-extension://cpforge') =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/cpforge/page', headers: { 'Content-Type': 'application/json', Origin: origin } }, (res) => {
        let t = '';
        res.on('data', (c) => (t += c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(t || '{}') }));
      });
      req.on('error', reject);
      req.end(JSON.stringify(body));
    });
  const cfPage = (letter, title, input) =>
    `<table><tr><th class="left"><a href="/gym/422752">Beginners Contest</a></th></tr></table><div class="problem-statement"><div class="header"><div class="title">${letter}. ${title}</div>` +
    `<div class="time-limit"><div class="property-title">ограничение по времени на тест</div>1 секунда</div><div class="memory-limit"><div class="property-title">ограничение по памяти на тест</div>256 мегабайт</div></div>` +
    `<div class="input"><pre>${input}</pre></div><div class="output"><pre>3</pre></div></div>`;
  let r = await page({ url: 'https://codeforces.com/gym/422752/problem/B', html: cfPage('B', 'Димаш и его работа', '6\n5 4 5 6 1 3') });
  assert.deepStrictEqual([r.status, r.body.name], [200, 'B. Димаш и его работа']);
  await until(() => api.viewState().fileName === 'B_Dimash_i_ego_rabota.cpp', 'sent problem created');
  s = api.viewState();
  assert.deepStrictEqual([s.problem.group, s.problem.timeLimit, s.problem.memoryLimit, s.problem.tests[0].input], ['Beginners Contest', 1000, 256, '6\n5 4 5 6 1 3\n']);
  // The same problem from its English page: still the same file, now with the English name.
  r = await page({ url: 'https://codeforces.com/gym/422752/problem/B?locale=en', html: cfPage('B', 'Dimash and his work', '6\n5 4 5 6 1 3') });
  assert.strictEqual(r.status, 200);
  await until(() => api.viewState().problem?.name === 'B. Dimash and his work', 'English page of the same problem');
  assert.strictEqual(api.viewState().fileName, 'B_Dimash_i_ego_rabota.cpp');
  assert.ok(!fs.existsSync(path.join(ws, 'B_Dimash_and_his_work.cpp')));
  const batch = { id: 'e2e-contest', size: 2 };
  await page({ url: 'https://codeforces.com/gym/422752/problem/C', html: cfPage('C', 'Первая', '1'), batch });
  await page({ url: 'https://codeforces.com/gym/422752/problem/D', html: cfPage('D', 'Вторая', '2'), batch });
  await until(() => fs.existsSync(path.join(ws, 'C_Pervaya.cpp')) && fs.existsSync(path.join(ws, 'D_Vtoraya.cpp')), 'whole contest created');
  // Not from a web page, not another site, not a page without a problem.
  assert.strictEqual((await page({ url: 'https://codeforces.com/gym/422752/problem/E', html: cfPage('E', 'x', '1') }, 'https://evil.example')).status, 403);
  assert.strictEqual((await page({ url: 'https://example.com/problem/1', html: '<p>x</p>' })).status, 400);
  r = await page({ url: 'https://codeforces.com/gym/422752/problem/F', html: '<p>Just a moment...</p>' });
  assert.strictEqual(r.status, 422);
  log('problems sent from the browser: one (Russian page, limits read), the same in English keeps its file, a whole contest, and the refusals');

  log('ALL E2E CHECKS PASSED');
};
