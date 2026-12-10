# @name Fenwick tree (BIT)
# @category Data structures
# @tags fenwick bit binary indexed tree prefix sum point update order statistics
# @usage f = Fenwick(n); f.add(i, v); f.sum(r) is a[0] + ... + a[r - 1]; f.range_sum(l, r) for [l, r)
# @usage f.lower_bound(k): smallest r with f.sum(r + 1) >= k (values >= 0), n if none
# @complexity O(log n) per operation
class Fenwick:
    def __init__(self, n):
        self.n = n
        self.t = [0] * (n + 1)
    def add(self, i, v):
        t, n = self.t, self.n
        i += 1
        while i <= n:
            t[i] += v
            i += i & -i
    def sum(self, r):
        t, s = self.t, 0
        while r > 0:
            s += t[r]
            r &= r - 1
        return s
    def range_sum(self, l, r):
        return self.sum(r) - self.sum(l)
    def lower_bound(self, k):
        t, n, pos = self.t, self.n, 0
        pw = 1 << (n.bit_length() - 1) if n else 0
        while pw:
            if pos + pw <= n and t[pos + pw] < k:
                pos += pw
                k -= t[pos]
            pw >>= 1
        return pos
