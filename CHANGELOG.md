# Changelog

## Unreleased

- Chrome no longer shows **Warnings** for CP Forge Submit on `chrome://extensions` ("'background.scripts' requires manifest version of 2 or lower"). The Firefox-only keys moved out of `browser/manifest.json` into a Firefox build of its own: releases now carry `cp-forge-submit-<version>-firefox.zip` beside the zip for Chrome.
- CP Forge Submit fetches only a problem page for Import (`/contest/N/problem/X`, `/gym/…`, `/contests/…/tasks/…`, `/problemset/task/N`), on Codeforces, AtCoder or CSES. It rebuilds the address from its checked and encoded parts with the judge's own origin, so nothing else can be fetched whatever VS Code sends. Links with a port or a user name are refused, and only the page-language setting is kept from the query. The extension behaves the same otherwise.
- Building the extension uses vsce 4, which no longer pulls in `cheerio` and `domutils` (Dependabot alert for `domutils`), and the tests use jsdom 31 (`parse5` advisory). `npm audit` finds nothing. CI and releases run on Node.js 22, which vsce 4 needs; contributors need Node.js 22 too.

## 0.6.0

- **Run starts the tests at once**: saving or opening a problem's solution compiles it in the background (`cpforge.compileAhead`), and on macOS and Windows runs the new program once for the system's first-run check (0.3–1 s per new program). A Run after a save went from 1.2–1.3 s to 0.02–0.07 s here, more on a slower laptop. Run right after saving waits for that build instead of compiling twice; a newer save stops an older build; one file at a time. Compile errors show in the editor on save.
- The first compile no longer waits for the precompiled `<bits/stdc++.h>` to be built (a few seconds on a slow laptop): it is built alongside, and made ready a few seconds after VS Code starts.
- **Send problems from the browser** (CP Forge Submit 0.6.0): a **Send to VS Code** button on Codeforces, AtCoder and CSES problem pages, also in the popup and on **Alt+Shift+F**. **Whole contest** sends every problem of the contest, with the language asked once. Pages are read with the browser's own sign-in, so private gyms and group contests work, in any language.
- **Import always gets the problem, without leaving VS Code**: when Codeforces (or AtCoder, CSES) asks for a browser check, or only shows a private gym to signed-in users, the CP Forge Submit extension (0.5.2) gets the page in the background with your browser's own sign-in, and the form is filled in. No tab opens. If the site wants its check done by hand, the page opens; once the problem shows, it comes to VS Code, the tab closes and VS Code comes back. Without the extension, Import asks again twice and then opens the page for Competitive Companion. The check itself is never answered or worked around.
- The panel's footer shows whether CP Forge Submit is connected (**Browser**, green when it is). Click it to set the extension up. When the extension is not there, Import says so and fills in what the link tells (the problem's letter, its contest and the link). The folder to load in the browser now keeps its place across CP Forge updates.
- **Problems in any language**: statements in Russian, Ukrainian, Chinese, Japanese, Korean, Spanish, Portuguese, Vietnamese, Arabic… give their name, samples, time and memory limits (in any unit: "2 секунды", "1 秒", "0,5 segundos", "1 гигабайт") and whether they are interactive (an *Interaction* section in any language, or no *Output* section). Timus pages in Russian and Baekjoon's English site read their limits too.
- **File names in any script**: Cyrillic, Greek and accented letters become Latin (`B_Dimash_i_ego_rabota.cpp`, `Duong_di_ngan_nhat.cpp`, `Pokemon_Strasse.cpp`); a title in a script with no Latin spelling (Japanese, Chinese, Bengali, Arabic) keeps its letter and gets its contest or problem from the link (`A_abc001.cpp`, `A_104114.cpp`, `add_them_up.cpp`) instead of becoming a bare `A.cpp`; a contest folder does the same. Another problem with the same name gets `A_2.cpp`.
- **The same problem keeps its file in any language**: sending a problem again from its page in another language (Russian, then English) updates the file it already has instead of making a second one named after the other title.
- Problem links are saved without the browser's one-time import token (Competitive Companion copied it along) and without Codeforces' and AtCoder's language switches; links saved that way before are cleaned when read.
- While Import is getting a problem, *Create problem* waits for it, so no half-filled problem is made first.
- A second VS Code window no longer says that cph has the port: it says another CP Forge window has it, and takes the port over when that window closes.
- The *Create problem* form is a little more compact (smaller fields and gaps), and the README screenshots show the new **Browser** light.
- A Codeforces link with no problem behind it (a gym or contest that does not exist) now says so, instead of creating an empty problem named after another contest.

## 0.5.1

