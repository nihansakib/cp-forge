int main() {
    const int N = 200000;
    vector<char> comp(N + 1, 0);
    for (int i = 2; i * i <= N; i++)
        if (!comp[i])
            for (int j = i * i; j <= N; j += i) comp[j] = 1;
    for (int x = 0; x <= N; x++) CHECK(is_prime_u64(x) == (x >= 2 && !comp[x]));
    for (uint64_t p : {1000000007ULL, 998244353ULL, 2305843009213693951ULL, 18446744073709551557ULL, 4611686018427387847ULL})
        CHECK(is_prime_u64(p));
    for (uint64_t c : {561ULL, 1105ULL, 3215031751ULL, 3825123056546413051ULL, 1000000007ULL * 998244353ULL, 18446744073709551615ULL, 4611686014132420609ULL})
        CHECK(!is_prime_u64(c));
    for (int it = 0; it < 300; it++) {
        uint64_t n = 1;
        int parts = trand(1, 4);
        for (int i = 0; i < parts; i++) {
            uint64_t f = (uint64_t)trand(2, 1000000) * (uint64_t)(trand(0, 3) ? 1 : trand(1, 1000));
            if (n > UINT64_MAX / f) break;
            n *= f;
        }
        auto fs = factorize_u64(n);
        uint64_t prod = 1;
        for (size_t i = 0; i < fs.size(); i++) {
            CHECK(is_prime_u64(fs[i]));
            CHECK(i == 0 || fs[i - 1] <= fs[i]);
            prod *= fs[i];
        }
        CHECK(prod == n);
    }
    auto f = factorize_u64(1000000007ULL * 998244353ULL);
    CHECK((f == vector<uint64_t>{998244353ULL, 1000000007ULL}));
    CHECK(factorize_u64(1).empty());
    auto g = factorize_u64(4611686014132420609ULL);  // (2^31 - 1)^2
    CHECK((g == vector<uint64_t>{2147483647ULL, 2147483647ULL}));
    cout << "OK\n";
}
