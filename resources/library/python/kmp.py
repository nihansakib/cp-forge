# @name KMP (prefix function, find all occurrences)
# @category Strings
# @tags kmp prefix function pattern matching occurrences period border
# @usage pi = prefix_function(s); starts = find_all(text, pattern); shortest period of s: n - pi[n - 1]
# @complexity O(n + m)
def prefix_function(s):
    n = len(s)
    pi = [0] * n
    for i in range(1, n):
        j = pi[i - 1]
        while j and s[i] != s[j]:
            j = pi[j - 1]
        if s[i] == s[j]:
            j += 1
        pi[i] = j
    return pi
def find_all(text, pat):
    if not pat:
        return []
    pi, res, j, m = prefix_function(pat), [], 0, len(pat)
    for i, c in enumerate(text):
        while j and c != pat[j]:
            j = pi[j - 1]
        if c == pat[j]:
            j += 1
        if j == m:
            res.append(i - m + 1)
            j = pi[j - 1]
    return res