- **Safer panel**: every value from a problem's saved data (test IDs, verdicts, times, sizes, language names) is escaped or read as a number before it is shown, so a crafted `.cpforge` file in a cloned folder cannot add markup to the panel.
- LeetCode templates are trimmed without a regular expression that slowed down on long runs of spaces.
- The README opens with a demo, and an [architecture guide](docs/ARCHITECTURE.md) explains how the judge works.
- Releases are published to Open VSX (VSCodium, Cursor, Windsurf…) and, once set up, to the VS Code Marketplace.

## 0.5.0: first public release

**Algorithm library**

- 49 C++ and 13 Python snippets: segment trees, Fenwick trees, DSU, treap, Li Chao tree, persistent segment tree, Mo's algorithm, Dijkstra, SCC, 2-SAT, bridges, LCA, HLD, centroid decomposition, Dinic, min-cost flow, Hopcroft-Karp, KMP, Z, Manacher, suffix array, Aho-Corasick, hashing, modint, combinatorics, sieve, CRT, Miller-Rabin + Pollard rho, NTT, FFT, matrices, Gaussian elimination, XOR basis, geometry, LIS, fast I/O, `dbg`…
- Inserted by the book button in the panel, *CP Forge: Insert Algorithm…* (Ctrl+Alt+L), or by typing `cpf` in the editor; the code goes after the includes, with what it needs, never twice.
- Every snippet is tested against a brute force on random cases, and compiles without a warning on GCC and Apple clang.

**Interactive problems, complexity hint**

- Interactive problems are judged: *Create interactor* writes a working interactor from a template, each test's input goes to it, and the conversation is shown line by line. testlib interactors work as they are; a missing flush is pointed out.
- A one-line complexity hint under the problem name, read from the constraints: `n ≤ 2·10⁵ → O(n log n)` (`cpforge.complexityHint`).

**Testcases**

- Smaller test cards: input and expected output side by side when the panel is wide, a one-line "same as expected" instead of a second copy of an accepted output, text boxes that grow with their content, and a button to fold or unfold every test.
- A compact result card (score, time and memory on one line), and new colours: a molten-gold main button with azure accents, in the light theme too.

**Automatic setup**

- On a new computer CP Forge finds the compilers (also where winget, MSYS2, python.org, Homebrew, rustup… put them, before `PATH` is updated) and uses them right away.
- Missing ones are installed in one click with winget, Homebrew / Apple's command line tools, apt, dnf, yum, pacman, zypper or apk, in a terminal; CP Forge notices when they are ready.
- *CP Forge: Set Up This Computer*, a banner in the panel, a "Get started" walkthrough, and a second look (and a retry) when a run cannot find its compiler.
- The first start on a computer opens the setup dialog by itself (one click to install). Windows without winget gets Microsoft's App Installer from the Store, and CP Forge goes on by itself once winget is there. Linux installs never stop at a question and work on fresh systems and containers (apt without prompts, `pacman -Syu`, `apk --no-cache`, `zypper --non-interactive`).
- Settings that hold paths (`cpforge.languages`, `cpforge.cppCompiler`, `cpforge.problemsFolder`, `cpforge.templates`) stay on their computer: Settings Sync does not carry them to your other ones.

**Security**

- The Competitive Companion listener binds to `127.0.0.1` / `::1` only, refuses web page origins and foreign `Host` headers (DNS rebinding), and validates every incoming problem.
- Restricted Mode: nothing is compiled or run in an untrusted folder, and workspace settings that name commands are ignored until it is trusted.
- Only `http(s)` links from problem data are opened.
- Temporary files live in a private folder.
- Windows reserved names (`CON`, `NUL`, `COM1`…) are never used as file names.

**Windows and Linux**

- Windows: 256 MB stack for C++, Windows crash codes explained (access violation, stack overflow, division by zero…), `python` as the default Python command, Sanitize hidden (MinGW has no AddressSanitizer).
- Linux: deep recursion works (stack raised to the hard limit before the solution starts).
- Works in WSL, Remote SSH and Dev Containers (the extension runs where the code is), and in VS Code based editors through Open VSX.
- CI runs the tests on macOS, Windows and Linux.

**Speed and big tests**

- Homebrew's GNU g++ is used on macOS when installed (`cin` ~30× faster than Apple clang's, pb_ds works).
- Precompiled `<bits/stdc++.h>`, parallel tests, in-place output comparison (20 MB in ~0.1 s), big tests kept in files of their own, tests added from files.

**Judging and contests**

- Custom checkers (testlib convention), contest view, language picker when a problem arrives.
- Import by link or ID from Codeforces, AtCoder, CodeChef, CSES, LeetCode (runs locally in C++ and Python), Baekjoon, Toph, Kattis, Timus and yukicoder; more sites open in the browser for Competitive Companion.
- Submit from VS Code through the CP Forge Submit browser extension (Codeforces, AtCoder, CSES), with the verdict shown in the panel. The browser extension now also runs in Firefox.
