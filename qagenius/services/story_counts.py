"""Every count a page shows, worked out once.

The audit found the same story carrying different numbers on different
pages: Risk radar said "2 high risks have no test" while My stories said 1,
a header said "0 test cases" beside risks naming TC-003 to TC-010, and the
Overview badge said 7 above a list of 3. Each page was counting for itself.

Nothing counts for itself now. The server works the counts out here, sends
them with the answer, and the browser reads them back out of the run.
"""

from __future__ import annotations

from qagenius.models import RiskAnalysis, TestCase
from qagenius.risk_radar import score_risks
from qagenius.test_cases import Criterion

# A risk nothing reaches at all, and a risk whose only test does something
# else. They are different words on the page and different numbers here.
NO_TEST = "none"
CHECK_THE_TEST = "weak"


def unclear_words(story_check: dict | None) -> list[str]:
    """The unclear words a Story check found, each one once.

    The same word can come back twice -- once for each sentence it spoils --
    and counting the list gave "4 unclear words" above three of them.
    """
    found: list[str] = []
    for one in (story_check or {}).get("vague_phrases") or []:
        word = str((one or {}).get("phrase") or "").strip()
        key = word.lower()
        if word and key not in {said.lower() for said in found}:
            found.append(word)
    return found


def counts_for(
    story: str = "",
    criteria: list[Criterion] | None = None,
    test_cases: list[TestCase] | None = None,
    risks: RiskAnalysis | None = None,
    story_check: dict | None = None,
    acceptances: dict[str, dict[str, str]] | None = None,
) -> dict[str, int]:
    """Every number a page is allowed to show about this run."""
    cases = list(test_cases or [])
    counts = {
        "criteria": len(criteria or []),
        "test_cases": len(cases),
        "unclear_words": len(unclear_words(story_check)),
        "risks": 0,
        "high_risks": 0,
        "high_untested": 0,
        "high_untested_open": 0,
        "risks_check_test": 0,
    }
    if risks is None:
        return counts
    report = score_risks(risks, cases)
    written = set(acceptances or {})
    untested = [
        one
        for one in report.risks
        if one.level == "high" and one.coverage == NO_TEST
    ]
    counts["risks"] = len(report.risks)
    counts["high_risks"] = sum(1 for one in report.risks if one.level == "high")
    counts["high_untested"] = len(untested)
    # A risk somebody accepted in writing, with an owner and a review date,
    # is a decision already taken. The risk desk shouted "2 high risks have
    # no test" in red beside a Ship check row that read "accepted": both
    # were counting truly, and they were counting different things.
    counts["high_untested_open"] = sum(
        1 for one in untested if str(one.risk.id or "") not in written
    )
    counts["risks_check_test"] = sum(
        1 for one in report.risks if one.coverage == CHECK_THE_TEST
    )
    return counts
