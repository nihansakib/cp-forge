int main() {
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 15), m = trand(0, 40);
        vector<vector<pair<int, int>>> adj(n);
        vector<array<int, 3>> edges;
        for (int i = 0; i < m; i++) {
            int u = trand(0, n - 1), v = trand(0, n - 1), w = trand(0, 1);
            adj[u].push_back({v, w}), edges.push_back({u, v, w});
        }
        int s = trand(0, n - 1);
        vector<int> bf(n, INT_MAX);
        bf[s] = 0;
        for (int r = 0; r < n; r++)
            for (auto [u, v, w] : edges)
                if (bf[u] != INT_MAX && bf[u] + w < bf[v]) bf[v] = bf[u] + w;
        for (int &d : bf)
            if (d == INT_MAX) d = -1;
        CHECK(zero_one_bfs(adj, s) == bf);
    }
    cout << "OK\n";
}
