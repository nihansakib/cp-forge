// @name Sparse table (O(1) range min / max / gcd)
// @category Data structures
// @tags sparse table rmq range minimum query idempotent static
// @usage SparseTable st(a, [](int x, int y) { return min(x, y); }); st.query(l, r) /* [l, r), l < r */
// @complexity O(n log n) build, O(1) query; op must be idempotent (min, max, gcd, &, |)

template <class T, class Op>
struct SparseTable {
    vector<vector<T>> t;
    Op op;
    SparseTable(const vector<T> &a, Op op_) : op(op_) {
        int n = (int)a.size(), levels = 1;
        while ((1 << levels) <= n) levels++;
        t.assign(levels, a);
        for (int k = 1; k < levels; k++)
            for (int i = 0; i + (1 << k) <= n; i++) t[k][i] = op(t[k - 1][i], t[k - 1][i + (1 << (k - 1))]);
    }
    T query(int l, int r) const {  // [l, r)
        int k = 31 - __builtin_clz(r - l);
        return op(t[k][l], t[k][r - (1 << k)]);
    }
};
