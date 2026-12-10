# @name Disjoint set union (union-find)
# @category Data structures
# @tags dsu union find components connectivity
# @usage d = DSU(n); d.unite(a, b) (False if already joined); d.same(a, b); d.size(a); d.find(a)
# @complexity almost O(1) amortized per operation
class DSU:
    def __init__(self, n):
        self.p = [-1] * n  # negative: root with that many members
    def find(self, x):
        p = self.p
        r = x
        while p[r] >= 0:
            r = p[r]
        while p[x] >= 0 and p[x] != r:
            p[x], x = r, p[x]
        return r
    def unite(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        if self.p[a] > self.p[b]:
            a, b = b, a
        self.p[a] += self.p[b]
        self.p[b] = a
        return True
    def same(self, a, b):
        return self.find(a) == self.find(b)
    def size(self, x):
        return -self.p[self.find(x)]
