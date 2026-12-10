// @name Debug print (dbg) for CP Forge
// @category Input, output and debugging
// @tags debug dbg print variables containers stderr local
// @usage dbg(x, v, mp); /* prints [x, v, mp] = 5, {1, 2}, {(1, 2)} to stderr; only when run in CP Forge (-DLOCAL), nothing on the judge */
// @complexity -

#ifdef LOCAL
namespace dbg_ {
template <class T, class = void>
struct streamable : false_type {};
template <class T>
struct streamable<T, void_t<decltype(declval<ostream &>() << declval<const T &>())>> : true_type {};
template <class A, class B>
void print(const pair<A, B> &p);
template <class... T>
void print(const tuple<T...> &t);
template <class T>
void print(const T &x);
template <class A, class B>
void print(const pair<A, B> &p) {
    cerr << '(';
    print(p.first);
    cerr << ", ";
    print(p.second);
    cerr << ')';
}
template <class... T>
void print(const tuple<T...> &t) {
    cerr << '(';
    apply([](const auto &...a) {
        int i = 0;
        ((cerr << (i++ ? ", " : ""), print(a)), ...);
    }, t);
    cerr << ')';
}
template <class T>
void print(const T &x) {
    if constexpr (is_convertible_v<T, string_view>) cerr << '"' << string_view(x) << '"';
    else if constexpr (streamable<T>::value) cerr << x;
    else {
        cerr << '{';
        bool first = true;
        for (const auto &e : x) {
            if (!first) cerr << ", ";
            first = false;
            print(e);
        }
        cerr << '}';
    }
}
template <class... T>
void out(int line, const char *names, const T &...xs) {
    cerr << "L" << line << " [" << names << "] = ";
    int i = 0;
    ((cerr << (i++ ? ", " : ""), print(xs)), ...);
    cerr << endl;
}
}  // namespace dbg_
#define dbg(...) dbg_::out(__LINE__, #__VA_ARGS__, __VA_ARGS__)
#else
#define dbg(...) ((void)0)
#endif
