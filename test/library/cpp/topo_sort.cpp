int main() {
    for (int it = 0; it < 300; it++) {
        int n = trand(1, 12), m = trand(0, 25);
        vector<vector<int>> adj(n);
        bool dag = trand(0, 1);
        vector<int> perm(n);
        iota(perm.begin(), perm.end(), 0);
        shuffle(perm.begin(), perm.end(), trng);
        for (int i = 0; i < m; i++) {
            int u = trand(0, n - 1), v = trand(0, n - 1);
            if (dag) {
                if (perm[u] == perm[v]) continue;
                if (perm[u] > perm[v]) swap(u, v);
            }
            adj[u].push_back(v);
        }
        // brute cycle check: Floyd reachability
        vector<vector<char>> r(n, vector<char>(n, 0));
        for (int u = 0; u < n; u++)
            for (int v : adj[u]) r[u][v] = 1;
        for (int k = 0; k < n; k++)
            for (int i = 0; i < n; i++)
                for (int j = 0; j < n; j++)
                    if (r[i][k] && r[k][j]) r[i][j] = 1;
        bool cyclic = false;
        for (int i = 0; i < n; i++) cyclic |= r[i][i];
        auto order = topo_sort(adj);
        if (cyclic) CHECK(order.empty());
        else {
            CHECK((int)order.size() == n);
            vector<int> at(n);
            for (int i = 0; i < n; i++) at[order[i]] = i;
            for (int u = 0; u < n; u++)
                for (int v : adj[u]) CHECK(at[u] < at[v]);
        }
    }
    cout << "OK\n";
}
