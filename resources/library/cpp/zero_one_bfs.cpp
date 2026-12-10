// @name 0-1 BFS (shortest paths with 0/1 weights)
// @category Graphs
// @tags 01 bfs zero one deque shortest path grid
// @usage vector<vector<pair<int, int>>> adj(n); adj[u].push_back({v, w /* 0 or 1 */}); vector<int> d = zero_one_bfs(adj, src); /* -1 if unreachable */
// @complexity O(n + m)

inline vector<int> zero_one_bfs(const vector<vector<pair<int, int>>> &adj, int src) {
    int n = (int)adj.size();
    vector<int> dist(n, INT_MAX);
    deque<int> dq;
    dist[src] = 0;
    dq.push_back(src);
    while (!dq.empty()) {
        int u = dq.front();
        dq.pop_front();
        for (auto [v, w] : adj[u])
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                if (w) dq.push_back(v);
                else dq.push_front(v);
            }
    }
    for (int &d : dist)
        if (d == INT_MAX) d = -1;
    return dist;
}
