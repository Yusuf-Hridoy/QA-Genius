"""The demo is one story, and every part of it has to agree with the rest.

Each desk used to carry its own sample, so "Load example" showed a lockout
story on one page and a photo story on the next. There is one set now, and
these are the rules that keep it honest.
"""

import pytest

from qagenius.demo_set import (
    DEMO_LABEL,
    demo_automation,
    demo_counts,
    demo_duel,
    demo_plan,
    demo_review,
    demo_risks,
    demo_ship,
    demo_story,
    demo_story_check,
)
from qagenius.risk_radar import risk_tags, score_risks
from qagenius.services.story_counts import unclear_words


def test_the_demo_is_the_aurora_coupon_story():
    story = demo_story()
    assert story.label == DEMO_LABEL
    assert len(story.criteria) == 8
    # Twelve: the ten the demo started with, plus the second test AC-4 and
    # AC-5 each needed before "How well tested" would call them covered.
    assert len(story.cases) == 12


def test_every_test_names_a_criterion_that_exists():
    story = demo_story()
    known = {one.id for one in story.criteria}
    for case in story.cases:
        named = {
            part.strip() for part in str(case.traceability or "").split(",")
        }
        assert named, f"{case.id} names no criterion"
        assert named <= known, f"{case.id} names {named - known}"


def test_every_criterion_has_at_least_one_test():
    story = demo_story()
    covered = {
        part.strip()
        for case in story.cases
        for part in str(case.traceability or "").split(",")
    }
    for one in story.criteria:
        assert one.id in covered, f"{one.id} has no test"


def test_every_risk_tag_names_a_risk_that_exists():
    known = {str(one.id).upper() for one in demo_risks().failure_modes}
    for case in demo_story().cases:
        for tag in risk_tags(case):
            assert tag in known, f"{case.id} is tagged for {tag}, which is not a risk"


def test_every_risk_claims_a_test_that_exists():
    ids = {str(one.id) for one in demo_story().cases}
    for risk in demo_risks().failure_modes:
        for claim in risk.covered_by:
            assert claim in ids, f"{risk.id} claims {claim}, which is not a test"


def test_the_senior_tester_finds_nothing_high_in_the_demo():
    review = demo_review().review
    assert [one.text for one in review.findings if one.kind == "test_mistake"] == []


def test_the_demo_ships_with_known_risks(capsys):
    from qagenius.services.release_decision import release_grade

    report = demo_ship()
    grade = release_grade(report)
    with capsys.disabled():
        print(
            f"\n  demo ship check: {report.verdict} · grade {grade.letter} "
            f"({grade.points} of {grade.max_points} points, "
            f"{grade.not_done} not done)"
        )
    assert report.verdict == "ship_with_risks"


def test_the_demo_matrix_has_one_run_nobody_can_automate():
    plan = demo_plan()
    assert plan.manual_only == 1
    manual = [one.values for one in plan.runs if one.manual_only]
    assert manual == [{"Browser": "Firefox", "Device": "Phone"}]


def test_every_unclear_word_is_a_word_in_the_story():
    story = demo_story()
    said = f"{story.story} {story.context}".lower()
    for word in unclear_words(demo_story_check()["result"]):
        assert word.lower() in said, f"{word!r} is not in the story"


def test_the_story_check_and_the_two_reader_agree_on_their_numbers():
    """One run said "within 10 seconds" on one page and 60 on the next."""
    _, _, comparison = demo_duel()
    said = {
        str(one.get("phrase") or "").strip().lower():
            str(one.get("replacement") or "").strip().lower()
        for one in demo_story_check()["result"]["vague_phrases"]
    }
    for fork in comparison.forks:
        phrase = str(fork.source_phrase or "").strip().lower()
        if phrase not in said:
            continue
        assert str(fork.suggested_rewrite or "").strip().lower() == said[phrase], (
            f"the two readers disagree about {phrase!r}"
        )


def test_the_demo_story_check_is_about_this_story():
    saved = demo_story_check()
    assert saved["form"]["user_story"] == demo_story().story
    assert saved["form"]["context"] == demo_story().context


def test_the_automation_names_tests_the_demo_really_has():
    _, selected = demo_automation()
    ids = {one.id for one in demo_story().cases}
    assert set(selected) <= ids
    script, _ = demo_automation()
    for one in selected:
        assert one in script.test_code


def test_every_number_the_demo_shows_comes_from_one_counter():
    counts = demo_counts()
    report = score_risks(demo_risks(), list(demo_review().suite.test_cases))
    assert counts["criteria"] == len(demo_story().criteria)
    assert counts["test_cases"] == len(demo_review().suite.test_cases)
    assert counts["risks"] == len(report.risks)
    assert counts["unclear_words"] == 0


@pytest.mark.parametrize(
    "name",
    [
        "story.json",
        "criteria.json",
        "test_cases.json",
        "risks.json",
        "matrix.json",
        "story_check.json",
        "duel.json",
        "automation.json",
    ],
)
def test_the_demo_folder_holds_every_file(name):
    from qagenius.demo_set import DEMO_DIR

    assert (DEMO_DIR / name).is_file()
