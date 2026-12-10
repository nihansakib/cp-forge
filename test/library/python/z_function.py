for it in range(400):
    n, k = trand(0, 40), trand(1, 3)
    s = ''.join(chr(97 + trand(0, k - 1)) for _ in range(n))
    z = z_function(s)
    for i in range(n):
        l = 0
        while i + l < n and s[l] == s[i + l]:
            l += 1
        assert z[i] == l
print('OK')
