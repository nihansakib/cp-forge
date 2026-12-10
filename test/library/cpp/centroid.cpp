int main() {
    for (int it = 0; it < 100; it++) {
        int n = trand(1, 60);
        vector<vector<int>> g(n);
        for (int i = 1; i < n; i++) {
            int p = trand(0, i - 1);
            g[i].push_back(p), g[p].push_back(i);
        }
        Centroid cd(g);
        int roots = 0, maxLevel = 0;
        for (int v = 0; v < n; v++) roots += cd.cpar[v] == -1, maxLevel = max(maxLevel, cd.level[v]);
        CHECK(roots == 1);
        CHECK((1 << maxLevel) <= n);
        for (int c = 0; c < n; c++) {
            // nodes whose centroid-tree ancestors include c
            vector<char> in(n, 0);
            int total = 0;
            for (int v = 0; v < n; v++) {
                int u = v;
                while (u != -1 && u != c) u = cd.cpar[u];
                if (u == c) in[v] = 1, total++;
            }
            // removing c splits its part into pieces of at most half the size
            vector<char> seen(n, 0);
            seen[c] = 1;
            for (int s : g[c]) {
                if (!in[s] || seen[s]) continue;
                int sz = 0;
                vector<int> st{s};
                seen[s] = 1;
                while (!st.empty()) {
                    int v = st.back();
                    st.pop_back();
                    sz++;
                    for (int w : g[v])
                        if (in[w] && !seen[w]) seen[w] = 1, st.push_back(w);
                }
                CHECK(2 * sz <= total);
            }
            for (int v = 0; v < n; v++) CHECK(!in[v] || seen[v]);  // the part is connected
        }
    }
    cout << "OK\n";
}
