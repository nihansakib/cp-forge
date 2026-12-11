import { execFile } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { CheckOptions } from './checker';
import { cleanProblem, CompanionProblem, CompanionServer } from './companion';
import { compile, CompileResult, macHeaderInfo, prewarm, warmUp } from './compiler';
import { fitsFor, prettyBound } from './complexity';
import { checkerTemplate, runChecker } from './customchecker';
import { interactiveVerdict, interactorTemplate, runInteractive } from './interactive';
import { chooseCppCompiler, compilerLabel, expandHome, findGnuCpp, findLanguage, LangSpec, mergeLanguages } from './config';
import { hardLimit, judge, recheck } from './judge';
import { PanelProvider } from './panel';
import { runProcess } from './runner';
import { isLeetLang, LeetCodeInfo, leetcodeSource, stripLocalRunner } from './leetcode';
import { libLangFor } from './library';
import { LibraryUI } from './libraryui';
import * as sites from './sites';
import { toolsFor } from './setup';
import { ToolSetup } from './setupui';
import { webUrl } from './sites';
import * as storage from './storage';
import { renderTemplate } from './templates';
import { CheckerMode, ProblemData, TestCase, TestResult } from './types';

interface FileState {
  results: Record<string, TestResult>;
  compile?: { ok: boolean; output: string; timeMs?: number };
  busy?: string;
  abort?: AbortController;
  submission?: SubmissionState;
}

type SubmitStatus = 'opening' | 'filling' | 'submitted' | 'judging' | 'final' | 'manual' | 'error' | 'noextension';
const REPORTED_STATUSES: SubmitStatus[] = ['filling', 'submitted', 'judging', 'final', 'manual', 'error'];

/** The last submission of a file, as the panel shows it. */
interface SubmissionState {
  token: string;
  site: string;
  status: SubmitStatus;
  /** AC / WA / TLE / MLE / RE / CE / OLE when the site's verdict maps to one. */
  verdict?: string;
  /** The verdict as the site words it ("Wrong answer on test 3"). */
  text?: string;
  time?: string;
  memory?: string;
  message?: string;
  /** The submission's page on the site. */
  url?: string;
}

/** A solution waiting for the browser extension to fetch it. */
interface PendingSubmission {
  file: string;
  created: number;
  code: string;
  language: string;
  fileName: string;
  languageHint?: string;
  target: sites.SubmitTarget;
}

const SUBMISSION_TTL = 30 * 60 * 1000;
/** How long a problem opened in the browser by Import may come back through CP Forge Submit. */
const BROWSER_IMPORT_TTL = 15 * 60 * 1000;
/** Sites whose pages the CP Forge Submit extension can send back (its host permissions). */
const BROWSER_IMPORT_SITES = new Set(['codeforces', 'atcoder', 'cses']);
/** How long CP Forge Submit may take to fetch a page in the background before a tab opens instead. */
const BROWSER_FETCH_WAIT = 15 * 1000;
/**
 * Just after VS Code starts, CP Forge Submit has not found it yet: the browser looks every half
 * minute (every two seconds right after VS Code went away). Import waits this long for it.
 */
const BROWSER_LINK_GRACE = 40 * 1000;
/** globalState: when CP Forge Submit was last connected (it is installed, with the live link). */
const BROWSER_SEEN_KEY = 'cpforge.browserSeen';

/** A problem that Import asked the browser for; `done` is its name once it has arrived. */
interface PendingImport {
  url: string;
  site: string;
  created: number;
  /** A tab shows the page (opened by CP Forge, or by CP Forge Submit when the site wanted a check). */
  tab?: boolean;
  done?: string;
}


/** Sent by the Create Problem / Problem settings form in the panel. */
interface ProblemForm {
  name?: string;
  group?: string;
  url?: string;
  language?: string;
  folder?: string;
  fileName?: string;
  template?: 'default' | 'blank' | 'file';
  templatePath?: string;
  saveTemplate?: boolean;
  timeLimit?: number | string;
  memoryLimit?: number | string;
  checker?: string;
  interactive?: boolean;
  /** From "Import from a site" for LeetCode: the function and the code templates. */
  leetcode?: LeetCodeInfo | null;
  tests?: { input?: string; output?: string }[];
}

const CHECKERS = ['token', 'nocase', 'exact', 'float', 'custom'];


