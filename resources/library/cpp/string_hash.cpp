// @name String hashing (mod 2^61 - 1, random base)
// @category Strings
// @tags hash hashing rolling polynomial substring compare palindrome anti hack
// @usage StringHash h(s); h.get(l, r) /* hash of s[l..r) */; equal substrings have equal hashes; works for vector<int> too
// @complexity O(n) build, O(1) per substring

struct StringHash {
    static constexpr uint64_t MOD = (1ULL << 61) - 1;
    static uint64_t mul(uint64_t a, uint64_t b) {
        __uint128_t c = (__uint128_t)a * b;
        uint64_t r = (uint64_t)(c & MOD) + (uint64_t)(c >> 61);
        return r >= MOD ? r - MOD : r;
    }
    static uint64_t base() {
        static const uint64_t b = (uint64_t)chrono::steady_clock::now().time_since_epoch().count() % (MOD - 1000) + 500;
        return b;
    }
    vector<uint64_t> h, p;
    template <class S>
    StringHash(const S &s) : h(s.size() + 1, 0), p(s.size() + 1, 1) {
        uint64_t B = base();
        for (size_t i = 0; i < s.size(); i++) {
            h[i + 1] = (mul(h[i], B) + (uint64_t)s[i] % MOD + 1) % MOD;
            p[i + 1] = mul(p[i], B);
        }
    }
    uint64_t get(int l, int r) const { return (h[r] + MOD - mul(h[l], p[r - l])) % MOD; }  // [l, r)
};
