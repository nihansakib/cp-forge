int main() {
    vector<int> seen(11, 0);
    for (int i = 0; i < 100000; i++) {
        long long x = rnd(-5, 5);
        CHECK(-5 <= x && x <= 5);
        seen[x + 5]++;
        double d = rnd_real(2.0, 3.0);
        CHECK(2.0 <= d && d < 3.0);
    }
    for (int c : seen) CHECK(c > 8000 && c < 10200);  // roughly uniform (expected 9091)
    CHECK(rnd(7, 7) == 7);
    long long lo = rnd(LLONG_MIN, LLONG_MAX), hi = rnd(LLONG_MIN, LLONG_MAX);
    CHECK(lo != hi);  // full 64-bit range works (equal with probability 2^-64)
    vector<int> v(50);
    iota(v.begin(), v.end(), 0);
    auto w = v;
    shuffle(w.begin(), w.end(), rng);
    CHECK(is_permutation(v.begin(), v.end(), w.begin()));
    cout << "OK\n";
}
