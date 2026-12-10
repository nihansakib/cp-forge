// @name Implicit treap (sequence: insert, erase, reverse, range sum)
// @category Data structures
// @tags treap implicit key cartesian tree split merge reverse rope sequence
// @usage ImplicitTreap tr; tr.push_back(x); tr.insert(pos, x); tr.erase(pos); tr.reverse(l, r); tr.sum(l, r); tr.at(i); tr.size()
// @complexity O(log n) expected per operation

struct ImplicitTreap {
    struct Node {
        int l, r, sz;
        uint32_t pri;
        long long val, sum;
        bool rev;
    };
    vector<Node> t;
    mt19937 rng;
    int root = 0;
    ImplicitTreap() : t(1, Node{0, 0, 0, 0, 0, 0, false}), rng((uint32_t)chrono::steady_clock::now().time_since_epoch().count()) {}
    int make(long long v) {
        t.push_back(Node{0, 0, 1, (uint32_t)rng(), v, v, false});
        return (int)t.size() - 1;
    }
    void pull(int x) {
        t[x].sz = 1 + t[t[x].l].sz + t[t[x].r].sz;
        t[x].sum = t[x].val + t[t[x].l].sum + t[t[x].r].sum;
    }
    void push(int x) {
        if (x && t[x].rev) {
            swap(t[x].l, t[x].r);
            if (t[x].l) t[t[x].l].rev ^= 1;
            if (t[x].r) t[t[x].r].rev ^= 1;
            t[x].rev = false;
        }
    }
    void split(int x, int k, int &a, int &b) {  // first k elements go to a
        if (!x) {
            a = b = 0;
            return;
        }
        push(x);
        if (t[t[x].l].sz >= k) {
            split(t[x].l, k, a, t[x].l);
            b = x;
        } else {
            split(t[x].r, k - t[t[x].l].sz - 1, t[x].r, b);
            a = x;
        }
        pull(x);
    }
    int merge(int a, int b) {
        if (!a || !b) return a ? a : b;
        if (t[a].pri > t[b].pri) {
            push(a);
            int m = merge(t[a].r, b);
            t[a].r = m;
            pull(a);
            return a;
        }
        push(b);
        int m = merge(a, t[b].l);
        t[b].l = m;
        pull(b);
        return b;
    }
    int size() const { return t[root].sz; }
    void push_back(long long v) {
        int n = make(v);
        root = merge(root, n);
    }
    void insert(int pos, long long v) {
        int n = make(v), a, b;
        split(root, pos, a, b);
        root = merge(merge(a, n), b);
    }
    void erase(int pos) {
        int a, b, c;
        split(root, pos, a, b);
        split(b, 1, b, c);
        root = merge(a, c);
    }
    void reverse(int l, int r) {  // [l, r)
        int a, b, c;
        split(root, l, a, b);
        split(b, r - l, b, c);
        if (b) t[b].rev ^= 1;
        root = merge(merge(a, b), c);
    }
    long long sum(int l, int r) {  // [l, r)
        int a, b, c;
        split(root, l, a, b);
        split(b, r - l, b, c);
        long long s = t[b].sum;
        root = merge(merge(a, b), c);
        return s;
    }
    long long at(int pos) { return sum(pos, pos + 1); }
};
