int main() {
    for (int it = 0; it < 200; it++) {
        XorTrie<int, 31> tr;
        multiset<int> s;
        for (int k = 0; k < 100; k++) {
            int op = trand(0, 2), x = trand(0, INT_MAX);
            if (op == 0 || s.empty()) tr.insert(x), s.insert(x);
            else if (op == 1) {
                int y = *next(s.begin(), trand(0, (int)s.size() - 1));
                tr.erase(y), s.erase(s.find(y));
            }
            if (!s.empty()) {
                int mx = 0, mn = INT_MAX;
                for (int y : s) mx = max(mx, x ^ y), mn = min(mn, x ^ y);
                CHECK(tr.max_xor(x) == mx);
                CHECK(tr.min_xor(x) == mn);
            }
        }
    }
    cout << "OK\n";
}
