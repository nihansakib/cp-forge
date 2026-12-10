// @name Dijkstra (shortest paths, non-negative weights)
// @category Graphs
// @tags dijkstra shortest path single source weighted graph priority queue
// @usage vector<vector<pair<int, long long>>> adj(n); adj[u].push_back({v, w});
// @usage auto [dist, par] = dijkstra(adj, src); /* dist[v] == numeric_limits<long long>::max() if unreachable */ auto p = get_path(par, t);
// @complexity O((n + m) log n)

template <class T>
pair<vector<T>, vector<int>> dijkstra(const vector<vector<pair<int, T>>> &adj, int src) {
    const T INF = numeric_limits<T>::max();
    int n = (int)adj.size();
    vector<T> dist(n, INF);
    vector<int> par(n, -1);
    priority_queue<pair<T, int>, vector<pair<T, int>>, greater<pair<T, int>>> pq;
    dist[src] = 0;
    pq.push({0, src});
    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (d != dist[u]) continue;
        for (auto [v, w] : adj[u])
            if (d + w < dist[v]) {
                dist[v] = d + w;
                par[v] = u;
                pq.push({dist[v], v});
            }
    }
    return {dist, par};
}
inline vector<int> get_path(const vector<int> &par, int t) {  // src .. t (only t if unreachable)
    vector<int> path;
    for (int v = t; v != -1; v = par[v]) path.push_back(v);
    reverse(path.begin(), path.end());
    return path;
}
