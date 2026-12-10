import * as path from 'path';

/**
 * Finds the compilers and interpreters CP Forge needs on this computer (also where installers put
 * them before PATH is updated), and builds the command that installs the missing ones with the
 * platform's package manager. No vscode import: the tests run it with a fake machine.
 */

export type Os = 'darwin' | 'win32' | 'linux';
export type ToolId = 'cpp' | 'gcc' | 'python' | 'java' | 'kotlin' | 'rust' | 'go' | 'javascript' | 'time';
export type PackageManager = 'brew' | 'winget' | 'apt' | 'dnf' | 'yum' | 'pacman' | 'zypper' | 'apk';

export interface Tool {
  id: ToolId;
  name: string;
  /** Language ids that need it. */
  langs: string[];
  /** Commands to try, in order. */
  commands: string[];
  versionArgs: string[];
  /** Not needed to run code, but makes CP Forge better (offered, never required). */
  optional?: boolean;
}

export interface ToolStatus {
  id: ToolId;
  name: string;
  ok: boolean;
  optional?: boolean;
  command?: string;
  version?: string;
  /** Folder that has to go first on PATH for the command to be found (installed but not on PATH). */
  dir?: string;
}

export interface Machine {
  os: Os;
  env: Record<string, string | undefined>;
  home: string;
  /** Runs a command; ok when it started and exited with 0. extraPath is put first on PATH. */
  run(cmd: string, args: string[], extraPath: string[]): Promise<{ ok: boolean; out: string }>;
  exists(p: string): boolean;
  list(dir: string): string[];
  isRoot?: boolean;
  /** macOS: Apple's command line tools are installed (without them g++ and python3 are stubs that open an installer). */
  xcodeTools?: boolean;
}

export function tools(os: Os): Tool[] {
  const list: Tool[] = [
    { id: 'cpp', name: 'C / C++ compiler', langs: ['cpp', 'c'], commands: ['g++'], versionArgs: ['--version'] },
    { id: 'python', name: 'Python 3', langs: ['python'], commands: os === 'win32' ? ['python', 'py'] : ['python3'], versionArgs: ['--version'] },
    { id: 'java', name: 'Java (JDK)', langs: ['java', 'kotlin'], commands: ['javac'], versionArgs: ['-version'] },
    { id: 'kotlin', name: 'Kotlin', langs: ['kotlin'], commands: ['kotlinc'], versionArgs: ['-version'] },
    { id: 'rust', name: 'Rust', langs: ['rust'], commands: ['rustc'], versionArgs: ['--version'] },
    { id: 'go', name: 'Go', langs: ['go'], commands: ['go'], versionArgs: ['version'] },
    { id: 'javascript', name: 'Node.js', langs: ['javascript'], commands: ['node'], versionArgs: ['--version'] },
  ];
  if (os === 'darwin') list.splice(1, 0, { id: 'gcc', name: 'GNU g++ (fast cin and pb_ds, like the judges)', langs: ['cpp'], commands: [], versionArgs: [], optional: true });
  if (os === 'linux') list.splice(1, 0, { id: 'time', name: 'Peak memory measurement (/usr/bin/time)', langs: ['cpp', 'c', 'python', 'java', 'kotlin', 'rust', 'go', 'javascript'], commands: [], versionArgs: [], optional: true });
  return list;
}

/** The tools a set of languages needs (C++ and Python by default). */
export function toolsFor(os: Os, langs: string[]): Tool[] {
  return tools(os).filter((t) => t.langs.some((l) => langs.includes(l)));
}

const newestFirst = (a: string, b: string) => b.localeCompare(a, undefined, { numeric: true });

