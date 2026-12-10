int main() {
    for (int it = 0; it < 100; it++) {
        int n = trand(1, 40);
        vector<int> a(n);
        for (auto &x : a) x = trand(-20, 20);
        vector<int> vals(a);
        sort(vals.begin(), vals.end());
        vals.erase(unique(vals.begin(), vals.end()), vals.end());
        int m = (int)vals.size();
        PersistentSegTree pst(m);
        vector<int> root(n + 1, 0);
        for (int i = 0; i < n; i++) root[i + 1] = pst.update(root[i], (int)(lower_bound(vals.begin(), vals.end(), a[i]) - vals.begin()), 1);
        for (int k = 0; k < 50; k++) {
            int l = trand(0, n - 1), r = trand(l + 1, n);
            vector<int> b(a.begin() + l, a.begin() + r);
            sort(b.begin(), b.end());
            int kk = trand(0, r - l - 1);
            CHECK(vals[pst.kth(root[r], root[l], kk)] == b[kk]);
            int ql = trand(0, m), qr = trand(0, m);
            if (ql > qr) swap(ql, qr);
            long long want = 0;
            for (int i = 0; i < r; i++) {
                int id = (int)(lower_bound(vals.begin(), vals.end(), a[i]) - vals.begin());
                want += ql <= id && id < qr;
            }
            CHECK(pst.query(root[r], ql, qr) == want);
        }
    }
    cout << "OK\n";
}
