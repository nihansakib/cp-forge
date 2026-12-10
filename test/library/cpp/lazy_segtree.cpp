struct S {
    long long sum, mn;
    int len;
};
S op_(S a, S b) { return {a.sum + b.sum, min(a.mn, b.mn), a.len + b.len}; }
S e_() { return {0, LLONG_MAX, 0}; }
S map_(long long f, S s) { return {s.sum + f * s.len, s.len ? s.mn + f : s.mn, s.len}; }
long long comp_(long long f, long long g) { return f + g; }
long long id_() { return 0; }
int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 40);
        vector<long long> a(n);
        vector<S> init(n);
        for (int i = 0; i < n; i++) a[i] = trand(-20, 20), init[i] = {a[i], a[i], 1};
        LazySegTree<S, op_, e_, long long, map_, comp_, id_> seg(init);
        for (int k = 0; k < 100; k++) {
            int op = trand(0, 3), l = trand(0, n), r = trand(0, n);
            if (l > r) swap(l, r);
            if (op == 0) {
                long long v = trand(-10, 10);
                seg.apply(l, r, v);
                for (int i = l; i < r; i++) a[i] += v;
            } else if (op == 1) {
                S s = seg.prod(l, r);
                CHECK(s.sum == accumulate(a.begin() + l, a.begin() + r, 0LL));
                CHECK(s.mn == (l == r ? LLONG_MAX : *min_element(a.begin() + l, a.begin() + r)));
            } else if (op == 2) {
                int i = trand(0, n - 1);
                a[i] = trand(-20, 20);
                seg.set(i, {a[i], a[i], 1});
            } else {
                int i = trand(0, n - 1);
                CHECK(seg.get(i).sum == a[i]);
                CHECK(seg.all_prod().sum == accumulate(a.begin(), a.end(), 0LL));
            }
        }
    }
    cout << "OK\n";
}
