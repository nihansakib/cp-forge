import * as fs from 'fs';
import * as os from 'os';
import * as vscode from 'vscode';
import { findGnuCpp, forgetGnuCpp } from './config';
import { childEnv, runProcess, setExtraPath } from './runner';
import * as setup from './setup';

const KEY_DIRS = 'cpforge.toolDirs';
const KEY_DISMISSED = 'cpforge.setupDismissed';
const KEY_READY = 'cpforge.readyShown';
const KEY_WALKTHROUGH = 'cpforge.walkthroughShown';
/** The first start on this computer went straight to the setup dialog. */
const KEY_SETUP_ASKED = 'cpforge.setupAsked';
const WATCH_MS = 10_000;
const WATCH_FOR_MS = 30 * 60_000;

const PM_NAMES: Record<setup.PackageManager, string> = {
  brew: 'Homebrew',
  winget: 'winget',
  apt: 'apt',
  dnf: 'dnf',
  yum: 'yum',
  pacman: 'pacman',
  zypper: 'zypper',
  apk: 'apk',
};

/**
 * Sets up the computer CP Forge runs on: finds the compilers (also where installers put them
 * before PATH is updated), installs the missing ones with the system's package manager in a
 * terminal the user can watch, and picks them up as soon as they are there. Nothing is installed
 * without the user's click.
 */
