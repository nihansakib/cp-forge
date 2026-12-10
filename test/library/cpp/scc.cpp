int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 12), m = trand(0, 30);
        SCC g(n);
        vector<vector<char>> r(n, vector<char>(n, 0));
        vector<pair<int, int>> edges;
        for (int i = 0; i < n; i++) r[i][i] = 1;
        for (int i = 0; i < m; i++) {
            int u = trand(0, n - 1), v = trand(0, n - 1);
            g.add_edge(u, v), r[u][v] = 1, edges.push_back({u, v});
        }
        for (int k = 0; k < n; k++)
            for (int i = 0; i < n; i++)
                for (int j = 0; j < n; j++)
                    if (r[i][k] && r[k][j]) r[i][j] = 1;
        g.build();
        for (int i = 0; i < n; i++)
            for (int j = 0; j < n; j++) CHECK((g.comp[i] == g.comp[j]) == (r[i][j] && r[j][i]));
        for (auto [u, v] : edges) CHECK(g.comp[u] <= g.comp[v]);
        int total = 0;
        for (auto &grp : g.groups()) total += (int)grp.size();
        CHECK(total == n);
    }
    cout << "OK\n";
}
