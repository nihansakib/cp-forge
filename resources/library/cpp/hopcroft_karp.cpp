// @name Bipartite matching (Hopcroft-Karp)
// @category Graphs
// @tags bipartite matching hopcroft karp maximum matching vertex cover
// @usage HopcroftKarp m(nl, nr); m.add_edge(u, v) /* u in [0, nl), v in [0, nr) */; int k = m.max_matching(); m.ml[u]; m.mr[v] /* -1 if free */
// @complexity O(E sqrt V)

struct HopcroftKarp {
    int nl, nr;
    vector<vector<int>> g;
    vector<int> ml, mr, dist, it;
    HopcroftKarp(int nl_, int nr_) : nl(nl_), nr(nr_), g(nl_), ml(nl_, -1), mr(nr_, -1), dist(nl_), it(nl_) {}
    void add_edge(int u, int v) { g[u].push_back(v); }
    bool bfs() {
        queue<int> q;
        bool found = false;
        for (int u = 0; u < nl; u++) {
            if (ml[u] == -1) dist[u] = 0, q.push(u);
            else dist[u] = -1;
        }
        while (!q.empty()) {
            int u = q.front();
            q.pop();
            for (int v : g[u]) {
                int w = mr[v];
                if (w == -1) found = true;
                else if (dist[w] == -1) dist[w] = dist[u] + 1, q.push(w);
            }
        }
        return found;
    }
    bool dfs(int u) {
        for (; it[u] < (int)g[u].size(); it[u]++) {
            int v = g[u][it[u]], w = mr[v];
            if (w == -1 || (dist[w] == dist[u] + 1 && dfs(w))) {
                ml[u] = v, mr[v] = u;
                return true;
            }
        }
        dist[u] = -1;
        return false;
    }
    int max_matching() {
        int res = 0;
        while (bfs()) {
            fill(it.begin(), it.end(), 0);
            for (int u = 0; u < nl; u++)
                if (ml[u] == -1 && dfs(u)) res++;
        }
        return res;
    }
};
