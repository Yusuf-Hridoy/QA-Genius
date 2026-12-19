"""Round two: what the demo was still getting wrong.

Each of these was seen in a browser on the live demo. They are all one
fault in two parts — a page working something out for itself, and a number
that was true of a different list.
"""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from qagenius.demo_set import demo_acceptances, demo_review, demo_risks, demo_ship
from qagenius.services.story_counts import counts_for

client = TestClient(main.app)
ROOT = Path(__file__).resolve().parents[1]


# ---------- A1: the demo's test cases are on the page ----------


def test_the_demo_test_cases_all_draw() -> None:
    """Step 3 was a header over an empty page in the demo."""
    run = client.get("/demo/run").json()
    drawn = client.post("/requirements/test-cases/render", json=run["test_cases"]).text
    for case in run["test_cases"]["result"]["test_cases"]:
        assert case["id"] in drawn, case["id"]
    assert drawn.count("tc-row-card") == run["counts"]["test_cases"]


def test_a_case_missing_its_optional_fields_still_draws() -> None:
    """test_data and bdd_scenario are optional, and a card must survive
    both being absent rather than taking the page down with it."""
    run = client.get("/demo/run").json()
    payload = json.loads(json.dumps(run["test_cases"]))
    for case in payload["result"]["test_cases"]:
        case.pop("test_data", None)
        case.pop("bdd_scenario", None)
    answer = client.post("/requirements/test-cases/render", json=payload)
    assert answer.status_code == 200
    assert "TC-001" in answer.text


# ---------- A2: one number for high risks without a test ----------


def test_an_accepted_high_risk_is_not_an_open_one() -> None:
    """Risks showed a red "2 high risks have no test" while Ship check said
    those same two were accepted in writing. Both were counting truly; they
    were counting different things."""
    counts = counts_for(
        test_cases=list(demo_review().suite.test_cases),
        risks=demo_risks(),
        acceptances=dict(demo_acceptances()),
    )
    assert counts["high_untested"] == 2
    assert counts["high_untested_open"] == 0


def test_the_demo_has_nothing_open_for_the_risk_desk_to_shout_about() -> None:
    run = client.get("/demo/run").json()
    assert run["counts"]["high_untested_open"] == 0
    # And Ship check agrees, which is the whole point.
    risks = [one for one in demo_ship().items if one.id == "risks"][0]
    assert risks.status == "accepted"


def test_the_risk_desk_counts_the_same_as_ship_check() -> None:
    body = client.post("/risks/example").text
    found = json.loads(body.split('id="run-counts">')[1].split("<")[0])
    assert found["high_untested"] == 2
    assert found["high_untested_open"] == 0


# ---------- A4: the four words, and no others ----------


GONE = (
    "Matches your latest story",
    "Matches your latest work",
    "Matches your work",
    "built just now",
    "Up to date with your latest work",
    "Not built yet",
)


@pytest.mark.parametrize("words", GONE)
def test_the_old_freshness_words_are_gone(words) -> None:
    """Four words say the state of a step. These were five more ways of
    saying three of them, in three different places."""
    left = []
    for folder, pattern in (
        (ROOT / "qagenius" / "templates", "*.html"),
        (ROOT / "public", "*.js"),
    ):
        for path in sorted(folder.glob(pattern)):
            if words in path.read_text(encoding="utf-8"):
                left.append(str(path.relative_to(ROOT)))
    assert left == [], words


# ---------- A5: the demo is not an F ----------


def test_the_demo_earns_a_b_or_a_c() -> None:
    """An F is the first thing a visitor sees, and it reads as a broken
    product rather than a story with one open question."""
    from qagenius.ship_grade import grade_for

    decision = demo_ship()
    assert decision.verdict == "ship_with_risks"
    grade = grade_for(decision)
    assert grade.letter[0] in {"B", "C"}, grade.letter
    # Every check the demo has an answer for has to have been handed in.
    # A check that did not run scores 0 of 2, and two of those were the
    # whole of the difference between an F and this.
    not_run = [one.id for one in decision.items if one.status == "not_checked"]
    assert not_run == [], not_run


def test_the_demo_leaves_two_honest_things_open() -> None:
    """The boundary the two readers read differently, and the one run that
    has to be done by hand."""
    from qagenius.mcp_server.tools import _path_to_ready

    decision = demo_ship()
    open_rows = [one.id for one in decision.items if one.status == "warn"]
    assert open_rows == ["duel", "matrix"], open_rows
    steps = _path_to_ready(decision)
    assert len(steps) <= 3, steps


# ── B1: one header row, and the demo is nobody's draft ──────────────────


def test_a_step_page_names_its_story_once() -> None:
    """A step page used to say "AUR-14" three times: in the header row, in
    a chip beside the title, and in the eyebrow under it."""
    for url, words in (
        ("/requirements/story", "Step 1 of 6 · Story"),
        ("/requirements/criteria", "Step 2 of 6 · Criteria"),
        ("/requirements/test-cases", "Step 3 of 6 · Test cases"),
        ("/risks", "Step 4 of 6 · Risks"),
        ("/requirements/matrix", "Step 5 of 6 · Matrix"),
        ("/ship", "Step 6 of 6 · Ship check"),
    ):
        body = client.get(url).text
        assert body.count('id="step-head-story"') == 1, url
        assert 'id="page-eyebrow"' not in body, url
        assert body.count(words) == 1, url


def test_the_demo_report_shows_no_draft_chip() -> None:
    """The demo is never saved, so calling it a draft sends a reader
    looking for it in My stories, where it will never be."""
    example = client.post("/ship/example").text
    assert ">Draft<" not in example
    assert "AUR-14" in example
    # A real run still says what its story's status is.
    mine = client.post(
        "/ship/report",
        json={
            "story": "As a shopper, I want a coupon so that I pay less.",
            "story_label": "AUR-14",
            "story_status": "draft",
        },
    ).text
    assert ">Draft<" in mine
