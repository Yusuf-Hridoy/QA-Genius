# Changelog

What changed, and why it mattered. Newest first.

## Unreleased

**One demo, one path, honest status.** The app was telling readers things
that were not true, and each one came from a page working something out on
its own.

- **One demo instead of six samples.** Every desk had its own "Load
  example" and they loaded different products, so a reader comparing two
  steps was comparing two stories. One story runs the whole path now, in
  `qagenius/samples/demo/`, and the parts code can work out — risks, the
  matrix, the ship check — are worked out at load time by the same services
  the desks use rather than written down and left to drift. The demo is
  never saved: a blue banner says so, with a button to keep it as a story
  of your own.
- **Six steps, four words.** The stepper showed four steps, the Overview
  showed four different ones, and the sidebar named neither set. There are
  six now, named once in `qagenius/steps.py`, with the same header and the
  same bottom bar on each. A step is Not started, Example, Needs update or
  Up to date, decided from what the run holds — the old green tick followed
  a step's position in the list, so Story and Criteria were ticked on a page
  of a run with nothing in it.
- **Counted once, asked for first.** The same story said two high risks
  untested on one page and one on another, because each page counted its
  own list; the server counts now and the pages hand the number on. And an
  AI button with no key behind it stops the request before it leaves,
  rather than sending it, waiting, and saving a story whose check never ran.

## Earlier, unreleased

**Refusals, caps and risk tags.** A second live run on 2026-12-16 was much
better, and what was left was QA-Genius arguing with itself.

- **"No discount is applied" is a refusal.** A criterion written from the
  side where the shopper is turned away ended in a word that means yes, so
  it was read as the rule for the shoppers who are served, and it then
  argued with the criterion that says the same thing. A yes-word with a
  negative in front of it now counts as a no, and so does a message naming
  what the shopper did not meet. The outcome of a limit is read from the
  sentence that states it, so a context paragraph ending in an error
  message no longer turns every rule in it into a refusal.
- **A cap is never a rule about who qualifies.** "When 10% of the subtotal
  works out at more than $50.00, the discount is exactly $50.00" says what
  the discount comes to. It was read as a limit a test's own data could
  fall short of, and a test using exactly $50.00 was called wrong. Caps are
  found three ways now, and every question of the form "does this test's
  value meet the rule?" reads the qualifying rules alone.
- **A test can say which risk it is for.** Put `risk:R4` in a test's
  `covers` and the risk counts as tested. A claimed test also counts when
  it names the same limit value and the same expected message as the risk,
  so a risk about exactly $20.00 is no longer called a guess by the test
  written for it. The note on a claim that does not match says what is
  wrong with it rather than who made it.
- **Ship check says the same thing everywhere.** The limits somebody has to
  settle reach `ask_the_po` instead of hiding in the depth check's details,
  the depth summary agrees with its own status, and a row nobody sent
  anything for says what to send rather than which page to open.

**An honest Ship check, and no false alarms.** The MCP server went live on
2026-12-16 and a real run showed up two things.

- **The grade counts every check.** Two checks fine out of seven used to
  read A+, because the five nobody ran were left out of the sum. They score
  0 of 2 now, and the letter says how many did not run. Clarity and
  automation can be run over MCP too — clarity from the code-only story
  read, automation from the files you send in `code_files` — so an agent
  can reach Ready. The two-reader check needs the website and an AI key, so
  it is left out of the grade rather than held against you. The website
  grades the same way.
- **The senior tester stopped arguing with itself.** It used to read its
  own cap explanation, copied back into the context, as a new rule, and
  then told every test it could not pass. It now skips sentences that
  explain a sum, quotes only words the team really wrote, weighs a test
  against the criteria that test names, never compares a test with itself
  about rounding, takes caps into account first, and sends mistakes in
  tests to `problems` while decisions go to `ask_the_po`.

## 2.1.0

**QA-Genius for AI agents.** A second door: an MCP server at `/mcp`, so
Claude can call the same checks the website runs. Claude writes the
criteria, tests, risks and code; QA-Genius checks them with plain Python.
No AI call, no API key, nothing stored.

### Added

- **Six MCP tools** — `check_story`, `review_tests`, `score_risks`,
  `plan_matrix`, `check_code`, `ship_check`. All read-only, all
  deterministic, all answering in one shape.
- **A service layer** (`qagenius/services/`) that the website and the MCP
  door both call, so the two can never disagree about the same story.
- **Report links.** Every answer carries a link to a `/report` page that
  shows the whole report. The data sits after the `#`, which a browser
  never sends, so the server has not seen it and has nothing to store.
- **Rounds without storage.** Send back the previous `report_link` and the
  answer says which problems are `fixed_since_last_check` and which are
  `still_open`.
- **A `/report` page** in the site's own design, with the decision, the
  stat row, every problem fixed or still open, the PO's questions, and a
  button that opens the whole thing as a new saved story in the desks.
- **A Claude skill** in `integrations/claude/qa-genius/`.
- **`scripts/mcp_smoke.py`** — acts like a real MCP client over HTTP and
  walks a whole story through all six tools. CI runs it on every push.
- **CI** (`.github/workflows/ci.yml`) — ruff, pytest, the JavaScript
  tests, the smoke test, and a check that the app still imports with only
  the runtime dependencies installed.
- **`docs/mcp.md`**, with the tool reference generated from the schemas so
  it cannot drift.

### Fixed

- **Numbers inside a quoted message are no longer read as a test's
  value.** A test with a $40 cart expecting *"Refused with 'This coupon
  needs an order of at least $50.'"* was reported as having decided what
  happens at exactly $50. It had decided nothing — the $50 was the
  product's own error message. Quoted text in steps and expected results
  is now ignored when reading what a test is testing, and the order of
  trust is test data, then steps, then title. **This fixes the website
  too**: both doors run the same engine.
- **Two tests that do the same thing with the same data are now flagged as
  copies**, even when the titles were reworded enough to pass the name
  check. Renaming the copy was the commonest way a duplicate survived
  review.

### Changed

- `/mcp` is off in production until `QAG_MCP_ENABLED=1` is set, and on by
  default in previews.
- `RiskIn` fields are now `how_bad`, `how_likely` and `how_hard_to_notice`
  — plain words for the three FMEA scores.

## 2.0.0

The v2 rebuild: FastAPI, Jinja2 and HTMX, with the senior-tester rules
running in plain Python beside every AI call.
