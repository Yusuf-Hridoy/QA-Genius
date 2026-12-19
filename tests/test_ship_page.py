"""The Ship check page and its result card: what a reader actually sees."""

import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from qagenius import llm

client = TestClient(main.app)


def open_page(path: str):
    """An example is asked for with POST, so no reader's URL can carry one."""
    return client.post(path) if "/example" in path else client.get(path)
ROOT = Path(__file__).resolve().parent.parent

REASON = "Behind a feature flag for internal users until the shared counter lands."


@pytest.fixture(autouse=True)
def no_ai(monkeypatch):
    def _never(*args, **kwargs):
        raise AssertionError("Ship check must not call the AI")

    monkeypatch.setattr(llm, "generate_json", _never)


def sample() -> dict:
    with open("qagenius/samples/ship_check.json", encoding="utf-8") as f:
        return json.load(f)


def post(body: dict) -> str:
    return client.post("/ship/report", content=json.dumps(body)).text


_PIECE = re.compile(r'<(?:div class="check-row"|li class="path-step")')


def blocks(text: str) -> list[str]:
    """One piece of markup per check on the page.

    A check shows up as a row in All checks and, when something has to be
    done about it, again as a step in Path to Ready. Each piece runs to
    the start of the next one.
    """
    starts = [m.start() for m in _PIECE.finditer(text)] + [len(text)]
    return [text[one:nxt] for one, nxt in zip(starts, starts[1:])]


# ---------- the shell ----------


def test_the_page_loads_its_own_script_and_nothing_else_new():
    body = client.get("/ship").text
    assert '<script src="/ship_check.js" defer></script>' in body
    assert 'id="ship-root"' in body
    assert 'id="ship-output"' in body


def test_the_script_is_served():
    assert client.get("/ship_check.js").status_code == 200


# ---------- the verdict banner ----------


@pytest.mark.parametrize(
    "tone,label",
    [("bad", "Not ready"), ("warn", "Release with known risks"), ("ok", "Ready to release")],
)
def test_the_banner_tone_matches_the_verdict(tone, label):
    body = sample()
    if tone == "warn":
        body["acceptances"] = {"risks": REASON}
    if tone == "ok":
        for case in body["test_cases"]["result"]["test_cases"]:
            if case["id"] == "TC-001":
                case["tags"].append("risk:R1")
        body["duel_summary"] = {"agreement_pct": 95, "forks": []}
        body["test_cases"]["criteria"] = body["test_cases"]["criteria"][:2]
    text = post(body)
    assert f"ship-banner ship-{tone}" in text
    assert label in text


def test_the_banner_says_in_one_line_whether_everything_ran():
    """Five numbers over the fold was a scoreboard. The letter keeps one
    line; the arithmetic sits behind How it's worked out."""
    body = client.post("/ship/example").text
    assert "All checks ran" in body
    assert "7 of 7 checks ran" in body
    assert body.index("All checks ran") < body.index("7 of 7 checks ran")


# ---------- the rows ----------


def test_a_pass_row_carries_no_accept_button():
    rows = blocks(client.post("/ship/example").text)
    passing = [row for row in rows if 'data-status="pass"' in row]
    assert passing
    assert all("Accept this risk and say why" not in row for row in passing)


def test_a_warn_row_carries_no_accept_button():
    rows = blocks(client.post("/ship/example").text)
    warning = [row for row in rows if 'data-status="warn"' in row]
    assert warning
    assert all("Accept this risk and say why" not in row for row in warning)


def test_a_fail_row_carries_the_accept_form():
    rows = blocks(post(sample()))
    failing = [row for row in rows if 'class="ship-accept-form"' in row][0]
    assert "Accept this risk and say why" in failing
    assert "Accept this risk and say why" in failing
    assert 'class="ship-accept-form"' in failing
    assert 'minlength="10"' in failing and 'maxlength="300"' in failing


def test_an_accepted_row_shows_the_note_and_a_way_back():
    body = sample()
    body["acceptances"] = {"risks": REASON}
    text = post(body)
    assert f"<em>Accepted: {REASON}</em>" in text
    # The way back out of an acceptance is the same word on both desks.
    assert "ship-unaccept" in text and ">Remove<" in text


def test_a_script_tag_in_a_reason_shows_as_text():
    body = sample()
    body["acceptances"] = {"risks": "<script>alert(1)</script> shipping anyway"}
    text = post(body)
    assert "<script>alert(1)</script>" not in text
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in text


def test_details_are_a_disclosure_not_a_wall_of_text():
    body = client.post("/ship/example").text
    assert '<details class="ship-details">' in body
    # The two-reader row's one fork is what the demo has left to settle.
    assert "Whether exactly $20.00 qualifies" in body


# ---------- the buttons ----------


def test_the_report_offers_copy_and_print():
    body = client.post("/ship/example").text
    assert 'id="ship-copy-md"' in body
    assert 'id="ship-print"' in body


def test_the_markdown_block_holds_the_whole_report():
    body = client.post("/ship/example").text
    markdown = json.loads(
        body.split('id="ship-md">', 1)[1].split("</script>", 1)[0]
    )
    assert "# Ship check" in markdown
    assert "## Details" in markdown


def test_the_print_stylesheet_hides_the_chrome():
    css = client.get("/style.css").text
    assert "@media print" in css
    assert ".ship-print" in css


# ---------- the promise on the page ----------


def test_the_result_repeats_that_nothing_left_the_browser():
    body = client.post("/ship/example").text
    assert "Nothing was sent to an AI" in body


# ---------- getting here from the other desks ----------


def test_the_sidebar_offers_ship_check_last():
    body = client.get("/ship").text
    assert 'href="/ship"' in body
    assert body.index('href="/risks"') < body.index('href="/ship"')


def test_the_sidebar_does_not_offer_performance():
    body = client.get("/").text
    assert 'href="/performance"' not in body
    assert "Performance" not in body


def test_the_home_page_sends_you_to_ship_check():
    body = client.get("/").text
    assert 'class="action-card" href="/ship"' in body


def test_the_risk_result_still_links_on_to_ship_check():
    body = client.post("/risks/example").text
    assert 'class="btn ship-link" href="/ship"' in body


@pytest.mark.parametrize(
    "url",
    ["/requirements/test-cases/example", "/requirements/automation/example"],
)
def test_the_requirements_results_link_on_through_the_next_strip(url):
    """The strip carries Ship check now, with its freshness beside it."""
    body = open_page(url).text
    assert 'class="next-chip" href="/ship"' in body


def test_the_example_says_it_is_a_saved_example():
    # A saved run must never be mistaken for one the reader's own work
    # produced, and it is a whole finished run, so nothing on the page
    # should still be asking them to start one.
    body = client.post("/ship/example").text
    assert 'data-is-example="1"' in body
    assert "This is a saved example." in body


def test_a_real_report_carries_no_example_banner():
    body = client.post("/ship/report", json={}).text
    assert "This is a saved example." not in body


def test_the_example_hides_the_start_card():
    script = (ROOT / "public" / "ship_check.js").read_text(encoding="utf-8")
    # loadExample empties #ship-root before showing the saved run.
    block = script.split("function loadExample(", 1)[1].split("\n  }", 1)[0]
    assert 'byId("ship-root")' in block
    assert "textContent = \"\"" in block
