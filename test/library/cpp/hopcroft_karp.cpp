int main() {
    for (int it = 0; it < 300; it++) {
        int nl = trand(1, 10), nr = trand(1, 10), m = trand(0, 30);
        HopcroftKarp hk(nl, nr);
        vector<vector<int>> g(nl);
        for (int i = 0; i < m; i++) {
            int u = trand(0, nl - 1), v = trand(0, nr - 1);
            hk.add_edge(u, v), g[u].push_back(v);
        }
        // brute: Kuhn's algorithm
        vector<int> mr(nr, -1);
        int want = 0;
        for (int u = 0; u < nl; u++) {
            vector<char> used(nr, 0);
            function<bool(int)> tryK = [&](int x) {
                for (int v : g[x])
                    if (!used[v]) {
                        used[v] = 1;
                        if (mr[v] == -1 || tryK(mr[v])) {
                            mr[v] = x;
                            return true;
                        }
                    }
                return false;
            };
            want += tryK(u);
        }
        int got = hk.max_matching();
        CHECK(got == want);
        int pairs = 0;
        for (int u = 0; u < nl; u++)
            if (hk.ml[u] != -1) {
                pairs++;
                CHECK(hk.mr[hk.ml[u]] == u);
                CHECK(find(g[u].begin(), g[u].end(), hk.ml[u]) != g[u].end());
            }
        CHECK(pairs == got);
    }
    cout << "OK\n";
}
