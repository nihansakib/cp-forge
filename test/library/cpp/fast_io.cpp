// @stdin 3 -42 0
// @stdin 123456789012345678 -9223372036854775807
// @stdin   hello   world
int main() {
    int n, a, z;
    long long big, neg;
    string s, t, extra;
    CHECK(fio::read(n) && fio::read(a) && fio::read(z));
    CHECK(n == 3 && a == -42 && z == 0);
    CHECK(fio::read(big) && fio::read(neg));
    CHECK(big == 123456789012345678LL && neg == -9223372036854775807LL);
    CHECK(fio::read(s) && fio::read(t) && s == "hello" && t == "world");
    CHECK(!fio::read(extra) && !fio::read(n));  // end of input
    fio::write(0, ' '), fio::write(-7, ' '), fio::write(LLONG_MIN, ' '), fio::write(ULLONG_MAX), fio::write(string("abc"), 0);
    string out(fio::obuf, fio::opos);
    CHECK(out == "0 -7 -9223372036854775808 18446744073709551615\nabc");
    fio::opos = 0;
    for (int i = 0; i < 100000; i++) fio::write(i, ' ');  // more than one buffer; goes to stdout
    fio::write(string("\nOK"));
}
