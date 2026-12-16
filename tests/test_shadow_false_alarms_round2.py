"""The false alarms the second live run of 2026-12-16 raised, and the catches.

Run 2 went well enough that what was left was QA-Genius arguing with itself:
a criterion written from the refusing side read as the accepting one, a cap
on the discount read as a rule about who qualifies, and a risk whose test
named the same amount and the same message called a guess four times running.

Every fix here has a real catch beside it. A false alarm silenced by deleting
the rule is worse than the false alarm.
"""

import json
from pathlib import Path

from qagenius.models import FailureMode
from qagenius.models import TestCase as Case
from qagenius.risk_radar import score_risks
from qagenius.mcp_server import tools
from qagenius.mcp_server.schemas import RisksIn
from qagenius.shadow_qa.outcome import expects_in
from qagenius.shadow_qa.review import (
    limit_conflicts,
    limit_rules,
    qualifying_rules,
    with_context,
)
from qagenius.test_cases import Criterion

RUN2_FILE = (
    Path(__file__).resolve().parent / "mcp_golden" / "coupon_run2_2026_12_16.json"
)
RUN2 = json.loads(RUN2_FILE.read_text(encoding="utf-8"))

AC_1 = Criterion(
    id="AC-1",
    text=(
        "Given a goods subtotal over $20.00 When the shopper enters a valid "
        "code Then a discount of 10% of the goods subtotal is deducted and "
        "the order total drops by that much"
    ),
)
AC_2 = Criterion(
    id="AC-2",
    text=(
        "When 10% of the goods subtotal works out at more than $50.00, the "
        "discount applied is exactly $50.00."
    ),
)
AC_3 = Criterion(
    id="AC-3",
    text=(
        "When the goods subtotal is $20.00 or less, no discount is applied "
        "and the page shows: This coupon requires an order over $20.00."
    ),
)


def _case(**over) -> Case:
    body = {
        "id": "TC-01",
        "title": "A coupon on a cart",
        "category": "Functional",
        "pre_conditions": "",
        "steps": ["Open the checkout"],
        "expected_result": "The discount is applied.",
        "priority": "P2",
        "test_data": "",
        "bdd_scenario": None,
        "automation_feasibility": "Yes",
        "automation_effort": "Low",
        "tags": [],
        "traceability": "AC-1",
    }
    body.update(over)
    return Case(**body)


# ── fix 1: a negated yes-word is a no ────────────────────────────────────


def test_no_discount_is_applied_is_a_refusal():
    rules = limit_rules([AC_3])
    assert [(one.phrase, one.outcome) for one in rules] == [
        ("$20.00 or less", "refused")
    ]


def test_the_two_criteria_about_twenty_dollars_no_longer_argue():
    conflicts = limit_conflicts(
        with_context([AC_1, AC_3], RUN2["context"]), []
    )
    assert not [one for one in conflicts if "Decide which is right" in one]


def test_two_criteria_that_really_disagree_are_still_caught():
    nine = Criterion(
        id="AC-9", text="A subtotal of $20.00 or more gets the discount"
    )
    conflicts = limit_conflicts([AC_1, nine], [])
    assert [one for one in conflicts if "Decide which is right" in one]


def test_a_sentence_is_read_the_way_a_person_reads_it():
    assert expects_in("The photo is not uploaded") == "refused"
    assert expects_in("The photo is uploaded") == "accepted"
    assert expects_in("The page shows: Saved") == "accepted"
    assert expects_in("Nothing is saved") == "refused"
    assert expects_in("The code is never accepted") == "refused"
    assert expects_in("The file cannot be uploaded") == "refused"


def test_a_message_naming_what_the_shopper_missed_is_a_refusal():
    said = "The page shows: This coupon requires an order over $20.00."
    assert expects_in(said) == "refused"


# ── fix 2: a cap on an amount is never a who-qualifies limit ─────────────


def test_a_cap_written_as_a_worked_out_amount_is_a_cap():
    rule = next(one for one in limit_rules([AC_2]) if one.value == "$50.00")
    assert rule.amount is True
    assert qualifying_rules([rule]) == []


def test_nothing_in_the_second_run_is_said_about_the_fifty_dollar_test():
    criteria = [
        Criterion(id=f"AC-{number}", text=one["text"])
        for number, one in enumerate(RUN2["criteria"], start=1)
    ]
    cases = [
        _case(
            id=one["id"],
            title=one["title"],
            steps=list(one["steps"]),
            expected_result=one["expected"],
            test_data=one["test_data"],
            traceability=", ".join(one["covers"]),
        )
        for one in RUN2["test_cases"]
    ]
    said = " ".join(
        limit_conflicts(with_context(criteria, RUN2["context"]), cases)
    )
    assert "TC-29" not in said


def test_a_qualifying_limit_with_no_worked_out_amount_still_bites():
    shipping = Criterion(
        id="AC-1", text="Orders over $50.00 get free shipping"
    )
    rule = next(one for one in limit_rules([shipping]))
    assert rule.amount is False
    case = _case(
        id="TC-40",
        title="A $50.00 order gets free shipping",
        steps=["Put $50.00 of goods in the cart", "Go to checkout"],
        expected_result="Free shipping is applied.",
        test_data="subtotal $50.00",
        traceability="AC-1",
    )
    said = " ".join(limit_conflicts([shipping], [case]))
    assert "TC-40" in said


