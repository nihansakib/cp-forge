// @name Binary trie (maximum xor)
// @category Data structures
// @tags trie binary xor maximum minimum bitwise
// @usage XorTrie<int, 31> tr; tr.insert(x); tr.erase(x); tr.max_xor(x); tr.min_xor(x) /* trie must not be empty */
// @complexity O(B) per operation

template <class T = int, int B = 31>
struct XorTrie {
    vector<array<int, 2>> ch;
    vector<int> cnt;
    XorTrie() : ch(1, {0, 0}), cnt(1, 0) {}
    void insert(T x, int d = 1) {
        int v = 0;
        cnt[v] += d;
        for (int b = B - 1; b >= 0; b--) {
            int c = (int)(x >> b & 1);
            if (!ch[v][c]) {
                int u = (int)ch.size();
                ch.push_back({0, 0});
                cnt.push_back(0);
                ch[v][c] = u;
            }
            v = ch[v][c];
            cnt[v] += d;
        }
    }
    void erase(T x) { insert(x, -1); }  // x must be present
    T max_xor(T x) const {
        int v = 0;
        T res = 0;
        for (int b = B - 1; b >= 0; b--) {
            int want = (int)(x >> b & 1) ^ 1;
            if (ch[v][want] && cnt[ch[v][want]] > 0) res |= T(1) << b, v = ch[v][want];
            else v = ch[v][want ^ 1];
        }
        return res;
    }
    T min_xor(T x) const {
        int v = 0;
        T res = 0;
        for (int b = B - 1; b >= 0; b--) {
            int want = (int)(x >> b & 1);
            if (ch[v][want] && cnt[ch[v][want]] > 0) v = ch[v][want];
            else res |= T(1) << b, v = ch[v][want ^ 1];
        }
        return res;
    }
};
