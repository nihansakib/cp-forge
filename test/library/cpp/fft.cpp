int main() {
    for (int it = 0; it < 60; it++) {
        int n = trand(0, 500), m = trand(0, 500), lim = it % 2 ? 1000 : 100000;
        vector<long long> a(n), b(m);
        for (auto &x : a) x = trand(-lim, lim);
        for (auto &x : b) x = trand(-lim, lim);
        vector<long long> want(n && m ? n + m - 1 : 0, 0);
        for (int i = 0; i < n; i++)
            for (int j = 0; j < m; j++) want[i + j] += a[i] * b[j];
        CHECK(multiply(a, b) == want);
    }
    cout << "OK\n";
}
