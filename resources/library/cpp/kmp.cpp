// @name KMP (prefix function, find all occurrences)
// @category Strings
// @tags kmp prefix function pattern matching occurrences period border
// @usage vector<int> pi = prefix_function(s); vector<int> at = find_all(text, pattern) /* start positions */
// @usage Shortest period of s: n - pi[n - 1] (a full period if it divides n)
// @complexity O(n + m)

template <class S>
vector<int> prefix_function(const S &s) {
    int n = (int)s.size();
    vector<int> pi(n, 0);
    for (int i = 1; i < n; i++) {
        int j = pi[i - 1];
        while (j > 0 && s[i] != s[j]) j = pi[j - 1];
        if (s[i] == s[j]) j++;
        pi[i] = j;
    }
    return pi;
}
template <class S>
vector<int> find_all(const S &text, const S &pat) {
    vector<int> res;
    if (pat.empty()) return res;
    vector<int> pi = prefix_function(pat);
    for (int i = 0, j = 0; i < (int)text.size(); i++) {
        while (j > 0 && text[i] != pat[j]) j = pi[j - 1];
        if (text[i] == pat[j]) j++;
        if (j == (int)pat.size()) res.push_back(i - j + 1), j = pi[j - 1];
    }
    return res;
}
