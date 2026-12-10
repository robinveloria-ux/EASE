"""
Core Data Structures for EASE (Evaluation Application and Scheduling Environment):
- LinkedList (Activity / Notification feed)
- Stack (Undo / Action history)
- Queue (FIFO Waitlist & Approval queue)
- BinarySearchTree (SR-Code / User ID lookup)
- AVLTree (Self-balancing Appointment & User index)
- MinHeap / PriorityQueue (Adviser load balancing & Priority scheduling)
"""

from typing import Any, List, Optional, Tuple


# 1. LINKED LIST
class ListNode:
    def __init__(self, data: Any):
        self.data = data
        self.next: Optional["ListNode"] = None


class LinkedList:
    def __init__(self):
        self.head: Optional[ListNode] = None
        self._size = 0

    def prepend(self, data: Any) -> None:
        node = ListNode(data)
        node.next = self.head
        self.head = node
        self._size += 1

    def append(self, data: Any) -> None:
        node = ListNode(data)
        if not self.head:
            self.head = node
        else:
            curr = self.head
            while curr.next:
                curr = curr.next
            curr.next = node
        self._size += 1

    def to_list(self) -> List[Any]:
        res = []
        curr = self.head
        while curr:
            res.append(curr.data)
            curr = curr.next
        return res

    def __len__(self) -> int:
        return self._size


# 2. STACK
class Stack:
    def __init__(self):
        self._items: List[Any] = []

    def push(self, item: Any) -> None:
        self._items.append(item)

    def pop(self) -> Optional[Any]:
        return self._items.pop() if self._items else None

    def peek(self) -> Optional[Any]:
        return self._items[-1] if self._items else None

    def is_empty(self) -> bool:
        return len(self._items) == 0

    def to_list(self) -> List[Any]:
        return list(reversed(self._items))


# 3. QUEUE
class Queue:
    def __init__(self):
        self._items: List[Any] = []

    def enqueue(self, item: Any) -> None:
        self._items.append(item)

    def dequeue(self) -> Optional[Any]:
        return self._items.pop(0) if self._items else None

    def peek(self) -> Optional[Any]:
        return self._items[0] if self._items else None

    def is_empty(self) -> bool:
        return len(self._items) == 0

    def to_list(self) -> List[Any]:
        return list(self._items)


# 4. BINARY SEARCH TREE (BST)
class BSTNode:
    def __init__(self, key: Any, value: Any):
        self.key = key
        self.value = value
        self.left: Optional["BSTNode"] = None
        self.right: Optional["BSTNode"] = None


class BinarySearchTree:
    def __init__(self):
        self.root: Optional[BSTNode] = None

    def insert(self, key: Any, value: Any) -> None:
        self.root = self._insert(self.root, key, value)

    def _insert(self, node: Optional[BSTNode], key: Any, value: Any) -> BSTNode:
        if node is None:
            return BSTNode(key, value)
        if key < node.key:
            node.left = self._insert(node.left, key, value)
        elif key > node.key:
            node.right = self._insert(node.right, key, value)
        else:
            node.value = value
        return node

    def search(self, key: Any) -> Optional[Any]:
        curr = self.root
        while curr:
            if key == curr.key:
                return curr.value
            curr = curr.left if key < curr.key else curr.right
        return None


# 5. AVL TREE (Self-Balancing BST)
class AVLNode:
    def __init__(self, key: Any, value: Any):
        self.key = key
        self.value = value
        self.left: Optional["AVLNode"] = None
        self.right: Optional["AVLNode"] = None
        self.height = 1


class AVLTree:
    def __init__(self):
        self.root: Optional[AVLNode] = None

    def _height(self, node: Optional[AVLNode]) -> int:
        return node.height if node else 0

    def _balance(self, node: Optional[AVLNode]) -> int:
        return self._height(node.left) - self._height(node.right) if node else 0

    def _rotate_right(self, y: AVLNode) -> AVLNode:
        x = y.left
        t2 = x.right
        x.right = y
        y.left = t2
        y.height = 1 + max(self._height(y.left), self._height(y.right))
        x.height = 1 + max(self._height(x.left), self._height(x.right))
        return x

    def _rotate_left(self, x: AVLNode) -> AVLNode:
        y = x.right
        t2 = y.left
        y.left = x
        x.right = t2
        x.height = 1 + max(self._height(x.left), self._height(x.right))
        y.height = 1 + max(self._height(y.left), self._height(y.right))
        return y

    def insert(self, key: Any, value: Any) -> None:
        self.root = self._insert(self.root, key, value)

    def _insert(self, node: Optional[AVLNode], key: Any, value: Any) -> AVLNode:
        if not node:
            return AVLNode(key, value)
        if key < node.key:
            node.left = self._insert(node.left, key, value)
        elif key > node.key:
            node.right = self._insert(node.right, key, value)
        else:
            node.value = value
            return node

        node.height = 1 + max(self._height(node.left), self._height(node.right))
        balance = self._balance(node)

        if balance > 1 and key < node.left.key:
            return self._rotate_right(node)
        if balance < -1 and key > node.right.key:
            return self._rotate_left(node)
        if balance > 1 and key > node.left.key:
            node.left = self._rotate_left(node.left)
            return self._rotate_right(node)
        if balance < -1 and key < node.right.key:
            node.right = self._rotate_right(node.right)
            return self._rotate_left(node)
        return node

    def search(self, key: Any) -> Optional[Any]:
        curr = self.root
        while curr:
            if key == curr.key:
                return curr.value
            curr = curr.left if key < curr.key else curr.right
        return None


# 6. HEAP / PRIORITY QUEUE
class MinHeap:
    def __init__(self):
        self._heap: List[Tuple[Any, Any]] = []

    def push(self, priority: Any, item: Any) -> None:
        self._heap.append((priority, item))
        self._sift_up(len(self._heap) - 1)

    def pop(self) -> Optional[Tuple[Any, Any]]:
        if not self._heap:
            return None
        if len(self._heap) == 1:
            return self._heap.pop()
        root = self._heap[0]
        self._heap[0] = self._heap.pop()
        self._sift_down(0)
        return root

    def peek(self) -> Optional[Tuple[Any, Any]]:
        return self._heap[0] if self._heap else None

    def _sift_up(self, idx: int) -> None:
        while idx > 0:
            parent = (idx - 1) // 2
            if self._heap[idx][0] < self._heap[parent][0]:
                self._heap[idx], self._heap[parent] = self._heap[parent], self._heap[idx]
                idx = parent
            else:
                break

    def _sift_down(self, idx: int) -> None:
        n = len(self._heap)
        while True:
            smallest = idx
            left, right = 2 * idx + 1, 2 * idx + 2
            if left < n and self._heap[left][0] < self._heap[smallest][0]:
                smallest = left
            if right < n and self._heap[right][0] < self._heap[smallest][0]:
                smallest = right
            if smallest != idx:
                self._heap[idx], self._heap[smallest] = self._heap[smallest], self._heap[idx]
                idx = smallest
            else:
                break

    def __len__(self) -> int:
        return len(self._heap)
