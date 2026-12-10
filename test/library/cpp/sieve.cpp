int main() {
    const int N = 5000;
    Sieve sv(N);
    vector<int> primes;
    for (int x = 0; x <= N; x++) {
        bool p = x >= 2;
        for (int d = 2; d * d <= x && p; d++) p = x % d != 0;
        CHECK(sv.is_prime(x) == p);
        if (p) primes.push_back(x);
    }
    CHECK(sv.primes == primes);
    for (int x = 1; x <= N; x++) {
        long long prod = 1;
        int last = 0;
        for (auto [p, e] : sv.factorize(x)) {
            CHECK(sv.is_prime(p) && p > last && e >= 1);
            last = p;
            for (int i = 0; i < e; i++) prod *= p;
        }
        CHECK(prod == x);
        vector<int> divs;
        int ph = 0;
        for (int d = 1; d <= x; d++) {
            if (x % d == 0) divs.push_back(d);
            ph += gcd(d, x) == 1;
        }
        CHECK(sv.divisors(x) == divs);
        CHECK(sv.phi(x) == ph);
    }
    cout << "OK\n";
}
