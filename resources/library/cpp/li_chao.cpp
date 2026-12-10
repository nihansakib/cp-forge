// @name Li Chao tree (min of lines, convex hull trick)
// @category Data structures
// @tags li chao convex hull trick cht lines dp optimization minimum
// @usage LiChao lc(-1e9, 1e9 + 1); lc.add(k, m) /* line y = k*x + m */; lc.query(x) /* min at integer x in [lo, hi) */
// @usage For the maximum: add(-k, -m) and use -query(x)
// @complexity O(log C) per operation, C = hi - lo

struct LiChao {
    struct Line {
        long long k, m;
        long long at(long long x) const { return k * x + m; }
    };
    struct Node {
        Line ln;
        int l, r;
    };
    vector<Node> t;
    long long lo, hi;
    LiChao(long long lo_, long long hi_) : lo(lo_), hi(hi_) { t.push_back({{0, LLONG_MAX}, -1, -1}); }
    void add(long long k, long long m) { add({k, m}, 0, lo, hi); }
    void add(Line nw, int x, long long l, long long r) {  // node x covers [l, r)
        while (true) {
            long long mid = l + (r - l) / 2;
            bool left = nw.at(l) < t[x].ln.at(l), m = nw.at(mid) < t[x].ln.at(mid);
            if (m) swap(t[x].ln, nw);
            if (r - l == 1) return;
            if (left != m) {
                if (t[x].l == -1) {
                    t[x].l = (int)t.size();
                    t.push_back({nw, -1, -1});
                    return;
                }
                x = t[x].l, r = mid;
            } else {
                if (t[x].r == -1) {
                    t[x].r = (int)t.size();
                    t.push_back({nw, -1, -1});
                    return;
                }
                x = t[x].r, l = mid;
            }
        }
    }
    long long query(long long x) const {
        long long res = LLONG_MAX, l = lo, r = hi;
        for (int v = 0; v != -1;) {
            res = min(res, t[v].ln.at(x));
            long long mid = l + (r - l) / 2;
            if (x < mid) v = t[v].l, r = mid;
            else v = t[v].r, l = mid;
        }
        return res;
    }
};
