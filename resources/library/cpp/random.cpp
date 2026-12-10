// @name Random numbers (mt19937_64)
// @category Input, output and debugging
// @tags random rng mt19937 shuffle randomized generator stress test
// @usage rnd(l, r) /* uniform integer in [l, r] */; rnd_real(0, 1); shuffle(v.begin(), v.end(), rng);
// @complexity O(1)

mt19937_64 rng((uint64_t)chrono::steady_clock::now().time_since_epoch().count());
inline long long rnd(long long l, long long r) { return uniform_int_distribution<long long>(l, r)(rng); }
inline double rnd_real(double l, double r) { return uniform_real_distribution<double>(l, r)(rng); }
