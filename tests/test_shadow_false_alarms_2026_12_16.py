"""The false alarms from the live MCP run of 2026-12-16, one test each.

Two extra review rounds went on arguing with answers QA-Genius had written
itself. Every test here is one of those arguments, and the three at the end
are the real catches that must survive the fixes.
"""

import json
from decimal import Decimal
from pathlib import Path

from qagenius.mcp_server.schemas import TestsIn
from qagenius.mcp_server.tools import review_tests
from qagenius.shadow_qa.review import (
    limit_findings,
    limit_rules,
    precondition_notes,
    rounding_notes,
    with_context,
)
from qagenius.test_cases import number_criteria
from tests.factories import case

RUN_FILE = Path(__file__).resolve().parent / "mcp_golden" / "coupon_run_2026_12_16.json"

# The context as the agent sent it back on round two: QA-Genius's own cap
# explanation, copied in among the team's rules.
COPIED_BACK = (
    "Discount = 10% of the goods subtotal, never more than $50.00. "
    "The $50 cap starts at a $500 order (10% of $500 = $50). "
    "Eligibility: goods subtotal strictly greater than $20.00."
)


def run() -> dict:
    return json.loads(RUN_FILE.read_text(encoding="utf-8"))


def reviewed(**over) -> dict:
    saved = run()
    body = {key: saved[key] for key in ("story", "context", "criteria", "test_cases")}
    body.update(over)
    return review_tests(TestsIn.model_validate(body)).model_dump()


def sentences(answer: dict) -> list[str]:
    return [
        *(problem["says"] for problem in answer["problems"]),
        *answer["ask_the_po"],
    ]


# ── 1. QA-Genius does not read its own explanation as a rule ────────────────


def test_the_copied_back_context_states_two_limits_not_three():
    rules = limit_rules(with_context([], COPIED_BACK))
    assert len(rules) == 2
    assert {rule.phrase for rule in rules} == {
        "more than $50.00",
        "greater than $20.00",
    }
    assert not any("5000" in rule.value for rule in rules)


def test_every_quoted_phrase_is_a_slice_of_the_text_it_came_from():
    for rule in limit_rules(with_context([], COPIED_BACK)):
        assert rule.phrase.lower() in COPIED_BACK.lower()


def test_the_cap_explanation_on_its_own_states_no_rule_at_all():
    explanation = "The $50 cap starts at a $500 order (10% of $500 = $50)."
    assert limit_rules(with_context([], explanation)) == []


# ── 2. a test is weighed against the criteria it names ──────────────────────


def test_no_test_is_told_it_cannot_pass_with_the_explanation_in_the_context():
    answer = reviewed(context=COPIED_BACK)
    said = " ".join(sentences(answer))
    assert "can't pass as written" not in said
    for case_id in ("TC-11", "TC-12", "TC-21"):
        assert case_id not in said


def test_a_test_that_names_a_criterion_with_no_limit_is_weighed_against_none():
    criteria = number_criteria(
        [
            "Given the goods subtotal is more than $20.00 When a valid code is "
            "entered Then the discount is applied",
            "Given one code is applied When a second code is entered Then it "
            "is refused",
        ]
    )
    one = case(
        case_id="TC-11",
        traceability="AC-2",
        title="A second code is refused",
        steps=["Enter the code SAVE10", "Enter the code SPRING"],
        test_data="subtotal $5.00, codes SAVE10 then SPRING",
        expected_result="The first code is still applied and the second is refused",
    )
    assert precondition_notes(with_context(criteria, COPIED_BACK), [one]) == []


def test_a_test_that_names_nothing_is_still_weighed_against_the_context():
    """The real catch: a $10 cart against a context that needs over $20."""
    one = case(
        case_id="TC-30",
        traceability="",
        tags=[],
        title="A code on a small cart",
        steps=["Enter the code SAVE10"],
        test_data="subtotal $10.00, code SAVE10",
        expected_result="The discount is applied and the order total drops",
    )
    notes = precondition_notes(
        with_context([], "Eligibility: orders over $20.00 get the discount."), [one]
    )
    assert any("TC-30" in note and "can't pass as written" in note for note in notes)


# ── 3. rounding ─────────────────────────────────────────────────────────────


