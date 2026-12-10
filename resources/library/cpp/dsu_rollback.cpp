// @name DSU with rollback
// @category Data structures
// @tags dsu union find undo rollback offline dynamic connectivity divide and conquer
// @usage RollbackDSU d(n); int s = d.snapshot(); d.unite(a, b); d.rollback(s); d.comps
// @complexity O(log n) per find, O(1) per undo

struct RollbackDSU {
    vector<int> p;
    vector<pair<int, int>> hist;  // (attached root, its old value)
    int comps;
    RollbackDSU(int n = 0) : p(n, -1), comps(n) {}
    int find(int x) const {
        while (p[x] >= 0) x = p[x];
        return x;
    }
    bool unite(int a, int b) {
        a = find(a), b = find(b);
        if (a == b) return false;
        if (p[a] > p[b]) swap(a, b);
        hist.push_back({b, p[b]});
        p[a] += p[b];
        p[b] = a;
        comps--;
        return true;
    }
    int size(int x) const { return -p[find(x)]; }
    int snapshot() const { return (int)hist.size(); }
    void rollback(int snap) {
        while ((int)hist.size() > snap) {
            auto [b, old] = hist.back();
            hist.pop_back();
            int a = p[b];
            p[a] -= old;
            p[b] = old;
            comps++;
        }
    }
};