/** Where installers put things, so a fresh install works before VS Code sees the new PATH. */
export function knownDirs(m: Machine): string[] {
  const { os, env, home } = m;
  if (os === 'darwin') {
    return ['/opt/homebrew/bin', '/usr/local/bin', '/opt/homebrew/opt/openjdk/bin', '/usr/local/opt/openjdk/bin', `${home}/.cargo/bin`, '/usr/local/go/bin'];
  }
  if (os === 'linux') {
    return [`${home}/.cargo/bin`, '/usr/local/go/bin', `${home}/.local/bin`, '/snap/bin', `${home}/.sdkman/candidates/java/current/bin`, `${home}/.sdkman/candidates/kotlin/current/bin`];
  }
  const w = path.win32;
  const local = env.LOCALAPPDATA ?? w.join(home, 'AppData', 'Local');
  const pf = env.ProgramFiles ?? 'C:\\Program Files';
  const winget = [w.join(local, 'Microsoft', 'WinGet', 'Packages'), w.join(pf, 'WinGet', 'Packages')];
  const subw = (root: string, match: RegExp, ...rest: string[]) =>
    m
      .list(root)
      .filter((n) => match.test(n))
      .sort(newestFirst)
      .map((n) => w.join(root, n, ...rest));
  return [
    ...winget.flatMap((r) => subw(r, /^BrechtSanders\.WinLibs/i, 'mingw64', 'bin')),
    'C:\\msys64\\ucrt64\\bin',
    'C:\\msys64\\mingw64\\bin',
    'C:\\mingw64\\bin',
    'C:\\ProgramData\\mingw64\\mingw64\\bin',
    'C:\\TDM-GCC-64\\bin',
    'C:\\MinGW\\bin',
    ...subw(w.join(local, 'Programs', 'Python'), /^Python3\d+$/i),
    ...subw(pf, /^Python3\d+$/i),
    ...subw(w.join(pf, 'Eclipse Adoptium'), /^jdk-/i, 'bin'),
    ...subw(w.join(pf, 'Microsoft'), /^jdk-/i, 'bin'),
    ...subw(w.join(pf, 'Java'), /^jdk/i, 'bin'),
    w.join(pf, 'Go', 'bin'),
    w.join(pf, 'nodejs'),
    w.join(env.USERPROFILE ?? home, '.cargo', 'bin'),
    w.join(local, 'Microsoft', 'WinGet', 'Links'),
  ];
}

/** "Python 3.13.1", "g++ 16.1.0", "Apple clang 17.0.0" from a --version output. */
export function versionLabel(cmd: string, out: string): string {
  const first = out.trim().split(/\r?\n/)[0] ?? '';
  const v = /(\d+\.\d+(?:\.\d+)?)/.exec(first)?.[1];
  if (/Apple clang/i.test(first)) return `Apple clang ${v ?? ''}`.trim();
  const name = /^python/i.test(cmd) || cmd === 'py' ? 'Python' : cmd;
  return v ? `${name} ${v}` : first.slice(0, 60) || name;
}

/**
 * Checks each tool: on PATH first, then in the folders installers use. A tool found in such a
 * folder gets that folder in `dir`; the caller puts it first on PATH for every program it runs.
 */
