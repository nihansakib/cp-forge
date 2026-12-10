int main() {
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 15), m = trand(0, 40);
        vector<vector<pair<int, long long>>> adj(n);
        vector<array<long long, 3>> edges;
        for (int i = 0; i < m; i++) {
            int u = trand(0, n - 1), v = trand(0, n - 1);
            long long w = trand(0, 20);
            adj[u].push_back({v, w}), edges.push_back({u, v, w});
        }
        int s = trand(0, n - 1);
        auto [dist, par] = dijkstra(adj, s);
        const long long INF = numeric_limits<long long>::max();
        vector<long long> bf(n, INF);
        bf[s] = 0;
        for (int r = 0; r < n; r++)
            for (auto [u, v, w] : edges)
                if (bf[u] != INF && bf[u] + w < bf[v]) bf[v] = bf[u] + w;
        CHECK(dist == bf);
        for (int t = 0; t < n; t++) {
            if (dist[t] == INF) continue;
            auto p = get_path(par, t);
            CHECK(p.front() == s && p.back() == t);
            long long len = 0;
            for (size_t i = 0; i + 1 < p.size(); i++) {
                long long best = INF;
                for (auto [v, w] : adj[p[i]])
                    if (v == p[i + 1]) best = min(best, w);
                CHECK(best != INF);
                len += best;
            }
            CHECK(len == dist[t]);
        }
    }
    cout << "OK\n";
}
