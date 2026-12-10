import math
for op in (min, max, math.gcd):
    for it in range(200):
        n = trand(1, 40)
        a = [trand(0, 100) for _ in range(n)]
        sp = SparseTable(a, op)
        for _ in range(40):
            l = trand(0, n - 1)
            r = trand(l + 1, n)
            want = a[l]
            for x in a[l:r]:
                want = op(want, x)
            assert sp.query(l, r) == want
assert SparseTable([5]).query(0, 1) == 5
print('OK')
