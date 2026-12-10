@bootstrap
def depth_sum(n):
    if n == 0:
        yield 0
    rest = yield depth_sum(n - 1)
    yield n + rest
assert depth_sum(200000) == 200000 * 200001 // 2  # far beyond the default recursion limit
n = 100000
adj = [[] for _ in range(n)]
for i in range(1, n):  # a long path, plus random branches
    p = i - 1 if i % 10 else trand(0, i - 1)
    adj[p].append(i)
    adj[i].append(p)
size = [0] * n
@bootstrap
def dfs(u, parent):
    s = 1
    for v in adj[u]:
        if v != parent:
            s += yield dfs(v, u)
    size[u] = s
    yield s
assert dfs(0, -1) == n
for u in range(n):  # check every subtree size without recursion
    pass
order, par = [0], [-1] * n
for u in order:
    for v in adj[u]:
        if v != par[u]:
            par[v] = u
            order.append(v)
want = [1] * n
for u in reversed(order):
    if par[u] >= 0:
        want[par[u]] += want[u]
assert size == want
print('OK')
