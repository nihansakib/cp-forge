# @name Combinatorics (nCr, factorials, Catalan)
# @category Math
# @tags combinatorics binomial ncr npr factorial inverse factorial catalan modulo
# @usage cb = Comb(n) (mod 998244353) or Comb(n, 10**9 + 7); cb.C(n, k); cb.P(n, k); cb.fact[n]; cb.catalan(n)
# @complexity O(n) build, O(1) per query (mod must be prime)
class Comb:
    def __init__(self, n, mod=998244353):
        self.mod = mod
        fact = [1] * (n + 1)
        for i in range(1, n + 1):
            fact[i] = fact[i - 1] * i % mod
        ifact = [1] * (n + 1)
        ifact[n] = pow(fact[n], mod - 2, mod)
        for i in range(n, 0, -1):
            ifact[i - 1] = ifact[i] * i % mod
        self.fact, self.ifact = fact, ifact
    def C(self, n, k):
        if k < 0 or k > n or n < 0:
            return 0
        return self.fact[n] * self.ifact[k] % self.mod * self.ifact[n - k] % self.mod
    def P(self, n, k):
        if k < 0 or k > n or n < 0:
            return 0
        return self.fact[n] * self.ifact[n - k] % self.mod
    def catalan(self, n):
        return (self.C(2 * n, n) - self.C(2 * n, n + 1)) % self.mod
