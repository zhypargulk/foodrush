"""Every (from, to) pair × both actors: 7 × 7 × 2 = 98 checks (section 17.1)."""

import itertools

import pytest

from app.domain.errors import ForbiddenTransition, InvalidStatusTransition
from app.domain.order_state import (
    TERMINAL,
    TRANSITIONS,
    Actor,
    OrderStatus,
    assert_transition,
    next_actions,
)

S = OrderStatus

ALLOWED = {
    (S.PLACED, S.ACCEPTED, Actor.MANAGER),
    (S.PLACED, S.REJECTED, Actor.MANAGER),
    (S.PLACED, S.CANCELLED, Actor.CUSTOMER),
    (S.ACCEPTED, S.PREPARING, Actor.MANAGER),
    (S.PREPARING, S.READY, Actor.MANAGER),
    (S.READY, S.COMPLETED, Actor.MANAGER),
}


@pytest.mark.parametrize(("current", "target", "actor"), list(itertools.product(S, S, Actor)))
def test_every_transition(current: S, target: S, actor: Actor) -> None:
    if (current, target, actor) in ALLOWED:
        assert_transition(current, target, actor)
    elif (current, target) in TRANSITIONS:
        with pytest.raises(ForbiddenTransition):
            assert_transition(current, target, actor)
    else:
        with pytest.raises(InvalidStatusTransition):
            assert_transition(current, target, actor)


def test_scenario_e_details_list_allowed_targets() -> None:
    with pytest.raises(InvalidStatusTransition) as exc:
        assert_transition(S.PLACED, S.COMPLETED, Actor.MANAGER)
    assert exc.value.status_code == 409
    assert exc.value.details == {
        "from": "PLACED",
        "to": "COMPLETED",
        "allowed": ["ACCEPTED", "REJECTED"],
    }


def test_customer_cannot_accept() -> None:
    with pytest.raises(ForbiddenTransition) as exc:
        assert_transition(S.PLACED, S.ACCEPTED, Actor.CUSTOMER)
    assert exc.value.status_code == 403


@pytest.mark.parametrize(
    ("current", "actor", "expected"),
    [
        (S.PLACED, Actor.CUSTOMER, [S.CANCELLED]),
        (S.PLACED, Actor.MANAGER, [S.ACCEPTED, S.REJECTED]),
        (S.ACCEPTED, Actor.CUSTOMER, []),
        (S.ACCEPTED, Actor.MANAGER, [S.PREPARING]),
        (S.PREPARING, Actor.MANAGER, [S.READY]),
        (S.READY, Actor.MANAGER, [S.COMPLETED]),
    ],
)
def test_next_actions(current: S, actor: Actor, expected: list[S]) -> None:
    assert next_actions(current, actor) == expected


@pytest.mark.parametrize("status", sorted(TERMINAL))
def test_terminal_statuses_have_no_way_out(status: S) -> None:
    assert next_actions(status, Actor.CUSTOMER) == []
    assert next_actions(status, Actor.MANAGER) == []