export async function detect(m: Machine, list: Tool[], gnuCpp?: () => string | undefined): Promise<ToolStatus[]> {
  const exe = m.os === 'win32' ? '.exe' : '';
  const p = m.os === 'win32' ? path.win32 : path.posix;
  const dirs = knownDirs(m).filter((d) => m.exists(d));
  const found: string[] = [];
  const out: ToolStatus[] = [];
  for (const t of list) {
    const base = { id: t.id, name: t.name, optional: t.optional };
    if (t.id === 'gcc') {
      const g = gnuCpp?.();
      out.push(g ? { ...base, ok: true, command: g, version: `GCC ${/(\d+)$/.exec(g)?.[1] ?? ''}`.trim() } : { ...base, ok: false });
      continue;
    }
    if (t.id === 'time') {
      out.push({ ...base, ok: m.exists('/usr/bin/time'), command: '/usr/bin/time' });
      continue;
    }
    let status: ToolStatus | undefined;
    // Without Apple's command line tools, /usr/bin/g++ and python3 only pop up an installer.
    const stub = (cmd: string) => m.os === 'darwin' && m.xcodeTools === false && (cmd === 'g++' || cmd === 'python3');
    for (const cmd of t.commands) {
      if (cmd === 'py') {
        // The Windows launcher: use the Python it starts, so plain "python" works too.
        const r = await m.run('py', ['-3', '-c', 'import sys; print(sys.executable)'], found);
        const where = r.ok ? r.out.trim().split(/\r?\n/).pop() ?? '' : '';
        if (where) {
          const dir = path.win32.dirname(where);
          const v = await m.run(path.win32.join(dir, 'python.exe'), t.versionArgs, found);
          if (v.ok) status = { ...base, ok: true, command: 'python', version: versionLabel('python', v.out), dir };
        }
        if (status) break;
        continue;
      }
      const r = stub(cmd) ? { ok: false, out: '' } : await m.run(cmd, t.versionArgs, found);
      if (r.ok) {
        status = { ...base, ok: true, command: cmd, version: versionLabel(cmd, r.out) };
        break;
      }
      for (const d of dirs) {
        if (!m.exists(p.join(d, cmd + exe))) continue;
        const v = await m.run(p.join(d, cmd + exe), t.versionArgs, [d, ...found]);
        if (v.ok) {
          status = { ...base, ok: true, command: cmd, version: versionLabel(cmd, v.out), dir: d };
          break;
        }
      }
      if (status) break;
    }
    if (status?.dir && !found.includes(status.dir)) found.push(status.dir);
    out.push(status ?? { ...base, ok: false });
  }
  return out;
}

/** Folders to put first on PATH, from a detection. */
export function pathDirs(statuses: ToolStatus[]): string[] {
  return [...new Set(statuses.filter((s) => s.ok && s.dir).map((s) => s.dir!))];
}

/**
 * What CP Forge does when it starts: nothing missing → say "ready" once; something missing on the
 * first start on this computer → the setup dialog itself; later → a notification, unless the user
 * said not to ask again.
 */
export function startupStep(o: { missing: number; readyShown: boolean; asked: boolean; dismissed: boolean }): 'ready' | 'quiet' | 'dialog' | 'notification' {
  if (!o.missing) return o.readyShown ? 'quiet' : 'ready';
  if (o.dismissed) return 'quiet';
  return o.asked ? 'notification' : 'dialog';
}

// ------------------------------------------------------------------------------- installing

const PACKAGES: Record<PackageManager, Partial<Record<ToolId, string>>> = {
  brew: { gcc: 'gcc', python: 'python', java: 'openjdk', kotlin: 'kotlin', rust: 'rust', go: 'go', javascript: 'node' },
  winget: {
    cpp: 'BrechtSanders.WinLibs.POSIX.UCRT',
    python: 'Python.Python.3.13',
    java: 'EclipseAdoptium.Temurin.21.JDK',
    go: 'GoLang.Go',
    javascript: 'OpenJS.NodeJS.LTS',
  },
  apt: { cpp: 'build-essential', python: 'python3', java: 'default-jdk', rust: 'rustc', go: 'golang-go', javascript: 'nodejs', time: 'time' },
  dnf: { cpp: 'gcc-c++', python: 'python3', java: 'java-21-openjdk-devel', rust: 'rust', go: 'golang', javascript: 'nodejs', time: 'time' },
  yum: { cpp: 'gcc-c++', python: 'python3', java: 'java-21-openjdk-devel', go: 'golang', time: 'time' },
  pacman: { cpp: 'gcc', python: 'python', java: 'jdk-openjdk', kotlin: 'kotlin', rust: 'rust', go: 'go', javascript: 'nodejs', time: 'time' },
  zypper: { cpp: 'gcc-c++', python: 'python3', go: 'go', javascript: 'nodejs', time: 'time' },
  apk: { cpp: 'build-base', python: 'python3', java: 'openjdk21-jdk', rust: 'rust', go: 'go', javascript: 'nodejs' },
};

