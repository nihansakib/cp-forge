int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 40);
        Fenwick<long long> f(n);
        vector<long long> a(n, 0);
        for (int k = 0; k < 100; k++) {
            int op = trand(0, 2);
            if (op == 0) {
                int i = trand(0, n - 1);
                long long v = trand(0, 10);
                f.add(i, v), a[i] += v;
            } else if (op == 1) {
                int l = trand(0, n), r = trand(0, n);
                if (l > r) swap(l, r);
                CHECK(f.sum(l, r) == accumulate(a.begin() + l, a.begin() + r, 0LL));
            } else {
                long long total = accumulate(a.begin(), a.end(), 0LL), k2 = trand(1, (int)total + 5);
                int want = n;
                long long s = 0;
                for (int i = 0; i < n; i++)
                    if ((s += a[i]) >= k2) {
                        want = i;
                        break;
                    }
                CHECK(f.lower_bound(k2) == want);
            }
        }
    }
    cout << "OK\n";
}
