int main() {
    unordered_map<long long, int, SplitHash> um;
    map<long long, int> ref;
    for (int it = 0; it < 200000; it++) {
        long long k = (long long)trand(-50, 50) * (trand(0, 1) ? 1 : 1000000007LL);
        int op = trand(0, 2);
        if (op == 0) um[k] += it, ref[k] += it;
        else if (op == 1) CHECK(um.erase(k) == ref.erase(k));
        else CHECK(um.count(k) == ref.count(k) && (!ref.count(k) || um[k] == ref[k]));
    }
    CHECK(um.size() == ref.size());
    unordered_set<pair<int, int>, SplitHash> ps;
    set<pair<int, int>> pref;
    for (int it = 0; it < 20000; it++) {
        pair<int, int> p{trand(-20, 20), trand(-20, 20)};
        ps.insert(p), pref.insert(p);
    }
    CHECK(ps.size() == pref.size());
    for (auto p : pref) CHECK(ps.count(p));
    SplitHash h;
    CHECK(h(1) != h(2) && h(make_pair(1, 2)) != h(make_pair(2, 1)));
    cout << "OK\n";
}
