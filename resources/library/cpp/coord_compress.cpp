// @name Coordinate compression
// @category Data structures
// @tags coordinate compression discretize compress values ranks
// @usage Compress<long long> c; c.add(x)...; c.build(); c.id(x) /* 0..size-1 */; c[i] /* original value */; c.size()
// @complexity O(n log n) build, O(log n) per lookup

template <class T>
struct Compress {
    vector<T> v;
    void add(T x) { v.push_back(x); }
    template <class It>
    void add(It first, It last) { v.insert(v.end(), first, last); }
    void build() {
        sort(v.begin(), v.end());
        v.erase(unique(v.begin(), v.end()), v.end());
    }
    int id(T x) const { return (int)(lower_bound(v.begin(), v.end(), x) - v.begin()); }
    int size() const { return (int)v.size(); }
    T operator[](int i) const { return v[i]; }
};
