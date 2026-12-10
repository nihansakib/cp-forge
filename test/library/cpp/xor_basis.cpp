int main() {
    for (int it = 0; it < 500; it++) {
        int n = trand(0, 10), bits = trand(1, 10);
        XorBasis xb;
        set<uint64_t> reach{0};
        for (int i = 0; i < n; i++) {
            uint64_t v = (uint64_t)trand(0, (1 << bits) - 1);
            bool grew = !reach.count(v);
            CHECK(xb.insert(v) == grew);
            set<uint64_t> nxt = reach;
            for (auto r : reach) nxt.insert(r ^ v);
            reach.swap(nxt);
        }
        CHECK((size_t(1) << xb.rank) == reach.size());
        CHECK(xb.max_xor() == *reach.rbegin());
        for (uint64_t q = 0; q < (1u << bits); q++) CHECK(xb.can_make(q) == (bool)reach.count(q));
        uint64_t start = (uint64_t)trand(0, (1 << bits) - 1), best = 0;
        for (auto r : reach) best = max(best, start ^ r);
        CHECK(xb.max_xor(start) == best);
    }
    XorBasis big;
    big.insert(~0ULL), big.insert(1ULL << 63);
    CHECK(big.rank == 2 && big.max_xor() == ~0ULL && big.can_make(~0ULL ^ (1ULL << 63)));
    cout << "OK\n";
}
