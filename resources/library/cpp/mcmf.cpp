// @name Min-cost max flow
// @category Graphs
// @tags min cost max flow mcmf assignment problem spfa negative costs
// @usage MCMF f(n); f.add_edge(u, v, cap, cost); auto [flow, cost] = f.run(s, t /*, max flow */);
// @complexity O(F * V * E) worst case (SPFA); negative costs allowed, no negative cycles

struct MCMF {
    struct Edge {
        int to;
        long long cap, cost;
    };
    vector<Edge> e;
    vector<vector<int>> g;
    MCMF(int n) : g(n) {}
    int add_edge(int u, int v, long long cap, long long cost) {
        g[u].push_back((int)e.size()), e.push_back({v, cap, cost});
        g[v].push_back((int)e.size()), e.push_back({u, 0, -cost});
        return (int)e.size() - 2;
    }
    pair<long long, long long> run(int s, int t, long long max_f = LLONG_MAX) {
        const long long INF = LLONG_MAX;
        int n = (int)g.size();
        long long flow = 0, cost = 0;
        vector<long long> dist(n);
        vector<int> pe(n);
        vector<char> inq(n);
        while (flow < max_f) {
            fill(dist.begin(), dist.end(), INF);
            fill(inq.begin(), inq.end(), 0);
            deque<int> q{s};
            dist[s] = 0;
            while (!q.empty()) {
                int v = q.front();
                q.pop_front();
                inq[v] = 0;
                for (int id : g[v]) {
                    int w = e[id].to;
                    if (e[id].cap > 0 && dist[v] + e[id].cost < dist[w]) {
                        dist[w] = dist[v] + e[id].cost;
                        pe[w] = id;
                        if (!inq[w]) inq[w] = 1, q.push_back(w);
                    }
                }
            }
            if (dist[t] == INF) break;
            long long f = max_f - flow;
            for (int v = t; v != s; v = e[pe[v] ^ 1].to) f = min(f, e[pe[v]].cap);
            for (int v = t; v != s; v = e[pe[v] ^ 1].to) e[pe[v]].cap -= f, e[pe[v] ^ 1].cap += f;
            flow += f;
            cost += f * dist[t];
        }
        return {flow, cost};
    }
};
