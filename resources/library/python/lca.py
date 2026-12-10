# @name Lowest common ancestor (binary lifting)
# @category Graphs
# @tags lca lowest common ancestor binary lifting tree distance kth ancestor
# @usage t = LCA(adj, root); t.lca(a, b); t.dist(a, b); t.kth(v, k) (k-th ancestor, k <= depth[v]); t.depth[v]
# @complexity O(n log n) build, O(log n) per query; no recursion
class LCA:
    def __init__(self, adj, root=0):
        n = len(adj)
        depth, par = [0] * n, [root] * n
        seen = [False] * n
        seen[root] = True
        order = [root]
        for u in order:
            for v in adj[u]:
                if not seen[v]:
                    seen[v] = True
                    par[v], depth[v] = u, depth[u] + 1
                    order.append(v)
        self.depth, self.up = depth, [par]
        for _ in range(max(1, n.bit_length()) - 1):
            prev = self.up[-1]
            self.up.append([prev[prev[v]] for v in range(n)])
    def kth(self, v, k):
        i = 0
        while k:
            if k & 1:
                v = self.up[i][v]
            k >>= 1
            i += 1
        return v
    def lca(self, a, b):
        if self.depth[a] < self.depth[b]:
            a, b = b, a
        a = self.kth(a, self.depth[a] - self.depth[b])
        if a == b:
            return a
        for row in reversed(self.up):
            if row[a] != row[b]:
                a, b = row[a], row[b]
        return self.up[0][a]
    def dist(self, a, b):
        return self.depth[a] + self.depth[b] - 2 * self.depth[self.lca(a, b)]
