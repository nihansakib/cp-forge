// @name Persistent segment tree (k-th smallest in a range)
// @category Data structures
// @tags persistent segment tree versions kth smallest range order statistics
// @usage PersistentSegTree pst(m); root[i + 1] = pst.update(root[i], pos, +1); pst.query(root, l, r);
// @usage k-th smallest (0-based) of a[l..r): compress values, root[i + 1] = update(root[i], id(a[i]), 1), vals[pst.kth(root[r], root[l], k)]
// @complexity O(log n) time and memory per update

struct PersistentSegTree {
    struct Node {
        int l, r;
        long long sum;
    };
    vector<Node> t;  // node 0 is the empty tree
    int n;
    PersistentSegTree(int n_) : t(1, Node{0, 0, 0}), n(n_) {}
    int update(int root, int pos, long long delta) { return upd(root, 0, n, pos, delta); }
    int upd(int v, int l, int r, int pos, long long d) {
        Node cur = t[v];
        cur.sum += d;
        int u = (int)t.size();
        t.push_back(cur);
        if (r - l > 1) {
            int m = (l + r) / 2;
            if (pos < m) {
                int c = upd(cur.l, l, m, pos, d);
                t[u].l = c;
            } else {
                int c = upd(cur.r, m, r, pos, d);
                t[u].r = c;
            }
        }
        return u;
    }
    long long query(int root, int ql, int qr) const { return qry(root, 0, n, ql, qr); }  // [ql, qr)
    long long qry(int v, int l, int r, int ql, int qr) const {
        if (!v || qr <= l || r <= ql) return 0;
        if (ql <= l && r <= qr) return t[v].sum;
        int m = (l + r) / 2;
        return qry(t[v].l, l, m, ql, qr) + qry(t[v].r, m, r, ql, qr);
    }
    // Position of the k-th unit (0-based) of version a minus version b.
    int kth(int a, int b, long long k) const {
        int l = 0, r = n;
        while (r - l > 1) {
            int m = (l + r) / 2;
            long long c = t[t[a].l].sum - t[t[b].l].sum;
            if (k < c) a = t[a].l, b = t[b].l, r = m;
            else k -= c, a = t[a].r, b = t[b].r, l = m;
        }
        return l;
    }
};
