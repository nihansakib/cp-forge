import * as path from 'path';
import * as vscode from 'vscode';
import { Algorithm, blockFor, isClangCommand, LibLang, libLangFor, Library, loadLibrary, planInsert, present, resolve } from './library';

interface PickItem extends vscode.QuickPickItem {
  algo?: Algorithm;
}

/**
 * "CP Forge: Insert Algorithm": a searchable list of the tested snippets in resources/library,
 * inserted with their dependencies where they compile (after the includes, after earlier ones).
 * Typing `cpf` in a C++ or Python file offers the same list as completions.
 */
export class LibraryUI implements vscode.Disposable {
  private readonly libs = new Map<LibLang, Library>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    /** The C++ compile command in use, to warn before GCC-only code is inserted for clang. */
    private readonly cppCompiler: () => string | undefined,
  ) {
    this.disposables.push(
      vscode.commands.registerCommand('cpforge.insertAlgorithm', (target?: vscode.Uri | string) => this.pick(target)),
      // Run by a completion item after it removed the typed `cpf...` word.
      vscode.commands.registerCommand('cpforge._insertAlgorithm', (uri: vscode.Uri, id: string) => this.insertInto(uri, id)),
      vscode.languages.registerCompletionItemProvider(
        [
          { language: 'cpp', scheme: 'file' },
          { language: 'python', scheme: 'file' },
          { language: 'cpp', scheme: 'untitled' },
          { language: 'python', scheme: 'untitled' },
        ],
        { provideCompletionItems: (doc, pos) => this.completions(doc, pos) },
      ),
    );
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }

  private library(lang: LibLang): Library {
    let lib = this.libs.get(lang);
    if (!lib) {
      lib = loadLibrary(path.join(this.ctx.extensionPath, 'resources', 'library'), lang);
      this.libs.set(lang, lib);
    }
    return lib;
  }

  private langOf(doc: vscode.TextDocument): LibLang | undefined {
    if (doc.languageId === 'cpp') return 'cpp';
    if (doc.languageId === 'python') return 'python';
    return doc.uri.scheme === 'file' ? libLangFor(doc.fileName) : undefined;
  }

  private async editorFor(target?: vscode.Uri | string): Promise<vscode.TextEditor | undefined> {
    if (target) {
      const uri = typeof target === 'string' ? vscode.Uri.file(target) : target;
      const open = vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === uri.toString());
      if (open) return vscode.window.showTextDocument(open.document, open.viewColumn);
      try {
        return await vscode.window.showTextDocument(uri);
      } catch {
        return undefined;
      }
    }
    return vscode.window.activeTextEditor;
  }

  /** Library ids that need GCC while C++ compiles with clang. */
  private gccOnly(a: Algorithm): boolean {
    const cmd = this.cppCompiler();
    return a.lang === 'cpp' && a.compilers.includes('gcc') && !!cmd && isClangCommand(cmd);
  }

  private async pick(target?: vscode.Uri | string) {
    const editor = await this.editorFor(target);
    const lang = editor && this.langOf(editor.document);
    if (!editor || !lang) {
      const c = editor && path.extname(editor.document.fileName).toLowerCase() === '.c';
      vscode.window.showInformationMessage(
        c ? 'CP Forge: the algorithm library is for C++ and Python. Rename the file to .cpp to use it.' : 'CP Forge: open a C++ or Python file to insert an algorithm.',
      );
      return;
    }
    let lib: Library;
    try {
      lib = this.library(lang);
    } catch (e) {
      vscode.window.showErrorMessage(`CP Forge: the algorithm library could not be read: ${e instanceof Error ? e.message : e}`);
      return;
    }
    const have = present(editor.document.getText());
    const items: PickItem[] = [];
    let category = '';
    for (const a of lib.list) {
      if (a.category !== category) {
        category = a.category;
        items.push({ label: category, kind: vscode.QuickPickItemKind.Separator });
      }
      const deps = resolve(lib, a.id, have).filter((d) => d.id !== a.id);
      const notes = [
        have.has(a.id) ? '$(check) in this file' : '',
        deps.length ? `+ ${deps.map((d) => d.name.replace(/\s*\(.*\)$/, '')).join(', ')}` : '',
        this.gccOnly(a) ? '$(warning) needs GCC' : '',
      ].filter(Boolean);
      items.push({
        label: a.name,
        description: [a.complexity !== '-' ? a.complexity : '', ...notes].filter(Boolean).join('  ·  '),
        detail: a.usage[0],
        algo: a,
      });
    }
    const qp = vscode.window.createQuickPick<PickItem>();
    qp.title = `Insert algorithm (${lang === 'cpp' ? 'C++' : 'Python'}, ${lib.list.length} tested snippets)`;
    qp.placeholder = 'Search: segment tree, dsu, dijkstra, lca, kmp, ntt, convex hull…';
    qp.matchOnDescription = true;
    qp.matchOnDetail = true;
    qp.items = items;
    // Ids and tags ("rmq", "bit", "union find") are not in the label: items whose keywords
    // contain every typed word are always shown, the rest go through VS Code's own filter.
    const keywords = new Map(lib.list.map((a) => [a.id, [a.id, a.name, a.category, ...a.tags].join(' ').toLowerCase()] as const));
    qp.onDidChangeValue((v) => {
      const words = v.toLowerCase().split(/\s+/).filter(Boolean);
      qp.items = items.map((it) => (it.algo ? { ...it, alwaysShow: words.length > 0 && words.every((w) => keywords.get(it.algo!.id)!.includes(w)) } : it));
    });
    const chosen = await new Promise<Algorithm | undefined>((done) => {
      qp.onDidAccept(() => {
        done(qp.selectedItems[0]?.algo);
        qp.hide();
      });
      qp.onDidHide(() => done(undefined));
      qp.show();
    });
    qp.dispose();
    if (chosen) await this.insertInto(editor.document.uri, chosen.id);
  }

  private async insertInto(uri: vscode.Uri, id: string) {
    const editor = await this.editorFor(uri);
    const lang = editor && this.langOf(editor.document);
    if (!editor || !lang) return;
    const lib = this.library(lang);
    const a = lib.byId.get(id);
    if (!a) return;
    const doc = editor.document;
    const text = doc.getText();
    const have = present(text);
    if (have.has(id)) {
      const line = text.slice(0, text.search(new RegExp(`\\[cpf\\]\\s+${id}\\b`))).split('\n').length - 1;
      this.reveal(editor, line);
      vscode.window.setStatusBarMessage(`$(check) ${a.name} is already in this file`, 4000);
      return;
    }
    if (this.gccOnly(a)) {
      const go = await vscode.window.showWarningMessage(
        `${a.name} needs GCC, and C++ is compiled with clang here, which cannot build it. Install GCC (on macOS: brew install gcc); CP Forge uses it automatically. The judges use GCC, so it will work there.`,
        'Insert Anyway',
        'Set Up Compilers',
      );
      if (go === 'Set Up Compilers') void vscode.commands.executeCommand('cpforge.setup');
      if (go !== 'Insert Anyway') return;
    }
    const algos = resolve(lib, id, have);
    const plan = planInsert(text, lang, algos);
    const edit = new vscode.WorkspaceEdit();
    for (const e of plan.edits) edit.insert(doc.uri, doc.positionAt(e.offset), e.text);
    if (!(await vscode.workspace.applyEdit(edit))) return;
    this.reveal(editor, plan.revealLine);
    const extra = algos.filter((x) => x.id !== id);
    vscode.window.setStatusBarMessage(`$(book) Inserted ${a.name}${extra.length ? ` with ${extra.map((x) => x.name).join(', ')}` : ''}`, 5000);
  }

  private reveal(editor: vscode.TextEditor, line: number) {
    const pos = new vscode.Position(Math.min(line, editor.document.lineCount - 1), 0);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.AtTop);
  }

  private completions(doc: vscode.TextDocument, pos: vscode.Position): vscode.CompletionItem[] | undefined {
    const range = doc.getWordRangeAtPosition(pos, /cpf\w*/);
    if (!range || (range.start.character > 0 && /\w/.test(doc.lineAt(pos.line).text[range.start.character - 1]))) return undefined;
    const lang = this.langOf(doc);
    if (!lang) return undefined;
    let lib: Library;
    try {
      lib = this.library(lang);
    } catch {
      return undefined;
    }
    const have = present(doc.getText());
    return lib.list.map((a, i) => {
      const item = new vscode.CompletionItem({ label: `cpf${a.id}`, description: a.name }, vscode.CompletionItemKind.Snippet);
      item.detail = `CP Forge library${have.has(a.id) ? ' (already in this file)' : ''}: ${a.complexity}`;
      const code = blockFor(a).split('\n');
      item.documentation = new vscode.MarkdownString(
        `Inserts **${a.name}** after the includes${a.requires.length ? `, with ${a.requires.join(', ')}` : ''}.\n\n\`\`\`${a.lang}\n${code.slice(0, 30).join('\n')}${code.length > 30 ? '\n…' : ''}\n\`\`\``,
      );
      item.filterText = `cpf${a.id} ${a.name} ${a.tags.join(' ')}`;
      item.sortText = String(i).padStart(3, '0');
      item.range = range;
      item.insertText = '';
      item.command = { command: 'cpforge._insertAlgorithm', title: 'Insert algorithm', arguments: [doc.uri, a.id] };
      return item;
    });
  }
}
