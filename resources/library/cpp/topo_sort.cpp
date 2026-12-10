// @name Topological sort (Kahn)
// @category Graphs
// @tags topological sort topo order dag kahn cycle detection
// @usage vector<int> order = topo_sort(adj); /* empty if the graph has a cycle */
// @complexity O(n + m)

inline vector<int> topo_sort(const vector<vector<int>> &adj) {
    int n = (int)adj.size();
    vector<int> indeg(n, 0), order;
    for (int u = 0; u < n; u++)
        for (int v : adj[u]) indeg[v]++;
    for (int u = 0; u < n; u++)
        if (!indeg[u]) order.push_back(u);
    for (size_t i = 0; i < order.size(); i++)
        for (int v : adj[order[i]])
            if (--indeg[v] == 0) order.push_back(v);
    if ((int)order.size() != n) order.clear();
    return order;
}
