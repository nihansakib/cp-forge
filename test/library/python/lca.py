for it in range(200):
    n = trand(1, 40)
    root = trand(0, n - 1)
    perm = list(range(n))
    trng.shuffle(perm)
    adj = [[] for _ in range(n)]
    for i in range(1, n):
        a, b = perm[i], perm[trand(0, i - 1)]
        adj[a].append(b)
        adj[b].append(a)
    t = LCA(adj, root)
    par, dep, order = [-1] * n, [0] * n, [root]
    seen = [False] * n
    seen[root] = True
    for u in order:
        for v in adj[u]:
            if not seen[v]:
                seen[v] = True
                par[v], dep[v] = u, dep[u] + 1
                order.append(v)
    assert t.depth == dep
    for _ in range(40):
        a, b = trand(0, n - 1), trand(0, n - 1)
        x, y = a, b
        while dep[x] > dep[y]:
            x = par[x]
        while dep[y] > dep[x]:
            y = par[y]
        while x != y:
            x, y = par[x], par[y]
        assert t.lca(a, b) == x
        assert t.dist(a, b) == dep[a] + dep[b] - 2 * dep[x]
        k = trand(0, dep[a])
        z = a
        for _ in range(k):
            z = par[z]
        assert t.kth(a, k) == z
print('OK')
