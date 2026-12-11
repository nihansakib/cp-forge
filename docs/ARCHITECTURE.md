# Architecture

CP Forge is a VS Code extension written in TypeScript with no runtime dependencies. This page explains how a problem goes from a judge's website to a verdict in the panel, what each module does, and why some of the less obvious decisions were made.

## The path of a problem

```mermaid
flowchart LR
    subgraph Browser
        CC[Competitive Companion]
        SUB[CP Forge Submit<br/>browser extension]
    end
    subgraph Extension[VS Code extension host]
        LS[companion.ts<br/>loopback HTTP listener]
        SI[sites.ts<br/>import by link or ID]
        CT[controller.ts]
        ST[storage.ts<br/>.cpforge/&lt;file&gt;.json]
        CO[compiler.ts<br/>cache + precompiled header]
        RU[runner.ts<br/>time · memory · output limits]
        JU[judge.ts + checker.ts<br/>verdict + line diff]
        IN[interactive.ts<br/>solution ⇄ interactor]
    end
    UI[panel.js<br/>webview]

    CC -- POST problem --> LS --> CT
    SI --> CT
    CT <--> ST
    CT --> CO --> RU --> JU --> CT
    CT --> IN --> CT
    CT <-- postMessage --> UI
    CT -- submit link + token --> SUB
    SUB -- verdict --> LS
```

1. **A problem arrives.** Competitive Companion posts it to `companion.ts`, or the user pastes a link and `sites.ts` downloads and parses the page. Either way the payload is validated (types, sizes, file names) before anything touches the disk.
2. **It is stored next to the code.** `storage.ts` writes the tests to `.cpforge/<file>.json` beside the solution, so a problem folder can be copied or committed as it is. Tests over 256 KB go into files of their own, so editing a small test never rewrites 50 MB.
3. **Run All.** `controller.ts` asks `compiler.ts` for a build. The build is cached per file and skipped when nothing changed; C++ that includes `<bits/stdc++.h>` uses a precompiled header built once per compiler and flag set.
4. **Each test runs in a sandboxed process.** `runner.ts` starts the program in its own process group with a hard time limit, an output cap and peak memory measured through `/usr/bin/time`. Several tests run at once, and any test that came close to the limit is measured again on its own, so parallelism never makes a solution look slower than it is.
5. **A verdict.** `judge.ts` turns exit codes, signals and Windows crash codes into AC / WA / TLE / RE / MLE / OLE with a readable cause, and `checker.ts` compares the output (tokens, case-insensitive, exact lines or floating point) and finds the wrong lines. Custom checkers and interactors follow testlib's conventions, so the checkers from Codeforces and Polygon work as they are.
6. **The panel updates.** The controller sends one state object to the webview; `panel.js` renders it without a framework.

## Modules

| Module | Responsibility |
|---|---|
| `extension.ts` | Entry point: creates the controller. |
| `controller.ts` | Commands, panel messages, the per-file state, running tests, receiving problems, submitting. The only module that knows about all the others. |
| `panel.ts` | Webview provider: the HTML shell with a per-load nonce and a strict Content Security Policy. |
| `companion.ts` | HTTP listener on `127.0.0.1` / `::1` for Competitive Companion and the submit extension; Origin and Host checks; payload validation. |
| `sites.ts` | Site list, page download, one parser per judge (Codeforces, AtCoder, CodeChef, CSES, LeetCode, Baekjoon, Toph, Kattis, Timus, yukicoder). |
| `leetcode.ts` | Turns a LeetCode function signature into a local runner for C++ and Python, and strips it again before submitting. |
| `storage.ts` | Reading and writing tests, big-test files, safe file names. |
| `config.ts` | Language definitions, compiler choice (Homebrew GCC on macOS), command templates. |
| `compiler.ts` | Compile cache, precompiled headers, macOS header probing, warm-up. |
| `runner.ts` | Process execution with time, memory and output limits; process-tree kill; deep-recursion stacks. |
| `judge.ts` | Verdicts and runtime error explanations. |
| `checker.ts` | Output comparison without splitting the output into millions of pieces; line diff. |
| `customchecker.ts` | Custom checkers (`checker <input> <output> <answer>`) and their template. |
| `interactive.ts` | Interactive problems: two processes joined by pipes, the conversation, deadlock detection, the interactor template. |
| `complexity.ts` | Reads the constraints from the statement and maps the biggest size to a complexity. |
| `library.ts`, `libraryui.ts` | The algorithm library: metadata, dependencies, where inserted code goes; the picker and `cpf` completions. |
| `setup.ts`, `setupui.ts` | Finds compilers (also where installers put them before `PATH` is updated) and builds the install command for each package manager. |
| `templates.ts` | User templates with placeholders. |
| `types.ts` | Shared types. |

