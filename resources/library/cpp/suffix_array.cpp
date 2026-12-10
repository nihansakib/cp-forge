// @name Suffix array + LCP (Kasai)
// @category Strings
// @tags suffix array lcp kasai distinct substrings longest repeated substring
// @usage vector<int> sa = suffix_array(s); vector<int> lcp = lcp_array(s, sa); /* lcp[i] = LCP(sa[i], sa[i + 1]) */
// @usage Distinct substrings: n(n + 1)/2 - sum(lcp)
// @complexity O(n log n)

inline vector<int> suffix_array(const string &str) {
    int n = (int)str.size() + 1;  // with a sentinel smaller than every character
    vector<int> s(n), p(n), c(n), pn(n), cn(n), cnt(max(257, n), 0);
    for (int i = 0; i + 1 < n; i++) s[i] = (unsigned char)str[i] + 1;
    s[n - 1] = 0;
    for (int x : s) cnt[x]++;
    for (int i = 1; i < 257; i++) cnt[i] += cnt[i - 1];
    for (int i = n - 1; i >= 0; i--) p[--cnt[s[i]]] = i;
    int classes = 1;
    c[p[0]] = 0;
    for (int i = 1; i < n; i++) {
        if (s[p[i]] != s[p[i - 1]]) classes++;
        c[p[i]] = classes - 1;
    }
    for (int h = 0; (1 << h) < n; h++) {
        for (int i = 0; i < n; i++) pn[i] = (p[i] - (1 << h) + n) % n;
        fill(cnt.begin(), cnt.begin() + classes, 0);
        for (int i = 0; i < n; i++) cnt[c[pn[i]]]++;
        for (int i = 1; i < classes; i++) cnt[i] += cnt[i - 1];
        for (int i = n - 1; i >= 0; i--) p[--cnt[c[pn[i]]]] = pn[i];
        cn[p[0]] = 0;
        classes = 1;
        for (int i = 1; i < n; i++) {
            pair<int, int> cur{c[p[i]], c[(p[i] + (1 << h)) % n]}, prev{c[p[i - 1]], c[(p[i - 1] + (1 << h)) % n]};
            if (cur != prev) classes++;
            cn[p[i]] = classes - 1;
        }
        c.swap(cn);
    }
    p.erase(p.begin());  // drop the sentinel suffix
    return p;
}
inline vector<int> lcp_array(const string &s, const vector<int> &sa) {
    int n = (int)s.size();
    vector<int> rank(n), lcp(max(n - 1, 0));
    for (int i = 0; i < n; i++) rank[sa[i]] = i;
    for (int i = 0, k = 0; i < n; i++) {
        if (rank[i] == n - 1) {
            k = 0;
            continue;
        }
        int j = sa[rank[i] + 1];
        while (i + k < n && j + k < n && s[i + k] == s[j + k]) k++;
        lcp[rank[i]] = k;
        if (k) k--;
    }
    return lcp;
}
