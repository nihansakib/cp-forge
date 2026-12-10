// @name Max flow (Dinic)
// @category Graphs
// @tags max flow dinic min cut network flow bipartite matching
// @usage Dinic f(n); int id = f.add_edge(u, v, cap); long long flow = f.max_flow(s, t); f.flow_on(id); f.min_cut_side(v) /* true: on the source side */
// @complexity O(V^2 E) worst case, much faster in practice; O(E sqrt V) on unit networks

struct Dinic {
    struct Edge {
        int to;
        long long cap;
    };
    vector<Edge> e;
    vector<vector<int>> g;
    vector<int> level, it;
    Dinic(int n) : g(n), level(n), it(n) {}
    int add_edge(int u, int v, long long cap) {
        g[u].push_back((int)e.size()), e.push_back({v, cap});
        g[v].push_back((int)e.size()), e.push_back({u, 0});
        return (int)e.size() - 2;
    }
    bool bfs(int s, int t) {
        fill(level.begin(), level.end(), -1);
        level[s] = 0;
        queue<int> q;
        q.push(s);
        while (!q.empty()) {
            int v = q.front();
            q.pop();
            for (int id : g[v])
                if (e[id].cap > 0 && level[e[id].to] < 0) level[e[id].to] = level[v] + 1, q.push(e[id].to);
        }
        return level[t] >= 0;
    }
    long long dfs(int v, int t, long long f) {
        if (v == t) return f;
        for (int &i = it[v]; i < (int)g[v].size(); i++) {
            int id = g[v][i], w = e[id].to;
            if (e[id].cap > 0 && level[w] == level[v] + 1) {
                long long d = dfs(w, t, min(f, e[id].cap));
                if (d > 0) {
                    e[id].cap -= d;
                    e[id ^ 1].cap += d;
                    return d;
                }
            }
        }
        return 0;
    }
    long long max_flow(int s, int t) {
        long long flow = 0;
        while (bfs(s, t)) {
            fill(it.begin(), it.end(), 0);
            while (long long f = dfs(s, t, LLONG_MAX)) flow += f;
        }
        return flow;
    }
    long long flow_on(int id) const { return e[id ^ 1].cap; }
    bool min_cut_side(int v) const { return level[v] >= 0; }  // after max_flow
};
