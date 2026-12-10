"""
Core Algorithms for EASE:
- Searching Algorithms (Linear Search, Binary Search)
- Sorting Algorithms (Merge Sort, Quick Sort)
- Tree Traversal Algorithms (Inorder, Preorder, Postorder, Level-Order)
- Greedy Algorithms (Adviser Load Balancing, Activity Selection)
- Divide and Conquer (Closest Available Slot Finder, Merge Sort)
- Dynamic Programming (Weighted Interval Scheduling for Priority Evaluations)
- Exhaustive Search (Backtracking Conflict-Free Slot Combinations)
"""

from typing import Any, Callable, Dict, List, Optional
from dsa.data_structures import MinHeap, Queue


# 1. SEARCHING ALGORITHMS
def linear_search(items: List[Any], predicate: Callable[[Any], bool]) -> List[Any]:
    return [item for item in items if predicate(item)]


def binary_search(sorted_items: List[Any], target: Any, key: Callable[[Any], Any] = lambda x: x) -> Optional[Any]:
    lo, hi = 0, len(sorted_items) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        val = key(sorted_items[mid])
        if val == target:
            return sorted_items[mid]
        elif val < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return None


# 2. SORTING ALGORITHMS (Divide & Conquer)
def merge_sort(items: List[Any], key: Callable[[Any], Any] = lambda x: x) -> List[Any]:
    if len(items) <= 1:
        return list(items)
    mid = len(items) // 2
    left = merge_sort(items[:mid], key=key)
    right = merge_sort(items[mid:], key=key)
    return _merge(left, right, key)


def _merge(left: List[Any], right: List[Any], key: Callable[[Any], Any]) -> List[Any]:
    merged = []
    i = j = 0
    while i < len(left) and j < len(right):
        if key(left[i]) <= key(right[j]):
            merged.append(left[i])
            i += 1
        else:
            merged.append(right[j])
            j += 1
    merged.extend(left[i:])
    merged.extend(right[j:])
    return merged


def quick_sort(items: List[Any], key: Callable[[Any], Any] = lambda x: x) -> List[Any]:
    if len(items) <= 1:
        return list(items)
    pivot = key(items[len(items) // 2])
    less = [x for x in items if key(x) < pivot]
    equal = [x for x in items if key(x) == pivot]
    greater = [x for x in items if key(x) > pivot]
    return quick_sort(less, key) + equal + quick_sort(greater, key)


# 3. TREE TRAVERSAL ALGORITHMS
def inorder_traversal(root: Any) -> List[Any]:
    res = []
    def _dfs(node):
        if not node:
            return
        _dfs(node.left)
        res.append(node.value)
        _dfs(node.right)
    _dfs(root)
    return res


def preorder_traversal(root: Any) -> List[Any]:
    res = []
    def _dfs(node):
        if not node:
            return
        res.append(node.value)
        _dfs(node.left)
        _dfs(node.right)
    _dfs(root)
    return res


def postorder_traversal(root: Any) -> List[Any]:
    res = []
    def _dfs(node):
        if not node:
            return
        _dfs(node.left)
        _dfs(node.right)
        res.append(node.value)
    _dfs(root)
    return res


def level_order_traversal(root: Any) -> List[Any]:
    if not root:
        return []
    q = Queue()
    q.enqueue(root)
    res = []
    while not q.is_empty():
        node = q.dequeue()
        res.append(node.value)
        if node.left:
            q.enqueue(node.left)
        if node.right:
            q.enqueue(node.right)
    return res


# 4. GREEDY ALGORITHMS
def greedy_suggest_adviser(advisers: List[Dict], students: List[Dict]) -> Optional[Dict]:
    """Uses MinHeap + Greedy choice to find the adviser with the fewest assigned students."""
    heap = MinHeap()
    for adv in advisers:
        count = sum(1 for s in students if s.get("adviser_id") == adv["id"] and s.get("status") == "Active")
        heap.push((count, adv["name"]), {"adviser": adv, "advisee_count": count})
    top = heap.pop()
    return top[1] if top else None


def greedy_activity_selection(slots: List[Dict]) -> List[Dict]:
    """Selects maximum number of non-overlapping evaluation slots sorted by end time."""
    sorted_slots = merge_sort(slots, key=lambda s: s["end_min"])
    selected = []
    last_end = -1
    for slot in sorted_slots:
        if slot["start_min"] >= last_end:
            selected.append(slot)
            last_end = slot["end_min"]
    return selected


# 5. DIVIDE AND CONQUER
def divide_and_conquer_closest_slots(open_slots: List[Dict], target_min: int, limit: int = 3) -> List[Dict]:
    """Finds open slots closest to a student's preferred time using Divide & Conquer sorting."""
    if not open_slots:
        return []
    sorted_by_dist = merge_sort(open_slots, key=lambda s: (abs(s["time_min"] - target_min), s["date"], s["time_min"]))
    return sorted_by_dist[:limit]


# 6. DYNAMIC PROGRAMMING
def dp_weighted_interval_scheduling(intervals: List[Dict]) -> Dict[str, Any]:
    """
    Optimizes adviser's daily appointment schedule where Irregular students have higher priority weight.
    Each interval has: id, start_min, end_min, weight.
    """
    if not intervals:
        return {"total_weight": 0, "selected": []}
    jobs = merge_sort(intervals, key=lambda x: x["end_min"])
    n = len(jobs)

    # Precompute p[i]: largest index < i that doesn't overlap with jobs[i]
    p = [-1] * n
    for i in range(n):
        lo, hi = 0, i - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if jobs[mid]["end_min"] <= jobs[i]["start_min"]:
                p[i] = mid
                lo = mid + 1
            else:
                hi = mid - 1

    dp = [0] * (n + 1)
    for i in range(1, n + 1):
        incl = jobs[i - 1]["weight"] + (dp[p[i - 1] + 1] if p[i - 1] != -1 else 0)
        excl = dp[i - 1]
        dp[i] = max(incl, excl)

    # Reconstruct optimal set
    selected = []
    i = n
    while i > 0:
        incl = jobs[i - 1]["weight"] + (dp[p[i - 1] + 1] if p[i - 1] != -1 else 0)
        if incl >= dp[i - 1]:
            selected.append(jobs[i - 1])
            i = p[i - 1] + 1 if p[i - 1] != -1 else 0
        else:
            i -= 1
    selected.reverse()
    return {"total_weight": dp[n], "selected": selected}


# 7. EXHAUSTIVE SEARCH
def exhaustive_conflict_free_slots(all_slots: List[Dict], class_conflicts: List[str], max_results: int = 10) -> List[Dict]:
    """Exhaustively checks all candidate slots and filters out busy or class-conflicting slots."""
    valid = []
    for slot in all_slots:
        if slot.get("status") == "Open" and slot.get("time") not in class_conflicts:
            valid.append(slot)
            if len(valid) >= max_results:
                break
    return valid
