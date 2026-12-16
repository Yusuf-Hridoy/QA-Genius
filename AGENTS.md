# QA-Genius v2 rules
- Python 3.12, FastAPI, Jinja2, HTMX. No React, Node, npm, LangChain, database or accounts.
- Users bring their own keys. Keys live in the browser. The server never stores or logs a key.
- Prompt text in qagenius/prompts.py is reused from v1. Change it only when a brief says so.
- Field names in qagenius/models.py never change.
- Never use the names of any real employer or client in code, samples or tests. Sample product: "Aurora Storefront".
- Every change: pytest -q and ruff check . must pass. Commit message: "phase-N: what".

## Ship check
- Every check counts towards the grade. A check that did not run scores 0 of
  2, and the letter says how many did not run. Not done is never fine.
- A check that cannot run from where the caller stands is left out of the
  sum, not scored 0. Over MCP that is the two-reader check, which needs an
  AI key and the website.
- Clarity over MCP is the code-only story read from
  `services/story_review.py`. The website is unchanged: it waits for the AI
  Story check.
- Automation over MCP runs when the caller sends `code_files` (with
  `framework`). Nothing is ever executed; the files are read.

## Shadow QA
- An explanation is not a rule. A sentence that works a sum out, and
  QA-Genius's own cap sentence, are skipped before the limits are read, so
  an agent that copies an answer back into the context cannot invent a rule.
- A quoted phrase is always a slice of the text it came from. A rule whose
  phrase is not in its source is dropped.
- A test that names criteria is weighed against those criteria and nothing
  else. Naming criteria that state no limit means no limits, never all of
  them.
- A yes-word with a negative in front of it is a no. "No discount is
  applied", "the coupon is not applied" and "nothing is saved" are
  refusals, and so is a sentence that shows the shopper a message naming
  what they did not meet.
- The outcome of a limit is read from the sentence that states it, not from
  the whole paragraph. A context that ends "an unknown code shows an error"
  does not make every rule in it a refusal.
- A cap on an amount is never a rule about who qualifies. A limit is a cap
  when the words in front of it set an amount, when its clause is about an
  amount already worked out ("10% of the subtotal works out at more than
  $50.00"), or when the criterion settles the answer at the same value.
  Every "who qualifies" question reads `qualifying_rules(...)`; caps are
  kept for rounding and for the cap boundary values.
- Limit notes are typed (`LimitNote`). A mistake in a test goes to
  `problems`; a decision somebody has to make goes to `ask_the_po`. Never
  both.

## MCP
- A test written for a risk says so: `risk:R4` among its `covers`. The risk
  then counts as tested. A bare `R4` becomes that tag only when a risk with
  that id came in the same call and no criterion answers to it.
- A claimed test counts as covering a risk when it names the same limit
  value and the same expected message, whatever words the two use.
- A row nobody sent anything for says what to send, not which page to open.
  "Open Risk radar" is a website instruction and no agent can follow it.
- The limits somebody has to settle reach `ask_the_po`. Mistakes in a test
  stay in `problems`.
