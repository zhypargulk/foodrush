"""Order total = Σ unit price × quantity; no delivery fee or tax (section 11.1).

The single function used by both the cart and checkout, so they can never disagree.
"""

from collections.abc import Iterable
from typing import Protocol


class Line(Protocol):
    @property
    def unit_price_minor(self) -> int: ...

    @property
    def quantity(self) -> int: ...


def line_total(unit_price_minor: int, quantity: int) -> int:
    return unit_price_minor * quantity


def calculate_total(lines: Iterable[Line]) -> int:
    return sum(line_total(line.unit_price_minor, line.quantity) for line in lines)