/** Download pages for what no package manager here can install. */
export const DOWNLOAD_PAGES: Record<ToolId, string> = {
  cpp: 'https://winlibs.com',
  gcc: 'https://brew.sh',
  python: 'https://www.python.org/downloads/',
  java: 'https://adoptium.net',
  kotlin: 'https://kotlinlang.org/docs/command-line.html',
  rust: 'https://rustup.rs',
  go: 'https://go.dev/dl/',
  javascript: 'https://nodejs.org',
  time: 'https://www.gnu.org/software/time/',
};

export function downloadPage(id: ToolId, os: Os): string {
  if (id === 'cpp' && os === 'darwin') return 'https://developer.apple.com/xcode/resources/';
  if (id === 'cpp' && os === 'linux') return 'https://gcc.gnu.org/install/binaries.html';
  return DOWNLOAD_PAGES[id];
}

const HOMEBREW_INSTALL = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';

/** Microsoft's App Installer, which brings winget to Windows 10 / 11 computers that lack it. */
export const WINGET_STORE_URL = 'ms-windows-store://pdp/?productid=9NBLGGH4NNS1';
export const WINGET_WEB_URL = 'https://apps.microsoft.com/detail/9NBLGGH4NNS1';

/** Where App Installer puts winget.exe (on PATH for new sign-ins, maybe not for a running VS Code). */
export function wingetDir(env: Record<string, string | undefined>, home: string): string {
  return path.win32.join(env.LOCALAPPDATA ?? path.win32.join(home, 'AppData', 'Local'), 'Microsoft', 'WindowsApps');
}

/** The package manager of this computer, if it has one CP Forge knows. */
export async function packageManager(m: Machine): Promise<PackageManager | undefined> {
  if (m.os === 'darwin') return m.exists('/opt/homebrew/bin/brew') || m.exists('/usr/local/bin/brew') ? 'brew' : undefined;
  if (m.os === 'win32') return (await m.run('winget', ['--version'], [wingetDir(m.env, m.home)])).ok ? 'winget' : undefined;
  const onPath = (cmd: string) => (m.env.PATH ?? '/usr/bin:/bin').split(':').some((d) => d && m.exists(path.posix.join(d, cmd)));
  return (['apt', 'dnf', 'yum', 'pacman', 'zypper', 'apk'] as const).find((pm) => onPath(pm === 'apt' ? 'apt-get' : pm));
}

export interface InstallPlan {
  /** Commands run one after another in a terminal (shown to the user before anything runs). */
  commands: string[];
  shell: 'sh' | 'powershell';
  /** Tools the commands install. */
  installs: ToolId[];
  /** Tools to download by hand: their pages are opened. */
  manual: { id: ToolId; url: string }[];
  /** The commands ask for the computer's password (sudo) or open an installer window. */
  asksPassword: boolean;
  /** Windows without winget: getting App Installer first lets CP Forge install the rest itself. */
  needsWinget?: boolean;
}

