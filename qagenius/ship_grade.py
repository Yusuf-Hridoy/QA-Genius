"""One letter for a Ship check report, worked out by code.

The grade is arithmetic on checks that ran. It adds nothing to the decision
and never overrules it -- it is a shorthand for "how much of what we checked
came back fine", so a reader can compare two releases at a glance.

Three rules keep it honest:

* every check counts towards the total, and a check that did not run scores
  0 of 2. A live run graded A+ off two checks out of seven, and the letter
  read exactly like a grade earned from all seven. Not done is never fine,
  so not done is worth nothing;
* a check that cannot run from where the caller stands is left out of the
  sum altogether, named in `left_out`. The two-reader check needs an AI key
  and the website, so over MCP it is neither scored nor held against you;
* a release the rules call Not ready cannot be graded above D, whatever the
  arithmetic says. A grade that disagrees with the decision is worse than
  no grade at all.
"""

from __future__ import annotations

from dataclasses import dataclass

from qagenius.ship_check import ShipReport

# What one check is worth. A check nobody ran is not in here at all.
POINTS = {"pass": 2, "warn": 1, "accepted": 1, "fail": 0}
MOST_PER_CHECK = 2

# The same words the page uses for a status, so the explanation reads like
# the row it explains.
WORDS = {
    "pass": "fine",
    "warn": "check this",
    "accepted": "accepted",
    "fail": "needs fixing",
}

# Band floors, best first.
BANDS = (("A", 90), ("B", 80), ("C", 70), ("D", 60))
CAP_LETTER = "D"
CAP_LINE = "Capped at D or below because the decision is Not ready."
# What a check that did not run is worth, said in the same shape as the rest.
NOT_DONE_LINE = "{title}: not done yet (0 of {most})"


@dataclass(frozen=True)
class Grade:
    letter: str          # "A+", "A", "A-", ... "F"
    points: int
    max_points: int
    percent: int
    capped: bool         # True when lowered because the decision is "Not ready"
    lines: list[str]     # plain-words explanation, one line per check
    # Counted checks that did not run. Each one scored 0 of 2.
    not_done: int = 0
    # The one sentence that goes under the letter on the page. A letter with
    # no arithmetic beside it is a letter nobody can argue with.
    reason: str = ""


def letter_for(percent: int) -> str:
    """The band, and where in the band: top third is +, bottom third is -."""
    for letter, floor in BANDS:
        if percent >= floor:
            inside = percent - floor
            if inside >= 7:
                return letter + "+"
            if inside >= 3:
                return letter
            return letter + "-"
    return "F"


def not_done_sentence(count: int) -> str:
    """The one line that says what the missing checks cost."""
    if count == 1:
        return "1 check not done yet counts as 0."
    return f"{count} checks not done yet count as 0."


def grade_for(report: ShipReport, left_out: frozenset[str] = frozenset()) -> Grade | None:
    """The grade for a report, or None when no check ran.

    `left_out` names checks that cannot run from this door at all. They are
    not scored and not counted, so nobody is marked down for a check they
    had no way to run.
    """
    counted = [item for item in report.items if item.id not in set(left_out or ())]
    scored = [item for item in counted if item.status in POINTS]
    if not scored:
        return None

    missed = [item for item in counted if item.status not in POINTS]
    points = sum(POINTS[item.status] for item in scored)
    max_points = len(counted) * MOST_PER_CHECK
    percent = round(points / max_points * 100)
    lines = [
        f"{item.title}: {WORDS[item.status]} "
        f"({POINTS[item.status]} of {MOST_PER_CHECK})"
        if item.status in POINTS
        else NOT_DONE_LINE.format(title=item.title, most=MOST_PER_CHECK)
        for item in counted
    ]

    letter = letter_for(percent)
    capped = False
    if report.verdict == "dont_ship" and percent >= 70:
        letter = CAP_LETTER
        capped = True
        lines.append(CAP_LINE)

    reason = f"{letter} — {points} of {max_points} points."
    if missed:
        reason += f" {not_done_sentence(len(missed))}"
    if capped:
        reason += f" {CAP_LINE}"

    return Grade(
        letter=letter,
        points=points,
        max_points=max_points,
        percent=percent,
        capped=capped,
        lines=lines,
        reason=reason,
        not_done=len(missed),
    )
