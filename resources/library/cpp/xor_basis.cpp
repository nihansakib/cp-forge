// @name XOR basis (linear basis over GF(2))
// @category Math
// @tags xor basis linear basis gaussian elimination gf2 maximum xor subset
// @usage XorBasis xb; xb.insert(x); xb.can_make(x); xb.max_xor(); xb.rank /* 2^rank distinct subset xors */
// @complexity O(B) per operation, B = 64

struct XorBasis {
    static const int B = 64;
    array<uint64_t, B> b{};
    int rank = 0;
    bool insert(uint64_t x) {
        for (int i = B - 1; i >= 0; i--) {
            if (!(x >> i & 1)) continue;
            if (!b[i]) {
                b[i] = x, rank++;
                return true;
            }
            x ^= b[i];
        }
        return false;
    }
    bool can_make(uint64_t x) const {
        for (int i = B - 1; i >= 0; i--)
            if (x >> i & 1) {
                if (!b[i]) return false;
                x ^= b[i];
            }
        return true;
    }
    uint64_t max_xor(uint64_t x = 0) const {
        for (int i = B - 1; i >= 0; i--)
            if ((x ^ b[i]) > x) x ^= b[i];
        return x;
    }
};
