int main() {
    ordered_set<int> s;
    set<int> b;
    for (int k = 0; k < 3000; k++) {
        int x = trand(0, 200), op = trand(0, 2);
        if (op == 0) s.insert(x), b.insert(x);
        else if (op == 1) s.erase(x), b.erase(x);
        else {
            CHECK((int)s.order_of_key(x) == (int)distance(b.begin(), b.lower_bound(x)));
            if (!b.empty()) {
                int i = trand(0, (int)b.size() - 1);
                CHECK(*s.find_by_order(i) == *next(b.begin(), i));
            }
        }
        CHECK(s.size() == b.size());
    }
    cout << "OK\n";
}
