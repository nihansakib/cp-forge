/**
 * LeetCode problems are functions (class Solution { twoSum(nums, target) }), not programs reading
 * stdin. CP Forge writes LeetCode's code template plus a small local runner: it reads each example
 * (one argument per line, exactly as LeetCode shows them), calls the function and prints the
 * result the way LeetCode does ("[0,1]", "\"abc\"", "true", "2.00000"). The runner never reaches
 * LeetCode: in C++ it is inside #ifdef LOCAL, in Python it runs only under CP Forge, and Submit
 * leaves it out of the copied code.
 */

export interface LeetParam {
  name: string;
  type: string;
}
export interface LeetMethod {
  name: string;
  params: LeetParam[];
  return?: { type: string };
}
/** LeetCode's metaData: a function, or a class with a constructor and methods ("design" problems). */
export interface LeetMeta {
  name?: string;
  params?: LeetParam[];
  return?: { type: string };
  /** For a void function: which argument holds the answer. */
  output?: { paramindex?: number };
  classname?: string;
  ctor?: { params: LeetParam[] };
  methods?: LeetMethod[];
}
export interface LeetCodeInfo {
  slug: string;
  meta: LeetMeta;
  /** Code templates by LeetCode language slug (cpp, python3, java, …). */
  snippets: Record<string, string>;
}

/** LeetCode's metaData JSON → LeetMeta (its "constructor" key is renamed to ctor). */
export function parseMeta(json: string): LeetMeta {
  const m = JSON.parse(json) as Record<string, unknown>;
  const params = (x: unknown): LeetParam[] =>
    Array.isArray(x) ? x.filter((p) => p && typeof p.type === 'string').map((p) => ({ name: String(p.name ?? ''), type: String(p.type) })) : [];
  const ret = (x: unknown) => (x && typeof (x as { type?: unknown }).type === 'string' ? { type: String((x as { type: string }).type) } : undefined);
  const ctor = Object.prototype.hasOwnProperty.call(m, 'constructor') ? (m.constructor as { params?: unknown }) : undefined;
  return {
    name: typeof m.name === 'string' ? m.name : undefined,
    params: params(m.params),
    return: ret(m.return),
    output: m.output && typeof (m.output as { paramindex?: unknown }).paramindex === 'number' ? { paramindex: (m.output as { paramindex: number }).paramindex } : undefined,
    classname: typeof m.classname === 'string' ? m.classname : undefined,
    ctor: ctor ? { params: params(ctor.params) } : undefined,
    methods: Array.isArray(m.methods) ? m.methods.map((x: { name?: unknown; params?: unknown; return?: unknown }) => ({ name: String(x.name ?? ''), params: params(x.params), return: ret(x.return) })) : undefined,
  };
}

/** Lines per example: one per argument, or two (names, arguments) for design problems. */
export function linesPerExample(meta: LeetMeta): number {
  return meta.classname ? 2 : Math.max(1, meta.params?.length ?? 1);
}

const START = 'CP Forge local runner: start';
const END = 'CP Forge local runner: end';

/** The code without CP Forge's local runner (for submitting). */
export function stripLocalRunner(code: string): string {
  const re = new RegExp(String.raw`[^\n]*${START}[^\n]*\n[\s\S]*?[^\n]*${END}[^\n]*\n?`, 'g');
  return code.replace(re, '').replace(/\n{3,}/g, '\n\n');
}

function allTypes(meta: LeetMeta): string[] {
  return [
    ...(meta.params ?? []).map((p) => p.type),
    meta.return?.type ?? '',
    ...(meta.ctor?.params ?? []).map((p) => p.type),
    ...(meta.methods ?? []).flatMap((m) => [...m.params.map((p) => p.type), m.return?.type ?? '']),
  ];
}

// ---------------------------------------------------------------------------- C++

const CPP_BASE: Record<string, string> = {
  integer: 'int',
  int: 'int',
  long: 'long long',
  double: 'double',
  float: 'double',
  boolean: 'bool',
  bool: 'bool',
  string: 'string',
  character: 'char',
  char: 'char',
  void: 'void',
  listnode: 'ListNode*',
  treenode: 'TreeNode*',
};

