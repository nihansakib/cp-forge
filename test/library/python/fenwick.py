for it in range(300):
    n = trand(0, 30)
    f = Fenwick(n)
    a = [0] * n
    for _ in range(60):
        op = trand(0, 2)
        if op == 0 and n:
            i, v = trand(0, n - 1), trand(0, 20)
            f.add(i, v)
            a[i] += v
        elif op == 1:
            l = trand(0, n)
            r = trand(l, n)
            assert f.sum(r) == sum(a[:r]) and f.range_sum(l, r) == sum(a[l:r])
        else:
            k = trand(0, sum(a) + 2)
            want, s = n, 0
            for r in range(n):
                s += a[r]
                if s >= k:
                    want = r
                    break
            assert f.lower_bound(k) == want, (a, k, f.lower_bound(k), want)
print('OK')
