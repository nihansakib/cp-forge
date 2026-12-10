# @name Sparse table (static range min / max / gcd)
# @category Data structures
# @tags sparse table rmq range minimum query static idempotent gcd
# @usage sp = SparseTable(a) (min) or SparseTable(a, max) or SparseTable(a, math.gcd); sp.query(l, r) for [l, r), l < r
# @complexity O(n log n) build, O(1) per query
class SparseTable:
    def __init__(self, a, op=min):
        self.op = op
        self.t = [list(a)]
        j = 1
        while 2 * j <= len(a):
            prev = self.t[-1]
            self.t.append([op(prev[i], prev[i + j]) for i in range(len(prev) - j)])
            j *= 2
    def query(self, l, r):
        k = (r - l).bit_length() - 1
        return self.op(self.t[k][l], self.t[k][r - (1 << k)])
