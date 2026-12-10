# Contributing to CP Forge

Thanks for helping. Bug reports, site parsers that broke, new algorithm snippets and fixes are all welcome. Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need Node.js 20+, VS Code, a C++ compiler (g++ or clang++) and Python 3.

```sh
npm install
npm run compile
```

Press **F5** in VS Code to open an Extension Development Host with your build of CP Forge.

## Before you open a pull request

```sh
npm test           # judge, checkers, importers, interactive runner, every library snippet
npm run test:e2e   # drives the extension inside a throwaway VS Code (set VSCODE_BIN when Code is not in /Applications)
```

Both must pass. CI runs `npm test` on Windows, macOS and Linux.

## Where things are

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how a problem flows through the modules, and the [Development section of the README](README.md#development) maps every file. In short:

- `src/`: the extension (TypeScript, no runtime dependencies; please keep it that way)
- `media/panel.js`, `media/panel.css`: the sidebar UI
- `resources/library/`: algorithm snippets, one file each, with metadata in their first comment lines
- `test/`: `smoke.js` (unit and integration tests), `integration/` (end to end), `library/` (a brute-force test per snippet)

## Adding an algorithm snippet

1. Add `resources/library/cpp/<id>.cpp` (or `python/<id>.py`) with the `@name`, `@category`, `@tags`, `@usage` and `@complexity` comments at the top (see any existing snippet), and `@requires` for snippets it builds on.
2. Add `test/library/cpp/<id>.cpp` that checks it against a slow, obviously correct version on random cases.
3. `npm test` must pass without a compiler warning on GCC and clang.

## Rules the project keeps

- Never work around a site's bot check (Cloudflare and similar). When a site does not let CP Forge read a page, the problem opens in the browser instead.
- Nothing is installed or run without the user's click, and nothing is compiled or run in Restricted Mode.
- No telemetry.

## Reporting a security problem

Please do not open a public issue; see [SECURITY.md](SECURITY.md).
