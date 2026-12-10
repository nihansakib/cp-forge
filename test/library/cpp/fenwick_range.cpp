int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 40);
        RangeFenwick<long long> f(n);
        vector<long long> a(n, 0);
        for (int k = 0; k < 100; k++) {
            int l = trand(0, n), r = trand(0, n);
            if (l > r) swap(l, r);
            if (trand(0, 1)) {
                long long v = trand(-50, 50);
                f.add(l, r, v);
                for (int i = l; i < r; i++) a[i] += v;
            } else CHECK(f.sum(l, r) == accumulate(a.begin() + l, a.begin() + r, 0LL));
        }
    }
    cout << "OK\n";
}
