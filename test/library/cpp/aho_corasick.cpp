int main() {
    for (int it = 0; it < 300; it++) {
        int k = trand(1, 3), m = trand(1, 8);
        auto rs = [&](int n) {
            string s;
            for (int i = 0; i < n; i++) s += char('a' + trand(0, k - 1));
            return s;
        };
        AhoCorasick ac;
        vector<string> pats;
        for (int i = 0; i < m; i++) {
            pats.push_back(rs(trand(1, 4)));
            CHECK(ac.add(pats.back()) == i);
        }
        ac.build();
        string t = rs(trand(0, 60));
        long long total = 0;
        vector<long long> each(m, 0);
        for (int i = 0; i < m; i++)
            for (size_t p = 0; p + pats[i].size() <= t.size(); p++)
                if (t.compare(p, pats[i].size(), pats[i]) == 0) each[i]++;
        for (auto x : each) total += x;
        CHECK(ac.count_all(t) == total);
        CHECK(ac.count_each(t) == each);
    }
    cout << "OK\n";
}
