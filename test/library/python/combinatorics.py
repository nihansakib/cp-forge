import math
for mod in (998244353, 10**9 + 7):
    cb = Comb(400, mod)
    for n in range(0, 200):
        for k in range(-2, n + 3):
            want = math.comb(n, k) % mod if 0 <= k <= n else 0
            assert cb.C(n, k) == want
            if 0 <= k <= n:
                assert cb.P(n, k) == math.perm(n, k) % mod
    cat = [1, 1, 2, 5, 14, 42, 132, 429, 1430, 4862, 16796]
    assert [cb.catalan(i) for i in range(11)] == cat
    assert all(cb.fact[i] * cb.ifact[i] % mod == 1 for i in range(401))
print('OK')
