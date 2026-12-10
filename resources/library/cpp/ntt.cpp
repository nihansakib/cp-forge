// @name NTT convolution (mod 998244353)
// @category Math
// @tags ntt number theoretic transform convolution polynomial multiplication fft mod 998244353
// @usage vector<ModInt<998244353>> c = convolution(a, b); /* c[k] = sum a[i] * b[k - i] */
// @complexity O(n log n)
// @requires modint

inline void ntt(vector<ModInt<998244353>> &a, bool invert) {
    using M = ModInt<998244353>;
    int n = (int)a.size();
    for (int i = 1, j = 0; i < n; i++) {
        int bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) swap(a[i], a[j]);
    }
    for (int len = 2; len <= n; len <<= 1) {
        M w = M(3).pow((998244353 - 1) / len);
        if (invert) w = w.inv();
        vector<M> ws(len / 2);
        ws[0] = 1;
        for (int j = 1; j < len / 2; j++) ws[j] = ws[j - 1] * w;
        for (int i = 0; i < n; i += len)
            for (int j = 0; j < len / 2; j++) {
                M u = a[i + j], v = a[i + j + len / 2] * ws[j];
                a[i + j] = u + v;
                a[i + j + len / 2] = u - v;
            }
    }
    if (invert) {
        M inv_n = M(n).inv();
        for (auto &x : a) x *= inv_n;
    }
}
inline vector<ModInt<998244353>> convolution(vector<ModInt<998244353>> a, vector<ModInt<998244353>> b) {
    if (a.empty() || b.empty()) return {};
    int need = (int)(a.size() + b.size() - 1);
    if (min(a.size(), b.size()) <= 40) {
        vector<ModInt<998244353>> c(need);
        for (size_t i = 0; i < a.size(); i++)
            for (size_t j = 0; j < b.size(); j++) c[i + j] += a[i] * b[j];
        return c;
    }
    int n = 1;
    while (n < need) n <<= 1;
    a.resize(n), b.resize(n);
    ntt(a, false), ntt(b, false);
    for (int i = 0; i < n; i++) a[i] *= b[i];
    ntt(a, true);
    a.resize(need);
    return a;
}
