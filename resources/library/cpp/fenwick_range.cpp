// @name Fenwick tree: range add, range sum
// @category Data structures
// @tags fenwick bit range update range query
// @usage RangeFenwick<long long> f(n); f.add(l, r, v) /* [l, r) += v */; f.sum(l, r) /* sum of [l, r) */
// @complexity O(log n) per operation

template <class T>
struct RangeFenwick {
    int n;
    vector<T> b1, b2;
    RangeFenwick(int n = 0) : n(n), b1(n + 1), b2(n + 1) {}
    void upd(vector<T> &b, int i, T v) {
        for (++i; i <= n; i += i & -i) b[i] += v;
    }
    void add(int l, int r, T v) {  // a[l..r) += v
        upd(b1, l, v), upd(b1, r, -v);
        upd(b2, l, v * l), upd(b2, r, -v * r);
    }
    T prefix(int r) const {  // sum of [0, r)
        T s1{}, s2{};
        for (int i = r; i > 0; i -= i & -i) s1 += b1[i], s2 += b2[i];
        return s1 * r - s2;
    }
    T sum(int l, int r) const { return prefix(r) - prefix(l); }
};
