int main() {
    for (int it = 0; it < 500; it++) {
        int n = trand(0, 40), k = trand(1, 4);
        string s;
        for (int i = 0; i < n; i++) s += char('a' + trand(0, k - 1));
        if (it % 50 == 0) s = string(n, char(trand(0, 255)));  // repeated byte, also outside ASCII
        auto sa = suffix_array(s);
        vector<int> want(n);
        iota(want.begin(), want.end(), 0);
        sort(want.begin(), want.end(), [&](int a, int b) {
            return lexicographical_compare(s.begin() + a, s.end(), s.begin() + b, s.end(), [](char x, char y) { return (unsigned char)x < (unsigned char)y; });
        });
        CHECK(sa == want);
        auto lcp = lcp_array(s, sa);
        CHECK((int)lcp.size() == max(n - 1, 0));
        for (int i = 0; i + 1 < n; i++) {
            int l = 0;
            while (sa[i] + l < n && sa[i + 1] + l < n && s[sa[i] + l] == s[sa[i + 1] + l]) l++;
            CHECK(lcp[i] == l);
        }
        set<string> distinct;
        for (int i = 0; i < n; i++)
            for (int j = i; j < n; j++) distinct.insert(s.substr(i, j - i + 1));
        long long cnt = 1LL * n * (n + 1) / 2;
        for (int x : lcp) cnt -= x;
        CHECK(cnt == (long long)distinct.size());
    }
    cout << "OK\n";
}
