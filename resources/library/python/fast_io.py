# @name Fast input
# @category Input, output and debugging
# @tags fast io input readline stdin buffer tokens output
# @usage n = int(input()); a = ints(); or data = all_tokens() to read everything at once (then do not call input())
# @usage Many output lines: collect them in a list, then print('\n'.join(map(str, out)))
# @complexity about a million numbers per second
import sys
input = lambda: sys.stdin.buffer.readline().decode().rstrip('\r\n')
def ints():
    return list(map(int, input().split()))
def all_tokens():
    return sys.stdin.buffer.read().split()  # bytes tokens: int(t) works, t.decode() for strings
