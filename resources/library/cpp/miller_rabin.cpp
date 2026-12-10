// @name Primality test + factorization for 64-bit (Miller-Rabin, Pollard rho)
// @category Math
// @tags miller rabin primality test pollard rho factorization 64 bit large numbers
// @usage is_prime_u64(n); vector<uint64_t> f = factorize_u64(n) /* prime factors with repetition, sorted */
// @complexity O(log^3 n) per test, about O(n^(1/4)) per factorization

inline uint64_t mulmod_u64(uint64_t a, uint64_t b, uint64_t m) { return (uint64_t)((__uint128_t)a * b % m); }
inline uint64_t powmod_u64(uint64_t b, uint64_t e, uint64_t m) {
    uint64_t r = 1;
    for (b %= m; e; e >>= 1, b = mulmod_u64(b, b, m))
        if (e & 1) r = mulmod_u64(r, b, m);
    return r;
}
inline bool is_prime_u64(uint64_t n) {
    if (n < 2) return false;
    for (uint64_t p : {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37})
        if (n % p == 0) return n == p;
    uint64_t d = n - 1;
    int s = 0;
    while (d % 2 == 0) d /= 2, s++;
    for (uint64_t a : {2ULL, 325ULL, 9375ULL, 28178ULL, 450775ULL, 9780504ULL, 1795265022ULL}) {
        uint64_t x = powmod_u64(a % n, d, n);
        if (x == 0 || x == 1 || x == n - 1) continue;
        bool composite = true;
        for (int r = 1; r < s && composite; r++) {
            x = mulmod_u64(x, x, n);
            if (x == n - 1) composite = false;
        }
        if (composite) return false;
    }
    return true;
}
inline uint64_t pollard_rho(uint64_t n) {  // a non-trivial factor of a composite n
    if (n % 2 == 0) return 2;
    static mt19937_64 rng(0x9e3779b97f4a7c15ULL);
    auto diff = [](uint64_t a, uint64_t b) { return a > b ? a - b : b - a; };
    while (true) {
        uint64_t c = rng() % (n - 1) + 1, y = rng() % n, x = y, ys = y, q = 1, g = 1;
        auto f = [&](uint64_t v) { return (mulmod_u64(v, v, n) + c) % n; };
        for (uint64_t r = 1; g == 1; r <<= 1) {
            x = y;
            for (uint64_t i = 0; i < r; i++) y = f(y);
            for (uint64_t k = 0; k < r && g == 1; k += 128) {
                ys = y;
                for (uint64_t i = 0; i < 128 && i < r - k; i++) y = f(y), q = mulmod_u64(q, diff(x, y), n);
                g = gcd(q, n);
            }
        }
        if (g == n) {
            do ys = f(ys), g = gcd(diff(x, ys), n);
            while (g == 1);
        }
        if (g != n) return g;
    }
}
inline void factorize_rec(uint64_t n, vector<uint64_t> &out) {
    if (n == 1) return;
    if (is_prime_u64(n)) {
        out.push_back(n);
        return;
    }
    uint64_t d = pollard_rho(n);
    factorize_rec(d, out);
    factorize_rec(n / d, out);
}
inline vector<uint64_t> factorize_u64(uint64_t n) {
    vector<uint64_t> f;
    for (uint64_t p : {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37})
        while (n % p == 0) f.push_back(p), n /= p;
    factorize_rec(n, f);
    sort(f.begin(), f.end());
    return f;
}