export function cppType(t: string): string | undefined {
  const s = t.replace(/\s+/g, '');
  const list = s.match(/^list<(.+)>$/i);
  if (list) {
    const inner = cppType(list[1]);
    return inner && inner !== 'void' ? `vector<${inner}>` : undefined;
  }
  if (s.endsWith('[]')) {
    const inner = cppType(s.slice(0, -2));
    return inner && inner !== 'void' ? `vector<${inner}>` : undefined;
  }
  return CPP_BASE[s.toLowerCase()];
}

const CPP_NODES = String.raw`struct ListNode {
    int val;
    ListNode *next;
    ListNode() : val(0), next(nullptr) {}
    ListNode(int x) : val(x), next(nullptr) {}
    ListNode(int x, ListNode *next) : val(x), next(next) {}
};
struct TreeNode {
    int val;
    TreeNode *left;
    TreeNode *right;
    TreeNode() : val(0), left(nullptr), right(nullptr) {}
    TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
    TreeNode(int x, TreeNode *left, TreeNode *right) : val(x), left(left), right(right) {}
};`;

const CPP_HELPERS = String.raw`namespace cpf {
// A value as LeetCode writes it: number, true/false, null, "string" or [list].
struct V { char t = 'n'; string s; vector<V> a; };
struct Reader {
    const string &s; size_t i = 0;
    void ws() { while (i < s.size() && isspace((unsigned char)s[i])) i++; }
    V val() {
        ws(); V v;
        if (i >= s.size()) return v;
        if (s[i] == '[') {
            v.t = 'a'; i++; ws();
            if (i < s.size() && s[i] == ']') { i++; return v; }
            while (i < s.size()) {
                v.a.push_back(val()); ws();
                if (i < s.size() && s[i] == ',') { i++; continue; }
                if (i < s.size() && s[i] == ']') i++;
                break;
            }
            return v;
        }
        if (s[i] == '"') {
            v.t = 's'; i++;
            while (i < s.size() && s[i] != '"') {
                if (s[i] == '\\' && i + 1 < s.size()) { i++; v.s += s[i] == 'n' ? '\n' : s[i] == 't' ? '\t' : s[i]; }
                else v.s += s[i];
                i++;
            }
            i++;
            return v;
        }
        size_t j = i;
        while (i < s.size() && s[i] != ',' && s[i] != ']' && !isspace((unsigned char)s[i])) i++;
        v.s = s.substr(j, i - j);
        v.t = v.s == "null" ? 'n' : 'x';
        return v;
    }
};
V parse(const string &line) { Reader r{line}; return r.val(); }

template <class T> struct C;
template <> struct C<int> { static int f(const V &v) { return stoi(v.s); } };
template <> struct C<long long> { static long long f(const V &v) { return stoll(v.s); } };
template <> struct C<double> { static double f(const V &v) { return stod(v.s); } };
template <> struct C<bool> { static bool f(const V &v) { return v.s == "true"; } };
template <> struct C<string> { static string f(const V &v) { return v.s; } };
template <> struct C<char> { static char f(const V &v) { return v.s.empty() ? '\0' : v.s[0]; } };
template <class T> struct C<vector<T>> {
    static vector<T> f(const V &v) { vector<T> r; for (auto &x : v.a) r.push_back(C<T>::f(x)); return r; }
};
template <class T> T conv(const string &line) { return C<T>::f(parse(line)); }

void out(int x) { cout << x; }
void out(long long x) { cout << x; }
void out(double x) { cout << fixed << setprecision(5) << x; }
void out(bool x) { cout << (x ? "true" : "false"); }
void out(char x) { cout << '"' << x << '"'; }
void out(const string &x) { cout << '"' << x << '"'; }
/*NODES*/
template <class T> void out(const vector<T> &v) {
    cout << '[';
    for (size_t i = 0; i < v.size(); i++) { if (i) cout << ','; out((T)v[i]); }
    cout << ']';
}
} // namespace cpf`;

