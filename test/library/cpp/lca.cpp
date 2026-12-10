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
        LCA t(g, root);
        vector<int> par(n, -1), dep(n, 0), order{root};
        vector<char> seen(n, 0);
        seen[root] = 1;
        for (size_t i = 0; i < order.size(); i++)
            for (int w : g[order[i]])
                if (!seen[w]) seen[w] = 1, par[w] = order[i], dep[w] = dep[order[i]] + 1, order.push_back(w);
        for (int k = 0; k < 50; k++) {
            int a = trand(0, n - 1), b = trand(0, n - 1), x = a, y = b;
            while (dep[x] > dep[y]) x = par[x];
            while (dep[y] > dep[x]) y = par[y];
            while (x != y) x = par[x], y = par[y];
            CHECK(t.lca(a, b) == x);
            CHECK(t.dist(a, b) == dep[a] + dep[b] - 2 * dep[x]);
            int kk = trand(0, dep[a]), z = a;
            for (int i = 0; i < kk; i++) z = par[z];
            CHECK(t.kth(a, kk) == z);
        }
    }
    cout << "OK\n";
}
