# @name Segment tree (any associative operation)
# @category Data structures
# @tags segment tree range query point update min max sum gcd
# @usage st = SegTree([0] * n, max, -10**18) or SegTree(a, lambda x, y: x + y, 0)
# @usage st.set(i, x); st.get(i); st.query(l, r) for [l, r); st.all()
# @complexity O(n) build, O(log n) per operation
class SegTree:
    def __init__(self, data, op, e):
        n, size = len(data), 1
        while size < n:
            size *= 2
        self.n, self.size, self.op, self.e = n, size, op, e
        d = [e] * (2 * size)
        d[size:size + n] = data
        for i in range(size - 1, 0, -1):
            d[i] = op(d[2 * i], d[2 * i + 1])
        self.d = d
    def set(self, p, x):
        d, op = self.d, self.op
        p += self.size
        d[p] = x
        p >>= 1
        while p:
            d[p] = op(d[2 * p], d[2 * p + 1])
            p >>= 1
    def get(self, p):
        return self.d[p + self.size]
    def query(self, l, r):
        d, op = self.d, self.op
        sl = sr = self.e
        l += self.size
        r += self.size
        while l < r:
            if l & 1:
                sl = op(sl, d[l])
                l += 1
            if r & 1:
                r -= 1
                sr = op(d[r], sr)
            l >>= 1
            r >>= 1
        return op(sl, sr)
    def all(self):
        return self.d[1]