const CPP_NODE_HELPERS = String.raw`template <> struct C<ListNode *> {
    static ListNode *f(const V &v) {
        ListNode head, *t = &head;
        for (auto &x : v.a) { t->next = new ListNode(stoi(x.s)); t = t->next; }
        return head.next;
    }
};
template <> struct C<TreeNode *> {
    static TreeNode *f(const V &v) {
        if (v.a.empty() || v.a[0].t == 'n') return nullptr;
        TreeNode *root = new TreeNode(stoi(v.a[0].s));
        queue<TreeNode *> q; q.push(root);
        size_t i = 1;
        while (!q.empty() && i < v.a.size()) {
            TreeNode *n = q.front(); q.pop();
            if (i < v.a.size() && v.a[i].t != 'n') { n->left = new TreeNode(stoi(v.a[i].s)); q.push(n->left); }
            i++;
            if (i < v.a.size() && v.a[i].t != 'n') { n->right = new TreeNode(stoi(v.a[i].s)); q.push(n->right); }
            i++;
        }
        return root;
    }
};
void out(ListNode *h) {
    cout << '[';
    for (bool first = true; h; h = h->next, first = false) { if (!first) cout << ','; cout << h->val; }
    cout << ']';
}
void out(TreeNode *r) {
    vector<string> s; queue<TreeNode *> q; q.push(r);
    while (!q.empty()) {
        TreeNode *n = q.front(); q.pop();
        if (!n) { s.push_back("null"); continue; }
        s.push_back(to_string(n->val)); q.push(n->left); q.push(n->right);
    }
    while (!s.empty() && s.back() == "null") s.pop_back();
    cout << '[';
    for (size_t i = 0; i < s.size(); i++) { if (i) cout << ','; cout << s[i]; }
    cout << ']';
}`;

function cppMain(meta: LeetMeta): string | undefined {
  const readLines = `    vector<string> lines;
    for (string line; getline(cin, line);)
        if (line.find_first_not_of(" \\t\\r") != string::npos) lines.push_back(line);`;
  if (meta.classname) {
    const ctorTypes = (meta.ctor?.params ?? []).map((p) => cppType(p.type));
    const methods = meta.methods ?? [];
    if (ctorTypes.some((t) => !t) || methods.some((m) => m.params.some((p) => !cppType(p.type)) || (m.return && !cppType(m.return.type)))) return undefined;
    const args = (types: (string | undefined)[]) => types.map((t, j) => `cpf::C<${t}>::f(A[${j}])`).join(', ');
    const calls = methods
      .map((m) => {
        const call = `obj->${m.name}(${args(m.params.map((p) => cppType(p.type)))})`;
        const body = !m.return || m.return.type === 'void' ? `${call}; cout << "null";` : `auto r = ${call}; cpf::out(r);`;
        return `            else if (m == "${m.name}") { ${body} }`;
      })
      .join('\n');
    return `int main() {
${readLines}
    for (size_t i = 0; i + 2 <= lines.size(); i += 2) {
        cpf::V names = cpf::parse(lines[i]), calls = cpf::parse(lines[i + 1]);
        ${meta.classname} *obj = nullptr;
        cout << '[';
        for (size_t k = 0; k < names.a.size() && k < calls.a.size(); k++) {
            const string &m = names.a[k].s;
            const vector<cpf::V> &A = calls.a[k].a;
            if (k) cout << ',';
            if (k == 0) { obj = new ${meta.classname}(${args(ctorTypes)}); cout << "null"; }
${calls}
            else cout << "null";
        }
        cout << "]\\n";
    }
}`;
  }
  if (!meta.name) return undefined;
  const params = meta.params ?? [];
  const types = params.map((p) => cppType(p.type));
  const ret = meta.return ? cppType(meta.return.type) : 'void';
  if (types.some((t) => !t) || !ret) return undefined;
  const p = Math.max(1, params.length);
  const decls = types.map((t, j) => `        auto a${j} = cpf::conv<${t}>(lines[i + ${j}]);`).join('\n');
  const call = `sol.${meta.name}(${types.map((_, j) => `a${j}`).join(', ')})`;
  const show = ret === 'void' ? `        ${call};\n        cpf::out(a${Math.min(meta.output?.paramindex ?? 0, Math.max(0, types.length - 1))});` : `        auto res = ${call};\n        cpf::out(res);`;
  return `int main() {
${readLines}
    for (size_t i = 0; i + ${params.length ? p : 0} <= lines.size(); i += ${p}) {
${decls}
        Solution sol;
${show}
        cout << '\\n';${params.length ? '' : '\n        break;'}
    }
}`;
}

