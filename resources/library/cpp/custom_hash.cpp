// @name Anti-hack hash for unordered_map
// @category Input, output and debugging
// @tags unordered map hash anti hack splitmix64 hacked tle hash table
// @usage unordered_map<long long, int, SplitHash> m; unordered_set<long long, SplitHash> s; /* pairs work too */
// @complexity O(1) expected per operation, safe against anti-hash tests

struct SplitHash {
    static uint64_t splitmix64(uint64_t x) {
        x += 0x9e3779b97f4a7c15ULL;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
        x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
        return x ^ (x >> 31);
    }
    static uint64_t seed() {
        static const uint64_t s = (uint64_t)chrono::steady_clock::now().time_since_epoch().count();
        return s;
    }
    size_t operator()(uint64_t x) const { return (size_t)splitmix64(x + seed()); }
    template <class A, class B>
    size_t operator()(const pair<A, B> &p) const {
        return (size_t)splitmix64(splitmix64((uint64_t)p.first + seed()) ^ (uint64_t)p.second);
    }
};
