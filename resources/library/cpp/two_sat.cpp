// @name 2-SAT
// @category Graphs
// @tags 2sat two satisfiability boolean clauses implication graph
// @usage TwoSat ts(n); ts.add_clause(i, true, j, false) /* (x_i) or (not x_j) */; ts.satisfiable(); ts.ans[i]
// @usage ts.implies(i, true, j, true) /* x_i -> x_j */; ts.set(i, false) /* force x_i = false */
// @complexity O(n + m)
// @requires scc

struct TwoSat {
    int n;
    SCC scc;
    vector<bool> ans;
    TwoSat(int n_) : n(n_), scc(2 * n_) {}
    // literal "x_i == f" is node 2i + !f; its negation is that node ^ 1
    void add_clause(int i, bool f, int j, bool g) {
        int a = 2 * i + !f, b = 2 * j + !g;
        scc.add_edge(a ^ 1, b);
        scc.add_edge(b ^ 1, a);
    }
    void implies(int i, bool f, int j, bool g) { add_clause(i, !f, j, g); }
    void set(int i, bool f) { add_clause(i, f, i, f); }
    bool satisfiable() {
        scc.build();
        ans.assign(n, false);
        for (int i = 0; i < n; i++) {
            if (scc.comp[2 * i] == scc.comp[2 * i + 1]) return false;
            ans[i] = scc.comp[2 * i] > scc.comp[2 * i + 1];
        }
        return true;
    }
};
