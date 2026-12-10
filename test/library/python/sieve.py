import math
N = 3000
sv = Sieve(N)
primes = [x for x in range(2, N + 1) if all(x % d for d in range(2, math.isqrt(x) + 1))]
assert sv.primes == primes
for x in range(0, N + 1):
    assert sv.is_prime(x) == (x in set(primes) if x < 2 else all(x % d for d in range(2, math.isqrt(x) + 1)) and x >= 2)
for x in range(1, N + 1):
    f = sv.factorize(x)
    prod = 1
    for p, e in f:
        assert sv.is_prime(p) and e >= 1
        prod *= p ** e
    assert prod == x and [p for p, _ in f] == sorted(p for p, _ in f)
    assert sv.divisors(x) == [d for d in range(1, x + 1) if x % d == 0]
assert Sieve(1).primes == [] and Sieve(2).primes == [2]
print('OK')
