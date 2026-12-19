"""One demo story, loaded once, used by every desk.

Each desk used to carry its own sample: a lockout story on Story check, a
photo story on Test cases, a login story on the matrix. A reader who pressed
"Load example" twice saw two different products, and no number on one page
answered for a number on another.

There is one set now, the Aurora coupon story, and the rule that keeps it
honest is that only the AI-only parts are stored. The story check, the
two-reader reading and the automation script are saved answers, because no
code can work those out. The risks, the matrix and the ship check are worked
out at load time by the same services the real desks use, so the demo's
numbers cannot disagree with each other.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from qagenius.models import (
    AutomationScript,
    DuelComparison,
    DuelFork,
    DuelSummary,
    Interpretation,
    RiskAnalysis,
    TestCase,
    TestCaseList,
    TestSuiteSummary,
)
from qagenius.pairwise import Factor, Rule
from qagenius.test_cases import Criterion

DEMO_DIR = Path(__file__).parent / "samples" / "demo"
# The label the demo carries everywhere, so a reader can tell it from a story
# of their own at a glance.
DEMO_LABEL = "AUR-14"


def _read(name: str) -> dict:
    with open(DEMO_DIR / name, encoding="utf-8") as handle:
        return json.load(handle)


@dataclass(frozen=True)
class DemoStory:
    """The demo's inputs. Everything else is worked out from these."""

    label: str
    story_type: str
    story: str
    context: str
    criteria: list[Criterion]
    test_cases: TestCaseList

    @property
    def criteria_text(self) -> list[str]:
        return [one.text for one in self.criteria]

    @property
    def cases(self) -> list[TestCase]:
        return list(self.test_cases.test_cases)


def _summary(count: int) -> TestSuiteSummary:
    """A summary nothing reads: every count a page shows is recomputed."""
    return TestSuiteSummary(
        total_generated=count,
        category_breakdown=[],
        priority_breakdown=[],
        automation_coverage_potential="",
        coverage_gaps=[],
        recommendations=[],
    )


@lru_cache(maxsize=1)
def demo_story() -> DemoStory:
    """The story, its context, its criteria and its tests."""
    story = _read("story.json")
    criteria = [
        Criterion(id=str(one["id"]), text=str(one["text"]))
        for one in _read("criteria.json")["criteria"]
    ]
    cases = [
        TestCase.model_validate(one) for one in _read("test_cases.json")["test_cases"]
    ]
    return DemoStory(
        label=str(story.get("label") or DEMO_LABEL),
        story_type=str(story.get("story_type") or "User story"),
        story=str(story["story"]),
        context=str(story.get("context") or ""),
        criteria=criteria,
        test_cases=TestCaseList(test_cases=cases, summary=_summary(len(cases))),
    )


@lru_cache(maxsize=1)
def demo_risks() -> RiskAnalysis:
    """The risks as the team wrote them. The scoring is done by code.

    The last two are the classics a senior tester would add, written down
    here rather than appearing out of nowhere on one page and not another.
    """
    return RiskAnalysis.model_validate(
        {"failure_modes": _read("risks.json")["failure_modes"]}
    )


@lru_cache(maxsize=1)
def demo_acceptances() -> dict[str, dict[str, str]]:
    """The risks the demo team signed off, with the reason and the date.

    Two high risks have no test, and nobody is pretending otherwise: they
    are accepted in writing, which is what "Release with known risks" means.
    """
    return dict(_read("risks.json").get("accepted") or {})


@lru_cache(maxsize=1)
def demo_matrix() -> tuple[list[Factor], list[Rule], dict[str, str]]:
    """The factors, what cannot go with what, and why each factor is there."""
    saved = _read("matrix.json")
    factors = [
        Factor(name=str(one["name"]), values=tuple(str(v) for v in one["values"]))
        for one in saved["factors"]
    ]
    rules = [Rule(**one) for one in saved.get("rules", [])]
    return factors, rules, dict(saved.get("reasons", {}))


@lru_cache(maxsize=1)
def demo_story_check() -> dict:
    """The saved Story check answer for this exact story."""
    return _read("story_check.json")


@lru_cache(maxsize=1)
def demo_duel() -> tuple[Interpretation, Interpretation, DuelComparison]:
    """The saved two-reader answer for this exact story."""
    saved = _read("duel.json")
    return (
        Interpretation.model_validate(saved["reading_a"]),
        Interpretation.model_validate(saved["reading_b"]),
        DuelComparison.model_validate(saved["comparison"]),
    )


@lru_cache(maxsize=1)
def demo_automation() -> tuple[AutomationScript, list[str]]:
    """The saved automation script, and the tests it was written for."""
    saved = _read("automation.json")
    return (
        AutomationScript.model_validate(saved["script"]),
        [str(one) for one in saved["selected_ids"]],
    )


# ──────────────────────────────────────────────────────────────────────────
# Worked out, never stored
#
# Risks, matrix and ship check come out of the same services the real desks
# run. Storing them would let the demo's numbers drift apart from each other,
# which is the thing this whole set exists to stop.
# ──────────────────────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def demo_review():
    """The demo suite as the Test cases desk reads it, Principal QA included."""
    from qagenius.services.test_review import review_tests

    story = demo_story()
    return review_tests(
        story.story, story.context, story.criteria, story.test_cases
    )


@lru_cache(maxsize=1)
def demo_plan():
    """The demo matrix as the Matrix desk plans it."""
    from qagenius.services.matrix_plan import plan_matrix

    factors, rules, _ = demo_matrix()
    return plan_matrix(factors, rules)


@lru_cache(maxsize=1)
def demo_ship():
    """The demo's release decision, worked out from the demo's own inputs.

    Every check the demo has an answer for is handed in, because a check
    that did not run scores 0 of 2 and drags the letter down for no reason
    a reader can see. The demo had six of seven answers and still showed an
    F, which reads as a broken product rather than a story with one open
    question.
    """
    from qagenius.models import AmbiguityAnalysis
    from qagenius.services.release_decision import decide_release
    from qagenius.ship_check import MatrixRun, ShipInputs

    story = demo_story()
    plan = demo_plan()
    factors, _, _ = demo_matrix()
    _, _, comparison = demo_duel()
    script, selected = demo_automation()
    agreed = len(comparison.agreements)
    total = agreed + len(comparison.forks)
    return decide_release(
        ShipInputs(
            duel=DuelSummary(
                agreement_pct=100 if not total else round(100 * agreed / total),
                forks=[
                    DuelFork(topic=one.topic, severity=one.severity)
                    for one in comparison.forks
                ],
            ),
            automation_script=script,
            automation_selected_ids=list(selected),
            story=story.story,
            context=story.context,
            criteria=story.criteria_text,
            story_analysis=AmbiguityAnalysis.model_validate(
                demo_story_check()["result"]
            ),
            test_cases=demo_review().suite,
            risk_analysis=demo_risks(),
            risk_acceptances=dict(demo_acceptances()),
            matrix=MatrixRun(
                runs=len(plan.runs),
                valid_pairs=plan.pairs_possible,
                covered_pairs=plan.pairs_covered,
                manual_only=plan.manual_only,
                factors=[one.name for one in factors],
            ),
        )
    )


def demo_counts() -> dict[str, int]:
    """Every number the demo is allowed to show, from the one counter."""
    from qagenius.services.story_counts import counts_for

    story = demo_story()
    return counts_for(
        story.story,
        story.criteria,
        list(demo_review().suite.test_cases),
        demo_risks(),
        demo_story_check()["result"],
        acceptances=dict(demo_acceptances()),
    )
