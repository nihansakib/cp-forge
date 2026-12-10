mint brute_det(const vector<vector<mint>> &a) {
    int n = (int)a.size();
    vector<int> p(n);
    iota(p.begin(), p.end(), 0);
    mint d = 0;
    do {
        mint t = 1;
        int inv = 0;
        for (int i = 0; i < n; i++) {
            t *= a[i][p[i]];
            for (int j = i + 1; j < n; j++) inv += p[i] > p[j];
        }
        d += inv % 2 ? -t : t;
    } while (next_permutation(p.begin(), p.end()));
    return d;
}
int main() {
    for (int it = 0; it < 2000; it++) {
        int n = trand(1, 5), m = trand(1, 5), lim = trand(0, 1) ? 2 : 998244352;
        vector<vector<mint>> a(n, vector<mint>(m));
        for (auto &row : a)
            for (auto &x : row) x = trand(0, lim);
        vector<mint> x0(m), b(n, 0);
        for (auto &v : x0) v = trand(0, lim);
        for (int i = 0; i < n; i++)
            for (int j = 0; j < m; j++) b[i] += a[i][j] * x0[j];
        bool solvable = true;
        if (n >= 2 && trand(0, 2) == 0) {  // make it inconsistent: row 1 = row 0, different right side
            a[1] = a[0], b[1] = b[0] + 1;
            solvable = false;
        }
        vector<mint> x;
        int k = gauss(a, b, x);
        if (!solvable) {
            CHECK(k == 0);
            continue;
        }
        CHECK(k == 1 || k == 2);
        for (int i = 0; i < n; i++) {
            mint s = 0;
            for (int j = 0; j < m; j++) s += a[i][j] * x[j];
            CHECK(s == b[i]);
        }
        if (n == m) {
            mint d = determinant(a);
            CHECK(d == brute_det(a));
            CHECK((k == 1) == (d != mint(0)));
        }
        if (m > n) CHECK(k == 2);
    }
    cout << "OK\n";
}
