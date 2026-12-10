// @name Lowest common ancestor (binary lifting)
// @category Graphs
// @tags lca lowest common ancestor binary lifting tree kth ancestor distance
// @usage LCA t(adj, root); t.lca(a, b); t.dist(a, b); t.kth(v, k) /* k-th ancestor, k <= depth[v] */; t.depth[v]
// @complexity O(n log n) build, O(log n) per query

struct LCA {
    int n, lg;
    vector<vector<int>> up;
    vector<int> depth;
    LCA(const vector<vector<int>> &g, int root = 0) : n((int)g.size()), lg(1) {
        while ((1 << lg) < n) lg++;
        up.assign(lg, vector<int>(n, root));
        depth.assign(n, 0);
        vector<int> order{root};
        vector<char> seen(n, 0);
        seen[root] = 1;
        for (size_t i = 0; i < order.size(); i++)
            for (int w : g[order[i]])
                if (!seen[w]) {
                    seen[w] = 1;
                    up[0][w] = order[i];
                    depth[w] = depth[order[i]] + 1;
                    order.push_back(w);
                }
        for (int k = 1; k < lg; k++)
            for (int v = 0; v < n; v++) up[k][v] = up[k - 1][up[k - 1][v]];
    }
    int kth(int v, int k) const {
        for (int i = 0; i < lg; i++)
            if (k >> i & 1) v = up[i][v];
        return v;
    }
    int lca(int a, int b) const {
        if (depth[a] < depth[b]) swap(a, b);
        a = kth(a, depth[a] - depth[b]);
        if (a == b) return a;
        for (int k = lg - 1; k >= 0; k--)
            if (up[k][a] != up[k][b]) a = up[k][a], b = up[k][b];
        return up[0][a];
    }
    int dist(int a, int b) const { return depth[a] + depth[b] - 2 * depth[lca(a, b)]; }
};
