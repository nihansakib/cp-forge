// @name Centroid decomposition
// @category Graphs
// @tags centroid decomposition tree divide and conquer paths distance queries
// @usage Centroid cd(adj); cd.cpar[v] /* parent in the centroid tree, -1 for the root */; cd.level[v] /* depth, at most log2(n) */
// @complexity O(n log n), no recursion

struct Centroid {
    const vector<vector<int>> &g;
    vector<int> cpar, level, sz, pr, order;
    vector<char> removed;
    Centroid(const vector<vector<int>> &g_) : g(g_), cpar(g_.size(), -1), level(g_.size(), 0), sz(g_.size()), pr(g_.size()), removed(g_.size(), 0) {
        vector<array<int, 3>> stk;  // (entry, centroid parent, level)
        for (int s = 0; s < (int)g.size(); s++) {
            if (removed[s]) continue;
            stk.push_back({s, -1, 0});
            while (!stk.empty()) {
                auto [e, p, l] = stk.back();
                stk.pop_back();
                int c = find_centroid(e);
                cpar[c] = p, level[c] = l, removed[c] = 1;
                for (int w : g[c])
                    if (!removed[w]) stk.push_back({w, c, l + 1});
            }
        }
    }
    int find_centroid(int entry) {
        order.assign(1, entry);
        pr[entry] = -1;
        for (size_t i = 0; i < order.size(); i++)
            for (int w : g[order[i]])
                if (w != pr[order[i]] && !removed[w]) pr[w] = order[i], order.push_back(w);
        for (int i = (int)order.size() - 1; i >= 0; i--) {
            int v = order[i];
            sz[v] = 1;
            for (int w : g[v])
                if (w != pr[v] && !removed[w]) sz[v] += sz[w];
        }
        int total = (int)order.size(), c = entry;
        while (true) {
            int nxt = -1;
            for (int w : g[c])
                if (w != pr[c] && !removed[w] && sz[w] * 2 > total) nxt = w;
            if (nxt == -1) return c;
            c = nxt;
        }
    }
};