# ── fix 3: risk tags, and the exact-limit match ──────────────────────────


def _risks_in(**over) -> RisksIn:
    body = {
        "story": RUN2["story"],
        "context": RUN2["context"],
        "criteria": [
            {"id": f"AC-{number}", "text": one["text"]}
            for number, one in enumerate(RUN2["criteria"], start=1)
        ],
        "test_cases": RUN2["test_cases"],
        "risks": RUN2["risks_in"],
    }
    body.update(over)
    return RisksIn.model_validate(body)


def _engine_risk(**over) -> FailureMode:
    body = {
        "id": "R4",
        "title": (
            "A subtotal of exactly $20.00 gets a discount line instead of: "
            "This coupon requires an order over $20.00"
        ),
        "category": "functional",
        "cause": "The check uses greater than or equal to.",
        "effect": "A shopper below the line is given money off.",
        "severity": 4,
        "likelihood": 4,
        "detectability": 3,
        "covered_by": ["TC-03"],
        "test_idea": "",
    }
    body.update(over)
    return FailureMode(**body)


def _twenty_case(**over) -> Case:
    body = {
        "id": "TC-03",
        "title": "A subtotal of exactly $20.00 is turned away",
        "steps": ["Put $20.00 of goods in the cart", "Enter the code SAVE10"],
        "expected_result": (
            "No discount is applied and the page shows: This coupon "
            "requires an order over $20.00."
        ),
        "test_data": "subtotal $20.00, code SAVE10",
        "traceability": "AC-3",
    }
    body.update(over)
    return _case(**body)


def test_a_test_naming_the_same_limit_and_message_is_not_a_guess():
    from qagenius.models import RiskAnalysis

    report = score_risks(
        RiskAnalysis(failure_modes=[_engine_risk()], summary=""),
        [_twenty_case()],
    )
    assert report.risks[0].coverage == "covered"


def test_a_tagged_test_settles_the_risk_outright():
    from qagenius.models import RiskAnalysis

    report = score_risks(
        RiskAnalysis(failure_modes=[_engine_risk()], summary=""),
        [_twenty_case(tags=["risk:R4"])],
    )
    assert report.risks[0].coverage == "verified"


def test_a_test_about_a_different_amount_is_still_a_guess():
    from qagenius.models import RiskAnalysis

    report = score_risks(
        RiskAnalysis(failure_modes=[_engine_risk()], summary=""),
        [
            _twenty_case(
                id="TC-03",
                title="A subtotal just under the line is turned away",
                steps=["Put $19.99 of goods in the cart"],
                test_data="subtotal $19.99, code SAVE10",
            )
        ],
    )
    assert report.risks[0].coverage == "weak"


def test_a_test_about_a_different_message_is_still_a_guess():
    from qagenius.models import RiskAnalysis

    report = score_risks(
        RiskAnalysis(failure_modes=[_engine_risk()], summary=""),
        [
            _twenty_case(
                expected_result=(
                    "No discount is applied and the page shows: This coupon "
                    "code has expired."
                )
            )
        ],
    )
    assert report.risks[0].coverage == "weak"


def test_a_risk_tag_in_covers_reaches_the_risk_desk():
    cases = [dict(one) for one in RUN2["test_cases"]]
    for one in cases:
        if one["id"] == "TC-03":
            one["covers"] = ["AC-3", "risk:R4"]
    answer = tools.score_risks(_risks_in(test_cases=cases))
    found = next(one for one in answer.risks if one.id == "R4")
    assert found.coverage == "tested"


def test_a_bare_risk_id_is_a_tag_only_when_that_risk_was_sent():
    case = {
        "id": "TC-90",
        "title": "A cart of exactly $20.00",
        "steps": ["Open the checkout"],
        "expected": "No discount is applied.",
        "test_data": "subtotal $20.00",
        "covers": ["R4"],
    }
    from qagenius.mcp_server import adapters
    from qagenius.mcp_server.schemas import TestIn

    sent = TestIn.model_validate(case)
    known = adapters.case_from(sent, None, frozenset({"R4"}), frozenset())
    assert known.tags == ["risk:R4"]
    assert known.traceability == ""

    unknown = adapters.case_from(sent, None, frozenset(), frozenset())
    assert unknown.tags == []
    assert unknown.traceability == "R4"


def test_a_criterion_called_r4_keeps_its_own_name():
    from qagenius.mcp_server import adapters
    from qagenius.mcp_server.schemas import TestIn

    sent = TestIn.model_validate(
        {
            "id": "TC-91",
            "title": "A cart",
            "steps": ["Open the checkout"],
            "expected": "The discount is applied.",
            "covers": ["R4"],
        }
    )
    case = adapters.case_from(
        sent, None, frozenset({"R4"}), frozenset({"R4"})
    )
    assert case.tags == []
    assert case.traceability == "R4"
