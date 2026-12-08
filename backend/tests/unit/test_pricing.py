from dataclasses import dataclass

from app.domain.pricing import calculate_total, line_total


@dataclass
class L:
    unit_price_minor: int
    quantity: int


def test_scenario_a_total() -> None:
    # 2 × burger 150 CZK + 1 × salad 120 CZK = 420 CZK
    assert calculate_total([L(15000, 2), L(12000, 1)]) == 42000


def test_empty_total_is_zero() -> None:
    assert calculate_total([]) == 0


def test_line_total() -> None:
    assert line_total(14990, 3) == 44970
