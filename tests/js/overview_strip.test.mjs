/* The six-step strip on the Overview answers with the same four words the
 * step pages do. It used to paint from its own table of four desks, so the
 * demo read "Not started" six times on a page whose every link led to a
 * step that said "Example". */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("public/source_card.js", "utf8");

/* source_card.js is an IIFE that hangs itself off `window`. Give it a
 * window and a document and read stepState back out. */
function load() {
  const exported = {};
  const win = { QAGRun: null, addEventListener() {} };
  const doc = {
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null,
    addEventListener() {},
    readyState: "loading"
  };
  new Function("window", "document", "global", source)(win, doc, win);
  Object.assign(exported, win.QAGSourceCard || {});
  return { exported, win };
}

const DEMO = {
  _is_example: true,
  story: "As a shopper on Aurora Storefront, I want a discount code.",
  criteria: [{ id: "AC-1", text: "10% off over $20.00" }],
  story_analysis: { clarity_score: 7 },
  test_cases: { result: { test_cases: [{ id: "TC-001" }] } },
  risk_analysis: { analysis: { failure_modes: [{ id: "R1" }] } },
  matrix: { result: { runs: [{}] } },
  ship_decision: "ship_with_risks"
};

const STEPS = ["story", "criteria", "test_cases", "risks", "matrix", "ship"];

test("the demo reads Example on all six steps", () => {
  const { exported, win } = load();
  win.QAGRun = {
    statusOf: () => ({ state: "example", changes: [] })
  };
  const words = STEPS.map((id) => exported.STEP_STATES[exported.stepState(DEMO, id)]);
  assert.deepEqual(words, Array(6).fill("Example"));
});

test("an empty run reads Not started on all six steps", () => {
  const { exported, win } = load();
  win.QAGRun = { statusOf: () => ({ state: "none", changes: [] }) };
  const words = STEPS.map((id) => exported.STEP_STATES[exported.stepState({}, id)]);
  assert.deepEqual(words, Array(6).fill("Not started"));
});

test("the Overview strip no longer paints from its own table", () => {
  const home = readFileSync("public/home.js", "utf8");
  assert.ok(home.includes("QAGSourceCard.renderSteps()"));
  assert.ok(!home.includes('item.getAttribute("data-desk")'));
});

/* B3: the bar's Next is the one yellow on every step. */
test("the bar keeps the yellow and the body gives it up", () => {
  const app = readFileSync("public/app.js", "utf8");
  const body = app.slice(app.indexOf("function oneYellow"));
  assert.ok(body.includes('next.classList.add("btn-primary")'));
  assert.ok(body.includes('one.classList.remove("btn-primary")'));
  /* Both callers that draw after the page settles ask again. */
  for (const file of ["public/ship_check.js", "public/source_card.js"]) {
    assert.ok(readFileSync(file, "utf8").includes("QAG.oneYellow()"), file);
  }
});
