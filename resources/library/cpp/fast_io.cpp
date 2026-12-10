// @name Fast input / output
// @category Input, output and debugging
// @tags fast io input output fread fwrite reader writer large input
// @usage long long n; fio::read(n); string s; fio::read(s); fio::write(x); fio::write(x, ' '); /* do not mix with cin/cout */
// @complexity reads tens of millions of numbers per second

namespace fio {
static char ibuf[1 << 16], obuf[1 << 16];
static size_t ipos = 0, ilen = 0, opos = 0;
inline int getc_() {
    if (ipos == ilen) {
        ilen = fread(ibuf, 1, sizeof ibuf, stdin), ipos = 0;
        if (!ilen) return -1;
    }
    return ibuf[ipos++];
}
template <class T>
bool read(T &x) {
    int c = getc_();
    while (c != -1 && c != '-' && (c < '0' || c > '9')) c = getc_();
    if (c == -1) return false;
    bool neg = c == '-';
    if (neg) c = getc_();
    x = 0;
    for (; c >= '0' && c <= '9'; c = getc_()) x = x * 10 + (c - '0');
    if (neg) x = -x;
    return true;
}
inline bool read(string &s) {
    int c = getc_();
    while (c != -1 && isspace(c)) c = getc_();
    if (c == -1) return false;
    s.clear();
    for (; c != -1 && !isspace(c); c = getc_()) s += (char)c;
    return true;
}
inline void flush() { fwrite(obuf, 1, opos, stdout), opos = 0; }
inline void putc_(char c) {
    if (opos == sizeof obuf) flush();
    obuf[opos++] = c;
}
template <class T>
void write(T x, char end = '\n') {
    using U = make_unsigned_t<T>;
    U u = (U)x;
    if (x < 0) putc_('-'), u = U(0) - u;
    char s[24];
    int n = 0;
    do s[n++] = char('0' + u % 10), u /= 10;
    while (u);
    while (n) putc_(s[--n]);
    if (end) putc_(end);
}
inline void write(const string &s, char end = '\n') {
    for (char c : s) putc_(c);
    if (end) putc_(end);
}
struct Flusher {
    ~Flusher() { flush(); }
} flusher_;
}  // namespace fio
