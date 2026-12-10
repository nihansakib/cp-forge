int main() {
    Compress<long long> c;
    vector<long long> v{1000000000000LL, -5, 7, -5, 7, 42};
    c.add(v.begin(), v.end());
    c.add(3);
    c.build();
    CHECK(c.size() == 5);
    CHECK(c.id(-5) == 0 && c.id(3) == 1 && c.id(7) == 2 && c.id(42) == 3 && c.id(1000000000000LL) == 4);
    CHECK(c[2] == 7);
    cout << "OK\n";
}
