import math
import time
from collections import defaultdict, deque
from threading import Lock

from app.domain.errors import RateLimited


class SlidingWindowLimiter:
    """At most `limit` hits per key within `window` seconds (section 15).

    Only failed logins are recorded, so a user who signs in and out is never blocked, while
    guessing passwords stops after `limit` misses.

    Counters live in the memory of each worker: with 2 workers a client may get up to twice
    the limit, which is enough against password guessing in this project.
    """

    def __init__(self, window: float = 60.0) -> None:
        self.window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, limit: int) -> None:
        """Raises RateLimited with Retry-After while the key has `limit` hits in the window."""
        now = time.monotonic()
        with self._lock:
            hits = self._hits.get(key)
            if not hits:
                return
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= limit:
                error = RateLimited()
                error.headers["Retry-After"] = str(math.ceil(hits[0] + self.window - now))
                raise error

    def record(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            self._hits[key].append(now)
            if len(self._hits) > 10_000:  # forget idle keys so memory stays bounded
                self._evict(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def _evict(self, now: float) -> None:
        for key in [k for k, v in self._hits.items() if not v or v[-1] <= now - self.window]:
            del self._hits[key]


login_limiter = SlidingWindowLimiter()
