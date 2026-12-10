int main() {
    for (int it = 0; it < 500; it++) {
        int n = trand(0, 40), k = trand(1, 3);
        string s;
        for (int i = 0; i < n; i++) s += char('a' + trand(0, k - 1));
        auto z = z_function(s);
        CHECK((int)z.size() == n);
        for (int i = 0; i < n; i++) {
            int l = 0;
            while (i + l < n && s[l] == s[i + l]) l++;
            CHECK(z[i] == l);
        }
    }
    cout << "OK\n";
}
