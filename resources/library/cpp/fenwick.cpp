// @name Fenwick tree (BIT)
// @category Data structures
// @tags fenwick bit binary indexed tree prefix sum point update order statistics
// @usage Fenwick<long long> f(n); f.add(i, v); f.sum(r) /* [0, r) */; f.sum(l, r) /* [l, r) */; f.lower_bound(k)
// @complexity O(log n) per operation

template <class T>
struct Fenwick {
    int n;
    vector<T> t;
    Fenwick(int n = 0) : n(n), t(n + 1) {}
    void add(int i, T v) {
        for (++i; i <= n; i += i & -i) t[i] += v;
    }
    T sum(int r) const {  // sum of [0, r)
        T s{};
        for (; r > 0; r -= r & -r) s += t[r];
        return s;
    }
    T sum(int l, int r) const { return sum(r) - sum(l); }  // [l, r)
    // Smallest i with sum(i + 1) >= k (all values must be >= 0); n if there is none.
    int lower_bound(T k) const {
        if (n == 0) return 0;
        int pos = 0;
        for (int pw = 1 << (31 - __builtin_clz(n)); pw; pw >>= 1)
            if (pos + pw <= n && t[pos + pw] < k) {
                pos += pw;
                k -= t[pos];
            }
        return pos;
    }
};
