// @name FFT (convolution of integers)
// @category Math
// @tags fft fast fourier transform convolution polynomial multiplication big numbers
// @usage vector<long long> c = multiply(a, b); /* exact while every c[k] stays below about 1e14; use NTT otherwise */
// @complexity O(n log n)

inline void fft(vector<complex<double>> &a, bool invert) {
    int n = (int)a.size();
    const double PI = acos(-1.0);
    for (int i = 1, j = 0; i < n; i++) {
        int bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) swap(a[i], a[j]);
    }
    for (int len = 2; len <= n; len <<= 1) {
        double ang = 2 * PI / len * (invert ? -1 : 1);
        vector<complex<double>> ws(len / 2);
        for (int j = 0; j < len / 2; j++) ws[j] = complex<double>(cos(ang * j), sin(ang * j));
        for (int i = 0; i < n; i += len)
            for (int j = 0; j < len / 2; j++) {
                complex<double> u = a[i + j], v = a[i + j + len / 2] * ws[j];
                a[i + j] = u + v;
                a[i + j + len / 2] = u - v;
            }
    }
    if (invert)
        for (auto &x : a) x /= n;
}
inline vector<long long> multiply(const vector<long long> &a, const vector<long long> &b) {
    if (a.empty() || b.empty()) return {};
    int need = (int)(a.size() + b.size() - 1), n = 1;
    while (n < need) n <<= 1;
    vector<complex<double>> fa(a.begin(), a.end()), fb(b.begin(), b.end());
    fa.resize(n), fb.resize(n);
    fft(fa, false), fft(fb, false);
    for (int i = 0; i < n; i++) fa[i] *= fb[i];
    fft(fa, true);
    vector<long long> res(need);
    for (int i = 0; i < need; i++) res[i] = llround(fa[i].real());
    return res;
}
