def rstr(n, k):
    return ''.join(chr(97 + trand(0, k - 1)) for _ in range(n))
for it in range(400):
    s = rstr(trand(0, 30), trand(1, 3))
    pi = prefix_function(s)
    for i in range(len(s)):
        assert pi[i] == max([k for k in range(1, i + 1) if s[:k] == s[i - k + 1:i + 1]], default=0)
    t, p = rstr(trand(0, 40), trand(1, 3)), rstr(trand(1, 4), trand(1, 3))
    assert find_all(t, p) == [i for i in range(len(t) - len(p) + 1) if t[i:i + len(p)] == p]
assert find_all([1, 2, 1, 2, 1], [1, 2, 1]) == [0, 2]  # any sequence
print('OK')
