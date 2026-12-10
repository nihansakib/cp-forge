int main() {
    using M = ModInt<998244353>;
    for (int it = 0; it < 60; it++) {
        int n = trand(0, it < 30 ? 60 : 600), m = trand(0, it < 30 ? 60 : 600);
        vector<M> a(n), b(m);
        for (auto &x : a) x = trand(0, 998244352);
        for (auto &x : b) x = trand(0, 998244352);
        vector<M> want(n && m ? n + m - 1 : 0);
        for (int i = 0; i < n; i++)
            for (int j = 0; j < m; j++) want[i + j] += a[i] * b[j];
        CHECK(convolution(a, b) == want);
    }
    cout << "OK\n";
}
