// @name Ordered set (k-th element, rank) with pb_ds
// @category Data structures
// @tags ordered set order statistics tree pbds policy based kth element rank find_by_order order_of_key
// @usage ordered_set<int> s; s.insert(x); *s.find_by_order(k) /* k-th smallest, 0-based */; s.order_of_key(x) /* count < x */
// @usage Multiset: ordered_set<pair<int, int>> with a unique second value (e.g. an index)
// @complexity O(log n) per operation
// @compilers gcc

#include <ext/pb_ds/assoc_container.hpp>
#include <ext/pb_ds/tree_policy.hpp>
template <class T, class Cmp = less<T>>
using ordered_set = __gnu_pbds::tree<T, __gnu_pbds::null_type, Cmp, __gnu_pbds::rb_tree_tag, __gnu_pbds::tree_order_statistics_node_update>;
