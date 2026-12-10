int main() {
    for (int it = 0; it < 200; it++) {
        int n = trand(1, 40);
        string s(n, 'a');
        for (auto &c : s) c = char('a' + trand(0, 2));
        StringHash h(s);
        for (int k = 0; k < 200; k++) {
            int l1 = trand(0, n), len = trand(0, n - l1), l2 = trand(0, n - len);
            CHECK((h.get(l1, l1 + len) == h.get(l2, l2 + len)) == (s.compare(l1, len, s, l2, len) == 0));
        }
    }
    vector<int> v{5, 1, 5, 1};
    StringHash hv(v);
    CHECK(hv.get(0, 2) == hv.get(2, 4) && hv.get(0, 1) != hv.get(1, 2));
    cout << "OK\n";
}
