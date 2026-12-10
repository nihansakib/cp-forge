for it in range(200):
    n, m = trand(1, 15), trand(0, 40)
    adj = [[] for _ in range(n)]
    edges = []
    for _ in range(m):
        u, v, w = trand(0, n - 1), trand(0, n - 1), trand(0, 20)
        adj[u].append((v, w))
        edges.append((u, v, w))
    s = trand(0, n - 1)
    dist, par = dijkstra(adj, s)
    bf = [None] * n
    bf[s] = 0
    for _ in range(n):
        for u, v, w in edges:
            if bf[u] is not None and (bf[v] is None or bf[u] + w < bf[v]):
                bf[v] = bf[u] + w
    assert dist == bf
    for t in range(n):
        if dist[t] is None:
            continue
        p = get_path(par, t)
        assert p[0] == s and p[-1] == t
        assert sum(min(w for v, w in adj[p[i]] if v == p[i + 1]) for i in range(len(p) - 1)) == dist[t]
print('OK')
