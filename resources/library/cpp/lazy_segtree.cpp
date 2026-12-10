// @name Lazy segment tree (range update, range query)
// @category Data structures
// @tags lazy propagation segment tree range add range assign range sum range min
// @usage Define S, op, e (the monoid) and F, mapping, composition, id (the updates), then
// @usage LazySegTree<S, op, e, F, mapping, composition, id> seg(vector<S>(n, S{0, 1}));
// @usage seg.apply(l, r, f) /* [l, r) */; seg.prod(l, r); seg.get(i); seg.set(i, x); seg.all_prod()
// @usage Range add + range sum: struct S { long long sum; int len; }; S op(S a, S b) { return {a.sum + b.sum, a.len + b.len}; }
// @usage S e() { return {0, 0}; } S mapping(long long f, S s) { return {s.sum + f * s.len, s.len}; }
// @usage long long composition(long long f, long long g) { return f + g; } long long id() { return 0; }
// @complexity O(log n) per operation

template <class S, S (*op)(S, S), S (*e)(), class F, S (*mapping)(F, S), F (*composition)(F, F), F (*id)()>
struct LazySegTree {
    int n, lg, sz;
    vector<S> d;
    vector<F> lz;
    LazySegTree(int n_ = 0) : LazySegTree(vector<S>(n_, e())) {}
    LazySegTree(const vector<S> &v) : n((int)v.size()), lg(0) {
        while ((1 << lg) < n) lg++;
        sz = 1 << lg;
        d.assign(2 * sz, e());
        lz.assign(sz, id());
        for (int i = 0; i < n; i++) d[sz + i] = v[i];
        for (int i = sz - 1; i >= 1; i--) update(i);
    }
    void set(int p, S x) {
        p += sz;
        for (int i = lg; i >= 1; i--) push(p >> i);
        d[p] = x;
        for (int i = 1; i <= lg; i++) update(p >> i);
    }
    S get(int p) {
        p += sz;
        for (int i = lg; i >= 1; i--) push(p >> i);
        return d[p];
    }
    S prod(int l, int r) {  // [l, r)
        if (l == r) return e();
        l += sz, r += sz;
        for (int i = lg; i >= 1; i--) {
            if (((l >> i) << i) != l) push(l >> i);
            if (((r >> i) << i) != r) push((r - 1) >> i);
        }
        S sl = e(), sr = e();
        while (l < r) {
            if (l & 1) sl = op(sl, d[l++]);
            if (r & 1) sr = op(d[--r], sr);
            l >>= 1, r >>= 1;
        }
        return op(sl, sr);
    }
    S all_prod() const { return d[1]; }
    void apply(int l, int r, F f) {  // [l, r)
        if (l == r) return;
        l += sz, r += sz;
        for (int i = lg; i >= 1; i--) {
            if (((l >> i) << i) != l) push(l >> i);
            if (((r >> i) << i) != r) push((r - 1) >> i);
        }
        for (int a = l, b = r; a < b; a >>= 1, b >>= 1) {
            if (a & 1) all_apply(a++, f);
            if (b & 1) all_apply(--b, f);
        }
        for (int i = 1; i <= lg; i++) {
            if (((l >> i) << i) != l) update(l >> i);
            if (((r >> i) << i) != r) update((r - 1) >> i);
        }
    }
   private:
    void update(int k) { d[k] = op(d[2 * k], d[2 * k + 1]); }
    void all_apply(int k, F f) {
        d[k] = mapping(f, d[k]);
        if (k < sz) lz[k] = composition(f, lz[k]);
    }
    void push(int k) {
        all_apply(2 * k, lz[k]);
        all_apply(2 * k + 1, lz[k]);
        lz[k] = id();
    }
};