def test_a_test_is_never_compared_with_itself_and_the_cap_comes_first():
    one = case(
        case_id="TC-06",
        traceability="AC-4",
        title="Ten per cent of $500.10",
        steps=["Enter the code SAVE10"],
        test_data="subtotal $500.10, code SAVE10",
        expected_result=(
            "The page shows a discount line of -$50.00 (10% would be $50.01) "
            "and an order total of $450.10."
        ),
    )
    assert rounding_notes([one], [Decimal("50.00")]) == []
    assert not any("TC-06 expects" in note for note in rounding_notes([one], []))


def test_two_different_tests_that_round_the_cent_differently_still_fire():
    """The original real catch, from the docstring of rounding_notes."""
    cases = [
        case(
            case_id=f"TC-0{at}",
            traceability="AC-1",
            title="A 15% code on a $59.99 cart",
            steps=["Enter the code SAVE15"],
            test_data="subtotal $59.99, 15% code",
            expected_result=f"The discount line reads -${amount}.",
        )
        for at, amount in ((1, "8.99"), (2, "9.00"))
    ]
    notes = rounding_notes(cases, [])
    assert len(notes) == 1
    assert "TC-01" in notes[0] and "TC-02" in notes[0]


# ── 4. the words that make the difference ───────────────────────────────────


def test_a_conflict_quotes_the_words_on_both_sides_and_never_twice_the_same():
    criteria = number_criteria(
        [
            "Given the goods subtotal is $100.00 When a valid code is entered "
            "Then the discount is applied",
            "Given orders of $500.00 or more Then the full $50 off is applied",
        ]
    )
    context = "On this shop, orders over $500.00 get the full $50 off."
    found = [
        one.text
        for one in limit_findings(with_context(criteria, context), [])
        if "$500.00" in one.text
    ]
    assert found, "the two readings of $500.00 are no longer reported"
    assert any('"$500.00 or more"' in one for one in found)
    assert any('"over $500.00"' in one for one in found)
    for note in found:
        quotes = note.split('"')[1::2]
        assert len(set(quotes)) == len(quotes), note


# ── 5. mistakes and decisions go to different places ────────────────────────


def test_a_test_that_cannot_pass_is_a_problem_and_never_a_question():
    criteria = number_criteria(
        [
            "Given the goods subtotal is over $20.00 When a valid code is "
            "entered Then the discount is applied"
        ]
    )
    one = case(
        case_id="TC-31",
        traceability="AC-1",
        title="A code on a small cart",
        steps=["Enter the code SAVE10"],
        test_data="subtotal $5.00, code SAVE10",
        expected_result="The discount is applied and the order total drops",
    )
    found = [
        note for note in limit_findings(criteria, [one]) if "TC-31" in note.text
    ]
    assert found, "the test that cannot pass is no longer reported"
    assert found[0].kind == "test_mistake"
    assert found[0].tests == ("TC-31",)
    assert found[0].criteria == ("AC-1",)


def test_over_mcp_a_test_that_cannot_pass_is_high_and_kind_wrong():
    saved = run()
    criteria = [dict(one) for one in saved["criteria"]]
    # AC-2 states the limit here, and TC-03 is the test that names AC-2.
    criteria[1]["text"] = (
        "Given the goods subtotal is over $20.00 When the shopper enters a "
        "valid code Then the discount is applied"
    )
    cases = [dict(one) for one in saved["test_cases"]]
    # A $5 cart under a rule that needs over $20 cannot pass, whatever the
    # code does. That is a mistake in the test, not a question for anybody.
    for one in cases:
        if one["id"] == "TC-03":
            one["test_data"] = "subtotal $5.00, code SAVE10"
            one["steps"] = ["Put $5.00 of goods in the cart", "Enter the code SAVE10"]
            one["expected"] = "The discount is applied and the order total drops."
    answer = reviewed(criteria=criteria, test_cases=cases)
    broken = [
        problem for problem in answer["problems"] if "TC-03" in problem["says"]
    ]
    assert broken, "the test that cannot pass is no longer a problem"
    assert broken[0]["level"] == "high"
    assert broken[0]["kind"] == "wrong"
    assert broken[0]["says"] not in answer["ask_the_po"]


def test_the_same_sentence_is_never_both_a_problem_and_a_question():
    answer = reviewed(context=COPIED_BACK)
    said = {problem["says"] for problem in answer["problems"]}
    assert not (said & set(answer["ask_the_po"]))


def test_the_run_as_it_was_sent_still_has_nothing_to_fix():
    """The final clean round of 2026-12-16. This must not regress."""
    answer = reviewed()
    assert answer["summary"].startswith("nothing to fix")
    assert answer["problems"] == []
    assert answer["ask_the_po"] == []
