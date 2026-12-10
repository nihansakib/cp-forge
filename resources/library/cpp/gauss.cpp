// @name Gaussian elimination mod p (solve, determinant)
// @category Math
// @tags gaussian elimination linear system determinant rank matrix inverse mod prime
// @usage vector<mint> x; int k = gauss(A, b, x); /* 0: no solution, 1: unique, 2: infinitely many (x is one of them) */
// @usage mint d = determinant(A);
// @complexity O(n^3)
// @requires modint

inline int gauss(vector<vector<mint>> a, vector<mint> b, vector<mint> &x) {
    int n = (int)a.size(), m = n ? (int)a[0].size() : 0;
    for (int i = 0; i < n; i++) a[i].push_back(b[i]);
    vector<int> where(m, -1);
    for (int col = 0, row = 0; col < m && row < n; col++) {
        int sel = row;
        while (sel < n && a[sel][col] == mint(0)) sel++;
        if (sel == n) continue;
        swap(a[sel], a[row]);
        where[col] = row;
        mint inv = a[row][col].inv();
        for (int i = 0; i < n; i++)
            if (i != row && a[i][col] != mint(0)) {
                mint c = a[i][col] * inv;
                for (int j = col; j <= m; j++) a[i][j] -= a[row][j] * c;
            }
        row++;
    }
    x.assign(m, 0);
    for (int i = 0; i < m; i++)
        if (where[i] != -1) x[i] = a[where[i]][m] / a[where[i]][i];
    for (int i = 0; i < n; i++) {
        mint s = 0;
        for (int j = 0; j < m; j++) s += x[j] * a[i][j];
        if (s != a[i][m]) return 0;
    }
    for (int i = 0; i < m; i++)
        if (where[i] == -1) return 2;
    return 1;
}
inline mint determinant(vector<vector<mint>> a) {
    int n = (int)a.size();
    mint det = 1;
    for (int col = 0; col < n; col++) {
        int sel = col;
        while (sel < n && a[sel][col] == mint(0)) sel++;
        if (sel == n) return 0;
        if (sel != col) swap(a[sel], a[col]), det = -det;
        det *= a[col][col];
        mint inv = a[col][col].inv();
        for (int i = col + 1; i < n; i++) {
            mint c = a[i][col] * inv;
            if (c == mint(0)) continue;
            for (int j = col; j < n; j++) a[i][j] -= a[col][j] * c;
        }
    }
    return det;
}
