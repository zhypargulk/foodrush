import pytest

from app.domain.errors import RateLimited
from app.security.rate_limit import SlidingWindowLimiter


def test_window_slides(monkeypatch: pytest.MonkeyPatch) -> None:
    now = [1000.0]
    monkeypatch.setattr("app.security.rate_limit.time.monotonic", lambda: now[0])
    limiter = SlidingWindowLimiter(window=60)

    limiter.check("k", limit=3)  # unknown key
    for _ in range(3):
        limiter.check("k", limit=3)
        limiter.record("k")
    with pytest.raises(RateLimited) as exc:
        limiter.check("k", limit=3)
    assert exc.value.headers["Retry-After"] == "60"

    now[0] += 59.5
    with pytest.raises(RateLimited):
        limiter.check("k", limit=3)

    now[0] += 1  # the three hits left the window
    limiter.check("k", limit=3)


def test_idle_keys_are_evicted(monkeypatch: pytest.MonkeyPatch) -> None:
    now = [0.0]
    monkeypatch.setattr("app.security.rate_limit.time.monotonic", lambda: now[0])
    limiter = SlidingWindowLimiter(window=1)
    for i in range(10_001):
        limiter.record(f"k{i}")
    now[0] = 5
    limiter.record("fresh")
    assert list(limiter._hits) == ["fresh"]
