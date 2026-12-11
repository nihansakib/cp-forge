# Security policy

## Supported versions

Security fixes go into the latest release of the CP Forge VS Code extension and of the CP Forge Submit browser extension. Please update before reporting.

## Reporting a vulnerability

Please report security problems **privately**, not in a public issue:

- through **Report a vulnerability** on the repository's *Security* tab (GitHub private vulnerability reporting), or
- through the contact page at <https://nihansakib.com>.

Include the version, your operating system, and the steps to reproduce. You will get an answer within a week. Once a fix is released, you are welcome to be credited in the changelog.

## What CP Forge does to stay safe

**The local listener** (port 27121 by default, used by Competitive Companion and the CP Forge Submit extension):

- binds to `127.0.0.1` and `::1` only, so it cannot be reached from the network;
- refuses requests whose `Origin` is a web page (`http://` or `https://`); browser extensions and local tools without an `Origin` are accepted;
- refuses requests whose `Host` is not `localhost`, `127.x.x.x` or `[::1]`, which stops DNS rebinding;
- checks the type and size of every field of an incoming problem before it is used; file names are reduced to letters, digits and `_`, so a problem cannot write outside its folder;
- caps a request body at 64 MB.

**Importing through the browser**: when a judge shows CP Forge a browser check, Import asks the user's browser for the problem, with a random 128-bit token valid for 15 minutes and for one problem.

- The CP Forge Submit extension keeps a WebSocket to the listener (`/cpforge/ws`) while VS Code is open. It is held to the same rules as the listener's other routes: loopback only, a local `Host`, and a browser extension's `Origin`. A web page cannot open it, because a WebSocket always carries the page's own Origin. Only small, masked frames are accepted.
- Over that link CP Forge sends the problem's link and the token. The extension fetches only `https://` pages on the judges in its manifest, and sends one back only when it is a problem page.
- When the site wants its check done by hand, the extension opens the page with the token in the URL fragment (never sent to the site). Without the link, CP Forge opens the page the same way.
- CP Forge reads what comes back with the same parser as Import, only for the link it asked for.
- The check is never answered or worked around: the page is the one the user's own browser loaded, with its own sign-in.

**Sending problems from the browser**: `/cpforge/page` takes a problem page that the user sent with CP Forge Submit's button, popup or shortcut. It is held to the listener's rules (no web pages, no DNS rebinding). It takes only `https://` links on Codeforces, AtCoder and CSES, and reads the page with the same parser as Import, which never downloads anything else. Nothing is sent without the user's click.

**Submitting**: each submission gets a random 128-bit token that expires after 30 minutes, and the submission routes refuse web pages just like the rest of the listener. The browser extension fills in the form in the user's own logged-in tab and never reads passwords or cookies. It only talks to `127.0.0.1` and the judge sites listed in its manifest.

**Workspace Trust**: in Restricted Mode CP Forge compiles and runs nothing, and the workspace settings that name commands or paths (`cpforge.languages`, `cpforge.cppCompiler`, `cpforge.templates`, `cpforge.problemsFolder`, `cpforge.runOnSave`, `cpforge.submitLanguage`, `cpforge.parallelTests`) are ignored until the folder is trusted.

**Automatic setup**: CP Forge only reads the computer to find compilers. It installs nothing by itself: a dialog shows the exact commands (the system's own package manager: winget, Homebrew, apt, dnf, pacman…), and only after the user clicks *Install* are they run, in a visible terminal. Packages come from those official sources; for anything else the official download pages open, and on Windows without winget, Microsoft's App Installer opens in the Microsoft Store. Settings that hold commands or paths are machine-specific: Settings Sync does not copy them to other computers.

**Network**: CP Forge downloads problem pages only from the judge sites it imports from: when you click *Import*, and, for the complexity hint (`cpforge.complexityHint`), once per problem received from Competitive Companion, from that problem's own link. These are plain public page requests with a generic user agent and nothing about you; a site that asks for a browser check is never worked around.

**Interactive problems**: the interactor is a program next to your solution and is compiled and run like it (never in Restricted Mode).

**Other**: only `http(s)` links from problem data are opened; the webview has a strict Content Security Policy (scripts only with a per-load nonce) and escapes all problem data; temporary files are created in a private (`0700`) folder; there is no telemetry and no runtime dependency.

## Out of scope

CP Forge compiles and runs the code in the folder you open, as a build task would. Running untrusted solutions or checkers is like running any untrusted program: open such folders in Restricted Mode, or in a container.
