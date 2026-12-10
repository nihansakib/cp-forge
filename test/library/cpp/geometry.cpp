// independent segment test: solve a + t*r = c + s*q exactly
bool seg_brute(Pt a, Pt b, Pt c, Pt d) {
    Pt r = b - a, q = d - c, ca = c - a;
    long long den = r.cross(q);
    if (r == Pt{0, 0} && q == Pt{0, 0}) return a == c;
    if (r == Pt{0, 0}) return (a - c).cross(q) == 0 && (a - c).dot(q) >= 0 && (a - c).dot(q) <= q.dot(q);
    if (q == Pt{0, 0}) return (c - a).cross(r) == 0 && ca.dot(r) >= 0 && ca.dot(r) <= r.dot(r);
    if (den == 0) {
        if (ca.cross(r) != 0) return false;
        long long u0 = ca.dot(r), u1 = (d - a).dot(r), rr = r.dot(r);
        return min(u0, u1) <= rr && max(u0, u1) >= 0;
    }
    long long tn = ca.cross(q), sn = ca.cross(r);
    if (den < 0) den = -den, tn = -tn, sn = -sn;
    return 0 <= tn && tn <= den && 0 <= sn && sn <= den;
}
int main() {
    for (int it = 0; it < 2000; it++) {
        int n = trand(1, 25), lim = trand(1, 10);
        vector<Pt> p(n);
        for (auto &v : p) v = {trand(-lim, lim), trand(-lim, lim)};
        auto h = convex_hull(p);
        int k = (int)h.size();
        for (auto v : h) CHECK(find(p.begin(), p.end(), v) != p.end());
        if (k >= 3) {
            for (int i = 0; i < k; i++) CHECK(orient(h[i], h[(i + 1) % k], h[(i + 2) % k]) > 0);  // strictly convex, CCW
            CHECK(area2(h) > 0);
            for (auto v : p) CHECK(point_in_polygon(h, v) >= 0);
            for (int t = 0; t < 30; t++) {
                Pt q{trand(-lim - 1, lim + 1), trand(-lim - 1, lim + 1)};
                bool inside = true, boundary = false;
                for (int i = 0; i < k; i++) {
                    long long o = orient(h[i], h[(i + 1) % k], q);
                    inside &= o > 0;
                    boundary |= on_segment(h[i], h[(i + 1) % k], q);
                }
                CHECK(point_in_polygon(h, q) == (boundary ? 0 : inside ? 1 : -1));
            }
        } else {
            // every point lies on the segment (or point) the hull returned
            for (auto v : p) CHECK(k == 1 ? v == h[0] : on_segment(h[0], h[1], v));
        }
        Pt a{trand(-4, 4), trand(-4, 4)}, b{trand(-4, 4), trand(-4, 4)}, c{trand(-4, 4), trand(-4, 4)}, d{trand(-4, 4), trand(-4, 4)};
        CHECK(segments_intersect(a, b, c, d) == seg_brute(a, b, c, d));
    }
    // a non-convex polygon: an L shape, coordinates doubled to test half steps
    vector<Pt> L{{0, 0}, {8, 0}, {8, 4}, {4, 4}, {4, 8}, {0, 8}};
    for (int x = -2; x <= 10; x++)
        for (int y = -2; y <= 10; y++) {
            bool in = (0 < x && x < 8 && 0 < y && y < 4) || (0 < x && x < 4 && 0 < y && y < 8);
            bool closed = (0 <= x && x <= 8 && 0 <= y && y <= 4) || (0 <= x && x <= 4 && 0 <= y && y <= 8);
            CHECK(point_in_polygon(L, Pt{x, y}) == (in ? 1 : closed ? 0 : -1));
        }
    CHECK(area2(L) == 2 * 48);
    cout << "OK\n";
}
