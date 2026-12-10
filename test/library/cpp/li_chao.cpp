int main() {
    for (int it = 0; it < 200; it++) {
        LiChao lc(-1000, 1001);
        vector<pair<long long, long long>> lines;
        for (int k = 0; k < 60; k++) {
            if (lines.empty() || trand(0, 1)) {
                long long a = trand(-1000, 1000), b = trand(-1000000, 1000000);
                lc.add(a, b), lines.push_back({a, b});
            } else {
                long long x = trand(-1000, 1000), want = LLONG_MAX;
                for (auto [a, b] : lines) want = min(want, a * x + b);
                CHECK(lc.query(x) == want);
            }
        }
    }
    cout << "OK\n";
}
