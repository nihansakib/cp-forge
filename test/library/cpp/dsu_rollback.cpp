int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 20);
        RollbackDSU d(n);
        vector<int> lab(n), snaps;
        iota(lab.begin(), lab.end(), 0);
        vector<vector<int>> saves;
        for (int k = 0; k < 120; k++) {
            int op = trand(0, 3), a = trand(0, n - 1), b = trand(0, n - 1);
            if (op == 0) {
                CHECK(d.unite(a, b) == (lab[a] != lab[b]));
                int la = lab[a], lb = lab[b];
                for (int &x : lab)
                    if (x == lb) x = la;
            } else if (op == 1) {
                snaps.push_back(d.snapshot()), saves.push_back(lab);
            } else if (op == 2 && !snaps.empty()) {
                d.rollback(snaps.back()), lab = saves.back();
                snaps.pop_back(), saves.pop_back();
            } else {
                CHECK((d.find(a) == d.find(b)) == (lab[a] == lab[b]));
                CHECK(d.size(a) == (int)count(lab.begin(), lab.end(), lab[a]));
                CHECK(d.comps == (int)set<int>(lab.begin(), lab.end()).size());
            }
        }
    }
    cout << "OK\n";
}
