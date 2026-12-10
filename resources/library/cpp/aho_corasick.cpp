// @name Aho-Corasick (many patterns at once)
// @category Strings
// @tags aho corasick automaton multiple pattern matching dictionary trie
// @usage AhoCorasick ac; int id = ac.add(p) /* lowercase a-z */; ac.build(); ac.count_all(text); ac.count_each(text)[id]
// @complexity O(total length * 26) build, O(|text|) per search

struct AhoCorasick {
    enum { A = 26 };
    vector<array<int, A>> nxt;
    vector<int> link, out, order, term;  // out[v]: patterns ending at v or at its suffix links
    AhoCorasick() { node(); }
    int node() {
        nxt.emplace_back();
        nxt.back().fill(-1);
        link.push_back(0), out.push_back(0);
        return (int)nxt.size() - 1;
    }
    int add(const string &s) {
        int v = 0;
        for (char ch : s) {
            int c = ch - 'a';
            if (nxt[v][c] == -1) {
                int u = node();
                nxt[v][c] = u;
            }
            v = nxt[v][c];
        }
        out[v]++;
        term.push_back(v);
        return (int)term.size() - 1;
    }
    void build() {
        queue<int> q;
        for (int c = 0; c < A; c++) {
            int u = nxt[0][c];
            if (u == -1) nxt[0][c] = 0;
            else link[u] = 0, q.push(u);
        }
        while (!q.empty()) {
            int v = q.front();
            q.pop();
            order.push_back(v);
            out[v] += out[link[v]];
            for (int c = 0; c < A; c++) {
                int u = nxt[v][c];
                if (u == -1) nxt[v][c] = nxt[link[v]][c];
                else link[u] = nxt[link[v]][c], q.push(u);
            }
        }
    }
    long long count_all(const string &text) const {  // total occurrences of all patterns
        long long res = 0;
        int v = 0;
        for (char ch : text) v = nxt[v][ch - 'a'], res += out[v];
        return res;
    }
    vector<long long> count_each(const string &text) const {  // occurrences of every pattern, by id
        vector<long long> cnt(nxt.size(), 0), res(term.size());
        int v = 0;
        for (char ch : text) v = nxt[v][ch - 'a'], cnt[v]++;
        for (int i = (int)order.size() - 1; i >= 0; i--) cnt[link[order[i]]] += cnt[order[i]];
        for (size_t i = 0; i < term.size(); i++) res[i] = cnt[term[i]];
        return res;
    }
};
