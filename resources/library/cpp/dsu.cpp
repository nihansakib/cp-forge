// @name Disjoint set union (union-find)
// @category Data structures
// @tags dsu union find components connectivity
// @usage DSU d(n); d.unite(a, b); d.same(a, b); d.size(a); d.find(a)
// @complexity almost O(1) amortized per operation

struct DSU {
    vector<int> p;  // parent, or -(size) for a root
    DSU(int n = 0) : p(n, -1) {}
    int find(int x) {
        while (p[x] >= 0) {
            if (p[p[x]] >= 0) p[x] = p[p[x]];  // path halving
            x = p[x];
        }
        return x;
    }
    bool unite(int a, int b) {
        a = find(a), b = find(b);
        if (a == b) return false;
        if (p[a] > p[b]) swap(a, b);
        p[a] += p[b];
        p[b] = a;
        return true;
    }
    bool same(int a, int b) { return find(a) == find(b); }
    int size(int x) { return -p[find(x)]; }
};
