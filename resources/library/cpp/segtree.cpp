// @name Segment tree (any monoid)
// @category Data structures
// @tags segment tree range query point update min max sum gcd binary search max_right
// @usage SegTree st(n, [](long long a, long long b) { return max(a, b); }, LLONG_MIN);
// @usage st.set(i, x); st.get(i); st.query(l, r) /* [l, r) */; st.all(); st.max_right(l, [&](long long v) { return v < x; })
// @complexity O(log n) per operation; op may be non-commutative

template <class T, class Op>
struct SegTree {
    int n, sz;
    vector<T> t;
    Op op;
    T e;
    SegTree(int n_, Op op_, T e_) : SegTree(vector<T>(n_, e_), op_, e_) {}
    SegTree(const vector<T> &a, Op op_, T e_) : n((int)a.size()), sz(1), op(op_), e(e_) {
        while (sz < n) sz <<= 1;
        t.assign(2 * sz, e);
        for (int i = 0; i < n; i++) t[sz + i] = a[i];
        for (int i = sz - 1; i >= 1; i--) t[i] = op(t[2 * i], t[2 * i + 1]);
    }
    void set(int i, T v) {
        i += sz;
        t[i] = v;
        for (i >>= 1; i; i >>= 1) t[i] = op(t[2 * i], t[2 * i + 1]);
    }
    T get(int i) const { return t[i + sz]; }
    T query(int l, int r) const {  // op over [l, r)
        T left = e, right = e;
        for (l += sz, r += sz; l < r; l >>= 1, r >>= 1) {
            if (l & 1) left = op(left, t[l++]);
            if (r & 1) right = op(t[--r], right);
        }
        return op(left, right);
    }
    T all() const { return t[1]; }
    // Largest r such that pred(query(l, r)) is true. pred(e) must be true and pred monotone.
    template <class P>
    int max_right(int l, P pred) const {
        if (l == n) return n;
        l += sz;
        T acc = e;
        do {
            while (l % 2 == 0) l >>= 1;
            if (!pred(op(acc, t[l]))) {
                while (l < sz) {
                    l = 2 * l;
                    if (pred(op(acc, t[l]))) acc = op(acc, t[l++]);
                }
                return l - sz;
            }
            acc = op(acc, t[l++]);
        } while ((l & -l) != l);
        return n;
    }
};
