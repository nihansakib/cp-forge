# @name Dijkstra (shortest paths, non-negative weights)
# @category Graphs
# @tags dijkstra shortest path weighted graph heap priority queue
# @usage adj[u].append((v, w)); dist, par = dijkstra(adj, src) (dist[v] is None if unreachable); path = get_path(par, t)
# @complexity O((n + m) log m)
import heapq
def dijkstra(adj, src):
    n = len(adj)
    dist, par = [None] * n, [-1] * n
    dist[src] = 0
    pq = [(0, src)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u]:
            continue
        for v, w in adj[u]:
            nd = d + w
            if dist[v] is None or nd < dist[v]:
                dist[v], par[v] = nd, u
                heapq.heappush(pq, (nd, v))
    return dist, par
def get_path(par, t):
    path = []
    while t != -1:
        path.append(t)
        t = par[t]
    return path[::-1]
