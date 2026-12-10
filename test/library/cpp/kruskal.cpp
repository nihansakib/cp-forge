int main() {
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 25);
        vector<vector<long long>> w(n, vector<long long>(n));
        vector<tuple<long long, int, int>> edges;
        for (int i = 0; i < n; i++)
            for (int j = i + 1; j < n; j++) w[i][j] = w[j][i] = trand(-100, 100), edges.push_back({w[i][j], i, j});
        auto [total, used] = kruskal(n, edges);
        // brute: Prim on the complete graph
        vector<char> in(n, 0);
        vector<long long> best(n, LLONG_MAX);
        best[0] = 0;
        long long prim = 0;
        for (int k = 0; k < n; k++) {
            int v = -1;
            for (int i = 0; i < n; i++)
                if (!in[i] && (v == -1 || best[i] < best[v])) v = i;
            in[v] = 1, prim += best[v];
            for (int i = 0; i < n; i++)
                if (!in[i]) best[i] = min(best[i], w[v][i]);
        }
        CHECK(total == prim);
        CHECK((int)used.size() == n - 1);
    }
    cout << "OK\n";
}
