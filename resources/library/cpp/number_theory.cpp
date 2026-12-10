// @name Extended GCD, modular inverse, CRT, power
// @category Math
// @tags extended euclid gcd modular inverse chinese remainder theorem crt power mod 64 bit
// @usage long long x, y; long long g = ext_gcd(a, b, x, y); mod_inv(a, m) /* -1 if none */; pow_mod(b, e, m); auto [r, l] = crt(r1, m1, r2, m2) /* {-1, -1} if none */
// @complexity O(log) each

inline long long ext_gcd(long long a, long long b, long long &x, long long &y) {  // a*x + b*y = gcd(a, b)
    x = 1, y = 0;
    long long x1 = 0, y1 = 1;
    while (b) {
        long long q = a / b, t;
        t = x - q * x1, x = x1, x1 = t;
        t = y - q * y1, y = y1, y1 = t;
        t = a - q * b, a = b, b = t;
    }
    return a;
}
inline long long mod_inv(long long a, long long m) {
    long long x, y;
    long long g = ext_gcd(((a % m) + m) % m, m, x, y);
    if (g != 1) return -1;
    return ((x % m) + m) % m;
}
inline long long pow_mod(long long b, long long e, long long m) {
    long long r = 1 % m;
    b = ((b % m) + m) % m;
    for (; e > 0; e >>= 1, b = (long long)((__int128)b * b % m))
        if (e & 1) r = (long long)((__int128)r * b % m);
    return r;
}
// x = r1 (mod m1) and x = r2 (mod m2): returns {x mod lcm, lcm}, or {-1, -1}. Moduli need not be coprime;
// the lcm must fit in a long long.
inline pair<long long, long long> crt(long long r1, long long m1, long long r2, long long m2) {
    r1 = ((r1 % m1) + m1) % m1, r2 = ((r2 % m2) + m2) % m2;
    long long x, y;
    long long g = ext_gcd(m1, m2, x, y);
    if ((r2 - r1) % g) return {-1, -1};
    long long m = m2 / g;
    __int128 t = (__int128)((r2 - r1) / g) % m * x % m;
    if (t < 0) t += m;
    __int128 l = (__int128)m1 * m;
    __int128 r = ((__int128)r1 + (__int128)m1 * t) % l;
    return {(long long)r, (long long)l};
}
