int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(2, 8), m = trand(0, 20), s = 0, t = n - 1;
        Dinic f(n);
        vector<array<long long, 3>> e;
        for (int i = 0; i < m; i++) {
            int u = trand(0, n - 1), v = trand(0, n - 1);
            long long c = trand(0, 10);
            f.add_edge(u, v, c), e.push_back({u, v, c});
        }
        long long best = LLONG_MAX;  // brute min cut over all s-t cuts
        for (int mask = 0; mask < (1 << n); mask++) {
            if (!(mask & 1) || (mask >> t & 1)) continue;
            long long c = 0;
            for (auto [u, v, cap] : e)
                if ((mask >> u & 1) && !(mask >> v & 1)) c += cap;
            best = min(best, c);
        }
        long long flow = f.max_flow(s, t);
        CHECK(flow == best);
        long long cut = 0;
        for (auto [u, v, cap] : e)
            if (f.min_cut_side((int)u) && !f.min_cut_side((int)v)) cut += cap;
        CHECK(cut == flow);
    }
    cout << "OK\n";
}
