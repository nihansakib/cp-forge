int main() {
    for (int it = 0; it < 500; it++) {
        int n = trand(1, 7), m = trand(0, 14);
        TwoSat ts(n);
        vector<array<int, 4>> cl;
        for (int k = 0; k < m; k++) {
            int i = trand(0, n - 1), f = trand(0, 1), j = trand(0, n - 1), g = trand(0, 1);
            ts.add_clause(i, f, j, g), cl.push_back({i, f, j, g});
        }
        bool any = false;
        for (int mask = 0; mask < (1 << n) && !any; mask++) {
            bool ok = true;
            for (auto [i, f, j, g] : cl) ok &= ((mask >> i & 1) == f) || ((mask >> j & 1) == g);
            any = ok;
        }
        bool sat = ts.satisfiable();
        CHECK(sat == any);
        if (sat)
            for (auto [i, f, j, g] : cl) CHECK(ts.ans[i] == (bool)f || ts.ans[j] == (bool)g);
    }
    cout << "OK\n";
}
