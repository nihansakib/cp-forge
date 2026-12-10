// @name Heavy-light decomposition
// @category Graphs
// @tags hld heavy light decomposition path query subtree query tree segment tree
// @usage HLD h(adj, root); /* put the value of v at position h.pos[v] of a segment tree / Fenwick */
// @usage for (auto [l, r] : h.path(u, v)) ... /* [l, r) ranges */; auto [l, r] = h.subtree(v); h.lca(u, v)
// @usage Values on edges: store edge (p, v) at pos[v] and use h.path(u, v, true)
// @complexity O(n) build, O(log n) ranges per path

struct HLD {
    int n;
    vector<int> par, heavy, depth, head, pos, sz;
    HLD(const vector<vector<int>> &g, int root = 0)
        : n((int)g.size()), par(n, -1), heavy(n, -1), depth(n, 0), head(n, 0), pos(n, 0), sz(n, 1) {
        vector<int> order{root};
        for (size_t i = 0; i < order.size(); i++) {
            int v = order[i];
            for (int w : g[v])
                if (w != par[v]) par[w] = v, depth[w] = depth[v] + 1, order.push_back(w);
        }
        for (int i = (int)order.size() - 1; i > 0; i--) {
            int v = order[i], p = par[v];
            sz[p] += sz[v];
            if (heavy[p] == -1 || sz[v] > sz[heavy[p]]) heavy[p] = v;
        }
        vector<int> stk{root};
        head[root] = root;
        int cur = 0;
        while (!stk.empty()) {  // preorder, heavy child first: chains and subtrees are contiguous
            int v = stk.back();
            stk.pop_back();
            pos[v] = cur++;
            for (int w : g[v])
                if (w != par[v] && w != heavy[v]) head[w] = w, stk.push_back(w);
            if (heavy[v] != -1) head[heavy[v]] = head[v], stk.push_back(heavy[v]);
        }
    }
    vector<pair<int, int>> path(int u, int v, bool edges = false) const {
        vector<pair<int, int>> res;
        while (head[u] != head[v]) {
            if (depth[head[u]] < depth[head[v]]) swap(u, v);
            res.push_back({pos[head[u]], pos[u] + 1});
            u = par[head[u]];
        }
        if (depth[u] > depth[v]) swap(u, v);
        if (pos[u] + edges < pos[v] + 1) res.push_back({pos[u] + edges, pos[v] + 1});
        return res;
    }
    pair<int, int> subtree(int v) const { return {pos[v], pos[v] + sz[v]}; }
    int lca(int u, int v) const {
        while (head[u] != head[v]) {
            if (depth[head[u]] < depth[head[v]]) swap(u, v);
            u = par[head[u]];
        }
        return depth[u] < depth[v] ? u : v;
    }
};