export class ToolSetup implements vscode.Disposable {
  readonly os: setup.Os = process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux';
  /** Latest result per tool. */
  private readonly known = new Map<setup.ToolId, setup.ToolStatus>();
  private watcher?: NodeJS.Timeout;
  private watchEnd = 0;
  private watching: setup.ToolId[] = [];
  private checking = false;
  private offering = false;
  private wingetTimer?: NodeJS.Timeout;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly output: vscode.OutputChannel,
    private readonly onChange: () => void,
  ) {
    // Folders found last time work right away; the startup check confirms them.
    setExtraPath(ctx.globalState.get<string[]>(KEY_DIRS, []).filter((d) => fs.existsSync(d)));
  }

  private get testMode(): boolean {
    return this.ctx.extensionMode === vscode.ExtensionMode.Test;
  }

  /** Required tools that are known to be missing (for the panel). */
  missing(): { id: setup.ToolId; name: string }[] {
    return [...this.known.values()].filter((s) => !s.ok && !s.optional).map((s) => ({ id: s.id, name: s.name }));
  }

  private async machine(): Promise<setup.Machine> {
    const m: setup.Machine = {
      os: this.os,
      env: process.env,
      home: os.homedir(),
      run: async (cmd, args, extra) => {
        const r = await runProcess([cmd, ...args], { timeoutMs: 20000, env: childEnv(extra) });
        return { ok: !r.spawnError && !r.timedOut && r.code === 0, out: r.stdout || r.stderr };
      },
      exists: (p) => fs.existsSync(p),
      list: (d) => {
        try {
          return fs.readdirSync(d);
        } catch {
          return [];
        }
      },
      isRoot: typeof process.getuid === 'function' && process.getuid() === 0,
    };
    if (this.os === 'darwin') m.xcodeTools = (await m.run('xcode-select', ['-p'], [])).ok;
    return m;
  }

  /** Detects the given tools and starts using the folders they were found in. */
  async check(list: setup.Tool[]): Promise<setup.ToolStatus[]> {
    forgetGnuCpp();
    const st = await setup.detect(await this.machine(), list, () => findGnuCpp());
    for (const s of st) this.known.set(s.id, s);
    // Folders found earlier for tools not checked this time stay (while they exist).
    const kept = this.ctx.globalState.get<string[]>(KEY_DIRS, []).filter((d) => fs.existsSync(d));
    const dirs = [...new Set([...setup.pathDirs([...this.known.values()]), ...kept])];
    setExtraPath(dirs);
    void this.ctx.globalState.update(KEY_DIRS, dirs);
    void vscode.commands.executeCommand('setContext', 'cpforge.toolchainReady', this.known.get('cpp')?.ok === true);
    this.onChange();
    return st;
  }

  private label(s: setup.ToolStatus): string {
    return s.version ?? s.name;
  }

  /** At startup: checks what the default language needs; asks once to install what is missing. */
  async startup(defaultLanguage: string): Promise<void> {
    const first = !this.ctx.globalState.get(KEY_WALKTHROUGH);
    if (first && !this.testMode) {
      await this.ctx.globalState.update(KEY_WALKTHROUGH, true);
      void vscode.commands.executeCommand('workbench.action.openWalkthrough', `${this.ctx.extension.id}#start`, false);
    }
    const list = setup.toolsFor(this.os, [...new Set(['cpp', defaultLanguage])]).filter((t) => !t.optional || t.id === 'time' || t.id === 'gcc');
    const st = await this.check(list);
    const missing = st.filter((s) => !s.ok && !s.optional);
    if (this.testMode) return;
    const step = setup.startupStep({
      missing: missing.length,
      readyShown: !!this.ctx.globalState.get(KEY_READY),
      asked: !!this.ctx.globalState.get(KEY_SETUP_ASKED),
      dismissed: !!this.ctx.globalState.get(KEY_DISMISSED),
    });
    if (step === 'quiet') return;
    if (step === 'ready') {
      await this.ctx.globalState.update(KEY_READY, true);
      void vscode.window.showInformationMessage(`CP Forge is ready on this computer: ${st.filter((s) => s.ok && s.version).map((s) => this.label(s)).join(' · ')}`);
      return;
    }
    const ids = [...missing.map((s) => s.id), ...st.filter((s) => !s.ok && s.id === 'time').map((s) => s.id)];
    if (step === 'dialog') {
      // First start on this computer: straight to the setup dialog (one click), rather than a
      // notification that is easy to miss.
      await this.ctx.globalState.update(KEY_SETUP_ASKED, true);
      await this.install(ids, true);
      return;
    }
    const names = missing.map((s) => s.name).join(' and ');
    const a = await vscode.window.showWarningMessage(
      `CP Forge: ${names} ${missing.length > 1 ? 'are' : 'is'} not installed on this computer. Install automatically?`,
      'Install',
      'Choose…',
      "Don't ask again",
    );
    if (a === 'Install') await this.install(ids);
    else if (a === 'Choose…') await this.run();
    else if (a === "Don't ask again") await this.ctx.globalState.update(KEY_DISMISSED, true);
  }

  /** CP Forge: Set Up This Computer. */
  async run(preselect: setup.ToolId[] = []): Promise<void> {
    const all = setup.tools(this.os);
    const st = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'CP Forge: checking this computer…' },
      () => this.check(all),
    );
    this.report(st);
    const missing = st.filter((s) => !s.ok);
    const have = st.filter((s) => s.ok && s.version);
    if (!missing.length) {
      void vscode.window.showInformationMessage(`CP Forge: everything is installed. ${have.map((s) => this.label(s)).join(' · ')}`);
      return;
    }
    const m = await this.machine();
    const pm = await setup.packageManager(m);
    const plan = setup.installPlan(this.os, pm, missing.map((s) => s.id), { isRoot: m.isRoot, xcodeTools: m.xcodeTools });
    const how = (id: setup.ToolId) =>
      plan.installs.includes(id) ? (pm ? `with ${PM_NAMES[pm]}` : this.os === 'darwin' ? "with Apple's command line tools" : '') : 'opens the download page';
    const core = new Set<setup.ToolId>(['cpp', 'gcc', 'time', ...preselect]);
    type Item = vscode.QuickPickItem & { id?: setup.ToolId };
    const items: Item[] = [];
    if (have.length) items.push({ label: `Installed: ${have.map((s) => this.label(s)).join(' · ')}`, kind: vscode.QuickPickItemKind.Separator });
    items.push(
      ...missing.map((s) => ({
        id: s.id,
        label: s.name,
        description: how(s.id) + (s.optional ? ' · recommended' : ''),
        picked: core.has(s.id),
      })),
    );
    const picked = await vscode.window.showQuickPick(items, {
      canPickMany: true,
      title: 'CP Forge: install on this computer',
      placeHolder: 'Pick what to install, then press Enter',
      ignoreFocusOut: true,
    });
    if (!picked?.length) return;
    await this.install(picked.map((p) => p.id!).filter(Boolean));
  }

  /**
   * Installs the tools: one terminal for the package manager, download pages for the rest.
   * `firstRun`: the dialog shown by itself the first time CP Forge starts on this computer.
   */
  async install(ids: setup.ToolId[], firstRun = false): Promise<void> {
    if (!ids.length) return;
    const m = await this.machine();
    const pm = await setup.packageManager(m);
    const plan = setup.installPlan(this.os, pm, ids, { isRoot: m.isRoot, xcodeTools: m.xcodeTools });
    const names = (list: setup.ToolId[]) => list.map((id) => setup.tools(this.os).find((t) => t.id === id)?.name ?? id).join(', ');
    const title = firstRun ? `CP Forge: set up this computer. ${names(ids)} ${ids.length > 1 ? 'are' : 'is'} not installed yet.` : `Install ${names(ids)}?`;
    if (plan.needsWinget) return this.offerWinget(ids, plan, title);
    let detail = '';
    if (plan.commands.length) detail += `CP Forge will run this in a terminal:\n\n${plan.commands.join('\n')}`;
    if (plan.asksPassword) detail += '\n\nYour computer password may be asked, or an installer window opens.';
    if (plan.manual.length) detail += `${detail ? '\n\n' : ''}No installer here for ${names(plan.manual.map((x) => x.id))}: its download page opens in your browser.`;
    if (plan.commands.length) detail += '\n\nCP Forge starts using them as soon as they are installed.';
    const go = await vscode.window.showInformationMessage(title, { modal: true, detail }, 'Install', ...(firstRun ? ['Choose…'] : []));
    if (go === 'Choose…') return this.run(ids);
    if (go !== 'Install') {
      if (firstRun) void vscode.window.showInformationMessage('CP Forge: you can set up this computer later from the panel, or with "CP Forge: Set Up This Computer".');
      return;
    }
    let term: vscode.Terminal | undefined;
    if (plan.commands.length) term = this.terminal(plan);
    for (const x of plan.manual) await vscode.env.openExternal(vscode.Uri.parse(x.url));
    this.watch(ids, term);
  }

  /**
   * Windows without winget: opens App Installer in the Microsoft Store, waits for winget to
   * appear, then installs the tools with it. The download pages are the other way.
   */
  private async offerWinget(ids: setup.ToolId[], plan: setup.InstallPlan, title: string): Promise<void> {
    const detail =
      'This computer does not have winget (Microsoft\'s App Installer), which installs compilers in one go.\n\n' +
      'Get it from the Microsoft Store (free). CP Forge notices when it is there and installs the rest by itself.\n\n' +
      'Or download each tool from its website.';
    const a = await vscode.window.showInformationMessage(title, { modal: true, detail }, 'Get winget', 'Open Download Pages');
    if (a === 'Get winget') {
      const opened = await vscode.env.openExternal(vscode.Uri.parse(setup.WINGET_STORE_URL));
      if (!opened) await vscode.env.openExternal(vscode.Uri.parse(setup.WINGET_WEB_URL));
      this.awaitWinget(ids);
    } else if (a === 'Open Download Pages') {
      for (const x of plan.manual) await vscode.env.openExternal(vscode.Uri.parse(x.url));
      this.watch(ids);
    }
  }

  private awaitWinget(ids: setup.ToolId[]): void {
    if (this.wingetTimer) clearInterval(this.wingetTimer);
    const end = Date.now() + WATCH_FOR_MS;
    this.wingetTimer = setInterval(async () => {
      if (Date.now() > end) return this.stopWinget();
      if ((await setup.packageManager(await this.machine())) !== 'winget') return;
      this.stopWinget();
      void vscode.window.showInformationMessage('CP Forge: winget is ready.');
      await this.install(ids);
    }, WATCH_MS);
  }

  private stopWinget(): void {
    if (this.wingetTimer) clearInterval(this.wingetTimer);
    this.wingetTimer = undefined;
  }

  private terminal(plan: setup.InstallPlan): vscode.Terminal {
    const script = setup.installScript(plan);
    // Windows: winget may sit in a folder the running VS Code's PATH does not have yet.
    const env = childEnv(this.os === 'win32' ? [setup.wingetDir(process.env, os.homedir())] : []);
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    const opts: vscode.TerminalOptions =
      plan.shell === 'powershell'
        ? {
            name: 'CP Forge Setup',
            shellPath: 'powershell.exe',
            shellArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
            env: { [pathKey]: env[pathKey] ?? '' },
          }
        : { name: 'CP Forge Setup', shellPath: fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh', shellArgs: ['-c', script] };
    const term = vscode.window.createTerminal(opts);
    term.show();
    return term;
  }

  /** Checks again every few seconds (and when the terminal closes) until the tools are there. */
  private watch(ids: setup.ToolId[], term?: vscode.Terminal): void {
    this.watching = [...new Set([...this.watching, ...ids])];
    this.watchEnd = Date.now() + WATCH_FOR_MS;
    const tick = async (final: boolean) => {
      if (this.checking || !this.watching.length) return;
      this.checking = true;
      try {
        const list = setup.tools(this.os).filter((t) => this.watching.includes(t.id));
        const st = await this.check(list);
        const ready = st.filter((s) => s.ok);
        if (ready.length) {
          this.watching = this.watching.filter((id) => !ready.some((s) => s.id === id));
          void vscode.window.showInformationMessage(`CP Forge: ready ✓ ${ready.map((s) => this.label(s)).join(' · ')}`);
        }
        if (!this.watching.length || Date.now() > this.watchEnd) this.stopWatch();
        else if (final) {
          const left = st.filter((s) => !s.ok).map((s) => s.name);
          void vscode.window
            .showWarningMessage(`CP Forge: ${left.join(', ')} not found yet. If the installer is still running, CP Forge keeps checking.`, 'Set up again', 'Doctor')
            .then((a) => (a === 'Set up again' ? this.run() : a === 'Doctor' ? vscode.commands.executeCommand('cpforge.doctor') : undefined));
        }
      } finally {
        this.checking = false;
      }
    };
    if (!this.watcher) this.watcher = setInterval(() => void tick(false), WATCH_MS);
    if (term) {
      const sub = vscode.window.onDidCloseTerminal((t) => {
        if (t !== term) return;
        sub.dispose();
        // Give PATH-less installers (winget portable packages) a moment to finish writing files.
        setTimeout(() => void tick(true), 1500);
      });
      this.disposables.push(sub);
    }
  }

  private stopWatch(): void {
    if (this.watcher) clearInterval(this.watcher);
    this.watcher = undefined;
    this.watching = [];
  }

  /**
   * A compiler or interpreter could not be started. Looks for it again (it may have just been
   * installed); true when it was found, so the caller can try again. Otherwise offers to install it.
   */
  async fixMissing(langId: string, langName: string): Promise<boolean> {
    const list = setup.toolsFor(this.os, [langId]).filter((t) => !t.optional);
    if (!list.length) return false;
    const st = await this.check(list);
    if (st.every((s) => s.ok)) return true;
    if (this.offering || this.testMode) return false;
    this.offering = true;
    try {
      const names = st.filter((s) => !s.ok).map((s) => s.name).join(' and ');
      const a = await vscode.window.showErrorMessage(`CP Forge: ${names} is not installed on this computer (needed for ${langName}).`, 'Install automatically', 'Set a path…');
      if (a === 'Install automatically') await this.install(st.filter((s) => !s.ok).map((s) => s.id));
      else if (a === 'Set a path…') await vscode.commands.executeCommand('workbench.action.openSettings', 'cpforge.languages');
    } finally {
      this.offering = false;
    }
    return false;
  }

  /** Lines for the output channel (also used by Doctor). */
  report(st: setup.ToolStatus[] = [...this.known.values()]): void {
    const out = this.output;
    out.appendLine(`CP Forge setup (${this.os === 'darwin' ? 'macOS' : this.os === 'win32' ? 'Windows' : 'Linux'}, ${os.arch()})`);
    for (const s of st) {
      const where = s.dir ? `  (found in ${s.dir})` : '';
      out.appendLine(`${s.ok ? '✓' : s.optional ? '·' : '✗'} ${s.name.padEnd(46)} ${s.ok ? this.label(s) + where : s.optional ? 'not installed (optional)' : 'not installed'}`);
    }
    out.appendLine('');
  }

  dispose(): void {
    this.stopWatch();
    this.stopWinget();
    for (const d of this.disposables) d.dispose();
  }
}
