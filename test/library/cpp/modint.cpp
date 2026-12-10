int main() {
    const long long P = 998244353;
    for (int it = 0; it < 100000; it++) {
        long long a = (long long)trand(-2000000000, 2000000000) * trand(1, 3), b = trand(-2000000000, 2000000000);
        long long ra = ((a % P) + P) % P, rb = ((b % P) + P) % P;
        mint x = a, y = b;
        CHECK(x.v == ra && y.v == rb);
        CHECK((x + y).v == (ra + rb) % P);
        CHECK((x - y).v == ((ra - rb) % P + P) % P);
        CHECK((x * y).v == ra * rb % P);
        CHECK((-x).v == (P - ra) % P);
        if (rb) {
            CHECK((x / y) * y == x);
            CHECK(y * y.inv() == mint(1));
        }
    }
    mint b = 3, r = 1;
    for (int e = 0; e < 100; e++, r *= b) CHECK(b.pow(e) == r);
    using M7 = ModInt<1000000007>;
    CHECK(M7(2).pow(1000000006) == M7(1));  // Fermat
    stringstream ss("-1 5");
    mint u, w;
    ss >> u >> w;
    CHECK(u.v == P - 1 && w.v == 5);
    ostringstream os;
    os << u;
    CHECK(os.str() == to_string(P - 1));
    cout << "OK\n";
}
