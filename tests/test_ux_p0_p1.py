"""The rules the UX pass put in place, read from what the server sends.

Each of these was a thing the app told a reader that was not true: a step
ticked because of where it sat in a list, a number counted twice by two
pages that disagreed, an AI button that looked ready with no key behind it.
"""

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from qagenius.steps import STEPS

client = TestClient(main.app)
ROOT = Path(__file__).resolve().parents[1]

STEP_PATHS = [one.path for one in STEPS]


# ---------- the server never claims a step is done ----------


@pytest.mark.parametrize("path", STEP_PATHS)
def test_no_step_is_ticked_before_the_browser_has_read_the_run(path) -> None:
    body = client.get(path).text
    steps = body[body.index('id="flow-steps"') : body.index("</ol>")]
    assert "done" not in steps
    assert steps.count("Not started") == len(STEPS)


@pytest.mark.parametrize("path", STEP_PATHS)
def test_the_old_status_words_are_gone(path) -> None:
    body = client.get(path).text
    for words in ("Matches your work", "Not built yet", "Built from an older story"):
        assert words not in body, words


@pytest.mark.parametrize("path", STEP_PATHS)
def test_every_step_carries_the_head_the_stepper_and_the_bar(path) -> None:
    body = client.get(path).text
    assert 'id="step-head"' in body
    assert 'id="flow-steps"' in body
    assert 'id="step-bar"' in body


def test_the_bar_names_the_step_either_side() -> None:
    body = client.get("/requirements/test-cases").text
    bar = body[body.index('id="step-bar"') :]
    assert "← Back: Criteria" in bar
    assert "Next: Risks →" in bar


def test_the_last_step_sends_you_back_to_what_needs_work() -> None:
    body = client.get("/ship").text
    bar = body[body.index('id="step-bar"') :]
    assert "Next:" not in bar
    assert "Back to the step that needs work" in bar


# ---------- a key is checked before the call, not after ----------


AI_FORMS = (
    ("/requirements/story", 'id="story-form"'),
    ("/bugs", 'id="bug-form"'),
    ("/insights", 'id="insights-form"'),
)


@pytest.mark.parametrize("path,marker", AI_FORMS)
def test_every_ai_form_says_it_needs_a_key(path, marker) -> None:
    body = client.get(path).text
    tag = body[body.index(marker) : body.index(">", body.index(marker))]
    assert "data-needs-key" in tag


def test_every_template_that_calls_the_ai_asks_for_a_key_first() -> None:
    """Grep rather than render: a template nobody renders here still ships."""
    missing = []
    for path in sorted((ROOT / "qagenius" / "templates").glob("*.html")):
        for line in path.read_text(encoding="utf-8").splitlines():
            if "hx-post=" not in line:
                continue
            target = re.search(r'hx-post="([^"]+)"', line).group(1)
            # /example and /report run no model and need no key.
            # A saved sample and the report run no model and need no key.
            if "/example" in target or target.endswith("/report"):
                continue
            if "/dev/" in target:
                continue
            if "data-needs-key" not in line:
                missing.append(f"{path.name}: {target}")
    assert missing == []


# ---------- one number, one place ----------


COUNTS = (
    ("/requirements/story/example", {"unclear_words"}),
    ("/requirements/test-cases/example", {"criteria", "test_cases"}),
    (
        "/risks/example",
        {
            "risks",
            "high_risks",
            "high_untested",
            "high_untested_open",
            "risks_check_test",
        },
    ),
)


@pytest.mark.parametrize("path,names", COUNTS)
def test_each_desk_sends_the_counts_it_worked_out(path, names) -> None:
    body = client.post(path).text
    block = re.search(r'id="run-counts">([^<]*)<', body)
    assert block, path
    import json

    assert set(json.loads(block.group(1))) == names


def test_a_desk_sends_no_count_it_did_not_work_out() -> None:
    """A zero from a desk that never counted would wipe out a real number."""
    body = client.post("/requirements/story/example").text
    found = re.search(r'id="run-counts">([^<]*)<', body).group(1)
    assert "risks" not in found


# ---------- the demo ----------


def test_the_demo_run_is_shaped_like_a_real_one() -> None:
    """Every part in the shape the desks themselves store.

    The criteria went out as plain strings while a real run holds
    {id, text}. Step 3 read `c.text.trim()`, threw, and drew nothing: the
    demo's Test cases page was a header over an empty page.
    """
    run = client.get("/demo/run").json()
    assert run["criteria"], "no criteria"
    for one in run["criteria"]:
        assert isinstance(one, dict), one
        assert one["id"].startswith("AC-")
        assert one["text"].strip()
    saved = run["test_cases"]
    assert set(saved) == {"result", "criteria"}
    assert saved["result"]["test_cases"]
    for case in saved["result"]["test_cases"]:
        # Every field the card reads is there, in the type the model names:
        # the card trims the strings, so a missing one is a thrown error.
        for name in ("id", "title", "category", "pre_conditions",
                     "expected_result", "priority", "traceability",
                     "automation_feasibility", "automation_effort"):
            assert isinstance(case.get(name), str), (case.get("id"), name)
        assert isinstance(case.get("steps"), list), case.get("id")
        assert all(isinstance(one, str) for one in case["steps"])
        assert isinstance(case.get("tags"), list), case.get("id")


def test_the_whole_demo_comes_in_one_request() -> None:
    answer = client.get("/demo/run")
    assert answer.status_code == 200
    run = answer.json()
    assert run["_is_example"] is True
    assert run["story_label"] == "AUR-14"
    for part in ("criteria", "test_cases", "risk_analysis", "matrix", "counts"):
        assert run[part], part


# ---------- the stylesheet ----------


def test_the_stylesheet_has_no_letters_nobody_meant() -> None:
    """A ✕ was once written into the file in another encoding and came back
    as "¹5" on the step marker of a step that cannot ship."""
    css = (ROOT / "public" / "style.css").read_text(encoding="utf-8")
    assert "¹" not in css
    assert 'content:"\\2715"' in css


def test_the_help_buttons_are_big_enough_to_press() -> None:
    css = (ROOT / "public" / "style.css").read_text(encoding="utf-8")
    rule = css[css.index(".explain-btn{") : css.index("}", css.index(".explain-btn{"))]
    assert "min-width:24px" in rule
    assert "min-height:24px" in rule
