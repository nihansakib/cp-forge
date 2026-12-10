# @name Topological sort (Kahn)
# @category Graphs
# @tags topological sort topo order dag kahn cycle detection
# @usage order = topo_sort(adj) (adj[u] = list of v for edges u -> v); empty list if the graph has a cycle
# @complexity O(n + m)
def topo_sort(adj):
    n = len(adj)
    indeg = [0] * n
    for u in range(n):
        for v in adj[u]:
            indeg[v] += 1
    order = [u for u in range(n) if indeg[u] == 0]
    for u in order:
        for v in adj[u]:
            indeg[v] -= 1
            if indeg[v] == 0:
                order.append(v)
    return order if len(order) == n else []
