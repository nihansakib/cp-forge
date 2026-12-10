// @name Minimum spanning tree (Kruskal)
// @category Graphs
// @tags mst minimum spanning tree kruskal forest
// @usage vector<tuple<long long, int, int>> edges /* {w, u, v} */; auto [total, used] = kruskal(n, edges); /* used: indices of chosen edges */
// @complexity O(m log m)
// @requires dsu

template <class T>
pair<T, vector<int>> kruskal(int n, const vector<tuple<T, int, int>> &edges) {
    vector<int> ord(edges.size()), used;
    iota(ord.begin(), ord.end(), 0);
    sort(ord.begin(), ord.end(), [&](int a, int b) { return get<0>(edges[a]) < get<0>(edges[b]); });
    DSU d(n);
    T total{};
    for (int i : ord) {
        auto [w, u, v] = edges[i];
        if (d.unite(u, v)) total += w, used.push_back(i);
    }
    return {total, used};
}
