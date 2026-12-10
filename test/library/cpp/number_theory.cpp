int main() {
    for (int it = 0; it < 20000; it++) {
        long long a = trand(-1000000, 1000000) * 1000LL + trand(0, 999), b = trand(-1000000, 1000000) * 1000LL + trand(0, 999);
        long long x, y, g = ext_gcd(a, b, x, y);
        CHECK(llabs(g) == gcd(llabs(a), llabs(b)));
        CHECK((__int128)a * x + (__int128)b * y == g);
        long long m = trand(1, 1000000000);
        long long inv = mod_inv(a, m);
        if (gcd(((a % m) + m) % m, m) == 1) CHECK(inv >= 0 && inv < m && (__int128)(((a % m) + m) % m) * inv % m == 1 % m);
        else CHECK(inv == -1);
    }
    for (int it = 0; it < 2000; it++) {
        long long base = (long long)trand(-1000000000, 1000000000) * 1000000000LL, m = (long long)trand(1, 1000000000) * 1000000000LL + trand(0, 999);
        int e = trand(0, 60);
        __int128 r = 1 % m, b = ((base % m) + m) % m;
        for (int i = 0; i < e; i++) r = r * b % m;
        CHECK(pow_mod(base, e, m) == (long long)r);
    }
    for (int it = 0; it < 3000; it++) {
        long long m1 = trand(1, 40), m2 = trand(1, 40), r1 = trand(-100, 100), r2 = trand(-100, 100);
        long long l = m1 / gcd(m1, m2) * m2, want = -1;
        for (long long x = 0; x < l; x++)
            if (((x - r1) % m1 == 0) && ((x - r2) % m2 == 0)) {
                want = x;
                break;
            }
        auto [r, mod] = crt(r1, m1, r2, m2);
        if (want == -1) CHECK(r == -1 && mod == -1);
        else CHECK(r == want && mod == l);
    }
    auto [r, mod] = crt(5, 1000000007LL, 7, 998244353LL);  // big coprime moduli, lcm near 1e18
    CHECK(mod == 1000000007LL * 998244353LL && r % 1000000007LL == 5 && r % 998244353LL == 7);
    auto [r2, mod2] = crt(4, 6000000000LL, 3000000004LL, 9000000000LL);  // gcd 3e9: lcm 1.8e10
    CHECK(mod2 == 18000000000LL && r2 == 12000000004LL);
    CHECK(crt(4, 6000000000LL, 10, 9000000000LL).first == -1);  // 10 - 4 is not a multiple of 3e9
    cout << "OK\n";
}
