# @name Sieve (primes, smallest prime factor, factorize)
# @category Math
# @tags sieve eratosthenes primes smallest prime factor spf factorization divisors
# @usage sv = Sieve(n); sv.primes; sv.is_prime(x); sv.factorize(x) gives [(prime, exponent)]; sv.divisors(x)
# @complexity O(n log log n) build, O(log x) factorization
import math
class Sieve:
    def __init__(self, n):
        spf = list(range(n + 1))
        for i in range(2, math.isqrt(n) + 1):
            if spf[i] == i:
                for j in range(i * i, n + 1, i):
                    if spf[j] == j:
                        spf[j] = i
        self.spf = spf
        self.primes = [i for i in range(2, n + 1) if spf[i] == i]
    def is_prime(self, x):
        return x >= 2 and self.spf[x] == x
    def factorize(self, x):
        f = []
        while x > 1:
            p, e = self.spf[x], 0
            while x % p == 0:
                x //= p
                e += 1
            f.append((p, e))
        return f
    def divisors(self, x):
        d = [1]
        for p, e in self.factorize(x):
            d = [a * p ** k for a in d for k in range(e + 1)]
        return sorted(d)
