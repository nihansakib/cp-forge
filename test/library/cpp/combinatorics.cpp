int main() {
    const int N = 300;
    Comb cb(2 * N + 5);
    vector<vector<mint>> pas(N + 1, vector<mint>(N + 1, 0));
    for (int n = 0; n <= N; n++) {
        pas[n][0] = 1;
        for (int k = 1; k <= n; k++) pas[n][k] = pas[n - 1][k - 1] + (k < n ? pas[n - 1][k] : mint(0));
    }
    for (int n = 0; n <= N; n++)
        for (int k = -2; k <= n + 2; k++) {
            mint want = k < 0 || k > n ? mint(0) : pas[n][k];
            CHECK(cb.C(n, k) == want);
            if (k >= 0 && k <= n) CHECK(cb.P(n, k) == want * cb.fact[k]);
        }
    long long cat[] = {1, 1, 2, 5, 14, 42, 132, 429, 1430, 4862, 16796};
    for (int i = 0; i <= 10; i++) CHECK(cb.catalan(i) == mint(cat[i]));
    // stars and bars: count by brute force for small n, k
    for (int n = 0; n <= 6; n++)
        for (int k = 0; k <= 4; k++) {
            long long cnt = 0;
            int total = 1;
            for (int i = 0; i < k; i++) total *= n + 1;
            for (int code = 0; code < total; code++) {
                int c = code, s = 0;
                for (int i = 0; i < k; i++) s += c % (n + 1), c /= n + 1;
                cnt += s == n;
            }
            if (k == 0) cnt = n == 0;
            CHECK(cb.stars_bars(n, k) == mint(cnt));
        }
    for (int i = 0; i <= 2 * N; i++) CHECK(cb.fact[i] * cb.ifact[i] == mint(1));
    cout << "OK\n";
}
