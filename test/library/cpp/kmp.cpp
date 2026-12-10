string rstr(int n, int k) {
    string s;
    for (int i = 0; i < n; i++) s += char('a' + trand(0, k - 1));
    return s;
}
int main() {
    for (int it = 0; it < 500; it++) {
        string s = rstr(trand(0, 30), trand(1, 3));
        auto pi = prefix_function(s);
        for (int i = 0; i < (int)s.size(); i++) {
            int best = 0;
            for (int k = 1; k <= i; k++)
                if (s.compare(0, k, s, i - k + 1, k) == 0) best = k;
            CHECK(pi[i] == best);
        }
        string t = rstr(trand(0, 40), trand(1, 3)), p = rstr(trand(1, 4), trand(1, 3));
        vector<int> want;
        for (int i = 0; i + (int)p.size() <= (int)t.size(); i++)
            if (t.compare(i, p.size(), p) == 0) want.push_back(i);
        CHECK(find_all(t, p) == want);
    }
    vector<int> a{1, 2, 1, 2, 1}, b{1, 2, 1};
    CHECK((find_all(a, b) == vector<int>{0, 2}));  // works on any sequence
    cout << "OK\n";
}
