int main() {
    for (int it = 0; it < 100; it++) {
        ImplicitTreap tr;
        vector<long long> v;
        for (int k = 0; k < 300; k++) {
            int op = trand(0, 5), n = (int)v.size();
            if (op == 0 || n == 0) {
                long long x = trand(-100, 100);
                int pos = trand(0, n);
                tr.insert(pos, x), v.insert(v.begin() + pos, x);
            } else if (op == 1) {
                int pos = trand(0, n - 1);
                tr.erase(pos), v.erase(v.begin() + pos);
            } else if (op == 2) {
                int l = trand(0, n), r = trand(0, n);
                if (l > r) swap(l, r);
                tr.reverse(l, r), reverse(v.begin() + l, v.begin() + r);
            } else if (op == 3) {
                int l = trand(0, n), r = trand(0, n);
                if (l > r) swap(l, r);
                CHECK(tr.sum(l, r) == accumulate(v.begin() + l, v.begin() + r, 0LL));
            } else if (op == 4) {
                int i = trand(0, n - 1);
                CHECK(tr.at(i) == v[i]);
            } else {
                long long x = trand(-100, 100);
                tr.push_back(x), v.push_back(x);
            }
            CHECK(tr.size() == (int)v.size());
        }
    }
    cout << "OK\n";
}
