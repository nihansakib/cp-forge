// @name Modular integer (mint)
// @category Math
// @tags modint mint modular arithmetic mod 998244353 1e9+7 inverse power
// @usage using mint = ModInt<998244353>; /* or ModInt<1000000007> */ mint a = 5; a /= 3; a.pow(10); a.inv(); cout << a;
// @complexity O(1) per operation, O(log MOD) for pow / inverse (MOD must be prime)

template <int MOD>
struct ModInt {
    int v;
    ModInt(long long x = 0) {
        x %= MOD;
        if (x < 0) x += MOD;
        v = (int)x;
    }
    ModInt &operator+=(ModInt o) {
        if ((v += o.v) >= MOD) v -= MOD;
        return *this;
    }
    ModInt &operator-=(ModInt o) {
        if ((v -= o.v) < 0) v += MOD;
        return *this;
    }
    ModInt &operator*=(ModInt o) {
        v = (int)((long long)v * o.v % MOD);
        return *this;
    }
    ModInt &operator/=(ModInt o) { return *this *= o.inv(); }
    friend ModInt operator+(ModInt a, ModInt b) { return a += b; }
    friend ModInt operator-(ModInt a, ModInt b) { return a -= b; }
    friend ModInt operator*(ModInt a, ModInt b) { return a *= b; }
    friend ModInt operator/(ModInt a, ModInt b) { return a /= b; }
    ModInt operator-() const { return ModInt(0) - *this; }
    friend bool operator==(ModInt a, ModInt b) { return a.v == b.v; }
    friend bool operator!=(ModInt a, ModInt b) { return a.v != b.v; }
    ModInt pow(long long e) const {
        ModInt r = 1, b = *this;
        for (; e > 0; e >>= 1, b *= b)
            if (e & 1) r *= b;
        return r;
    }
    ModInt inv() const { return pow(MOD - 2); }
    friend ostream &operator<<(ostream &os, ModInt a) { return os << a.v; }
    friend istream &operator>>(istream &is, ModInt &a) {
        long long x;
        is >> x;
        a = ModInt(x);
        return is;
    }
};
using mint = ModInt<998244353>;
