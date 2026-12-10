// @also fenwick
int main() {
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 40), root = trand(0, n - 1);
        vector<vector<int>> g(n);
        vector<int> perm(n);
        iota(perm.begin(), perm.end(), 0);
        shuffle(perm.begin(), perm.end(), trng);
        for (int i = 1; i < n; i++) {
            int a = perm[i], b = perm[trand(0, i - 1)];
            g[a].push_back(b), g[b].push_back(a);
        }
        HLD h(g, root);
        vector<int> par(n, -1), dep(n, 0), order{root};
        vector<char> seen(n, 0);
        seen[root] = 1;
        for (size_t i = 0; i < order.size(); i++)
            for (int w : g[order[i]])
                if (!seen[w]) seen[w] = 1, par[w] = order[i], dep[w] = dep[order[i]] + 1, order.push_back(w);
        vector<long long> val(n);
        Fenwick<long long> f(n);
        for (int v = 0; v < n; v++) val[v] = trand(-50, 50), f.add(h.pos[v], val[v]);
        for (int k = 0; k < 50; k++) {
            int a = trand(0, n - 1), b = trand(0, n - 1), x = a, y = b;
            long long want = 0, wantEdges = 0;
            while (dep[x] > dep[y]) want += val[x], wantEdges += val[x], x = par[x];
            while (dep[y] > dep[x]) want += val[y], wantEdges += val[y], y = par[y];
            while (x != y) want += val[x] + val[y], wantEdges += val[x] + val[y], x = par[x], y = par[y];
            want += val[x];
            long long got = 0, gotEdges = 0;
            for (auto [l, r] : h.path(a, b)) got += f.sum(l, r);
            for (auto [l, r] : h.path(a, b, true)) gotEdges += f.sum(l, r);
            CHECK(got == want && gotEdges == wantEdges);
            CHECK(h.lca(a, b) == x);
            long long sub = 0;
            for (int v = 0; v < n; v++) {
                int u = v;
                while (u != -1 && u != a) u = par[u];
                if (u == a) sub += val[v];
            }
            auto [l, r] = h.subtree(a);
            CHECK(f.sum(l, r) == sub);
        }
    }
    cout << "OK\n";
}
