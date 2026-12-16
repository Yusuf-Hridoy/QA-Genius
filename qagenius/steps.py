"""The six steps, named once.

The path used to have four steps on the Requirements stepper, four
different ones on the Overview, and names in the sidebar ("The quality
desks", "Requirements", "Risk radar") that matched neither. A reader could
not tell where they were or what came next.

One list now. Every stepper, the sidebar, the page eyebrow and the bottom
bar read it, so a step is called the same thing wherever it appears.
"""

from __future__ import annotations

from dataclasses import dataclass

# Automation is not a step. It is a thing you do with the test cases you
# picked, reached by a button on step 3, and it says so in its own header.
AUTOMATION_PATH = "/requirements/automation"


@dataclass(frozen=True)
class Step:
    number: int
    id: str
    name: str
    path: str
    # Which part of the run has to exist before this step can show anything.
    needs: str
    # The step's own AI action, when it has one, and the words on it.
    ai_action: str = ""


STEPS: tuple[Step, ...] = (
    Step(1, "story", "Story", "/requirements/story", "story", "Check story"),
    Step(2, "criteria", "Criteria", "/requirements/criteria", "criteria", ""),
    Step(
        3,
        "test_cases",
        "Test cases",
        "/requirements/test-cases",
        "test_cases",
        "Write my own",
    ),
    Step(4, "risks", "Risks", "/risks", "test_cases"),
    Step(5, "matrix", "Matrix", "/requirements/matrix", "story"),
    Step(6, "ship", "Ship check", "/ship", "story"),
)

TOTAL = len(STEPS)
BY_NUMBER = {one.number: one for one in STEPS}
BY_ID = {one.id: one for one in STEPS}


def step_context(number: int) -> dict:
    """What a step page needs to draw its header and its bottom bar."""
    here = BY_NUMBER[number]
    return {
        "step": number,
        "step_total": TOTAL,
        "step_name": here.name,
        "step_id": here.id,
        "step_ai_action": here.ai_action,
        "step_back": BY_NUMBER.get(number - 1),
        "step_next": BY_NUMBER.get(number + 1),
        "eyebrow": f"Step {number} of {TOTAL} · {here.name}",
    }
