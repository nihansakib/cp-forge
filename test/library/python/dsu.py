for it in range(300):
    n = trand(1, 30)
    d = DSU(n)
    comp = list(range(n))
    for _ in range(60):
        a, b = trand(0, n - 1), trand(0, n - 1)
        op = trand(0, 2)
        if op == 0:
            joined = comp[a] != comp[b]
            assert d.unite(a, b) == joined
            if joined:
                old = comp[b]
                comp = [comp[a] if c == old else c for c in comp]
        elif op == 1:
            assert d.same(a, b) == (comp[a] == comp[b])
        else:
            assert d.size(a) == comp.count(comp[a])
print('OK')
