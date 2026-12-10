const long long P = 1000000007;
int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 40);
        vector<long long> a(n);
        for (auto &x : a) x = trand(0, 10);
        auto sum = [](long long x, long long y) { return x + y; };
        SegTree st(a, sum, 0LL);
        for (int k = 0; k < 100; k++) {
            int op = trand(0, 2);
            if (op == 0) {
                int i = trand(0, n - 1);
                a[i] = trand(0, 10);
                st.set(i, a[i]);
                CHECK(st.get(i) == a[i]);
            } else if (op == 1) {
                int l = trand(0, n), r = trand(0, n);
                if (l > r) swap(l, r);
                CHECK(st.query(l, r) == accumulate(a.begin() + l, a.begin() + r, 0LL));
                CHECK(st.all() == accumulate(a.begin(), a.end(), 0LL));
            } else {
                int l = trand(0, n);
                long long K = trand(0, 60);
                int want = l;
                long long s = 0;
                while (want < n && s + a[want] <= K) s += a[want++];
                CHECK(st.max_right(l, [&](long long v) { return v <= K; }) == want);
            }
        }
        // non-commutative: affine maps x -> a*x + b, applied left to right
        vector<pair<long long, long long>> f(n);
        for (auto &[x, y] : f) x = trand(0, 100), y = trand(0, 100);
        auto compose = [](pair<long long, long long> p, pair<long long, long long> q) {
            return make_pair(q.first * p.first % P, (q.first * p.second + q.second) % P);
        };
        SegTree sf(f, compose, make_pair(1LL, 0LL));
        for (int k = 0; k < 30; k++) {
            int l = trand(0, n), r = trand(0, n);
            if (l > r) swap(l, r);
            pair<long long, long long> want{1, 0};
            for (int i = l; i < r; i++) want = compose(want, f[i]);
            CHECK(sf.query(l, r) == want);
        }
    }
    SegTree empty(5, [](int x, int y) { return max(x, y); }, INT_MIN);
    CHECK(empty.query(0, 5) == INT_MIN);
    cout << "OK\n";
}
