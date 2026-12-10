// @name Bridges and articulation points
// @category Graphs
// @tags bridges articulation points cut vertices biconnected low link
// @usage Bridges b(n); int id = b.add_edge(u, v); b.build(); b.is_bridge[id]; b.is_cut[v]
// @complexity O(n + m), no recursion, multi-edges handled

struct Bridges {
    int n, m = 0;
    vector<vector<pair<int, int>>> g;  // (to, edge id)
    vector<int> tin, low;
    vector<bool> is_bridge, is_cut;
    Bridges(int n_) : n(n_), g(n_) {}
    int add_edge(int u, int v) {
        g[u].push_back({v, m});
        g[v].push_back({u, m});
        return m++;
    }
    void build() {
        tin.assign(n, -1), low.assign(n, 0);
        is_bridge.assign(m, false), is_cut.assign(n, false);
        vector<int> it(n, 0), pe(n, -1), stk;
        int timer = 0;
        for (int s = 0; s < n; s++) {
            if (tin[s] != -1) continue;
            int root_children = 0;
            tin[s] = low[s] = timer++;
            stk.push_back(s);
            while (!stk.empty()) {
                int v = stk.back();
                if (it[v] < (int)g[v].size()) {
                    auto [w, id] = g[v][it[v]++];
                    if (id == pe[v]) continue;
                    if (tin[w] == -1) {
                        pe[w] = id;
                        tin[w] = low[w] = timer++;
                        stk.push_back(w);
                        if (v == s) root_children++;
                    } else low[v] = min(low[v], tin[w]);
                } else {
                    stk.pop_back();
                    if (stk.empty()) continue;
                    int p = stk.back();
                    low[p] = min(low[p], low[v]);
                    if (low[v] > tin[p]) is_bridge[pe[v]] = true;
                    if (p != s && low[v] >= tin[p]) is_cut[p] = true;
                }
            }
            if (root_children > 1) is_cut[s] = true;
        }
    }
};