// ---------------------------------------------------------------------------- Python

/** LeetCode's Python templates end methods with an empty body: give them "pass". */
function fillPythonBodies(snippet: string): string {
  const lines = snippet.replace(/\s+$/, '').split('\n');
  const out: string[] = [];
  lines.forEach((line, i) => {
    out.push(line);
    const m = line.match(/^(\s*)def .*:\s*$/);
    if (!m) return;
    const next = lines.slice(i + 1).find((l) => l.trim());
    const indent = (s: string) => s.match(/^\s*/)![0].length;
    if (next === undefined || indent(next) <= m[1].length) out.push(`${m[1]}    pass`);
  });
  return out.join('\n');
}

const PY_HELPERS = String.raw`    import json, sys

    def _cpf_conv(v, t):
        t = t.replace(" ", "")
        if v is None:
            return None
        if t.lower() == "listnode":
            head = cur = ListNode(0)
            for x in v:
                cur.next = ListNode(x)
                cur = cur.next
            return head.next
        if t.lower() == "treenode":
            if not v or v[0] is None:
                return None
            root = TreeNode(v[0])
            q, qi, i = [root], 0, 1
            while qi < len(q) and i < len(v):
                n = q[qi]
                qi += 1
                if i < len(v) and v[i] is not None:
                    n.left = TreeNode(v[i])
                    q.append(n.left)
                i += 1
                if i < len(v) and v[i] is not None:
                    n.right = TreeNode(v[i])
                    q.append(n.right)
                i += 1
            return root
        if t.endswith("[]"):
            return [_cpf_conv(x, t[:-2]) for x in v]
        if t.lower().startswith("list<") and t.endswith(">"):
            return [_cpf_conv(x, t[5:-1]) for x in v]
        if t in ("double", "float"):
            return float(v)
        return v

    def _cpf_fmt(v, t=""):
        t = t.replace(" ", "")
        if v is None:
            return "null"
        if isinstance(v, bool):
            return "true" if v else "false"
        if t in ("double", "float") and isinstance(v, (int, float)):
            return f"{float(v):.5f}"
        if isinstance(v, float):
            return f"{v:.5f}"
        if isinstance(v, int):
            return str(v)
        if isinstance(v, str):
            return json.dumps(v)
        if type(v).__name__ == "ListNode":
            out = []
            while v:
                out.append(v.val)
                v = v.next
            return _cpf_fmt(out)
        if type(v).__name__ == "TreeNode":
            out, q = [], [v]
            while q:
                n = q.pop(0)
                if n is None:
                    out.append(None)
                    continue
                out.append(n.val)
                q += [n.left, n.right]
            while out and out[-1] is None:
                out.pop()
            return _cpf_fmt(out)
        if isinstance(v, (list, tuple)):
            inner = t[:-2] if t.endswith("[]") else t[5:-1] if t.lower().startswith("list<") else ""
            return "[" + ",".join(_cpf_fmt(x, inner) for x in v) + "]"
        return str(v)

    _cpf_lines = [l for l in sys.stdin.read().splitlines() if l.strip()]`;

function pyMain(meta: LeetMeta): string | undefined {
  const lit = (x: unknown) => JSON.stringify(x);
  if (meta.classname) {
    const methods = Object.fromEntries((meta.methods ?? []).map((m) => [m.name, [m.params.map((p) => p.type), m.return?.type ?? '']]));
    return `    _cpf_ctor = ${lit((meta.ctor?.params ?? []).map((p) => p.type))}
    _cpf_methods = ${lit(methods)}
    for _i in range(0, len(_cpf_lines) - 1, 2):
        _names, _calls = json.loads(_cpf_lines[_i]), json.loads(_cpf_lines[_i + 1])
        _out, _obj = [], None
        for _k, (_m, _a) in enumerate(zip(_names, _calls)):
            if _k == 0:
                _obj = ${meta.classname}(*[_cpf_conv(x, t) for x, t in zip(_a, _cpf_ctor)])
                _out.append("null")
            else:
                _types, _ret = _cpf_methods.get(_m, [[], ""])
                _r = getattr(_obj, _m)(*[_cpf_conv(x, t) for x, t in zip(_a, _types)])
                _out.append(_cpf_fmt(_r, _ret))
        print("[" + ",".join(_out) + "]")`;
  }
  if (!meta.name) return undefined;
  const types = (meta.params ?? []).map((p) => p.type);
  const p = Math.max(1, types.length);
  const ret = meta.return?.type ?? 'void';
  const show =
    ret === 'void'
      ? `        Solution().${meta.name}(*_args)\n        print(_cpf_fmt(_args[${Math.min(meta.output?.paramindex ?? 0, Math.max(0, types.length - 1))}] if _args else None))`
      : `        print(_cpf_fmt(Solution().${meta.name}(*_args), ${lit(ret)}))`;
  return `    _cpf_types = ${lit(types)}
    for _i in range(0, max(1, len(_cpf_lines) - ${p} + 1), ${p}):
        _args = [_cpf_conv(json.loads(_cpf_lines[_i + j]), t) for j, t in enumerate(_cpf_types)]
${show}`;
}

