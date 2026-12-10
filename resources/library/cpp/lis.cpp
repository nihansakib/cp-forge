// @name Longest increasing subsequence
// @category DP and techniques
// @tags lis longest increasing subsequence patience sorting non decreasing
// @usage vector<int> idx = lis(a); /* indices of one longest strictly increasing subsequence */ lis(a, false) /* non-decreasing */
// @complexity O(n log n)

template <class T>
vector<int> lis(const vector<T> &a, bool strict = true) {
    vector<T> tail;
    vector<int> tail_idx, prev(a.size(), -1);
    for (int i = 0; i < (int)a.size(); i++) {
        int pos = (int)((strict ? lower_bound(tail.begin(), tail.end(), a[i]) : upper_bound(tail.begin(), tail.end(), a[i])) - tail.begin());
        if (pos == (int)tail.size()) tail.push_back(a[i]), tail_idx.push_back(i);
        else tail[pos] = a[i], tail_idx[pos] = i;
        prev[i] = pos ? tail_idx[pos - 1] : -1;
    }
    vector<int> res;
    for (int i = tail_idx.empty() ? -1 : tail_idx.back(); i != -1; i = prev[i]) res.push_back(i);
    reverse(res.begin(), res.end());
    return res;
}
