int main() {
    for (int it = 0; it < 1000; it++) {
        int n = trand(0, 30), v = trand(1, 10);
        vector<int> a(n);
        for (auto &x : a) x = trand(1, v);
        for (bool strict : {true, false}) {
            vector<int> dp(n, 1);
            int best = 0;
            for (int i = 0; i < n; i++) {
                for (int j = 0; j < i; j++)
                    if (strict ? a[j] < a[i] : a[j] <= a[i]) dp[i] = max(dp[i], dp[j] + 1);
                best = max(best, dp[i]);
            }
            auto idx = lis(a, strict);
            CHECK((int)idx.size() == best);
            for (size_t i = 1; i < idx.size(); i++) {
                CHECK(idx[i - 1] < idx[i]);
                CHECK(strict ? a[idx[i - 1]] < a[idx[i]] : a[idx[i - 1]] <= a[idx[i]]);
            }
        }
    }
    cout << "OK\n";
}
