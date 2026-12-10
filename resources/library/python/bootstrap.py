# @name Deep recursion without a stack overflow (bootstrap)
# @category DP and techniques
# @tags recursion bootstrap generator deep dfs stack overflow recursion limit
# @usage Put @bootstrap above a recursive function, write "x = yield f(...)" for each recursive call and "yield v" instead of "return v"
# @complexity the same as the recursion, a few times slower; depth limited only by memory
from types import GeneratorType
def bootstrap(f, stack=[]):
    def wrapped(*args, **kwargs):
        if stack:
            return f(*args, **kwargs)
        to = f(*args, **kwargs)
        while True:
            if type(to) is GeneratorType:
                stack.append(to)
                to = next(to)
            else:
                stack.pop()
                if not stack:
                    break
                to = stack[-1].send(to)
        return to
    return wrapped