/** Integer within [lo, hi], or undefined when empty / not a number. */
function intIn(v: unknown, lo: number, hi: number): number | undefined {
  if (v === '' || v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : undefined;
}

const VIEW_TEXT_LIMIT = 64 * 1024;
const HELPER_RE = /^(.*)__(checker|interactor)$/;

function truncate(s: string | undefined): string {
  if (!s || s.length <= VIEW_TEXT_LIMIT) return s ?? '';
  return s.slice(0, VIEW_TEXT_LIMIT) + `\n… (${Math.round(s.length / 1024)} KB total, truncated)`;
}

function cfg() {
  const c = vscode.workspace.getConfiguration('cpforge');
  return {
    port: c.get<number>('port', 27121),
    timeLimit: c.get<number>('timeLimit', 2000),
    checker: c.get<CheckerMode>('checker', 'token'),
    epsilon: c.get<number>('floatEpsilon', 1e-6),
    defaultLanguage: c.get<string>('defaultLanguage', 'cpp'),
    problemsFolder: c.get<string>('problemsFolder', ''),
    groupByContest: c.get<boolean>('groupByContest', false),
    templates: c.get<Record<string, string>>('templates', {}),
    languages: chooseCppCompiler(
      mergeLanguages(c.get<Record<string, Partial<LangSpec>>>('languages', {})),
      c.get<string>('cppCompiler', 'auto'),
      !!c.get<Record<string, Partial<LangSpec>>>('languages', {})?.cpp?.compile,
    ),
    measureMemory: c.get<boolean>('measureMemory', true),
    autoCollapse: c.get<boolean>('autoCollapseAccepted', true),
    runOnSave: c.get<boolean>('runOnSave', false),
    askLanguage: c.get<boolean>('askLanguage', true),
    fastCompile: c.get<boolean>('fastCompile', true),
    compileAhead: c.get<boolean>('compileAhead', true),
    parallelTests: c.get<number>('parallelTests', 0),
    submitLanguage: c.get<Record<string, string>>('submitLanguage', {}),
    complexityHint: c.get<boolean>('complexityHint', true),
  };
}

export class Controller implements vscode.Disposable {
  private current?: string;
  private readonly problems = new Map<string, ProblemData>();
  private readonly pendingSubmissions = new Map<string, PendingSubmission>();
  /** Problems Import opened in the browser, by token: their page comes back from CP Forge Submit. */
  private readonly pendingImports = new Map<string, PendingImport>();
  /** The last batch of problems sent from the browser that brought VS Code to the front. */
  private raisedFor?: string;
  /** When the listener last started (CP Forge Submit reconnects within moments of it). */
  private serverStarted = Date.now();
  /** Problems per folder for the contest view (refreshed every few seconds). */
  private readonly contestCache = new Map<string, { at: number; list: { file: string; name: string; group?: string; verdict?: string; receivedAt?: number }[] }>();
  private readonly states = new Map<string, FileState>();
  private readonly panel: PanelProvider;
  private readonly server: CompanionServer;
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('cpforge');
  private readonly statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  private readonly output = vscode.window.createOutputChannel('CP Forge');
  private readonly disposables: vscode.Disposable[] = [];
  private receiveQueue: Promise<void> = Promise.resolve();
  /** Language picked for a contest sent all at once (Competitive Companion batch id → language id). */
  private readonly batchLanguage = new Map<string, string>();
  private macNoteShown = false;
  private readonly tools: ToolSetup;
  /** Files already run again once after a missing interpreter was found. */
  private readonly retriedMissing = new Set<string>();
  /** Complexity hints by problem URL (null: the statement has no constraints). */
  private readonly hints = new Map<string, { name: string; bound: number } | null>();
  /** Problems whose page was already read for the hint in this session. */
  private readonly hintTried = new Set<string>();
  private refreshTimer?: NodeJS.Timeout;
  /** The build ahead of a Run (cpforge.compileAhead): its timer, and the file being compiled. */
  private aheadTimer?: NodeJS.Timeout;
  private ahead?: { file: string; stop: AbortController };
  /** Asks the panel to open the problem form (nonce makes each request unique). */
  private formRequest?: { mode: 'create' | 'edit'; nonce: number; focus?: string };

  constructor(private readonly ctx: vscode.ExtensionContext) {
    this.panel = new PanelProvider(ctx.extensionUri, (m) => this.handleMessage(m), () => this.viewState());
    this.server = new CompanionServer(
      (p) => (this.receiveQueue = this.receiveQueue.then(() => this.receiveProblem(p)).catch((e) => this.showError(e))),
      () => {
        // Remembered so Import knows CP Forge Submit is installed even while it is not connected.
        if (this.server.browsers > 0) void this.ctx.globalState.update(BROWSER_SEEN_KEY, Date.now());
        this.refresh();
      },
      (method, path, body) => this.submitRoute(method, path, body),
    );
    this.startServer(cfg().port);
    this.tools = new ToolSetup(ctx, this.output, () => this.refresh());
    // The browser extension folder keeps its path across updates; refresh it from this version.
    setTimeout(() => void this.browserFolder(), 3000);
    // Finds the compilers on this computer and offers to install the missing ones (once).
    setTimeout(() => void this.tools.startup(cfg().defaultLanguage).catch(() => undefined), 1500);
    // C++ ready before the first Run: header checks and the precompiled <bits/stdc++.h>.
    setTimeout(() => void this.prewarmCpp(), 6000);

    const reg = (id: string, fn: (...a: any[]) => any) => vscode.commands.registerCommand(id, fn);
    this.disposables.push(
      vscode.window.registerWebviewViewProvider(PanelProvider.viewId, this.panel, { webviewOptions: { retainContextWhenHidden: true } }),
      reg('cpforge.runAll', () => this.withFile((f) => this.runTests(f), true)),
      reg('cpforge.addTestcase', () => this.withFile((f) => this.addTest(f), true)),
      reg('cpforge.addTestFromFile', () => this.withFile((f) => this.addTestFromFile(f), true)),
      reg('cpforge.newProblem', () => this.openForm('create')),
      reg('cpforge.importProblem', () => this.openForm('create', 'query')),
      reg('cpforge.editProblem', () => this.openForm('edit')),
      reg('cpforge.submit', () => this.withFile((f) => this.submit(f))),
      reg('cpforge.createInteractor', () => this.withFile((f) => this.createInteractor(f), true)),
      reg('cpforge.browserExtension', () => this.browserExtensionHelp()),
      reg('cpforge.doctor', () => this.doctor()),
      reg('cpforge.setup', () => this.tools.run()),
      // Used by the integration tests: what was found on this computer.
      reg('cpforge._toolStatus', () => this.tools.check(toolsFor(this.tools.os, ['cpp', 'python']))),
      this.tools,
      reg('cpforge.restartServer', () => this.startServer(cfg().port)),
      new LibraryUI(ctx, () => cfg().languages.find((l) => l.id === 'cpp')?.compile?.[0]),
      vscode.window.onDidChangeActiveTextEditor((e) => this.onEditor(e)),
      vscode.workspace.onDidSaveTextDocument((d) => {
        if (d.uri.scheme === 'file') this.compileAhead(d.uri.fsPath, 300);
        if (cfg().runOnSave && vscode.workspace.isTrusted && d.uri.scheme === 'file' && this.current && this.solutionFor(d.uri.fsPath) === this.current) {
          void this.runTests(this.current);
        }
      }),
      vscode.workspace.onDidGrantWorkspaceTrust(() => this.refresh()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('cpforge.port')) this.startServer(cfg().port);
        if (e.affectsConfiguration('cpforge')) this.refresh();
      }),
      this.diagnostics,
      this.statusItem,
      this.output,
    );
    this.statusItem.command = 'cpforge.panel.focus';
    this.onEditor(vscode.window.activeTextEditor);
  }

  dispose(): void {
    clearTimeout(this.aheadTimer);
    this.ahead?.stop.abort();
    this.server.stop();
    for (const s of this.states.values()) s.abort?.abort();
    this.disposables.forEach((d) => d.dispose());
  }

  // ------------------------------------------------------------------ helpers

  private get storageDir(): string {
    return this.ctx.globalStorageUri.fsPath;
  }

  private get shimDir(): string {
    return path.join(this.ctx.extensionPath, 'resources', 'include');
  }

  private get sanitize(): boolean {
    if (process.platform === 'win32') return false; // MinGW has no AddressSanitizer
    return this.ctx.globalState.get<boolean>('sanitize', false);
  }

  private showError(e: unknown) {
    vscode.window.showErrorMessage(`CP Forge: ${e instanceof Error ? e.message : String(e)}`);
  }

  /** Checker / interactor files map back to their main solution so the panel does not jump. */
  private solutionFor(file: string): string {
    const m = HELPER_RE.exec(path.basename(file, path.extname(file)));
    if (m) {
      const dir = path.dirname(file);
      for (const l of cfg().languages) {
        for (const ext of l.extensions) {
          const cand = path.join(dir, m[1] + ext);
          if (fs.existsSync(cand)) return cand;
        }
      }
    }
    return file;
  }

  private onEditor(e: vscode.TextEditor | undefined) {
    if (!e || e.document.uri.scheme !== 'file') return;
    const f = e.document.uri.fsPath;
    if (!findLanguage(f, cfg().languages)) return;
    const sol = this.solutionFor(f);
    if (sol !== this.current) {
      this.current = sol;
      this.refresh();
      this.compileAhead(sol, 1200);
    }
  }

  /**
   * Compiles a problem's solution when it is saved or opened, so a Run finds it built (and, on
   * macOS and Windows, already checked by the system) and starts the tests at once. One file at a
   * time: a newer one stops the build of another; a Run of the same source waits for this build.
   */
  private compileAhead(file: string, delay: number) {
    const c = cfg();
    if (!c.compileAhead || !vscode.workspace.isTrusted) return;
    const lang = findLanguage(file, c.languages);
    if (!lang?.compile?.length || lang.id === 'kotlin') return; // kotlinc takes long and much memory: only on Run
    if (!this.problems.has(file) && !fs.existsSync(storage.dataFile(file))) return; // a CP Forge problem
    clearTimeout(this.aheadTimer);
    this.aheadTimer = setTimeout(async () => {
      if (this.states.get(file)?.busy) return; // a Run compiles it
      if (this.ahead && this.ahead.file !== file) this.ahead.stop.abort();
      const stop = new AbortController();
      this.ahead = { file, stop };
      try {
        const cr = await compile(file, lang, {
          storageDir: this.storageDir,
          sanitize: this.sanitize,
          shimIncludeDir: this.shimDir,
          signal: stop.signal,
          fastCompile: c.fastCompile,
          background: true,
        });
        if (cr.aborted) return;
        if (!cr.skipped) this.setDiagnostics(file, cr);
        if (cr.ok) await warmUp(cr);
      } catch {
        /* a Run says what is wrong */
      } finally {
        if (this.ahead?.stop === stop) this.ahead = undefined;
      }
    }, delay);
  }

  /** Header checks and the precompiled <bits/stdc++.h>, a few seconds after start, where C++ is used. */
  private async prewarmCpp() {
    const c = cfg();
    if (!c.compileAhead || !vscode.workspace.isTrusted) return;
    const lang = c.languages.find((l) => l.id === 'cpp');
    const open = vscode.window.activeTextEditor?.document.fileName ?? '';
    if (!lang || (c.defaultLanguage !== 'cpp' && !lang.extensions.some((x) => open.endsWith(x)))) return;
    await prewarm(lang, { storageDir: this.storageDir, sanitize: this.sanitize, shimIncludeDir: this.shimDir, fastCompile: c.fastCompile }).catch(() => undefined);
  }

  private async withFile(fn: (f: string) => unknown, reveal = false) {
    const e = vscode.window.activeTextEditor;
    if (e && e.document.uri.scheme === 'file' && findLanguage(e.document.uri.fsPath, cfg().languages)) {
      this.current = this.solutionFor(e.document.uri.fsPath);
    }
    if (!this.current) {
      vscode.window.showInformationMessage('CP Forge: open a solution file first (.cpp, .py, .java, ...).');
      return;
    }
    if (reveal) void vscode.commands.executeCommand('cpforge.panel.focus');
    try {
      await fn(this.current);
    } catch (err) {
      this.showError(err);
    }
  }

  private state(file: string): FileState {
    let s = this.states.get(file);
    if (!s) {
      s = { results: {} };
      this.states.set(file, s);
    }
    return s;
  }

  private problem(file: string): ProblemData {
    let p = this.problems.get(file);
    if (!p) {
      p = storage.load(file) ?? {
        version: 1,
        name: path.basename(file, path.extname(file)),
        tests: [{ id: storage.newId(), input: '', output: '' }],
      };
      this.problems.set(file, p);
    }
    return p;
  }

  private save(file: string) {
    this.contestCache.delete(path.dirname(file));
    storage.save(file, this.problem(file));
  }

  private checkerOptions(file: string): CheckOptions {
    const c = cfg();
    return { mode: this.problem(file).checker ?? c.checker, epsilon: c.epsilon };
  }

  private timeLimit(file: string): number {
    return this.problem(file).timeLimit ?? cfg().timeLimit;
  }

  private refresh() {
    // Coalesce bursts (e.g. test progress) into one message per frame.
    if (this.refreshTimer) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      this.panel.refresh();
      this.updateStatus();
    }, 16);
  }

  private updateStatus() {
    const f = this.current;
    if (!f) {
      this.statusItem.hide();
      return;
    }
    const st = this.state(f);
    const tests = this.problem(f).tests;
    const res = tests.map((t) => st.results[t.id]).filter((r): r is TestResult => !!r);
    if (st.busy) this.statusItem.text = `$(sync~spin) ${st.busy}`;
    else if (!res.length) this.statusItem.text = '$(beaker) CP Forge';
    else {
      const judged = res.filter((r) => r.verdict !== 'RAN' && r.verdict !== 'SKIP');
      const ac = judged.filter((r) => r.verdict === 'AC').length;
      const ok = judged.length > 0 && ac === judged.length;
      this.statusItem.text = judged.length ? `${ok ? '$(pass-filled)' : '$(error)'} ${ac}/${judged.length} passed` : '$(beaker) Ran';
    }
    this.statusItem.tooltip = 'CP Forge: open the judge panel';
    this.statusItem.show();
  }

  private async saveIfDirty(file: string) {
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.scheme === 'file' && d.uri.fsPath === file);
    if (doc?.isDirty) await doc.save();
  }

  /** <base>__checker.<ext> and <base>__interactor.<ext> next to the solution. */
  private helperFiles(file: string): { checker?: string; interactor?: string } {
    const dir = path.dirname(file);
    const base = path.basename(file, path.extname(file));
    const find = (suffix: string) => {
      for (const l of cfg().languages) {
        for (const ext of l.extensions) {
          const cand = path.join(dir, `${base}__${suffix}${ext}`);
          if (fs.existsSync(cand)) return cand;
        }
      }
      return undefined;
    };
    return { checker: find('checker'), interactor: find('interactor') };
  }

  // ------------------------------------------------------------------ view

  snapshot() {
    return JSON.parse(JSON.stringify(this.viewState()));
  }

  private viewState() {
    const c = cfg();
    const server = { port: this.server.port, listening: this.server.listening, error: this.server.error, browsers: this.server.browsers };
    const file = this.current;
    const common = { server, meta: this.formMeta(), formRequest: this.formRequest };
    if (!file) return { file: null, ...common };
    const lang = findLanguage(file, c.languages);
    const p = this.problem(file);
    const st = this.state(file);
    const results: Record<string, TestResult> = {};
    for (const [id, r] of Object.entries(st.results)) {
      results[id] = { ...r, stdout: truncate(r.stdout), stderr: truncate(r.stderr), ...(r.transcript !== undefined ? { transcript: truncate(r.transcript) } : {}) };
    }
    const sf = this.helperFiles(file);
    return {
      file,
      fileName: path.basename(file),
      baseName: path.basename(file, path.extname(file)),
      ext: path.extname(file),
      langName: lang ? (lang.id === 'cpp' && lang.compile ? `${lang.name} · ${this.cppCompilerLabel(lang)}` : lang.name) : undefined,
      cfamily: lang?.id === 'cpp' || lang?.id === 'c',
      library: !!libLangFor(file),
      sanitizeAvailable: process.platform !== 'win32',
      missingTools: this.tools.missing(),
      problem: {
        ...p,
        tests: p.tests.map((t) => ({
          ...t,
          input: truncate(t.input),
          output: truncate(t.output),
          big: t.input.length > VIEW_TEXT_LIMIT || t.output.length > VIEW_TEXT_LIMIT,
        })),
      },
      results,
      compile: st.compile,
      busy: st.busy,
      submission: st.submission ? { ...st.submission, token: undefined } : null,
      checkerFile: sf.checker ? path.basename(sf.checker) : null,
      interactorFile: sf.interactor ? path.basename(sf.interactor) : null,
      hint: this.hintFor(file, p),
      contest: this.contestInfo(file, p),
      submitSite: p.url ? sites.submitTarget(p.url)?.siteName : undefined,
      checker: p.checker ?? c.checker,
      epsilon: c.epsilon,
      timeLimit: this.timeLimit(file),
      sanitize: this.sanitize,
      autoCollapse: c.autoCollapse,
      ...common,
    };
  }

  /**
   * "n ≤ 2·10⁵ → O(n log n)" for the panel. Problems that came without a statement (Competitive
   * Companion) get it from their page, read once in the background; a page that cannot be read
   * (blocked, browser-only site, offline) just means no hint.
   */
  private hintFor(file: string, p: ProblemData): { size: string; fits: string } | null {
    if (!cfg().complexityHint) return null;
    const h = p.complexity;
    if (h && typeof h.name === 'string' && h.name.length <= 40 && Number.isFinite(h.bound) && h.bound > 0) {
      return { size: `${h.name} ≤ ${prettyBound(h.bound)}`, fits: fitsFor(h.bound) };
    }
    if (h === undefined && p.url && !this.hintTried.has(file)) void this.loadHint(file, p.url);
    return null;
  }

  private async loadHint(file: string, url: string) {
    this.hintTried.add(file);
    let h = this.hints.get(url);
    if (h === undefined) {
      const found = await sites.complexityFor(url);
      if (found === undefined) return;
      h = found ? { name: found.name, bound: found.bound } : null;
      this.hints.set(url, h);
    }
    const p = this.problem(file);
    if (p.url !== url || p.complexity !== undefined) return;
    p.complexity = h;
    this.save(file);
    this.refresh();
  }

  /** Defaults and choices for the Create Problem form. */
  private formMeta() {
    const c = cfg();
    const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    // Suggest the folder of the problem you're working on, so contest folders stay together.
    let folder = c.problemsFolder;
    if (this.current && ws) {
      const rel = path.relative(ws, path.dirname(this.current));
      if (!rel.startsWith('..') && !path.isAbsolute(rel)) folder = rel;
    }
    return {
      languages: c.languages.map((l) => ({ id: l.id, name: l.name, ext: l.extensions[0] })),
      defaultLanguage: c.defaultLanguage,
      folder,
      workspaceName: ws ? path.basename(ws) : null,
      timeLimit: c.timeLimit,
      checker: c.checker,
      templates: c.templates,
      sites: sites.SITES,
    };
  }

  async handleMessage(m: any) {
    try {
      await this.dispatch(m);
    } catch (e) {
      this.showError(e);
    }
  }

  private async dispatch(m: any) {
    switch (m.type) {
      case 'ready':
        this.refresh();
        return;
      case 'newProblem':
        return this.openForm('create');
      case 'createProblem':
        return this.createProblem(m.form ?? {});
      case 'importProblem':
        return this.importProblem(String(m.site ?? ''), String(m.query ?? ''));
      case 'serverHelp':
        return this.serverHelp();
      case 'browserHelp':
        return this.browserExtensionHelp();
      case 'doctor':
        return this.doctor();
      case 'setup':
        return this.tools.run();
      case 'library':
        return vscode.commands.executeCommand('cpforge.insertAlgorithm', this.current ? vscode.Uri.file(this.current) : undefined);
      case 'openAuthor':
        await vscode.env.openExternal(vscode.Uri.parse('https://nihansakib.com'));
        return;
    }
    const file = this.current;
    if (!file) return;
    const p = this.problem(file);
    const st = this.state(file);
    const test = typeof m.id === 'string' ? p.tests.find((t) => t.id === m.id) : undefined;
    switch (m.type) {
      case 'updateProblem':
        return this.updateProblem(file, m.form ?? {});
      case 'runAll':
        return this.runTests(file);
      case 'runOne':
        return this.runTests(file, [m.id]);
      case 'stop':
        st.abort?.abort();
        return;
      case 'addTest':
        return this.addTest(file);
      case 'addTestFromFile':
        return this.addTestFromFile(file);
      case 'deleteTest':
        p.tests = p.tests.filter((t) => t.id !== m.id);
        delete st.results[m.id];
        this.save(file);
        this.refresh();
        return;
      case 'updateTest':
        if (test && (m.field === 'input' || m.field === 'output') && typeof m.value === 'string') {
          test[m.field as 'input' | 'output'] = m.value;
          if (m.field === 'output' && st.results[test.id]) st.results[test.id] = recheck(st.results[test.id], test.output, this.checkerOptions(file));
          this.save(file);
        }
        return;
      case 'copyTest':
        if (test) await this.copy(m.field === 'output' ? test.output : test.input);
        return;
      case 'copyOutput':
        if (test && st.results[test.id]) await this.copy(st.results[test.id].stdout);
        return;
      case 'useOutput':
        if (test && st.results[test.id]) {
          test.output = st.results[test.id].stdout;
          st.results[test.id] = recheck(st.results[test.id], test.output, this.checkerOptions(file));
          this.save(file);
          this.refresh();
        }
        return;
      case 'setChecker':
        if (CHECKERS.includes(m.mode)) {
          p.checker = m.mode;
          const co = this.checkerOptions(file);
          for (const t of p.tests) if (st.results[t.id]) st.results[t.id] = recheck(st.results[t.id], t.output, co);
          this.save(file);
          this.refresh();
        }
        return;
      case 'setTimeLimit':
        if (Number.isFinite(m.ms) && m.ms >= 50) {
          p.timeLimit = Math.round(m.ms);
          this.save(file);
          this.refresh();
        }
        return;
      case 'setSanitize':
        await this.ctx.globalState.update('sanitize', !!m.on);
        this.refresh();
        return;
      case 'openUrl':
        await this.openWeb(p.url);
        return;
      case 'openFile':
        await vscode.window.showTextDocument(vscode.Uri.file(file));
        return;
      case 'submit':
        return this.submit(file);
      case 'createChecker':
        return this.createChecker(file);
      case 'createInteractor':
        return this.createInteractor(file);
      case 'openInteractor': {
        const f = this.helperFiles(file).interactor;
        if (f) await vscode.window.showTextDocument(vscode.Uri.file(f), { viewColumn: vscode.ViewColumn.Beside, preview: false });
        return;
      }
      case 'openChecker': {
        const cf = this.helperFiles(file).checker;
        if (cf) await vscode.window.showTextDocument(vscode.Uri.file(cf), { viewColumn: vscode.ViewColumn.Beside, preview: false });
        return;
      }
      case 'openProblem': {
        const target = this.contestInfo(file, p)?.problems.find((x) => x.file === m.file);
        if (target) await vscode.window.showTextDocument(vscode.Uri.file(target.file), { preview: false });
        return;
      }
      case 'openSubmission':
        await this.openWeb(st.submission?.url);
        return;
      case 'extensionHelp':
        return this.browserExtensionHelp();
    }
  }

  private async copy(text: string) {
    await vscode.env.clipboard.writeText(text);
    vscode.window.setStatusBarMessage('$(check) Copied', 1500);
  }

  /** A test whose input (and expected output) come from files: for inputs too big to paste. */
  private async addTestFromFile(file: string) {
    const dir = vscode.Uri.file(path.dirname(file));
    const inp = await vscode.window.showOpenDialog({ title: 'Test input', openLabel: 'Use as input', canSelectMany: false, defaultUri: dir });
    if (!inp?.[0]) return;
    const ans = await vscode.window.showOpenDialog({
      title: 'Expected output (Cancel: no expected output, just run it)',
      openLabel: 'Use as expected output',
      canSelectMany: false,
      defaultUri: dir,
    });
    const LIMIT = 64 * 1024 * 1024;
    for (const u of [inp[0], ans?.[0]]) {
      if (u && fs.statSync(u.fsPath).size > LIMIT) {
        vscode.window.showWarningMessage(`CP Forge: ${path.basename(u.fsPath)} is bigger than 64 MB.`);
        return;
      }
    }
    const input = fs.readFileSync(inp[0].fsPath, 'utf8');
    const output = ans?.[0] ? fs.readFileSync(ans[0].fsPath, 'utf8') : '';
    this.problem(file).tests.push({ id: storage.newId(), input, output });
    this.save(file);
    this.refresh();
    const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
    vscode.window.setStatusBarMessage(`$(check) Added a test from ${path.basename(inp[0].fsPath)} (${mb(input.length)})${ans?.[0] ? ` with ${path.basename(ans[0].fsPath)}` : ''}`, 4000);
  }

  private addTest(file: string) {
    this.problem(file).tests.push({ id: storage.newId(), input: '', output: '' });
    this.save(file);
    this.refresh();
  }

  // ------------------------------------------------------------------ running

  /** "GCC 16" / "Apple clang": what compiles C++ right now (Sanitize builds use Apple clang on macOS). */
  private cppCompilerLabel(lang: LangSpec): string {
    const cmd = lang.compile?.[0] ?? '';
    return compilerLabel(this.sanitize && process.platform === 'darwin' && /g\+\+-\d+$/.test(cmd) ? 'g++' : cmd);
  }

  /**
   * Apple clang's cin reads numbers about 15 times slower than the judges' GCC: a hint for TLEs
   * of solutions that use cin, when C++ is compiled with Apple clang.
   */
  private cinHint(file: string, lang: LangSpec): string | undefined {
    if (process.platform !== 'darwin' || lang.id !== 'cpp' || this.cppCompilerLabel(lang) !== 'Apple clang') return undefined;
    let src = '';
    try {
      src = fs.readFileSync(file, 'utf8');
    } catch {
      return undefined;
    }
    if (!/\bcin\s*>>/.test(src)) return undefined;
    const gnu = findGnuCpp();
    return gnu && !this.sanitize
      ? ` On this Mac, Apple clang's cin is about 15× slower than on Codeforces. GCC is installed (${path.basename(gnu)}): set cpforge.cppCompiler to "auto" to use it.`
      : this.sanitize
        ? ' (Sanitize uses Apple clang, whose cin is about 15× slower than on Codeforces.)'
        : ' On this Mac, Apple clang\'s cin is about 15× slower than on Codeforces (GCC). Install GCC ("brew install gcc") and CP Forge uses it by itself, or read input with scanf.';
  }

  private async compileFor(file: string, lang: LangSpec, signal?: AbortSignal): Promise<CompileResult> {
    if (lang.id === 'cpp' && /g\+\+-\d+$/.test(lang.compile?.[0] ?? '') && !this.ctx.globalState.get<boolean>('cpforge.gccNoticeShown')) {
      void this.ctx.globalState.update('cpforge.gccNoticeShown', true);
      vscode.window.showInformationMessage(
        `CP Forge now compiles C++ with ${compilerLabel(lang.compile![0])} from Homebrew, like Codeforces: cin is much faster than with Apple clang, and pb_ds (ordered_set) works. Setting: cpforge.cppCompiler.`,
      );
    }
    const cr = await compile(file, lang, {
      storageDir: this.storageDir,
      sanitize: this.sanitize,
      shimIncludeDir: this.shimDir,
      signal,
      fastCompile: cfg().fastCompile,
    });
    if (!cr.skipped) this.setDiagnostics(file, cr);
    if (process.platform === 'darwin' && lang.id === 'cpp' && !this.macNoteShown && lang.compile) {
      const info = await macHeaderInfo(lang.compile[0], this.shimDir);
      if (info.headerFixApplied) {
        this.macNoteShown = true;
        void vscode.window
          .showWarningMessage(
            "CP Forge: your Mac's C++ headers are broken (a leftover bits/stdc++.h folder hides them), so plain g++ in the terminal fails. CP Forge is working around it automatically.",
            'How to fix',
          )
          .then((a) => a && this.doctor());
      }
    }
    return cr;
  }

  private setDiagnostics(file: string, cr: CompileResult) {
    const uri = vscode.Uri.file(file);
    const diags: vscode.Diagnostic[] = [];
    const re = /^(.*?):(\d+):(?:(\d+):)?\s*(fatal error|error|warning):\s*(.*)$/gm;
    const dir = path.dirname(file);
    for (let m = re.exec(cr.output); m; m = re.exec(cr.output)) {
      if (!cr.sourceAliases.includes(path.resolve(dir, m[1]))) continue;
      const line = Math.max(0, Number(m[2]) - 1);
      const col = m[3] ? Math.max(0, Number(m[3]) - 1) : 0;
      const d = new vscode.Diagnostic(
        new vscode.Range(line, col, line, col + 1000),
        m[5],
        m[4] === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error,
      );
      d.source = 'CP Forge';
      diags.push(d);
    }
    this.diagnostics.set(uri, diags);
  }

  async runTests(file: string, ids?: string[]) {
    const st = this.state(file);
    if (st.busy || !this.trusted()) return;
    const c = cfg();
    const lang = findLanguage(file, c.languages);
    if (!lang) {
      vscode.window.showWarningMessage(`CP Forge: no language configured for ${path.extname(file)} files.`);
      return;
    }
    const p = this.problem(file);
    const tests = p.tests.filter((t) => !ids || ids.includes(t.id));
    if (!tests.length) {
      vscode.window.showInformationMessage('CP Forge: no testcases yet. Add one with "+ Test".');
      return;
    }

    const ac = new AbortController();
    let interpreterMissing = false;
    st.abort = ac;
    st.busy = 'Saving…';
    try {
      await this.saveIfDirty(file);
      for (const t of tests) st.results[t.id] = { verdict: 'PENDING', stdout: '', stderr: '' };
      st.busy = lang.compile ? 'Compiling…' : 'Running…';
      this.refresh();

      let cr = await this.compileFor(file, lang, ac.signal);
      // Compiler not found: it may have just been installed somewhere not on PATH yet; look and retry.
      if (!cr.ok && cr.missing && !ac.signal.aborted && (await this.tools.fixMissing(lang.id, lang.name))) cr = await this.compileFor(file, lang, ac.signal);
      st.compile = lang.compile ? { ok: cr.ok, output: cr.output, timeMs: cr.timeMs } : undefined;
      if (!cr.ok) {
        for (const t of tests) st.results[t.id] = { verdict: ac.signal.aborted ? 'SKIP' : 'CE', stdout: '', stderr: '' };
        if (!ids && !ac.signal.aborted) this.setLastVerdict(file, 'CE');
        return;
      }
      await warmUp(cr);

      const jo = { timeLimit: this.timeLimit(file), memoryLimitMB: this.sanitize ? undefined : p.memoryLimit, checker: this.checkerOptions(file) };
      const tleHint = this.cinHint(file, lang);

      // Custom checker: compiled once per run.
      let checkerCmd: string[] | undefined;
      let checkerProblem: string | undefined;
      if (jo.checker.mode === 'custom') {
        const cf = this.helperFiles(file).checker;
        if (!cf) checkerProblem = `The custom checker is on, but ${path.basename(file, path.extname(file))}__checker.cpp does not exist. Click "Create checker".`;
        else {
          st.busy = 'Compiling the checker…';
          this.refresh();
          await this.saveIfDirty(cf);
          const clang = findLanguage(cf, c.languages);
          const ccr = clang ? await compile(cf, clang, { storageDir: this.storageDir, sanitize: false, shimIncludeDir: this.shimDir, signal: ac.signal, fastCompile: c.fastCompile }) : undefined;
          if (!ccr || !ccr.ok) checkerProblem = `${path.basename(cf)} does not compile:\n${ccr ? ccr.output.slice(0, 1500) : 'no language is configured for it'}`;
          else {
            await warmUp(ccr);
            checkerCmd = ccr.prepared.runCmd;
          }
        }
      }
      const checkDir = path.join(this.storageDir, 'checker');

      // Interactive problem: <name>__interactor.<ext> talks to the solution (compiled once per run).
      let interactorCmd: string[] | undefined;
      const inf = this.helperFiles(file).interactor;
      if (inf) {
        st.busy = 'Compiling the interactor…';
        this.refresh();
        await this.saveIfDirty(inf);
        const ilang = findLanguage(inf, c.languages);
        const icr = ilang ? await compile(inf, ilang, { storageDir: this.storageDir, sanitize: false, shimIncludeDir: this.shimDir, signal: ac.signal, fastCompile: c.fastCompile }) : undefined;
        if (!icr || !icr.ok) {
          const why = `${path.basename(inf)} does not compile:\n${icr ? icr.output.slice(0, 1500) : 'no language is configured for it'}`;
          for (const t of tests) st.results[t.id] = { verdict: 'SKIP', stdout: '', stderr: '', message: ac.signal.aborted ? 'Stopped.' : why };
          return;
        }
        await warmUp(icr);
        interactorCmd = icr.prepared.runCmd;
      }

      const runOne = async (t: TestCase, tag: string): Promise<TestResult> => {
        if (interactorCmd) {
          const ir = await runInteractive(cr.prepared.runCmd, interactorCmd, {
            cwd: path.dirname(file),
            input: t.input,
            answer: t.output,
            timeoutMs: hardLimit(jo.timeLimit),
            workDir: path.join(this.storageDir, 'interactor'),
            tag: `${t.id}-${tag}`,
            signal: ac.signal,
            measureMemory: c.measureMemory,
            bigStack: true,
          });
          return interactiveVerdict(ir, jo);
        }
        const r = await runProcess(cr.prepared.runCmd, {
          cwd: path.dirname(file),
          input: t.input,
          timeoutMs: hardLimit(jo.timeLimit),
          measureMemory: c.measureMemory,
          signal: ac.signal,
          bigStack: true,
        });
        let res = judge(r, t.output, jo);
        if (res.verdict === 'TLE' && tleHint) res = { ...res, message: (res.message ?? '') + tleHint };
        if (jo.checker.mode === 'custom' && ['AC', 'WA', 'RAN'].includes(res.verdict) && !ac.signal.aborted) {
          if (!checkerCmd) res = { ...res, verdict: 'RAN', diff: undefined, message: checkerProblem };
          else {
            const v = await runChecker(checkerCmd, { input: t.input, output: r.stdout, answer: t.output }, checkDir, `${t.id}-${tag}`, ac.signal);
            res = { ...res, verdict: v.verdict, diff: undefined, message: v.message || undefined };
          }
        }
        return res;
      };

      // Several tests at a time (cpforge.parallelTests).
      const workers = Math.min(this.parallelism(), tests.length);
      let next = 0;
      let done = 0;
      const worker = async (w: number) => {
        while (next < tests.length) {
          const t = tests[next++];
          if (ac.signal.aborted) {
            st.results[t.id] = { verdict: 'SKIP', stdout: '', stderr: '', message: 'Stopped.' };
            continue;
          }
          st.results[t.id] = { verdict: 'RUNNING', stdout: '', stderr: '' };
          st.busy = tests.length > 1 ? `Running tests: ${done}/${tests.length}${workers > 1 ? ` (${workers} at a time)` : ''}…` : 'Running…';
          this.refresh();
          st.results[t.id] = await runOne(t, `w${w}`);
          done++;
        }
      };
      await Promise.all(Array.from({ length: workers }, (_, w) => worker(w)));

      // A time measured while other tests ran can be too slow: measure close calls again, alone.
      if (workers > 1 && !ac.signal.aborted) {
        const close = tests.filter((t) => {
          const r = st.results[t.id];
          return r && (r.verdict === 'TLE' || (r.timeMs ?? 0) > jo.timeLimit * 0.5);
        });
        for (const [k, t] of close.entries()) {
          if (ac.signal.aborted) break;
          st.busy = `Measuring slow tests again, one at a time: ${k + 1}/${close.length}…`;
          st.results[t.id] = { verdict: 'RUNNING', stdout: '', stderr: '' };
          this.refresh();
          st.results[t.id] = await runOne(t, 'alone');
        }
      }
      if (!ids && !ac.signal.aborted) this.setLastVerdict(file, tests.map((t) => st.results[t.id]));
      interpreterMissing = !lang.compile && tests.some((t) => /^Could not start the program: command not found/.test(st.results[t.id]?.message ?? ''));
    } finally {
      st.busy = undefined;
      st.abort = undefined;
      this.refresh();
    }
    // Python / Node not found: look for it (it may have just been installed) and run once more.
    if (interpreterMissing && (await this.tools.fixMissing(lang.id, lang.name)) && !this.retriedMissing.has(file)) {
      this.retriedMissing.add(file);
      await this.runTests(file, ids);
    }
  }

  /** <name>__checker.cpp from the template, opened next to the solution; switches to the custom checker. */
  private async createChecker(file: string) {
    let cf = this.helperFiles(file).checker;
    if (!cf) {
      cf = path.join(path.dirname(file), `${path.basename(file, path.extname(file))}__checker.cpp`);
      fs.writeFileSync(cf, checkerTemplate(this.problem(file).name));
    }
    const p = this.problem(file);
    if (p.checker !== 'custom') {
      p.checker = 'custom';
      this.save(file);
    }
    await vscode.window.showTextDocument(vscode.Uri.file(cf), { viewColumn: vscode.ViewColumn.Beside, preview: false });
    this.refresh();
  }

  /** <name>__interactor.cpp from the template, opened next to the solution. */
  private async createInteractor(file: string) {
    let f = this.helperFiles(file).interactor;
    if (!f) {
      f = path.join(path.dirname(file), `${path.basename(file, path.extname(file))}__interactor.cpp`);
      fs.writeFileSync(f, interactorTemplate(this.problem(file).name));
    }
    await vscode.window.showTextDocument(vscode.Uri.file(f), { viewColumn: vscode.ViewColumn.Beside, preview: false });
    this.refresh();
  }

  /** After an interactive problem arrives: how to judge it here. */
  private interactiveNote(file: string) {
    if (this.helperFiles(file).interactor) return;
    void vscode.window
      .showInformationMessage(
        'CP Forge: this is an interactive problem. To judge it here, write an interactor: each test\'s Input becomes the interactor\'s input (for example the hidden number).',
        'Create Interactor',
      )
      .then((a) => a && this.createInteractor(file));
  }

  /** Opens an http(s) link in the browser; other schemes (command:, file:, …) are never opened. */
  private async openWeb(url: string | undefined) {
    const safe = webUrl(url);
    if (safe) await vscode.env.openExternal(vscode.Uri.parse(safe));
    else if (url) vscode.window.showWarningMessage(`CP Forge: only http and https links are opened (${url.slice(0, 80)}).`);
  }

  /**
   * Restricted Mode (an untrusted folder): no compiling or running, since the folder's own settings
   * or files could make that run any command.
   */
  private trusted(): boolean {
    if (vscode.workspace.isTrusted) return true;
    void vscode.window
      .showWarningMessage('CP Forge does not compile or run code in Restricted Mode. Trust this folder to run your solution.', 'Manage Workspace Trust')
      .then((a) => a && vscode.commands.executeCommand('workbench.trust.manage'));
    return false;
  }

  private parallelism(): number {
    const n = cfg().parallelTests;
    if (n >= 1) return Math.min(16, Math.floor(n));
    return Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));
  }

  /** Remembers how the last Run All went, for the contest view. */
  private setLastVerdict(file: string, results: TestResult[] | 'CE') {
    const p = this.problem(file);
    let v: string;
    if (results === 'CE') v = 'CE';
    else {
      const judged = results.filter((r) => r && !['RAN', 'SKIP', 'PENDING', 'RUNNING'].includes(r.verdict));
      v = !judged.length ? 'RAN' : judged.find((r) => r.verdict !== 'AC')?.verdict ?? 'AC';
    }
    if (p.lastVerdict !== v) {
      p.lastVerdict = v;
      this.save(file);
    }
  }

  /** The other problems of the same contest in this folder, with how their last run went. */
  private contestInfo(file: string, p: ProblemData) {
    if (!p.group) return null;
    const dir = path.dirname(file);
    let entry = this.contestCache.get(dir);
    if (!entry || Date.now() - entry.at > 3000) {
      const list: { file: string; name: string; group?: string; verdict?: string; receivedAt?: number }[] = [];
      let names: string[] = [];
      try {
        names = fs.readdirSync(path.join(dir, '.cpforge')).filter((n) => n.endsWith('.json'));
      } catch {
        /* no problems saved here */
      }
      for (const n of names) {
        const src = path.join(dir, n.slice(0, -5));
        if (HELPER_RE.test(path.basename(src, path.extname(src))) || !fs.existsSync(src)) continue;
        const d = this.problems.get(src) ?? storage.load(src);
        if (d) list.push({ file: src, name: d.name, group: d.group, verdict: d.lastVerdict, receivedAt: d.receivedAt });
      }
      entry = { at: Date.now(), list };
      this.contestCache.set(dir, entry);
    }
    const same = entry.list.filter((x) => x.group === p.group);
    if (same.length < 2) return null;
    const label = (x: { file: string; name: string }) => x.name.match(/^([A-Za-z]\d*|\d+)\s*[.\-:)]/)?.[1] ?? path.basename(x.file, path.extname(x.file)).slice(0, 3);
    const problems = same
      .map((x) => ({ file: x.file, label: label(x), name: x.name, verdict: x.file === file ? p.lastVerdict : x.verdict, current: x.file === file }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }) || a.file.localeCompare(b.file));
    // The same problem in two languages: tell them apart.
    for (const x of problems) if (problems.filter((y) => y.label === x.label).length > 1) x.label += path.extname(x.file);
    const times = same.map((x) => x.receivedAt).filter((t): t is number => typeof t === 'number');
    return { group: p.group, started: times.length ? Math.min(...times) : null, problems };
  }

  // ------------------------------------------------------------------ problems

  private problemsRoot(): string | undefined {
    const c = cfg();
    const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const folder = expandHome(c.problemsFolder.trim());
    if (folder && path.isAbsolute(folder)) return folder;
    if (ws) return folder ? path.join(ws, folder) : ws;
    return undefined;
  }

  private async receiveProblem(cp: CompanionProblem) {
    let root = this.problemsRoot();
    if (!root) {
      root = path.join(os.homedir(), 'cp-problems');
      vscode.window.showInformationMessage(`CP Forge: no folder is open, so problems are saved in ${root}.`);
    }
    const c = cfg();
    const url = webUrl(sites.cleanProblemUrl(cp.url));
    const tag = sites.linkTag(url);
    const dir = c.groupByContest && cp.group ? path.join(root, storage.fileBase(cp.group, tag) || 'contest') : root;
    // The same problem sent again in another language (its name in Russian, then in English) keeps its file.
    const known = this.sameProblemFiles(dir, url)[0];
    const base = known ? path.parse(known).name : storage.fileBase(cp.name, tag) || 'problem';
    const lang = await this.pickLanguage(cp, dir, base);
    if (!lang) {
      vscode.window.setStatusBarMessage(`CP Forge: ${cp.name} was not created (no language chosen)`, 5000);
      return;
    }
    const { file } = this.problemFile(dir, base, lang.extensions[0], url);
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, renderTemplate(lang.id, { problemName: cp.name, url, group: cp.group }, c.templates));
    }

    const prev = storage.load(file) ?? this.problems.get(file);
    const custom = (prev?.tests ?? []).filter((t) => !t.sample && (t.input.trim() || t.output.trim()));
    const data: ProblemData = {
      ...(prev ?? {}),
      version: 1,
      name: cp.name,
      url,
      group: cp.group,
      timeLimit: cp.timeLimit,
      memoryLimit: cp.memoryLimit,
      interactive: cp.interactive,
      receivedAt: prev?.receivedAt ?? Date.now(),
      tests: [
        ...cp.tests.map((t) => ({ id: storage.newId(), input: t.input, output: t.output, sample: true })),
        ...custom,
      ],
    };
    this.problems.set(file, data);
    storage.save(file, data);
    this.contestCache.delete(dir);
    this.states.delete(file);

    this.current = file;
    // A form left open (e.g. after "Import" opened the browser) would now point at the wrong problem.
    this.panel.post({ type: 'closeForm' });
    await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
    void vscode.commands.executeCommand('cpforge.panel.focus');
    this.refresh();
    const n = cp.tests.length;
    vscode.window.setStatusBarMessage(`$(cloud-download) Received ${cp.name} (${n} test${n === 1 ? '' : 's'})`, 4000);
    if (cp.interactive) this.interactiveNote(file);
  }

  /**
   * Asks which language to solve a received problem in (cpforge.askLanguage). Languages that
   * already have a file for this problem come first, then the last one picked, then the default.
   * A contest sent all at once is asked about once.
   */
  private async pickLanguage(cp: CompanionProblem, dir: string, base: string): Promise<LangSpec | undefined> {
    const c = cfg();
    const byId = (id: string | undefined) => c.languages.find((l) => l.id === id);
    const fallback = byId(c.defaultLanguage) ?? c.languages[0];
    const batch = cp.batch && cp.batch.size > 1 ? cp.batch.id : undefined;
    if (batch && this.batchLanguage.has(batch)) return byId(this.batchLanguage.get(batch)) ?? fallback;
    if (!c.askLanguage) return fallback;

    const last = this.ctx.globalState.get<string>('cpforge.lastLanguage');
    const exists = (l: LangSpec) => fs.existsSync(path.join(dir, base + l.extensions[0]));
    const rank = (l: LangSpec) => (exists(l) ? 0 : l.id === last ? 1 : l.id === c.defaultLanguage ? 2 : 3);
    const items = [...c.languages]
      .sort((a, b) => rank(a) - rank(b))
      .map((l) => ({
        label: l.name,
        description: [l.extensions[0], exists(l) ? `${base}${l.extensions[0]} exists` : '', l.id === last ? 'last used' : '', l.id === c.defaultLanguage ? 'default' : '']
          .filter(Boolean)
          .join(' · '),
        id: l.id,
      }));
    const more = batch ? ` (and ${cp.batch!.size - 1} more problems of this contest)` : '';
    const pick = await vscode.window.showQuickPick(items, {
      title: `CP Forge: ${cp.name}${more}`,
      placeHolder: 'Which language will you solve it in? (Esc: skip this problem)',
      ignoreFocusOut: true,
    });
    if (!pick) return undefined;
    await this.ctx.globalState.update('cpforge.lastLanguage', pick.id);
    if (batch) this.batchLanguage.set(batch, pick.id);
    return byId(pick.id);
  }

  private openForm(mode: 'create' | 'edit', focus?: string) {
    if (mode === 'edit' && !this.current) {
      vscode.window.showInformationMessage('CP Forge: open a solution file first, then edit its problem settings.');
      return;
    }
    this.formRequest = { mode, nonce: Date.now(), focus };
    void vscode.commands.executeCommand('cpforge.panel.focus');
    this.refresh();
  }

  /** "Import" in the Create Problem form: fill the form from a judge site, or get it through the browser. */
  private async importProblem(siteId: string, query: string) {
    // With CP Forge Submit connected, a browser check goes to the browser at once (no retries).
    const browser = this.server.browsers > 0;
    try {
      this.importDone(await sites.importProblem(siteId, query, undefined, { retryBlocked: !browser }));
    } catch (e) {
      if (!(e instanceof sites.BrowserNeeded)) {
        this.importReply({ ok: false, message: e instanceof Error ? e.message : String(e) });
        return;
      }
      if (e.reason === 'blocked' && e.site && BROWSER_IMPORT_SITES.has(e.site.id) && this.server.listening) {
        await this.importThroughBrowser(e.site, e.url);
        return;
      }
      await this.openWeb(e.url);
      const send = this.server.listening
        ? "Opened the problem in your browser: click Competitive Companion's green + there and it arrives here."
        : this.server.otherWindow
          ? 'Opened the problem in your browser, but another VS Code window has CP Forge\'s port, so problems from the browser go to that window. Import there, or close that window: this one then takes over.'
          : `Opened the problem in your browser, but CP Forge is not listening on port ${this.server.port} (${this.server.error ?? 'stopped'}), so Competitive Companion cannot send it yet. Use Fix at the bottom of the panel.`;
      const why =
        e.reason === 'blocked'
          ? `${e.site?.name} asked for a browser check, so CP Forge could not download it.`
          : e.reason === 'browser'
            ? `${e.site?.name} only works in a browser.`
            : 'CP Forge cannot read this site directly.';
      this.importReply({ ok: false, opened: true, site: e.site?.id, message: `${why} ${send}` });
    }
  }

  /**
   * A browser check on a judge that CP Forge Submit knows. The extension, connected over its live
   * link, fetches the page with the browser's own sign-in and checks, without a tab; only when the
   * site wants the check done by hand does it open the page, and it sends the problem once it
   * shows. Without the live link the page opens in the default browser, and the extension sends it
   * from there. The check itself is never answered or worked around.
   */
  private async importThroughBrowser(site: sites.SiteInfo, url: string) {
    const token = crypto.randomBytes(16).toString('hex');
    for (const [t, x] of this.pendingImports) if (Date.now() - x.created > BROWSER_IMPORT_TTL) this.pendingImports.delete(t);
    const pending: PendingImport = { url, site: site.name, created: Date.now() };
    this.pendingImports.set(token, pending);
    // The link goes in the form now. Without CP Forge Submit the page may never come, so what the
    // link tells (letter, contest) goes in too; with it, the full name follows in a moment.
    const known = { url: sites.cleanProblemUrl(url) };
    const installed = !!this.ctx.globalState.get<number>(BROWSER_SEEN_KEY);
    const patch = installed ? known : { ...known, ...sites.guessFromUrl(url) };
    const help = installed ? undefined : 'browserHelp';
    const openTab = async () => {
      pending.tab = true;
      // The token travels in the URL fragment, which browsers never send to the site's server.
      await this.openWeb(`${url}#cpforge-import=${token}:${this.server.port}`);
      this.importReply({
        ok: false,
        opened: true,
        site: site.id,
        patch,
        action: help,
        message: installed
          ? `${site.name} asked for a browser check, so CP Forge could not download it. Opened it in your browser: CP Forge Submit sends it here once it shows, and closes the tab.`
          : `${site.name} shows this problem only to your browser, and CP Forge Submit is not connected, so only the letter and contest are filled in. With CP Forge Submit the full name, limits and samples come by themselves, without a tab. (It opened in your browser for now; Competitive Companion's green + there works too.)`,
      });
      setTimeout(() => {
        if (pending.done || this.pendingImports.get(token) !== pending) return;
        this.importReply({
          ok: false,
          opened: true,
          action: 'browserHelp',
          message:
            "Nothing has come back from the browser. Is CP Forge Submit 0.5.2 or newer installed in the browser that opened? After an update, click its reload button on the browser's extensions page. Or click Competitive Companion's green + on the page.",
        });
      }, 30000);
    };
    // Just after VS Code started, an installed CP Forge Submit has not connected yet: give it a moment.
    if (this.server.browsers === 0 && installed && Date.now() - this.serverStarted < BROWSER_LINK_GRACE) {
      this.importReply({ ok: false, pending: true, site: site.id, patch: known, message: `${site.name} asked for a browser check: waiting for CP Forge Submit to connect…` });
      while (this.server.browsers === 0 && Date.now() - this.serverStarted < BROWSER_LINK_GRACE) await new Promise((r) => setTimeout(r, 250));
    }
    if (this.server.tell({ type: 'import', token, url }) === 0) {
      await openTab();
      return;
    }
    this.importReply({ ok: false, pending: true, site: site.id, patch: known, message: `${site.name} asked for a browser check: getting the problem through your browser…` });
    setTimeout(() => {
      if (!pending.done && !pending.tab && this.pendingImports.get(token) === pending) void openTab();
    }, BROWSER_FETCH_WAIT);
  }

  private importReply(r: {
    ok: boolean;
    message: string;
    site?: string;
    patch?: Record<string, unknown>;
    opened?: boolean;
    open?: boolean;
    pending?: boolean;
    /** A link under the message: 'browserHelp' (set up CP Forge Submit). */
    action?: string;
  }) {
    this.panel.post({ type: 'importResult', ...r });
  }

  /**
   * Fills the Create Problem form with an imported problem (opening the form when it came from the
   * browser); `tab` brings VS Code back when the user was taken to the browser for it.
   */
  private importDone(p: sites.ImportedProblem, fromBrowser = false, tab = false) {
    this.hints.set(p.url, p.complexity ? { name: p.complexity.name, bound: p.complexity.bound } : null);
    const n = p.tests.length;
    const facts = [
      n ? `${n} sample${n === 1 ? '' : 's'}` : 'no samples on the page',
      p.timeLimit ? `${p.timeLimit} ms` : '',
      p.memoryLimit ? `${p.memoryLimit} MB` : '',
    ].filter(Boolean);
    this.importReply({
      ok: true,
      open: fromBrowser,
      site: p.site,
      message:
        `Imported from ${p.siteName}${fromBrowser ? ' through your browser' : ''}: ${facts.join(', ')}.` +
        (p.interactive ? ' Interactive: judge it with an interactor (Create Interactor after creating the problem).' : '') +
        ' Check it, then click Create problem.',
      patch: {
        name: p.name,
        group: p.group ?? '',
        url: p.url,
        ...(p.timeLimit ? { timeLimit: p.timeLimit } : {}),
        ...(p.memoryLimit ? { memoryLimit: p.memoryLimit } : {}),
        interactive: !!p.interactive,
        leetcode: p.leetcode ?? null,
        tests: n ? p.tests : [{ input: '', output: '' }],
      },
    });
    if (fromBrowser) void vscode.commands.executeCommand('cpforge.panel.focus');
    if (tab) {
      raiseWindow();
      void vscode.window.showInformationMessage(`CP Forge: "${p.name}" came back from your browser.`);
    }
  }

  private formResult(ok: boolean, message?: string) {
    this.panel.post({ type: 'formResult', ok, message });
  }

  /**
   * Put the cursor where the solution goes: the first blank indented line (body of solve() in the
   * C++ template), or select a placeholder `pass` (Python) so typing replaces it.
   */
  private async openAtCursor(file: string) {
    const editor = await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
    for (let i = 0; i < editor.document.lineCount; i++) {
      const line = editor.document.lineAt(i).text;
      let sel: vscode.Selection | undefined;
      if (line.length > 0 && line.trim() === '') sel = new vscode.Selection(i, line.length, i, line.length);
      else if (line.trim() === 'pass') sel = new vscode.Selection(i, line.indexOf('pass'), i, line.indexOf('pass') + 4);
      if (sel) {
        editor.selection = sel;
        editor.revealRange(sel, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
        break;
      }
    }
  }

  private async createProblem(f: ProblemForm) {
    const c = cfg();
    const name = String(f.name ?? '').trim();
    if (!name) return this.formResult(false, 'Give the problem a name.');
    const lang = c.languages.find((l) => l.id === f.language);
    if (!lang) return this.formResult(false, 'Choose a language.');

    const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const folder = expandHome(String(f.folder ?? '').trim());
    let dir: string;
    if (folder && path.isAbsolute(folder)) dir = folder;
    else if (ws) dir = path.join(ws, folder);
    else return this.formResult(false, 'No folder is open in VS Code. Open a folder first, or set cpforge.problemsFolder to a full folder path.');

    const ext = lang.extensions[0];
    let base = String(f.fileName ?? '').trim();
    if (base.toLowerCase().endsWith(ext)) base = base.slice(0, -ext.length);
    const url = webUrl(sites.cleanProblemUrl(String(f.url ?? '').trim()));
    base = (base ? storage.sanitizeName(base) : storage.fileBase(name, sites.linkTag(url))) || 'problem';
    // A file named by the user is theirs to replace; a name made from the problem's moves aside for another problem.
    const { file } = String(f.fileName ?? '').trim() ? { file: path.join(dir, base + ext) } : this.problemFile(dir, base, ext, url);
    const group = String(f.group ?? '').trim() || undefined;
    const info = { problemName: name, url, group };
    let source: string;
    let templatePath: string | undefined;
    if (f.template === 'blank') source = '';
    else if (f.template === 'file') {
      templatePath = expandHome(String(f.templatePath ?? '').trim());
      if (!templatePath) return this.formResult(false, 'Choose a template file, or switch the template back to Default.');
      if (!fs.existsSync(templatePath)) return this.formResult(false, `Template file not found: ${templatePath}`);
      source = renderTemplate(lang.id, info, { [lang.id]: templatePath });
    } else source = renderTemplate(lang.id, info, c.templates);

    // LeetCode: its code template, plus a local runner for C++ and Python.
    const lc = f.leetcode && typeof f.leetcode.slug === 'string' && f.leetcode.meta && f.leetcode.snippets ? f.leetcode : undefined;
    let leetNote: string | undefined;
    if (lc && f.template !== 'blank' && f.template !== 'file') {
      if (isLeetLang(lang.id)) {
        const made = leetcodeSource(lang.id, lc, { name, url });
        source = made.source;
        if (!made.runnable) leetNote = 'CP Forge cannot run this LeetCode problem locally (its arguments use types it does not know). The code template is in the file.';
      } else {
        const slug = ({ java: 'java', kotlin: 'kotlin', rust: 'rust', go: 'golang', javascript: 'javascript', c: 'c' } as Record<string, string>)[lang.id];
        const snippet = slug ? lc.snippets[slug] : undefined;
        if (snippet) source = `${lang.comment} ${name}\n${url ? `${lang.comment} ${url}\n` : ''}\n${snippet}\n`;
        leetNote = `CP Forge runs LeetCode examples in C++ and Python. In ${lang.name}, add a main that reads the examples to run them here.`;
      }
    }

    const exists = fs.existsSync(file);
    if (exists) {
      const choice = await vscode.window.showWarningMessage(
        `${path.basename(file)} already exists.`,
        { modal: true, detail: 'Your code stays as it is. Only the problem details and testcases are replaced.' },
        'Replace details & tests',
      );
      if (!choice) return this.formResult(false, `${path.basename(file)} already exists. Pick another file name.`);
    }

    const tests = (Array.isArray(f.tests) ? f.tests : [])
      .map((t) => ({ input: String(t?.input ?? ''), output: String(t?.output ?? '') }))
      .filter((t) => t.input.trim() || t.output.trim());
    const data: ProblemData = {
      version: 1,
      name,
      url,
      group,
      timeLimit: intIn(f.timeLimit, 50, 600000),
      memoryLimit: intIn(f.memoryLimit, 1, 65536),
      checker: CHECKERS.includes(String(f.checker)) ? (f.checker as CheckerMode) : undefined,
      ...(f.interactive === true ? { interactive: true } : {}),
      tests: tests.length
        ? tests.map((t) => ({ id: storage.newId(), ...t, sample: true }))
        : [{ id: storage.newId(), input: '', output: '' }],
    };

    fs.mkdirSync(dir, { recursive: true });
    if (!exists) fs.writeFileSync(file, source);
    storage.save(file, data);
    this.problems.set(file, data);
    this.states.delete(file);
    if (templatePath && f.saveTemplate) {
      await vscode.workspace
        .getConfiguration('cpforge')
        .update('templates', { ...c.templates, [lang.id]: templatePath }, vscode.ConfigurationTarget.Global);
    }
    this.current = file;
    this.formResult(true);
    await this.openAtCursor(file);
    this.refresh();
    vscode.window.setStatusBarMessage(`$(check) Created ${path.basename(file)}`, 3000);
    if (leetNote && !exists) vscode.window.showInformationMessage(`CP Forge: ${leetNote}`);
    if (data.interactive) this.interactiveNote(file);
  }

  private updateProblem(file: string, f: ProblemForm) {
    const name = String(f.name ?? '').trim();
    if (!name) return this.formResult(false, 'Give the problem a name.');
    const p = this.problem(file);
    p.name = name;
    p.url = webUrl(String(f.url ?? '').trim());
    p.group = String(f.group ?? '').trim() || undefined;
    p.timeLimit = intIn(f.timeLimit, 50, 600000);
    p.memoryLimit = intIn(f.memoryLimit, 1, 65536);
    if (CHECKERS.includes(String(f.checker))) p.checker = f.checker as CheckerMode;
    const st = this.state(file);
    const co = this.checkerOptions(file);
    for (const t of p.tests) if (st.results[t.id]) st.results[t.id] = recheck(st.results[t.id], t.output, co);
    this.save(file);
    this.formResult(true);
    this.refresh();
  }

  // ------------------------------------------------------------------ submitting

  /**
   * Submit: run every test; when all pass, hand the code to the CP Forge browser extension, which
   * fills in the site's submit form in the user's (logged-in) browser, sends it and reports the
   * verdict back. Sites it cannot fill in get the submit page opened with the code on the clipboard.
   */
  private async submit(file: string) {
    if (!this.trusted()) return;
    const st = this.state(file);
    if (st.busy) {
      vscode.window.showInformationMessage('CP Forge: wait for the current run to finish.');
      return;
    }
    const p = this.problem(file);
    const target = p.url ? sites.submitTarget(p.url) : undefined;
    if (!target) {
      const a = await vscode.window.showInformationMessage(
        'CP Forge: this problem has no link, so CP Forge does not know where to submit. Add the link in the problem settings.',
        'Problem settings',
      );
      if (a) this.openForm('edit');
      return;
    }
    const c = cfg();
    const lang = findLanguage(file, c.languages);
    if (!lang) {
      vscode.window.showWarningMessage(`CP Forge: no language configured for ${path.extname(file)} files.`);
      return;
    }

    // 1. Every test must pass first.
    await this.runTests(file);
    if (st.compile && !st.compile.ok) {
      vscode.window.showErrorMessage('CP Forge: the code does not compile, so it was not submitted.');
      return;
    }
    const failing = p.tests.filter((t) => !['AC', 'RAN'].includes(st.results[t.id]?.verdict ?? '')).length;
    if (failing) {
      const a = await vscode.window.showWarningMessage(
        `CP Forge: ${failing} of ${p.tests.length} tests did not pass, so nothing was submitted.`,
        'Submit anyway',
      );
      if (a !== 'Submit anyway') return;
    }

    // 2. Hand over to the browser. The clipboard copy is the fallback for pasting by hand.
    // Without CP Forge's LeetCode runner: it is not part of the answer.
    const code = stripLocalRunner(fs.readFileSync(file, 'utf8'));
    await vscode.env.clipboard.writeText(code);
    for (const [token, s] of this.pendingSubmissions) {
      if (s.file === file || Date.now() - s.created > SUBMISSION_TTL) this.pendingSubmissions.delete(token);
    }
    const auto = target.auto && this.server.listening;
    const token = crypto.randomBytes(16).toString('hex');
    if (auto) {
      this.pendingSubmissions.set(token, {
        file,
        created: Date.now(),
        code,
        language: lang.id,
        fileName: path.basename(file),
        languageHint: c.submitLanguage[lang.id],
        target,
      });
    }
    st.submission = auto
      ? { token, site: target.siteName, status: 'opening' }
      : {
          token,
          site: target.siteName,
          status: 'manual',
          message: target.auto
            ? `CP Forge is not listening on port ${this.server.port}, so the browser extension cannot reach it. Paste the code (it is on the clipboard) and submit.`
            : `${target.siteName} is not filled in automatically. The code is on the clipboard: paste it and submit.`,
        };
    this.refresh();
    // The token travels in the URL fragment, which browsers never send to the site's server.
    await this.openWeb(auto ? `${target.submitUrl}#cpforge=${token}:${this.server.port}` : target.submitUrl);
    if (auto) {
      setTimeout(() => {
        if (st.submission?.token === token && st.submission.status === 'opening') {
          st.submission = { ...st.submission, status: 'noextension' };
          this.refresh();
        }
      }, 25000);
    }
  }

  /** Requests from the CP Forge browser extension. */
  private async submitRoute(method: string, route: string, body: unknown): Promise<{ status: number; body?: unknown }> {
    // A problem page that Import asked the browser for, sent back by the extension.
    if (method === 'POST' && route === '/cpforge/import') {
      const b = (body ?? {}) as Record<string, unknown>;
      const token = typeof b.token === 'string' ? b.token : '';
      const pending = this.pendingImports.get(token);
      if (!pending || Date.now() - pending.created > BROWSER_IMPORT_TTL) {
        return { status: 404, body: { error: 'This import has expired. Click Import in VS Code again.' } };
      }
      // Already here (from another browser, or from the tab after the background fetch).
      if (pending.done) return { status: 200, body: { ok: true, name: pending.done } };
      // The site wants its check done by hand: CP Forge Submit opened the page in a tab.
      if (b.tab === true) {
        pending.tab = true;
        this.importReply({
          ok: false,
          opened: true,
          message: `${pending.site} wants its check done in your browser, so a tab with the problem is open there. As soon as the problem shows, it comes here by itself and the tab closes.`,
        });
        return { status: 202, body: { ok: true } };
      }
      if (typeof b.html !== 'string' || !b.html) return { status: 400, body: { error: 'The page was empty.' } };
      try {
        const p = await sites.importFromPage(pending.url, b.html);
        if (pending.done) return { status: 200, body: { ok: true, name: pending.done } };
        pending.done = p.name;
        this.importDone(p, true, pending.tab);
        return { status: 200, body: { ok: true, name: p.name } };
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        this.pendingImports.delete(token);
        this.importReply({ ok: false, open: true, message: `The page your browser sent could not be read: ${message}` });
        return { status: 422, body: { error: message } };
      }
    }
    // A problem page the user sent from the browser (CP Forge Submit's button, popup or shortcut).
    if (method === 'POST' && route === '/cpforge/page') {
      const b = (body ?? {}) as Record<string, unknown>;
      const url = typeof b.url === 'string' ? webUrl(b.url) : undefined;
      const site = url ? sites.siteForHost(new URL(url).hostname) : undefined;
      if (!url || !site || !BROWSER_IMPORT_SITES.has(site.id)) return { status: 400, body: { error: 'Only Codeforces, AtCoder and CSES problem pages can be sent.' } };
      if (typeof b.html !== 'string' || !b.html) return { status: 400, body: { error: 'The page was empty.' } };
      let p: sites.ImportedProblem;
      try {
        p = await sites.importFromPage(url, b.html);
      } catch (e) {
        return { status: 422, body: { error: e instanceof Error ? e.message : String(e) } };
      }
      const cp = cleanProblem({ name: p.name, group: p.group, url: p.url, interactive: p.interactive, timeLimit: p.timeLimit, memoryLimit: p.memoryLimit, tests: p.tests, batch: b.batch });
      if (!cp) return { status: 422, body: { error: 'No problem was found on this page.' } };
      this.hints.set(p.url, p.complexity ? { name: p.complexity.name, bound: p.complexity.bound } : null);
      // Created like a problem from Competitive Companion: the language is asked once per contest.
      this.receiveQueue = this.receiveQueue.then(() => this.receiveProblem(cp)).catch((e) => this.showError(e));
      // The user is in the browser and wants to code: VS Code comes to the front (once per contest).
      const batch = cp.batch?.id ?? `one:${p.url}`;
      if (this.raisedFor !== batch) {
        this.raisedFor = batch;
        raiseWindow();
      }
      return { status: 200, body: { ok: true, name: p.name } };
    }
    // The browser extension's popup: is VS Code there?
    if (method === 'GET' && route === '/cpforge/ping') {
      return { status: 200, body: { ok: true, app: 'CP Forge', version: String(this.ctx.extension?.packageJSON?.version ?? '') } };
    }
    const get = route.match(/^\/cpforge\/submission\/([0-9a-f]{32})$/);
    if (method === 'GET' && get) {
      const s = this.pendingSubmissions.get(get[1]);
      if (!s || Date.now() - s.created > SUBMISSION_TTL) return { status: 404, body: { error: 'This submission has expired. Click Submit in VS Code again.' } };
      this.updateSubmission(s.file, get[1], { status: 'filling' });
      return {
        status: 200,
        body: { site: s.target.auto, problem: s.target.problem, code: s.code, language: s.language, fileName: s.fileName, languageHint: s.languageHint },
      };
    }
    if (method === 'POST' && route === '/cpforge/report') {
      const b = (body ?? {}) as Record<string, unknown>;
      const token = typeof b.token === 'string' ? b.token : '';
      const s = this.pendingSubmissions.get(token);
      const status = b.status as SubmitStatus;
      if (!s || !REPORTED_STATUSES.includes(status)) return { status: 404 };
      const str = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
      const url = str(b.url, 500);
      this.updateSubmission(s.file, token, {
        status,
        text: str(b.verdict, 200),
        time: str(b.time, 40),
        memory: str(b.memory, 40),
        message: str(b.message, 500),
        url: url && /^https:\/\//.test(url) ? url : undefined,
      });
      if (status === 'final') this.pendingSubmissions.delete(token);
      return { status: 200, body: { ok: true } };
    }
    return { status: 404 };
  }

  private updateSubmission(file: string, token: string, patch: Partial<SubmissionState>) {
    const st = this.states.get(file);
    if (!st?.submission || st.submission.token !== token) return; // a newer submission replaced it
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const s = (st.submission = { ...st.submission, ...clean });
    if (s.status === 'final' && s.text) {
      s.verdict = sites.verdictCode(s.text);
      const extra = [s.time, s.memory].filter(Boolean).join(', ');
      const msg = `CP Forge: ${s.site} says ${s.text}${extra ? ` (${extra})` : ''}`;
      const show = s.verdict === 'AC' ? vscode.window.showInformationMessage : vscode.window.showWarningMessage;
      void show(msg, ...(s.url ? ['Open submission'] : [])).then((a) => {
        if (a) void this.openWeb(s.url);
      });
    }
    this.refresh();
  }

  /**
   * The file for a problem: `base + ext`, unless that file holds another problem (another link),
   * then `base_2 + ext`, `base_3`… Names that are only a letter (a title in Japanese, say) would
   * otherwise mix problems of different contests in one file.
   */
  private problemFile(dir: string, base: string, ext: string, url: string | undefined): { file: string } {
    const same = this.sameProblemFiles(dir, url).find((f) => f.endsWith(ext));
    if (same) return { file: same };
    for (let i = 1; i < 100; i++) {
      const file = path.join(dir, (i === 1 ? base : `${base}_${i}`) + ext);
      if (!fs.existsSync(file)) return { file };
      const prev = storage.load(file) ?? this.problems.get(file);
      if (!url || !prev?.url || sites.problemKey(prev.url) === sites.problemKey(url)) return { file };
    }
    return { file: path.join(dir, `${base}_${Date.now()}${ext}`) };
  }

  /**
   * Solution files in `dir` saved for the problem at `url`, whatever their names: a problem sent
   * again with its statement in another language has another name. Reads only the start of each
   * problem's data, where its link is.
   */
  private sameProblemFiles(dir: string, url: string | undefined): string[] {
    if (!url) return [];
    const key = sites.problemKey(url);
    const data = path.join(dir, '.cpforge');
    let names: string[];
    try {
      names = fs.readdirSync(data).filter((n) => n.endsWith('.json'));
    } catch {
      return [];
    }
    const found: string[] = [];
    const head = Buffer.alloc(4096);
    for (const n of names) {
      const src = path.join(dir, n.slice(0, -5));
      if (!fs.existsSync(src)) continue;
      let text = '';
      try {
        const fd = fs.openSync(path.join(data, n), 'r');
        try {
          text = head.toString('utf8', 0, fs.readSync(fd, head, 0, head.length, 0));
        } finally {
          fs.closeSync(fd);
        }
      } catch {
        continue;
      }
      const m = text.match(/"url":\s*("(?:[^"\\]|\\.)*")/);
      let saved: string | undefined;
      try {
        saved = m ? JSON.parse(m[1]) : this.problems.get(src)?.url;
      } catch {
        saved = undefined;
      }
      if (saved && sites.problemKey(saved.replace(/#cpforge[^#]*$/, '')) === key) found.push(src);
    }
    return found.sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
  }

  private startServer(port: number) {
    this.serverStarted = Date.now();
    this.server.start(port);
  }

  /**
   * The folder to load in the browser: a copy in CP Forge's storage, kept up to date from the
   * installed extension. Its path stays the same across CP Forge updates, while the installed
   * folder's name has the version in it (a browser would lose an extension loaded from there).
   */
  private browserFolder(): string {
    const src = path.join(this.ctx.extensionPath, 'browser');
    const dst = path.join(this.ctx.globalStorageUri.fsPath, 'browser');
    try {
      if (!sameFiles(src, dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
        fs.cpSync(src, dst, { recursive: true });
      }
      return dst;
    } catch {
      return src;
    }
  }

  private async browserExtensionHelp() {
    const dir = this.browserFolder();
    // "Load unpacked" asks for this folder: it is on the clipboard already, to paste there.
    await vscode.env.clipboard.writeText(dir);
    const versions = this.server.browserVersions.filter(Boolean);
    const status = this.server.browsers
      ? `Connected to VS Code now${versions.length ? ` (version ${versions.join(', ')})` : ''}.`
      : 'Not connected to VS Code right now.';
    const a = await vscode.window.showInformationMessage(
      'CP Forge Submit browser extension',
      {
        modal: true,
        detail:
          `${status}\n\nIt submits your code on Codeforces, AtCoder and CSES and brings the verdict back, and it gets problems for Import when a site asks for a browser check (no tab opens).\n\n` +
          `To install it in Chrome, Edge or Brave (one minute, once):\n1. Open chrome://extensions and turn on Developer mode (top right).\n2. Click "Load unpacked". In the folder window press Cmd+Shift+G (macOS), paste and press Enter: the path is on your clipboard already.\n${dir}\n\n` +
          `Already installed? Click its reload button on that page (after an update it needs 0.5.2 or newer). It works in the browser that opens links from VS Code (your default browser), with your account there.`,
      },
      'Open folder',
    );
    if (a === 'Open folder') await vscode.env.openExternal(vscode.Uri.file(dir));
  }

  private async serverHelp() {
    const port = cfg().port;
    if (this.server.otherWindow) {
      const b = await vscode.window.showInformationMessage(
        `Another VS Code window with CP Forge is using port ${port}. Problems from Competitive Companion and imports through the browser go to that window. This window takes the port over by itself when that one closes.`,
        'Change port',
      );
      if (b === 'Change port') await vscode.commands.executeCommand('workbench.action.openSettings', 'cpforge.port');
      return;
    }
    const a = await vscode.window.showWarningMessage(
      `CP Forge cannot listen on port ${port}, probably because the cph extension is using it. Disable cph (CP Forge replaces it), or pick another port and add it under "Custom ports" in Competitive Companion's settings.`,
      'Open cph',
      'Change port',
      'Retry',
    );
    if (a === 'Open cph') await vscode.commands.executeCommand('extension.open', 'divyanshuagrawal.competitive-programming-helper');
    else if (a === 'Change port') await vscode.commands.executeCommand('workbench.action.openSettings', 'cpforge.port');
    else if (a === 'Retry') this.startServer(port);
  }

  // ------------------------------------------------------------------ doctor

  private async doctor() {
    const out = this.output;
    out.clear();
    out.show(true);
    out.appendLine('CP Forge Doctor');
    out.appendLine('===============\n');
    const versionArgs: Record<string, string[]> = { java: ['-version'], go: ['version'] };
    const missing: string[] = [];
    for (const l of cfg().languages) {
      const cmd = (l.compile ?? l.run)[0];
      if (cmd.includes('${')) continue;
      const r = await runProcess([cmd, ...(versionArgs[l.id] ?? ['--version'])], { timeoutMs: 8000 });
      const first = (r.stdout || r.stderr).trim().split('\n')[0];
      const ok = !r.spawnError && r.code === 0;
      if (!ok) missing.push(l.name);
      out.appendLine(`${ok ? '✓' : '✗'} ${l.name.padEnd(11)} ${cmd}: ${ok ? first : 'not found'}`);
    }
    if (missing.length) out.appendLine(`\nTo install ${missing.join(', ')} automatically, run "CP Forge: Set Up This Computer".`);
    out.appendLine('');
    const cppLang = cfg().languages.find((l) => l.id === 'cpp');
    if (cppLang?.compile) {
      const label = compilerLabel(cppLang.compile[0]);
      out.appendLine(`C++ is compiled with ${label} (${cppLang.compile[0]}).`);
      if (process.platform === 'darwin' && label === 'Apple clang') {
        out.appendLine(findGnuCpp() ? `  GCC is installed (${findGnuCpp()}); set cpforge.cppCompiler to "auto" to use it.` : '  Tip: "brew install gcc" gives the judges\' compiler: fast cin, pb_ds; CP Forge uses it by itself.');
      }
      out.appendLine('');
    }

    if (process.platform === 'darwin') {
      const cpp = cfg().languages.find((l) => l.id === 'cpp');
      const compiler = cpp?.compile?.[0] ?? 'g++';
      const info = await macHeaderInfo(compiler, this.shimDir);
      const dev = (await runProcess(['xcode-select', '-p'], { timeoutMs: 5000 })).stdout.trim();
      const stray = dev ? path.join(dev, 'usr', 'include', 'c++') : '';
      if (info.headerFixApplied) {
        out.appendLine('✗ macOS C++ headers: broken');
        out.appendLine(`  ${stray}/v1 exists but has no standard headers (only a hand-made bits/stdc++.h).`);
        out.appendLine('  Because that folder exists, clang stops looking at the real headers in the SDK, so even');
        out.appendLine('  #include <iostream> fails in the terminal and in other extensions.');
        out.appendLine('  CP Forge works around it, but to fix it for everything, run this in Terminal:');
        out.appendLine(`\n      mv "${stray}" ~/Desktop/old-cpp-include-backup\n`);
        out.appendLine('  CP Forge already provides <bits/stdc++.h> on macOS, so you do not need that file there.');
      } else {
        out.appendLine('✓ macOS C++ headers: OK');
      }
      out.appendLine(`${info.bitsShimApplied ? '✓ <bits/stdc++.h>: provided by CP Forge' : '✓ <bits/stdc++.h>: provided by your compiler'}`);
      out.appendLine('✓ Stack size: 512 MB for C/C++ (deep recursion works like on Codeforces)');
    }
    out.appendLine(
      this.server.listening
        ? `✓ Competitive Companion: listening on port ${this.server.port}`
        : `✗ Competitive Companion: ${this.server.error ?? 'not listening'}`,
    );
  }
}

/**
 * Brings VS Code to the front after the browser was used for an import (macOS, where VS Code runs
 * from an app bundle on this machine; elsewhere the window stays where it is).
 */
function raiseWindow(): void {
  if (process.platform !== 'darwin') return;
  const app = vscode.env.appRoot.replace(/\/Contents\/Resources\/app\/?$/, '');
  if (app.endsWith('.app')) execFile('open', [app], () => undefined);
}

/** True when every file under `a` is also under `b` with the same bytes (and `b` has no others). */
function sameFiles(a: string, b: string): boolean {
  const list = (root: string): string[] =>
    fs.readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => path.relative(root, path.join(e.parentPath, e.name)))
      .sort();
  if (!fs.existsSync(b)) return false;
  const files = list(a);
  const other = list(b);
  return files.length === other.length && files.every((f, i) => f === other[i] && fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))));
}