`setup.ts`, `checker.ts`, `judge.ts`, `complexity.ts`, `library.ts` and `sites.ts` do not import `vscode`, so the tests run them directly with plain Node.

## Decisions worth explaining

**No runtime dependencies.** Everything the extension does at run time (HTTP, HTML parsing for the site importers, process control, the webview UI) is written against Node and the VS Code API. The package stays small, starts fast and has no supply chain to audit beyond the toolchain that builds it.

**Process groups, not just processes.** On macOS and Linux a solution is started detached, in a group of its own, and a timeout kills the whole group. That covers programs that start children of their own and the `/usr/bin/time` wrapper used for memory. On Windows the process tree is killed with `taskkill /T`.

**Close calls are measured twice.** Running four tests at once is fast but noisy. Any test that used more than half the time limit, or timed out, is run again alone before the verdict is shown, so the number you read is the one the judge would see.

**Interactive judging.** The solution's stdout is piped into the interactor's stdin and back. Every chunk is recorded for the conversation view (capped at 400 lines). The hard part is telling apart three similar situations: a wrong answer, where the interactor exits first with code 1; a deadlock, where both sides wait for input because the solution forgot to flush, which ends as a TLE with a reminder to flush; and a solution that keeps running after the interactor accepted. A broken pipe after the interactor has spoken is not counted as a crash.

**Comparing big outputs in place.** Outputs are compared by walking both strings token by token instead of splitting them. A 20 MB output is checked in about 0.1 s, and only the visible part of a wrong output is diffed for the panel.

**The browser is not automated around bot checks.** When a site shows CP Forge a browser check, Import asks the user's own browser instead.

- The CP Forge Submit extension keeps a WebSocket open to `companion.ts` (`/cpforge/ws`). Over it, CP Forge sends the link and a one-time token.
- The extension fetches the page in the background with the browser's sign-in and checks, and posts it back. If the site insists on a check, it opens the page with the token in the URL fragment, and the content script sends it once it shows.
- `sites.ts` reads the page with the same parser as a direct import.
- Without the extension, Import asks again twice and opens the page for Competitive Companion.

The same parser reads problems the user sends from the browser: CP Forge Submit's **Send to VS Code** button posts the page to `/cpforge/page`, and the controller creates it like a problem from Competitive Companion. Submitting fills in the form in the user's own logged-in tab; CP Forge never sees passwords or cookies.

**Security model.** The listener binds only to loopback, rejects requests that carry a web page `Origin` and requests whose `Host` is not local (DNS rebinding). Each submission has a random 128-bit token that expires after 30 minutes. In an untrusted workspace nothing is compiled or run, and settings that name commands are ignored. See [SECURITY.md](../SECURITY.md).

## Tests

- `npm test` (`test/smoke.js`) compiles and runs real programs: verdicts, limits, checkers, the interactive runner, the complexity parser, the site parsers on saved pages, the setup logic on fake machines, the browser extension in jsdom, and every library snippet against a brute force on random cases.
- `npm run test:e2e` starts a separate VS Code instance and drives the extension end to end.
- `npm run test:sites` imports a live problem from every supported site.
- CI runs the suite on Windows, macOS and Linux for every push.