export function installPlan(os: Os, pm: PackageManager | undefined, wanted: ToolId[], opts: { isRoot?: boolean; xcodeTools?: boolean } = {}): InstallPlan {
  const plan: InstallPlan = { commands: [], shell: os === 'win32' ? 'powershell' : 'sh', installs: [], manual: [], asksPassword: false };
  const ids = [...new Set(wanted)];
  if (os === 'darwin') {
    // Apple's command line tools give clang (g++) and python3; Homebrew gives everything else
    // (its installer sets up the command line tools too).
    const clt = !opts.xcodeTools && (ids.includes('cpp') || ids.includes('python'));
    const brewIds = ids.filter((id) => PACKAGES.brew[id] && !(clt && id === 'python'));
    if (clt) plan.installs.push(...ids.filter((id) => id === 'cpp' || id === 'python'));
    if (brewIds.length) {
      if (pm !== 'brew') plan.commands.push(HOMEBREW_INSTALL);
      else if (clt) plan.commands.push('xcode-select --install');
      const brew = pm === 'brew' ? 'brew' : '"$(command -v brew || ls /opt/homebrew/bin/brew /usr/local/bin/brew 2>/dev/null | head -n 1)"';
      plan.commands.push(`${brew} install ${brewIds.map((id) => PACKAGES.brew[id]).join(' ')}`);
      plan.installs.push(...brewIds);
      plan.asksPassword = pm !== 'brew' || clt;
    } else if (clt) {
      plan.commands.push('xcode-select --install');
      plan.asksPassword = true;
    }
    plan.manual = ids.filter((id) => !plan.installs.includes(id) && id !== 'time').map((id) => ({ id, url: downloadPage(id, os) }));
    return plan;
  }
  const table = pm ? PACKAGES[pm] : {};
  const can = ids.filter((id) => table[id]);
  plan.manual = ids.filter((id) => !table[id] && id !== 'gcc').map((id) => ({ id, url: downloadPage(id, os) }));
  if (os === 'win32' && !pm && ids.some((id) => PACKAGES.winget[id])) plan.needsWinget = true;
  if (!pm || !can.length) return plan;
  plan.installs = can;
  if (pm === 'winget') {
    plan.commands = can.map((id) => `winget install --exact --id ${table[id]} --accept-source-agreements --accept-package-agreements`);
    return plan;
  }
  const sudo = opts.isRoot ? '' : 'sudo ';
  plan.asksPassword = !opts.isRoot;
  const pkgs = [...new Set(can.map((id) => table[id]!))].join(' ');
  // Never stop at a question (apt's tzdata, zypper's confirmations), and work on a fresh system
  // whose package lists were never downloaded (containers, new installs).
  const cmd: Record<Exclude<PackageManager, 'brew' | 'winget'>, string[]> = {
    apt: [`${sudo}apt-get update`, `${sudo}env DEBIAN_FRONTEND=noninteractive apt-get install -y ${pkgs}`],
    dnf: [`${sudo}dnf install -y ${pkgs}`],
    yum: [`${sudo}yum install -y ${pkgs}`],
    // Arch: refreshing the lists without upgrading (-Sy) can break the system, so -Syu.
    pacman: [`${sudo}pacman -Syu --needed --noconfirm ${pkgs}`],
    zypper: [`${sudo}zypper --non-interactive install ${pkgs}`],
    apk: [`${sudo}apk add --no-cache ${pkgs}`],
  };
  plan.commands = pm === 'brew' ? [`brew install ${pkgs}`] : cmd[pm];
  return plan;
}

/** The whole plan as one script for a terminal: prints each command, stops at the first failure. */
export function installScript(plan: InstallPlan): string {
  if (plan.shell === 'powershell') {
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
    return [
      '$ok = $true',
      ...plan.commands.flatMap((c) => [
        `Write-Host ''`,
        `Write-Host ${q('> ' + c)} -ForegroundColor Cyan`,
        c,
        // -1978335189: winget's "already installed, no newer version".
        `if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) { $ok = $false }`,
      ]),
      `Write-Host ''`,
      `if ($ok) { Write-Host '[CP Forge] Done. CP Forge picks up the new tools by itself; you can close this terminal.' -ForegroundColor Green } else { Write-Host '[CP Forge] Something failed (see above).' -ForegroundColor Red }`,
      `Read-Host 'Press Enter to close'`,
    ].join('\n');
  }
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  return [
    '(',
    '  set -e',
    ...plan.commands.flatMap((c) => [`  printf '\\n\\033[36m> %s\\033[0m\\n' ${q(c)}`, `  ${c}`]),
    ')',
    'status=$?',
    'echo',
    `if [ $status -eq 0 ]; then echo '[CP Forge] Done. CP Forge picks up the new tools by itself; you can close this terminal.'; else echo "[CP Forge] Something failed (exit code $status), see above. Fix it (or ask the computer's administrator), then run CP Forge: Set Up This Computer again."; fi`,
    `printf 'Press Enter to close '`,
    'read -r _ || true',
  ].join('\n');
}