// ---------------------------------------------------------------------------- the file

export type LeetLang = 'cpp' | 'python';

export function isLeetLang(langId: string): langId is LeetLang {
  return langId === 'cpp' || langId === 'python';
}

/** The new solution file for a LeetCode problem. `runnable` is false when the runner could not be made. */
export function leetcodeSource(lang: LeetLang, info: LeetCodeInfo, header: { name: string; url?: string }): { source: string; runnable: boolean } {
  const types = allTypes(info.meta).join(' ').toLowerCase();
  const needsList = types.includes('listnode');
  const needsTree = types.includes('treenode');
  if (lang === 'cpp') {
    const snippet = info.snippets.cpp ?? 'class Solution {\npublic:\n\n};';
    const main = cppMain(info.meta);
    const nodes = needsList || needsTree;
    const parts = [`// ${header.name}`, header.url ? `// ${header.url}` : '', '#include <bits/stdc++.h>', 'using namespace std;', ''];
    if (nodes) parts.push(`// ---- ${START} (LeetCode defines ListNode and TreeNode itself) ----`, '#ifdef LOCAL', CPP_NODES, '#endif', `// ---- ${END} ----`, '');
    parts.push(snippet.replace(/\s+$/, ''), '');
    if (main) {
      parts.push(
        `// ---- ${START}: runs the examples (one argument per line, as on LeetCode). Not part of your answer. ----`,
        '#ifdef LOCAL',
        CPP_HELPERS.replace('/*NODES*/', nodes ? CPP_NODE_HELPERS : ''),
        '',
        main,
        '#endif',
        `// ---- ${END} ----`,
        '',
      );
    }
    return { source: parts.filter((l, i) => l !== '' || parts[i - 1] !== '').join('\n'), runnable: !!main };
  }
  const snippet = fillPythonBodies(info.snippets.python3 ?? info.snippets.python ?? 'class Solution:\n    pass');
  const main = pyMain(info.meta);
  const parts = [`# ${header.name}`, header.url ? `# ${header.url}` : '', 'from typing import *  # LeetCode imports these itself', ''];
  if (needsList) {
    parts.push('try:', '    ListNode', 'except NameError:  # LeetCode defines ListNode itself', '    class ListNode:', '        def __init__(self, val=0, next=None):', '            self.val = val', '            self.next = next', '');
  }
  if (needsTree) {
    parts.push(
      'try:',
      '    TreeNode',
      'except NameError:  # LeetCode defines TreeNode itself',
      '    class TreeNode:',
      '        def __init__(self, val=0, left=None, right=None):',
      '            self.val = val',
      '            self.left = left',
      '            self.right = right',
      '',
    );
  }
  parts.push(snippet, '', '');
  if (main) {
    parts.push(
      `# ---- ${START}: runs the examples (one argument per line, as on LeetCode). Not part of your answer. ----`,
      'import os as _cpf_os',
      'if __name__ == "__main__" and _cpf_os.environ.get("CPFORGE_LOCAL"):',
      PY_HELPERS,
      main,
      `# ---- ${END} ----`,
      '',
    );
  }
  return { source: parts.filter((l, i) => l !== '' || parts[i - 1] !== '' || i === parts.length - 1).join('\n'), runnable: !!main };
}
