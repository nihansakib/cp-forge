// @also modint
int main() {
    Matrix<mint> f(2);
    f.a = {{1, 1}, {1, 0}};
    mint x = 0, y = 1;  // F(0), F(1)
    for (int n = 0; n < 200; n++) {
        CHECK(f.pow(n).a[0][1] == x);
        mint z = x + y;
        x = y, y = z;
    }
    long long e1 = 1000000000000000000LL, e2 = 999999999999LL;  // huge exponents: pow(e1 + e2) == pow(e1) * pow(e2)
    CHECK((f.pow(e1 + e2).a == (f.pow(e1) * f.pow(e2)).a));
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 5);
        Matrix<long long> a(n), b(n);
        for (int i = 0; i < n; i++)
            for (int j = 0; j < n; j++) a.a[i][j] = trand(-9, 9), b.a[i][j] = trand(-9, 9);
        auto c = a * b;
        for (int i = 0; i < n; i++)
            for (int j = 0; j < n; j++) {
                long long s = 0;
                for (int k = 0; k < n; k++) s += a.a[i][k] * b.a[k][j];
                CHECK(c.a[i][j] == s);
            }
        int e = trand(0, 6);
        Matrix<long long> p = Matrix<long long>::identity(n);
        for (int i = 0; i < e; i++) p = p * a;
        CHECK(a.pow(e).a == p.a);
    }
    cout << "OK\n";
}
