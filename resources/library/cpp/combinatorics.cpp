// @name Combinatorics (nCr, factorials, Catalan)
// @category Math
// @tags combinatorics binomial ncr npr factorial inverse factorial catalan stars and bars
// @usage Comb cb(n); cb.C(n, k); cb.P(n, k); cb.fact[n]; cb.catalan(n); cb.stars_bars(n, k) /* n items in k boxes */
// @complexity O(n) build, O(1) per query
// @requires modint

struct Comb {
    vector<mint> fact, ifact;
    Comb(int n) : fact(n + 1), ifact(n + 1) {
        fact[0] = 1;
        for (int i = 1; i <= n; i++) fact[i] = fact[i - 1] * i;
        ifact[n] = fact[n].inv();
        for (int i = n; i > 0; i--) ifact[i - 1] = ifact[i] * i;
    }
    mint C(int n, int k) const { return k < 0 || k > n || n < 0 ? mint(0) : fact[n] * ifact[k] * ifact[n - k]; }
    mint P(int n, int k) const { return k < 0 || k > n || n < 0 ? mint(0) : fact[n] * ifact[n - k]; }
    mint catalan(int n) const { return C(2 * n, n) - C(2 * n, n + 1); }
    mint stars_bars(int n, int k) const { return k == 0 ? mint(n == 0) : C(n + k - 1, k - 1); }
};
