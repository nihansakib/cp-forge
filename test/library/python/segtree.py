import math
for op, e in ((max, -10**18), (min, 10**18), (lambda x, y: x + y, 0), (math.gcd, 0)):
    for it in range(150):
        n = trand(1, 30)
        a = [trand(-50, 50) if op is not math.gcd else trand(0, 60) for _ in range(n)]
        st = SegTree(a[:], op, e)
        for _ in range(50):
            if trand(0, 1):
                i = trand(0, n - 1)
                a[i] = trand(-50, 50) if op is not math.gcd else trand(0, 60)
                st.set(i, a[i])
                assert st.get(i) == a[i]
            else:
                l = trand(0, n)
                r = trand(l, n)
                want = e
                for x in a[l:r]:
                    want = op(want, x)
                assert st.query(l, r) == want
        want = e
        for x in a:
            want = op(want, x)
        assert st.all() == want
print('OK')
