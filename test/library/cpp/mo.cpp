int main() {
    for (int it = 0; it < 100; it++) {
        int n = trand(1, 60), q = trand(1, 60);
        vector<int> a(n);
        for (auto &x : a) x = trand(0, 10);
        vector<pair<int, int>> qs(q);
        for (auto &[l, r] : qs) {
            l = trand(0, n), r = trand(0, n);
            if (l > r) swap(l, r);
        }
        vector<int> cnt(11, 0);
        int distinct = 0;
        auto add = [&](int i) { distinct += cnt[a[i]]++ == 0; };
        auto remove = [&](int i) { distinct -= --cnt[a[i]] == 0; };
        auto ans = mo<int>(n, qs, add, remove, [&] { return distinct; });
        for (int i = 0; i < q; i++) CHECK(ans[i] == (int)set<int>(a.begin() + qs[i].first, a.begin() + qs[i].second).size());
    }
    cout << "OK\n";
}
