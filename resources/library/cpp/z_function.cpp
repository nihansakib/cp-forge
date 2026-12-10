// @name Z-function
// @category Strings
// @tags z function z algorithm longest common prefix pattern matching
// @usage vector<int> z = z_function(s); /* z[i] = LCP of s and s[i..]; z[0] = n */ /* matching: z_function(pat + '#' + text) */
// @complexity O(n)

template <class S>
vector<int> z_function(const S &s) {
    int n = (int)s.size();
    vector<int> z(n, 0);
    if (n) z[0] = n;
    for (int i = 1, l = 0, r = 0; i < n; i++) {
        if (i < r) z[i] = min(r - i, z[i - l]);
        while (i + z[i] < n && s[z[i]] == s[i + z[i]]) z[i]++;
        if (i + z[i] > r) l = i, r = i + z[i];
    }
    return z;
}
