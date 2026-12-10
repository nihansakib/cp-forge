// @name Strongly connected components (Tarjan, iterative)
// @category Graphs
// @tags scc strongly connected components tarjan condensation dag
// @usage SCC g(n); g.add_edge(u, v); g.build(); g.comp[v] /* ids in topological order: u -> v means comp[u] <= comp[v] */; g.count; g.groups()
// @complexity O(n + m), no recursion

struct SCC {
    int n, count = 0;
    vector<vector<int>> g;
    vector<int> comp;
    SCC(int n_) : n(n_), g(n_) {}
    void add_edge(int u, int v) { g[u].push_back(v); }
    void build() {
        vector<int> idx(n, -1), low(n, 0), it(n, 0), stk, call;
        vector<char> on(n, 0);
        comp.assign(n, -1);
        count = 0;
        int timer = 0;
        for (int s = 0; s < n; s++) {
            if (idx[s] != -1) continue;
            idx[s] = low[s] = timer++;
            stk.push_back(s), on[s] = 1, call.push_back(s);
            while (!call.empty()) {
                int v = call.back();
                if (it[v] < (int)g[v].size()) {
                    int w = g[v][it[v]++];
                    if (idx[w] == -1) {
                        idx[w] = low[w] = timer++;
                        stk.push_back(w), on[w] = 1, call.push_back(w);
                    } else if (on[w]) low[v] = min(low[v], idx[w]);
                } else {
                    call.pop_back();
                    if (!call.empty()) low[call.back()] = min(low[call.back()], low[v]);
                    if (low[v] == idx[v]) {
                        while (true) {
                            int w = stk.back();
                            stk.pop_back();
                            on[w] = 0;
                            comp[w] = count;
                            if (w == v) break;
                        }
                        count++;
                    }
                }
            }
        }
        for (int &c : comp) c = count - 1 - c;  // Tarjan finds sinks first: flip to topological order
    }
    vector<vector<int>> groups() const {
        vector<vector<int>> res(count);
        for (int v = 0; v < n; v++) res[comp[v]].push_back(v);
        return res;
    }
};
