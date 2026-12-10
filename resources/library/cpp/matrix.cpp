// @name Matrix (multiply, fast power)
// @category Math
// @tags matrix exponentiation fast power linear recurrence fibonacci
// @usage Matrix<mint> m(k); m.a[i][j] = ...; Matrix<mint> r = m.pow(e); auto c = m * other; /* T: mint, long long, double... */
// @complexity O(k^3) multiply, O(k^3 log e) power

template <class T>
struct Matrix {
    int n;
    vector<vector<T>> a;
    Matrix(int n_) : n(n_), a(n_, vector<T>(n_, T(0))) {}
    static Matrix identity(int n) {
        Matrix m(n);
        for (int i = 0; i < n; i++) m.a[i][i] = T(1);
        return m;
    }
    Matrix operator*(const Matrix &o) const {
        Matrix r(n);
        for (int i = 0; i < n; i++)
            for (int k = 0; k < n; k++) {
                if (a[i][k] == T(0)) continue;
                for (int j = 0; j < n; j++) r.a[i][j] += a[i][k] * o.a[k][j];
            }
        return r;
    }
    Matrix pow(long long e) const {
        Matrix r = identity(n), b = *this;
        for (; e > 0; e >>= 1, b = b * b)
            if (e & 1) r = r * b;
        return r;
    }
};
