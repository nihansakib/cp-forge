// @name Mo's algorithm (offline range queries)
// @category Data structures
// @tags mo algorithm sqrt decomposition offline range queries distinct count
// @usage auto ans = mo<long long>(n, queries /* {l, r} as [l, r) */, add /* add(i) */, remove /* remove(i) */, answer /* answer() */);
// @complexity O((n + q) sqrt(n)) pointer moves

template <class Res, class Add, class Remove, class Answer>
vector<Res> mo(int n, const vector<pair<int, int>> &qs, Add add, Remove remove, Answer answer) {
    int q = (int)qs.size();
    int block = max(1, (int)(n / max(1.0, sqrt((double)q))));
    vector<int> ord(q);
    iota(ord.begin(), ord.end(), 0);
    sort(ord.begin(), ord.end(), [&](int a, int b) {
        int ba = qs[a].first / block, bb = qs[b].first / block;
        if (ba != bb) return ba < bb;
        return (ba & 1) ? qs[a].second > qs[b].second : qs[a].second < qs[b].second;
    });
    vector<Res> res(q);
    int L = 0, R = 0;  // current window [L, R)
    for (int i : ord) {
        auto [l, r] = qs[i];
        while (L > l) add(--L);
        while (R < r) add(R++);
        while (L < l) remove(L++);
        while (R > r) remove(--R);
        res[i] = answer();
    }
    return res;
}
