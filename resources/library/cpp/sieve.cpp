// @name Linear sieve (primes, smallest prime factor, factorize)
// @category Math
// @tags sieve eratosthenes primes smallest prime factor spf factorization divisors euler phi
// @usage Sieve sv(n); sv.primes; sv.is_prime(x); sv.factorize(x) /* {prime, exponent} */; sv.divisors(x); sv.phi(x)
// @complexity O(n) build, O(log x) factorization

struct Sieve {
    vector<int> spf, primes;
    Sieve(int n) : spf(n + 1, 0) {
        for (int i = 2; i <= n; i++) {
            if (!spf[i]) spf[i] = i, primes.push_back(i);
            for (int p : primes) {
                if (p > spf[i] || (long long)i * p > n) break;
                spf[i * p] = p;
            }
        }
    }
    bool is_prime(int x) const { return x >= 2 && spf[x] == x; }
    vector<pair<int, int>> factorize(int x) const {
        vector<pair<int, int>> f;
        while (x > 1) {
            int p = spf[x], e = 0;
            while (x % p == 0) x /= p, e++;
            f.push_back({p, e});
        }
        return f;
    }
    vector<int> divisors(int x) const {
        vector<int> d{1};
        for (auto [p, e] : factorize(x)) {
            int k = (int)d.size();
            for (int i = 0, pw = 1; i < e; i++) {
                pw *= p;
                for (int j = 0; j < k; j++) d.push_back(d[j] * pw);
            }
        }
        sort(d.begin(), d.end());
        return d;
    }
    int phi(int x) const {
        int r = x;
        for (auto [p, e] : factorize(x)) r -= r / p;
        return r;
    }
};
