int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 50);
        vector<int> a(n);
        for (auto &x : a) x = trand(1, 1000);
        SparseTable mn(a, [](int x, int y) { return min(x, y); });
        SparseTable g(a, [](int x, int y) { return gcd(x, y); });
        for (int k = 0; k < 50; k++) {
            int l = trand(0, n - 1), r = trand(l + 1, n);
            CHECK(mn.query(l, r) == *min_element(a.begin() + l, a.begin() + r));
            int want = 0;
            for (int i = l; i < r; i++) want = gcd(want, a[i]);
            CHECK(g.query(l, r) == want);
        }
    }
    cout << "OK\n";
}
