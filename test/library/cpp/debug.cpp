string capture(function<void()> f) {
    stringstream ss;
    auto old = cerr.rdbuf(ss.rdbuf());
    f();
    cerr.rdbuf(old);
    string s = ss.str();
    auto at = s.find("] = ");
    CHECK(s[0] == 'L' && at != string::npos && s.back() == '\n');
    return s.substr(1, s.find(' ') - 1) + "|" + s.substr(s.find('['), s.size() - s.find('[') - 1);
}
int main() {
    int x = 5;
    vector<int> v{1, 2, 3};
    map<int, string> mp{{1, "a"}, {2, "b"}};
    pair<int, vector<int>> pr{2, {3}};
    tuple<int, char, string> tp{1, 'c', "s"};
    vector<vector<int>> g{{1}, {}};
    string s = "hi";
    const char *cs = "cs";
    set<pair<int, int>> st{{1, 2}};
    int line = __LINE__ + 1;
    string got = capture([&] { dbg(x, v); });
    CHECK(got == to_string(line) + "|[x, v] = 5, {1, 2, 3}");
    CHECK(capture([&] { dbg(mp); }).substr(got.find('|')) == "|[mp] = {(1, \"a\"), (2, \"b\")}");
    auto rest = [&](function<void()> f) { string r = capture(f); return r.substr(r.find('|') + 1); };
    CHECK(rest([&] { dbg(pr, tp); }) == "[pr, tp] = (2, {3}), (1, c, \"s\")");
    CHECK(rest([&] { dbg(g, s, cs, st); }) == "[g, s, cs, st] = {{1}, {}}, \"hi\", \"cs\", {(1, 2)}");
    CHECK(rest([&] { dbg(x + 1); }) == "[x + 1] = 6");
    cout << "OK\n";
}
