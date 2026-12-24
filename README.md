<div align="center">

<img src="media/logo.png" width="96" alt="CP Forge logo">

# CP Forge

**A competitive programming judge inside VS Code.**<br>
Receive problems from your browser, run them against the sample tests, and see exactly which line is wrong.

[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-Install-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=cpforge.cp-forge)
[![CI](https://github.com/nihansakib/cp-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/nihansakib/cp-forge/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/nihansakib/cp-forge?color=ff8a1f)](https://github.com/nihansakib/cp-forge/releases/latest)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.85-2f86f5?logo=visualstudiocode&logoColor=white)](https://code.visualstudio.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-3ddc97)](LICENSE)
![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-a78bfa)

[**Install**](https://marketplace.visualstudio.com/items?itemName=cpforge.cp-forge) · [Download](https://github.com/nihansakib/cp-forge/releases/latest) · [Quick start](#quick-start) · [Features](#features) · [Architecture](docs/ARCHITECTURE.md) · [Development](#development)

<img src="docs/images/demo.gif" width="860" alt="CP Forge in VS Code: Run All finds a wrong answer on test 3, the int is changed to long long, and every test passes">

</div>

<table>
<tr>
<td width="33%" valign="top"><b>Judge in one keystroke</b><br>Ctrl+Alt+R compiles and runs every test, with the time, the peak memory and the exact line that is wrong.</td>
<td width="33%" valign="top"><b>Problems from 10+ judges</b><br>Sent by Competitive Companion or pasted as a link: Codeforces, AtCoder, CodeChef, CSES, LeetCode and more.</td>
<td width="33%" valign="top"><b>Interactive and special judges</b><br>testlib checkers and interactors work as they are, and the conversation is shown line by line.</td>
</tr>
<tr>
<td valign="top"><b>Complexity hint</b><br><code>n ≤ 2·10⁵ → O(n log n)</code>, read from the problem's constraints.</td>
<td valign="top"><b>62 tested snippets</b><br>From segment trees to NTT, each checked against a brute force and inserted with what it needs.</td>
<td valign="top"><b>Private by design</b><br>No telemetry, no account, a loopback-only listener, and nothing installed without your click.</td>
</tr>
</table>

## Features

<img src="docs/images/panel.png" width="820" alt="The CP Forge panel in the dark and light themes: a contest strip, the problem with its complexity hint, Run All, and a wrong answer with the wrong line highlighted">

**Judge**

- Verdicts AC / WA / TLE / RE / MLE / OLE / CE, with **peak memory** for every test and MLE against the problem's memory limit
- **Wrong lines highlighted**, plus missing lines; debug output (`cerr`) shown apart from your answer
- **Compile errors as red squiggles** in the editor
- **Sanitize mode**: AddressSanitizer + UBSan + STL debug checks, with a readable cause (`vector[] index out of bounds`, `division by zero (at a.cpp:9:14)`)
- Runtime errors explained: SIGSEGV, SIGFPE, Windows crash codes, Python and Java exceptions
- Checkers: tokens, tokens ignoring case (`YES` = `yes`), exact lines, floating point with epsilon
- **Custom checkers** for problems with many correct answers and **interactive problems** judged with an interactor; testlib (Codeforces / Polygon) checkers and interactors work as they are

**Problems**

- Receive problems from [Competitive Companion](https://github.com/jmerle/competitive-companion) (Codeforces, AtCoder, CodeChef, …), a whole contest at once
- **Import by link or ID** without a browser extension: Codeforces, AtCoder, CodeChef, CSES, LeetCode, Baekjoon, Toph, Kattis, Timus, yukicoder
- **LeetCode** problems run locally in C++ and Python: the examples call your `Solution` and are judged like any test
- **Contest view**: every problem of the contest with its last result, and the time since it began
- **Complexity hint** from the constraints: `n ≤ 2·10⁵ → O(n log n)`
- **Submit** from VS Code: runs the tests, submits in your browser and shows the verdict (Codeforces, AtCoder, CSES)

**Speed**

- **Parallel tests**: several tests at once; close calls to the time limit are measured again alone
- **Compiled before you click Run**: saving (or opening) a problem compiles it in the background, so Run only runs the tests (about 0.02–0.07 s instead of 1.2–1.3 s on a Mac)
- Compile cache, and a **precompiled `<bits/stdc++.h>`**: a small solution compiles in ~0.1 s instead of ~0.5 s
- **Big tests**: 20 MB outputs compared in ~0.1 s, a wrong line found in milliseconds, big tests kept in files of their own, tests added straight from files
- **GCC on macOS**: uses Homebrew's GNU g++ when installed, like the judges (`cin` ~30× faster than Apple clang's, pb_ds `ordered_set` works)
- macOS: `<bits/stdc++.h>` works on Apple clang, 512 MB stack for deep recursion, first-run delay removed so times are accurate

**Languages and setup**

- C++, C, Python, Java, Kotlin, Rust, Go, JavaScript, and any language you configure
- **Automatic setup** on Windows, macOS and Linux: finds your compilers and installs the missing ones in one click (winget, Homebrew, apt, dnf, pacman…)
- **Algorithm library**: 49 C++ and 13 Python snippets (segment trees, DSU, flows, LCA / HLD, suffix array, NTT, Miller-Rabin, convex hull…), inserted by a click or by typing `cpf`

## Quick start

<img src="docs/images/welcome.png" align="right" width="300" alt="CP Forge's welcome screen in the sidebar">

1. Install CP Forge from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cpforge.cp-forge): in VS Code open the Extensions view, search **CP Forge** and click **Install** (or run `code --install-extension cpforge.cp-forge`). You can also download `cp-forge-<version>.vsix` from the [latest release](https://github.com/nihansakib/cp-forge/releases/latest) and use **⋯** → **Install from VSIX…**. It checks this computer by itself: if a C++ compiler (or your default language) is missing, click **Install** and it is installed for you (see [Automatic setup](#automatic-setup)).
2. Install the [Competitive Companion](https://github.com/jmerle/competitive-companion) browser extension, and open a folder in VS Code.
3. On a problem page, click the green **+** of Competitive Companion. VS Code asks which language you will solve it in (the last one you picked is first; press Enter for it, Esc to skip the problem). CP Forge then creates an empty `A_Problem_Name.cpp` (or `.py`, …), saves the samples, and opens it. A whole contest sent at once is asked about once.
4. Write your solution and press **Ctrl+Alt+R** (or **Run All** in the CP Forge sidebar).

No browser extension? Click **Create Problem**, paste the problem link (or type its ID, like `4A` or `abc300_a`) under **Import from a site**, and click **Import**.

You can also open any solution file and add testcases by hand with **+ Test**.

<br clear="right">

## Import from a site

At the top of **Create Problem** (or run *CP Forge: Import Problem from a Site*), pick a site and paste a link or type the problem's ID. A pasted link picks its site by itself. **Import** reads the name, contest, link, limits and samples into the form; look them over, pick the language, and click **Create problem**. Press **Enter** in the link box to import.

Statements in **any language** work (Russian, Chinese, Japanese, Spanish, Vietnamese…): limits are read in any unit (`2 секунды`, `1 秒`), interactive problems are recognized by their *Interaction* section in any language, and file names stay readable: `B_Dimash_i_ego_rabota.cpp` for a Russian title, `A_abc001.cpp` for a Japanese one (the letter and the contest). The same problem sent again in another language updates the file it already has.

| Site | Example ID | |
|---|---|---|
| Codeforces (contests, gym, groups) | `4A`, `1900/B` | Imported (see *Browser checks* below) |
| AtCoder | `abc300_a`, `abc300 a` | Imported |
| CodeChef | `FLOW001`, `START100A/ABC` | Imported (CodeChef does not publish a memory limit) |
| CSES | `1068` | Imported |
| Toph | `add-them-up` | Imported |
| Kattis | `different` | Imported |
| Timus | `1000` | Imported |
| yukicoder | `3` | Imported |
| LeetCode | `two-sum`, `1` | Imported, with a local runner for C++ and Python (see below) |
| Baekjoon | `1000` | Imported |
| LightOJ, SPOJ, Virtual Judge, HackerRank, HackerEarth, UVa, DMOJ, Eolymp, beecrowd, Luogu, USACO, Aizu, Library Checker, AcWing, NowCoder, LibreOJ, UOJ, TLX, Hydro, PTA, CodeDrills | link or ID | Opened in your browser |

**Browser checks.** Codeforces (and now and then AtCoder or CSES) sometimes shows programs a "verify you are a browser" page instead of the problem, and private gyms and group contests only show the problem to a signed-in browser. CP Forge never answers or works around that check. Instead it asks your browser:

1. With the **CP Forge Submit** browser extension (see [Submit](#submit)) running, the extension gets the page in the background, with your browser's own sign-in and checks, and the form in VS Code is filled in. **No tab opens.**
2. If the site wants its check done by hand, the extension opens the page. Once the check is done and the problem shows, it goes to VS Code, the tab closes, and VS Code comes back to the front.
3. Without the extension, Import asks again twice, a few seconds apart (the check comes and goes), then opens the problem in your browser. Click Competitive Companion's green **+** there.

The sites in the last row block programs that are not browsers, or build their pages with JavaScript. CP Forge does not try to get around that: it opens the problem in your browser, and the green **+** of Competitive Companion sends it to CP Forge as usual. Any other link is opened the same way. (GeeksforGeeks, TopCoder and Codewars are not supported: Competitive Companion does not read them either.)

### LeetCode

LeetCode problems are functions (`class Solution { vector<int> twoSum(...) }`), not programs that read input. For C++ and Python, the new file holds LeetCode's code template and, below it, a small **local runner**: it reads each example (one argument per line, as LeetCode shows them), calls your function and prints the result the way LeetCode does (`[0,1]`, `"abc"`, `true`, `2.00000`), so **Run All** judges the examples. Linked lists, binary trees, in-place answers and design problems (`LRUCache` with `["LRUCache","put","get"]`) work too.

The runner is marked *CP Forge local runner* and is not part of your answer: in C++ it sits inside `#ifdef LOCAL` (LeetCode does not define it), in Python it only runs under CP Forge, and **Submit** copies your code without it. Problems that accept answers in any order may show a wrong answer locally when your order differs. Premium problems cannot be imported. In other languages you get LeetCode's template without a runner.

Interactive problems are imported too; judge them with an interactor (see [Interactive problems](#interactive-problems)).

## Submit

Click **Submit to Codeforces** (or AtCoder, CSES…) under **Run All**, or run *CP Forge: Submit Solution*:

1. CP Forge runs every test. If one fails, nothing is submitted (you can still choose **Submit anyway**).
2. It opens the site's submit page in your browser. The **CP Forge Submit** browser extension picks the problem and the language, puts your code in and clicks Submit, using your logged-in account in that browser.
3. The extension follows the verdict on the site's submissions page and sends it back: the panel shows *Running on test 5*, then *Accepted · 46 ms* or *Wrong answer on test 3*, with a link to the submission.

**Install the browser extension once** (Chrome, Edge, Brave): open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the folder that *CP Forge: Install the Browser Extension* shows (or click **Browser** at the bottom of the panel). That folder keeps its place when CP Forge updates. After an update, click the extension's reload button on `chrome://extensions`. Links from VS Code must open in that browser, so it should be your default browser. The dot next to **Browser** at the bottom of the panel turns green while the extension is connected. `npm run package:browser` builds `cp-forge-submit-<version>.zip` for the Chrome Web Store and `cp-forge-submit-<version>-firefox.zip` for Firefox.

**Send problems from the browser.** On a Codeforces, AtCoder or CSES problem page, the extension shows a **Send to VS Code** button (bottom right, while VS Code is open). It sends the problem with its name, limits and samples, in whatever language the page is in, and VS Code opens it like a problem from Competitive Companion.

- **Whole contest**: sends every problem of the contest, one page after another. VS Code asks for the language once.
- On a contest's problem list, the button reads **Send all N problems**.
- The same buttons are in the extension's popup, and **Alt+Shift+F** sends the problem from the keyboard (change it on `chrome://extensions/shortcuts`).
- Pages are read with your browser's own sign-in, so private gyms and group contests work.
- The button can be turned off in the popup's settings.

It also brings problems back from the browser when a site asks CP Forge for a browser check (see [Import from a site](#import-from-a-site)). Its toolbar icon shows the verdict of the submission in that tab (`…` while judging, then `AC`, `WA`, `TLE`…), and its popup says whether VS Code is reachable and how the last submission went. It waits for submit pages that build their form late, and follows the verdict as the page updates it.

| Site | Submit | Verdict in VS Code |
|---|---|---|
| Codeforces (contests, problemset, gym, groups) | automatic | ✓ |
| AtCoder | automatic | ✓ |
| CSES | automatic | ✓ |
| CodeChef, Kattis, Timus, yukicoder, others | the submit page opens; the code is on the clipboard, paste it | on the site |

- Log in to the site in your browser first. If the site shows a CAPTCHA or a "verify you are human" check, do it yourself and click Submit; the verdict is still followed.
- The language is chosen to match your file: the newest C++ for `.cpp`, Python 3 for `.py`, and so on. Pick another with `cpforge.submitLanguage`, e.g. `{ "python": "PyPy" }`.
- The code is always copied to the clipboard too, so you can paste it by hand when something on the page changed.
- The extension talks only to CP Forge on `127.0.0.1`; CP Forge refuses requests from web pages. The one-time code in the link (`#cpforge=…`) is never sent to the site.

## Custom checker

For problems that accept more than one answer ("print any of them"), pick **Custom checker** in the checker list and click **Create checker**. CP Forge writes `<name>__checker.cpp` from a template and opens it; as it is, it compares tokens like the default checker, and a commented example shows how to check "any valid answer" instead.

The checker runs as `checker <input> <your output> <expected output>`: exit code 0 means accepted, 1 wrong answer (2: presentation error, 3: the checker failed), and what it prints to stderr is shown next to the verdict. That is testlib's convention, so checkers from Codeforces or Polygon that use `testlib.h` work as they are (put `testlib.h` next to the checker). Tests without an expected output are judged too: the checker can verify the answer from the input alone.

## Interactive problems

<img src="docs/images/interactive.png" align="right" width="320" alt="An interactive problem judged by its interactor, with the conversation shown line by line">

In an interactive problem your program talks with the judge's program, the *interactor*: it asks, reads the answer, asks again. Problems marked interactive (on import, or from Competitive Companion) show **Create interactor**, which writes `<name>__interactor.cpp` (*CP Forge: Create Interactor* does it for any problem). The template is a working "guess the number" interactor, so you only change the rules.

While that file exists, every test is run with it: the test's **Input** is given to the interactor (for example the hidden number), and the interactor decides the verdict. The interactor runs as `interactor <input file> <output file> <answer file>`, with exit code 0 for accepted, 1 wrong answer, 3 when the interactor itself fails, and its stderr shown with the verdict: testlib's convention, so interactors from Codeforces or Polygon that use `testlib.h` work as they are. Each test shows the conversation, `→` for what your program printed and `←` for the interactor's answers. A program that waits for an answer while the interactor waits too gets a time limit with a reminder to flush (`endl`, `fflush(stdout)`, `print(..., flush=True)`).

<br clear="right">

## Complexity hint

Under the problem's name, a line like `n ≤ 2·10⁵ → O(n log n)` says which complexity fits the constraints: the biggest size in the statement (`n`, `m`, `q`, `|s|`, `nums.length`…, not the number of test cases or values like `a_i`), with the usual table (`n ≤ 20`: 2ⁿ, `n ≤ 500`: n³, `n ≤ 5000`: n², `n ≤ 10⁶`: n log n…). Imported problems get it from the page they were imported from. For problems from Competitive Companion, which sends no statement, CP Forge reads the problem page once in the background, the same way Import does; when the site does not allow that (a browser check), there is simply no hint. Turn it off with `cpforge.complexityHint`.

## Contest view and speed

- **Contest view**: when several problems of the same contest are in one folder (Competitive Companion sends a whole contest at once), a row at the top of the panel lists them, A, B, C…, each colored by its last **Run All** (green: all passed, red: wrong answer, …), with the time since the first one arrived. Click one to open it.
- **Compile ahead** (`cpforge.compileAhead`): when you save or open a problem's solution, CP Forge compiles it in the background, and on macOS and Windows also runs the new program once, since the system checks every new program the first time it runs (0.3–1 s). Run then starts the tests at once. Run right after saving waits for that build instead of compiling twice; a newer save stops an older build; only one file is compiled at a time. Compile errors show in the editor when you save. A few seconds after VS Code starts, C++'s header checks and precompiled header are made ready too.
- **Fast compile**: C++ solutions that include `<bits/stdc++.h>` use a precompiled copy of it, built once per compiler and flags (`cpforge.fastCompile`). It is only used when your file includes `<bits/stdc++.h>` itself, so a missing `#include` still fails as it would on the judge. While the copy is first being built, compiling goes on without it.
- **Parallel tests**: tests run several at a time (`cpforge.parallelTests`, by default half of the CPU cores, at most 4). A test that comes close to the time limit is run again on its own, so the time you see is not slowed down by the others.

## Big tests and the compiler

- **GCC on macOS**: Apple clang's `cin` reads numbers about 15–30 times slower than the GCC that Codeforces uses (2 million numbers: 2.6 s against 0.07 s), so a solution can look like a TLE on a Mac and pass on the judge. When Homebrew's GNU g++ is installed (`brew install gcc`), CP Forge compiles C++ with it (`cpforge.cppCompiler`: `auto`); it also has `<bits/stdc++.h>` and pb_ds (`ordered_set`). The panel shows which one is used (*C++ · GCC 16*). Sanitize builds still use Apple clang, which has the sanitizers. With Apple clang, a TLE of a solution that uses `cin` says so.
- **Big outputs**: outputs are compared in place, without splitting them into millions of pieces: 20 MB in about 0.1 s. On a wrong answer only the part of the output the panel shows is marked, so it is found in milliseconds.
- **Big tests**: inputs or outputs over 256 KB are kept in files of their own next to the problem (`.cpforge/<file>.data/`), and only rewritten when they change: editing a small test of a problem with 50 MB of tests saves instantly.
- **Tests from files**: the file button next to **+ Test** (or *CP Forge: Add Testcase from Files*) takes the input, and optionally the expected output, from files: for inputs too big to paste.

## Algorithm library

Click the **book** button next to **+ Test** (or press **Ctrl+Alt+L**, or right-click → *CP Forge: Insert Algorithm…*) and search: `segment tree`, `dsu`, `rmq`, `lca`, `ntt`, `convex hull`… In the editor, typing `cpf` offers the same list (`cpfdsu`, `cpfsegtree`…).

The code goes where it compiles: after your `#include`s, `using`s, `#define`s and constants (or your Python imports), and after library code inserted before, so a solve function above `main` can use it. Whatever it needs comes too, first (2-SAT brings strongly connected components, Kruskal brings DSU, NTT brings the modular integer), and nothing is inserted twice. An empty file gets a whole program; a C++ file without includes gets `<bits/stdc++.h>` and `using namespace std;`. Each snippet starts with a `// [cpf] <name>` line and a line on how to use it.

**C++ (49)**

- **Data structures**: segment tree (with `max_right`), lazy segment tree, Fenwick tree (also range add / range sum), sparse table, DSU, DSU with rollback, ordered set (pb_ds), implicit treap, Li Chao tree, binary trie (max / min XOR), persistent segment tree, Mo's algorithm, coordinate compression
- **Graphs**: Dijkstra, 0-1 BFS, topological sort, strongly connected components, 2-SAT, bridges and articulation points, LCA, heavy-light decomposition, centroid decomposition, max flow (Dinic), min-cost max flow, bipartite matching (Hopcroft-Karp), minimum spanning tree (Kruskal)
- **Strings**: KMP, Z-function, Manacher, string hashing, suffix array + LCP, Aho-Corasick
- **Math**: modular integer, combinatorics, sieve (factorize, divisors, phi), extended GCD / inverse / CRT, Miller-Rabin + Pollard rho, NTT, FFT, matrix power, Gaussian elimination mod p, XOR basis
- **Geometry**: points, convex hull, polygon area, point in polygon, segment intersection
- **Other**: longest increasing subsequence, fast I/O, `dbg(...)` (prints variables and containers to stderr only when run in CP Forge, nothing on the judge), anti-hack hash for `unordered_map`, random numbers

**Python (13)**: DSU, Fenwick tree, segment tree, sparse table, Dijkstra, LCA, topological sort, KMP, Z-function, combinatorics, sieve, fast input, and `bootstrap` for deep recursion without a stack overflow.

Every snippet is compiled with `-Wall` without a warning, on Apple clang and on GCC, and checked against a slow, obviously correct version on thousands of random cases (`npm test`). They need C++17 and the GCC / clang built-ins every judge has (`__int128`, `__builtin_clz`); only the ordered set needs GCC itself (pb_ds), and with Apple clang CP Forge says so before inserting it.

## Create your own problem

Click **Create Problem** at the top of the sidebar (or the **+** in the panel's title bar, or run *CP Forge: Create Problem*). The form lets you set:

- **Name, contest, link and language**
- **Time limit, memory limit and checker**
- **Testcases**: as many input / expected output pairs as you want

The file is named after the problem (`A. Watermelon` → `A_Watermelon.cpp`) and starts empty (or from your `cpforge.templates` file, if you set one). It goes in the folder of the problem you have open, otherwise in `cpforge.problemsFolder` (the workspace by default). The path is shown under the button. Your code is never overwritten: if the file already exists, CP Forge asks before replacing only its problem details and testcases.

Click the **settings** icon next to *Create Problem* to change the name, link, limits or checker of the current problem later. Keyboard: **Ctrl/Cmd+Enter** saves the form, **Esc** closes it.

> CP Forge listens on port **27121**, the same port as the *cph* extension. Disable cph, or set `cpforge.port` to another port and add it under **Custom ports** in Competitive Companion's settings.

## Settings

| Setting | Default | |
|---|---|---|
| `cpforge.port` | `27121` | Competitive Companion port |
| `cpforge.timeLimit` | `2000` | Default time limit (ms); received problems use their own |
| `cpforge.checker` | `token` | `token`, `nocase`, `exact`, `float` |
| `cpforge.floatEpsilon` | `1e-6` | Absolute or relative error for `float` |
| `cpforge.defaultLanguage` | `cpp` | Listed first when a problem arrives |
| `cpforge.askLanguage` | `true` | Ask which language to use when a problem arrives from Competitive Companion (off: always `defaultLanguage`) |
| `cpforge.problemsFolder` | workspace | Where received problems are saved |
| `cpforge.groupByContest` | `false` | One folder per contest |
| `cpforge.templates` | none (empty file) | `{ "cpp": "~/cp/template.cpp" }`. Placeholders: `${problemName}` `${url}` `${group}` `${date}` `${time}` |
| `cpforge.languages` | built-in | Override commands, e.g. `{ "cpp": { "compile": ["g++-14", "-std=c++20", "-O2", "${file}", "-o", "${exe}"] }, "python": { "run": ["pypy3", "${file}"] } }` |
| `cpforge.measureMemory` | `true` | Peak memory (macOS / Linux) |
| `cpforge.autoCollapseAccepted` | `true` | Collapse passing tests |
| `cpforge.runOnSave` | `false` | Run all tests on save |
| `cpforge.cppCompiler` | `auto` | `auto`: Homebrew's GNU g++ on macOS when installed; `default`: plain `g++`; or a compiler path |
| `cpforge.compileAhead` | `true` | Compile in the background on save and open, so Run only runs the tests |
| `cpforge.fastCompile` | `true` | Precompiled `<bits/stdc++.h>` for C++ |
| `cpforge.parallelTests` | `0` | Tests at the same time (0: half the cores, at most 4; 1: one at a time) |
| `cpforge.complexityHint` | `true` | Show the complexity that fits the constraints (reads the problem page once for Competitive Companion problems) |
| `cpforge.submitLanguage` | newest C++, Python 3… | Language on the submit page, e.g. `{ "python": "PyPy" }` |

Testcases are stored next to your code in `.cpforge/<file>.json`.

C/C++ is compiled with `-DLOCAL`, so `#ifdef LOCAL` debug code only runs on your machine.

## Automatic setup

On a new computer CP Forge sets itself up:

1. **It looks for your compilers**: on `PATH`, and also where installers put them (winget, MSYS2, WinLibs, python.org, Adoptium, Homebrew, rustup, Go…). A compiler found there is used right away, without restarting VS Code or editing `PATH`.
2. **If something is missing, the setup dialog opens by itself** the first time CP Forge starts on that computer: one click on **Install**, and the system's package manager installs it in a terminal, so you see every step:

   | | Installs with | C / C++ | Python | Java, Kotlin, Rust, Go, Node.js |
   |---|---|---|---|---|
   | Windows | winget | GCC (WinLibs MinGW-w64) | Python 3.13 | Temurin JDK, Go, Node.js (others: download page) |
   | macOS | Apple's command line tools, Homebrew | Apple clang + GNU g++ | python3 | Homebrew |
   | Linux | apt, dnf, yum, pacman, zypper, apk | build-essential / gcc-c++ | python3 | the distribution's packages |

3. **It notices when the install is done** and tells you, with no reload.

Details per system:

- **Windows**: without winget (some Windows 10 computers), the dialog opens Microsoft's free *App Installer* in the Store; CP Forge notices when winget arrives and goes on by itself. winget may show its own permission prompt.
- **macOS**: without Apple's command line tools, their installer window opens first; without Homebrew, it is installed too (it asks for your Mac password).
- **Linux**: the terminal asks for your password (`sudo`). The commands never stop at a question, and work on a fresh system whose package lists were never downloaded (new installs, containers). As `root` (containers, WSL), no `sudo` is used.
- **Several computers**: each one sets itself up. Settings that hold paths (`cpforge.languages`, `cpforge.cppCompiler`, `cpforge.problemsFolder`, `cpforge.templates`) are not carried to your other computers by Settings Sync, so a Windows path never breaks your Mac.

Run **CP Forge: Set Up This Computer** at any time to see what is installed and pick more languages. If a run says a compiler is missing, CP Forge looks for it again (and runs again if it is there now) or offers to install it. A banner in the panel shows what is missing. Nothing is installed without your click; the exact commands are shown first. If you close the dialog, CP Forge asks again later with a notification (*Don't ask again* stops it).

The **Get started with CP Forge** walkthrough (opened once after installing, or from *Help → Welcome*) also links Competitive Companion and the submit extension.

## Platforms

CP Forge runs wherever desktop VS Code runs. It needs the compilers of the languages you use on that machine; run **CP Forge: Doctor** from the command palette to see what it found.

| | macOS (Apple Silicon and Intel) | Windows 10 / 11 | Linux |
|---|---|---|---|
| C++ compiler | Xcode command line tools (`xcode-select --install`); `brew install gcc` for GNU g++ (recommended) | MinGW-w64 g++ ([MSYS2](https://www.msys2.org) or [WinLibs](https://winlibs.com)), its `bin` folder on `PATH` | `sudo apt install build-essential` (or your distribution's `gcc`/`g++`) |
| Python | `python3` | `python` ([python.org](https://www.python.org), with *Add to PATH*) | `python3` |
| Peak memory and MLE | ✓ | — (not measured) | ✓ with `/usr/bin/time` (`sudo apt install time`) |
| Stack for deep recursion | 512 MB | 256 MB | unlimited (or the hard limit) |
| Sanitize | ✓ (Apple clang) | — (MinGW has no AddressSanitizer) | ✓ |
| Runtime errors explained | signals (SIGSEGV, SIGFPE…) | Windows crash codes (`0xC0000005` access violation, `0xC00000FD` stack overflow…) | signals |

**Remote and other editors**

- **WSL, Remote SSH, Dev Containers**: CP Forge runs on the remote machine, next to your code and its compilers. Competitive Companion reaches it through VS Code's port forwarding: if port 27121 does not appear in the **Ports** view by itself, forward it there. Import by link works without it.
- **VSCodium, Cursor, Windsurf** and other VS Code based editors install the same `.vsix` (Extensions view → **⋯** → **Install from VSIX…**).
- Browser-only VS Code (vscode.dev) is not supported: it cannot run compilers.

**Browser extension** (CP Forge Submit): Chrome, Edge, Brave, Opera, Vivaldi (version 121 or newer) and Firefox 128 or newer (the `-firefox.zip` of a release).

**Apple Silicon**: integer division by zero does **not** crash on ARM; it silently gives 0, while Codeforces (x86) gives a runtime error. Turn on **Sanitize** to catch it.

## Security and privacy

- **Nothing leaves your machine** except the requests to the problem site you import from. No telemetry, no account, no server of ours.
- **The local port is not on the network.** The Competitive Companion listener binds to `127.0.0.1` and `::1` only, so other computers cannot reach it and no firewall prompt appears.
- **Web pages cannot use it.** Requests that carry a web page's `Origin` are refused; only browser extensions and local tools are accepted. Requests whose `Host` is not `localhost` / `127.0.0.1` are refused too, which stops DNS rebinding.
- **Incoming problems are checked**: names, limits and tests must have the right types and sizes before anything is written to disk; file names are cleaned so a problem name cannot point outside the folder.
- **Submitting never touches your password or cookies.** The browser extension fills in the submit form in your own logged-in tab. Each submission has a random 128-bit token that expires after 30 minutes, and the extension only talks to `127.0.0.1` and the judge sites it supports.
- **Restricted Mode**: in a folder you have not trusted, CP Forge does not compile or run anything, and workspace settings that name commands (`cpforge.languages`, `cpforge.cppCompiler`, templates…) are ignored until you trust it.
- **Links**: only `http(s)` links are opened from problem data.
- Temporary files go into a private folder (`0700`) that is removed when VS Code exits.

Found a security problem? Please report it privately through <https://nihansakib.com> (details in `SECURITY.md` in the source code), not in a public issue.

## Engineering

What is under the hood, for the curious (the full tour, with a diagram, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- **TypeScript, no runtime dependencies.** About 6,000 lines in `src/` (21 modules), plus a dependency-free webview UI (`media/panel.js`, `panel.css`) and a small browser extension for submitting (`browser/`). Nothing is downloaded at run time.
- **A real judge.** Programs run in their own process group with a hard time limit, an output limit and peak memory measured through `/usr/bin/time` (macOS / Linux); Windows crash codes and Unix signals are translated into readable causes; outputs of tens of megabytes are compared in place in about 0.1 s.
- **Interactive problems** join the solution and the interactor with pipes in both directions, record the conversation, and tell a wrong answer from a deadlock (missing flush) or a solution that never exits. testlib checkers and interactors work unchanged.
- **Security first.** The Competitive Companion listener only binds to loopback and refuses web origins and DNS rebinding; nothing runs in Restricted Mode; the webview has a strict Content Security Policy; site imports never work around bot checks. See [SECURITY.md](SECURITY.md).
- **Tested.** `npm test` runs the judge, the checkers, the site importers (offline, on sample pages), the interactive runner, the complexity parser, and every one of the 62 library snippets against a brute force on random cases, with Apple clang and GCC. `npm run test:e2e` drives the extension inside a real VS Code instance end to end. CI runs on Windows, macOS and Linux.
- **Cross-platform setup.** Compilers are found where winget, MSYS2, Homebrew, python.org or rustup put them, and missing ones are installed with the system's package manager after one click.

## Development

```sh
npm install
npm run compile      # or: npm run watch
npm test             # unit / smoke tests (compiles and runs real programs)
npm run test:sites   # imports a real problem from every site (needs the internet)
npm run test:e2e     # end-to-end test inside a separate VS Code instance
npm run package      # builds cp-forge-<version>.vsix
```

Press **F5** in VS Code to start an Extension Development Host with CP Forge loaded.

| File | |
|---|---|
| `src/controller.ts` | Commands, panel messages, running tests, receiving problems |
| `src/runner.ts` | Runs a process with time limit, output limit, memory measurement, process-group kill |
| `src/compiler.ts` | Compile cache, macOS header probing, warm-up |
| `src/judge.ts` | Verdicts and runtime error explanations |
| `src/customchecker.ts` | Custom checkers (testlib convention) and the checker template |
| `src/interactive.ts` | Interactive problems: solution and interactor joined by pipes, the conversation, verdicts, the interactor template |
| `src/complexity.ts` | Complexity hint: constraints read from the statement, the size → complexity table |
| `src/checker.ts` | Output comparison and line diff |
| `src/companion.ts` | Competitive Companion HTTP listener (loopback only, Origin / Host checks, payload validation) |
| `src/sites.ts` | Import by link or ID: site list, page download, one parser per site |
| `src/library.ts`, `src/libraryui.ts` | Algorithm library: metadata, dependencies, where the code goes; the picker and `cpf` completions |
| `resources/library/`, `test/library/` | The snippets (one file each, metadata in the first comment lines) and their brute-force tests |
| `media/panel.js`, `media/panel.css` | Sidebar UI |
| `browser/` | The CP Forge Submit browser extension: fills in submit forms, follows verdicts, gets problems for Import |

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to build and test, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Security problems go through [SECURITY.md](SECURITY.md), not public issues.

If CP Forge saves you time in a contest, a star helps other competitive programmers find it.

## License

[MIT](LICENSE) © Nihan Sakib
