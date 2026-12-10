bool pal(const string &s, int l, int r) {  // [l, r]
    while (l < r)
        if (s[l++] != s[r--]) return false;
    return true;
}
int main() {
    for (int it = 0; it < 500; it++) {
        int n = trand(0, 30), k = trand(1, 3);
        string s;
        for (int i = 0; i < n; i++) s += char('a' + trand(0, k - 1));
        auto [d1, d2] = manacher(s);
        int best = 0;
        for (int i = 0; i < n; i++) {
            int a = 0, b = 0;
            while (i - a >= 0 && i + a < n && pal(s, i - a, i + a)) a++;
            while (i - b - 1 >= 0 && i + b < n && pal(s, i - b - 1, i + b)) b++;
            CHECK(d1[i] == a && d2[i] == b);
            best = max({best, 2 * a - 1, 2 * b});
        }
        auto [st, len] = longest_palindrome(s);
        CHECK(len == best);
        if (len) CHECK(st >= 0 && st + len <= n && pal(s, st, st + len - 1));
    }
    cout << "OK\n";
}
