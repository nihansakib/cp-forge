int main() {
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 6);
        vector<vector<long long>> c(n, vector<long long>(n));
        for (auto &row : c)
            for (auto &x : row) x = trand(-20, 50);
        MCMF f(2 * n + 2);
        int s = 2 * n, t = 2 * n + 1;
        for (int i = 0; i < n; i++) {
            f.add_edge(s, i, 1, 0), f.add_edge(n + i, t, 1, 0);
            for (int j = 0; j < n; j++) f.add_edge(i, n + j, 1, c[i][j]);
        }
        auto [flow, cost] = f.run(s, t);
        vector<int> p(n);
        iota(p.begin(), p.end(), 0);
        long long best = LLONG_MAX;
        do {
            long long sum = 0;
            for (int i = 0; i < n; i++) sum += c[i][p[i]];
            best = min(best, sum);
        } while (next_permutation(p.begin(), p.end()));
        CHECK(flow == n && cost == best);
    }
    cout << "OK\n";
}
