int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 30);
        DSU d(n);
        vector<int> lab(n);
        iota(lab.begin(), lab.end(), 0);
        for (int k = 0; k < 80; k++) {
            int a = trand(0, n - 1), b = trand(0, n - 1);
            if (trand(0, 1)) {
                CHECK(d.unite(a, b) == (lab[a] != lab[b]));
                int la = lab[a], lb = lab[b];
                for (int &x : lab)
                    if (x == lb) x = la;
            } else {
                CHECK(d.same(a, b) == (lab[a] == lab[b]));
                CHECK(d.size(a) == (int)count(lab.begin(), lab.end(), lab[a]));
            }
        }
    }
    cout << "OK\n";
}
