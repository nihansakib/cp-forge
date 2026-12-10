for it in range(300):
    n, m = trand(1, 12), trand(0, 25)
    adj = [[] for _ in range(n)]
    dag = trand(0, 1)
    perm = list(range(n))
    trng.shuffle(perm)
    for _ in range(m):
        u, v = trand(0, n - 1), trand(0, n - 1)
        if dag:
            if perm[u] == perm[v]:
                continue
            if perm[u] > perm[v]:
                u, v = v, u
        adj[u].append(v)
    reach = [[False] * n for _ in range(n)]
    for u in range(n):
        for v in adj[u]:
            reach[u][v] = True
    for k in range(n):
        for i in range(n):
            if reach[i][k]:
                for j in range(n):
                    if reach[k][j]:
                        reach[i][j] = True
    cyclic = any(reach[i][i] for i in range(n))
    order = topo_sort(adj)
    if cyclic:
        assert order == []
    else:
        assert sorted(order) == list(range(n))
        at = {v: i for i, v in enumerate(order)}
        assert all(at[u] < at[v] for u in range(n) for v in adj[u])
print('OK')
