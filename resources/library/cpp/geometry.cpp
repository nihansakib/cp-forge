// @name Geometry (points, convex hull, polygon area, point in polygon)
// @category Geometry
// @tags geometry point vector cross product convex hull monotone chain polygon area point in polygon segment intersection
// @usage Pt p{x, y}; p.cross(q); orient(a, b, c); convex_hull(pts) /* CCW, no collinear points */; area2(poly) /* 2 * signed area */
// @usage point_in_polygon(poly, p) /* 1 inside, 0 on the boundary, -1 outside */; segments_intersect(a, b, c, d)
// @complexity O(n log n) hull, O(n) area and point in polygon

struct Pt {
    long long x, y;
    Pt operator+(Pt o) const { return {x + o.x, y + o.y}; }
    Pt operator-(Pt o) const { return {x - o.x, y - o.y}; }
    Pt operator*(long long k) const { return {x * k, y * k}; }
    long long dot(Pt o) const { return x * o.x + y * o.y; }
    long long cross(Pt o) const { return x * o.y - y * o.x; }
    long long norm2() const { return x * x + y * y; }
    bool operator<(Pt o) const { return x != o.x ? x < o.x : y < o.y; }
    bool operator==(Pt o) const { return x == o.x && y == o.y; }
};
inline long long orient(Pt a, Pt b, Pt c) { return (b - a).cross(c - a); }  // > 0: counter-clockwise turn
inline vector<Pt> convex_hull(vector<Pt> p) {
    sort(p.begin(), p.end());
    p.erase(unique(p.begin(), p.end()), p.end());
    int n = (int)p.size();
    if (n < 3) return p;
    vector<Pt> h(2 * n);
    int k = 0;
    for (int i = 0; i < n; i++) {
        while (k >= 2 && orient(h[k - 2], h[k - 1], p[i]) <= 0) k--;
        h[k++] = p[i];
    }
    for (int i = n - 2, lo = k + 1; i >= 0; i--) {
        while (k >= lo && orient(h[k - 2], h[k - 1], p[i]) <= 0) k--;
        h[k++] = p[i];
    }
    h.resize(k - 1);
    return h;
}
inline long long area2(const vector<Pt> &poly) {
    long long s = 0;
    for (size_t i = 0, n = poly.size(); i < n; i++) s += poly[i].cross(poly[(i + 1) % n]);
    return s;
}
inline bool on_segment(Pt a, Pt b, Pt p) {
    return orient(a, b, p) == 0 && min(a.x, b.x) <= p.x && p.x <= max(a.x, b.x) && min(a.y, b.y) <= p.y && p.y <= max(a.y, b.y);
}
inline int point_in_polygon(const vector<Pt> &poly, Pt p) {
    bool in = false;
    for (size_t i = 0, n = poly.size(); i < n; i++) {
        Pt a = poly[i], b = poly[(i + 1) % n];
        if (on_segment(a, b, p)) return 0;
        if ((a.y > p.y) != (b.y > p.y) && ((b - a).cross(p - a) > 0) == (b.y > a.y)) in = !in;
    }
    return in ? 1 : -1;
}
inline bool segments_intersect(Pt a, Pt b, Pt c, Pt d) {  // closed segments
    long long d1 = orient(a, b, c), d2 = orient(a, b, d), d3 = orient(c, d, a), d4 = orient(c, d, b);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    return on_segment(a, b, c) || on_segment(a, b, d) || on_segment(c, d, a) || on_segment(c, d, b);
}
