# @stdin 3
# @stdin 1 -2 30000000000
# @stdin hello world
# @stdin 7 8
n = int(input())
a = ints()
s = input()
rest = all_tokens()
assert n == 3 and a == [1, -2, 30000000000], (n, a)
assert s == 'hello world', s
assert [int(t) for t in rest] == [7, 8], rest
print('OK')
