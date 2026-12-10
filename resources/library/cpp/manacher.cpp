// @name Manacher (all palindromes)
// @category Strings
// @tags manacher palindrome longest palindromic substring
// @usage auto [d1, d2] = manacher(s); /* d1[i]: odd palindromes centered at i; d2[i]: even ones centered between i-1 and i */
// @usage auto [start, len] = longest_palindrome(s);
// @complexity O(n)

inline pair<vector<int>, vector<int>> manacher(const string &s) {
    int n = (int)s.size();
    vector<int> d1(n), d2(n);
    for (int i = 0, l = 0, r = -1; i < n; i++) {
        int k = i > r ? 1 : min(d1[l + r - i], r - i + 1);
        while (i - k >= 0 && i + k < n && s[i - k] == s[i + k]) k++;
        d1[i] = k--;
        if (i + k > r) l = i - k, r = i + k;
    }
    for (int i = 0, l = 0, r = -1; i < n; i++) {
        int k = i > r ? 0 : min(d2[l + r - i + 1], r - i + 1);
        while (i - k - 1 >= 0 && i + k < n && s[i - k - 1] == s[i + k]) k++;
        d2[i] = k--;
        if (i + k > r) l = i - k - 1, r = i + k;
    }
    return {d1, d2};
}
inline pair<int, int> longest_palindrome(const string &s) {  // {start, length}
    auto [d1, d2] = manacher(s);
    int best = 0, start = 0;
    for (int i = 0; i < (int)s.size(); i++) {
        if (2 * d1[i] - 1 > best) best = 2 * d1[i] - 1, start = i - d1[i] + 1;
        if (2 * d2[i] > best) best = 2 * d2[i], start = i - d2[i];
    }
    return {start, best};
}
