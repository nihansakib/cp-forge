int components(int n, const vector<pair<int, int>> &e, int skipEdge, int skipVertex) {
    vector<int> p(n);
    iota(p.begin(), p.end(), 0);
    function<int(int)> f = [&](int x) { return p[x] == x ? x : p[x] = f(p[x]); };
    for (int i = 0; i < (int)e.size(); i++) {
        if (i == skipEdge || e[i].first == skipVertex || e[i].second == skipVertex) continue;
        p[f(e[i].first)] = f(e[i].second);
    }
    int c = 0;
    for (int v = 0; v < n; v++) c += v != skipVertex && f(v) == v;
    return c;
}
int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 10), m = trand(0, 14);
        Bridges b(n);
        vector<pair<int, int>> e;
        for (int i = 0; i < m; i++) {
            int u = trand(0, n - 1), v = trand(0, n - 1);
            if (u == v) continue;
            b.add_edge(u, v), e.push_back({u, v});
        }
        b.build();
        int base = components(n, e, -1, -1);
        for (int i = 0; i < (int)e.size(); i++) CHECK(b.is_bridge[i] == (components(n, e, i, -1) > base));
        for (int v = 0; v < n; v++) {
            bool isolated = true;
            for (auto [x, y] : e) isolated &= x != v && y != v;
            int without = components(n, e, -1, v);
            CHECK(b.is_cut[v] == (!isolated && without > base));
        }
    }
    cout << "OK\n";
}
