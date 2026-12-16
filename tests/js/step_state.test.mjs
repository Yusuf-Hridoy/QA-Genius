/* Four words for a step, and one place that decides which of them it is.
 *
 * The stepper used to tick a step whose number was lower than the one you
 * were on, which is where it sits in the list and not what it holds. Story
 * and Criteria showed a green tick on the Test cases page of a run with
 * nothing in it at all.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) =>
  readFileSync(join(here, "..", "..", "public", name), "utf8");

function load() {
  const session = {};
  const sandbox = {
    JSON,
    Object,
    Array,
    Math,
    String,
    Date,
    isNaN,
    isFinite,
    console,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: {
      getItem: (key) => (key in session ? session[key] : null),
      setItem: (key, value) => {
        session[key] = String(value);
      },
      removeItem: (key) => {
        delete session[key];
      }
    },
    addEventListener() {},
    dispatchEvent() {},
    setInterval: () => 0,
    setTimeout: () => 0,
    clearTimeout() {},
    CustomEvent: class {
      constructor(name, options) {
        this.type = name;
        this.detail = (options || {}).detail;
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.document = {
    readyState: "complete",
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({
      setAttribute() {},
      appendChild() {},
      classList: { add() {}, toggle() {} }
    }),
    addEventListener() {},
    body: { addEventListener() {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(read("run_state.js"), sandbox);
  vm.runInContext(read("source_card.js"), sandbox);
  return sandbox;
}

const { QAGSourceCard, QAGRun } = load();
const stepState = QAGSourceCard.stepState;

test("the four words are the only four words", () => {
  assert.deepEqual(Object.values(QAGSourceCard.STEP_STATES), [
    "Not started",
    "Example",
    "Needs update",
    "Up to date"
  ]);
});

test("a step with nothing in it has not started, whatever step you are on", () => {
  assert.equal(stepState({}, "story"), "not_started");
  assert.equal(stepState({}, "criteria"), "not_started");
  assert.equal(stepState({}, "test_cases"), "not_started");
  assert.equal(stepState({}, "ship"), "not_started");
});

test("criteria that are only empty strings have not started", () => {
  assert.equal(stepState({ criteria: ["", "   "] }, "criteria"), "not_started");
  assert.equal(stepState({ criteria: ["AC-1"] }, "criteria"), "up_to_date");
});

test("the demo is the demo on every step it fills", () => {
  const demo = { _is_example: true, story_analysis: { ambiguity_score: 12 },
    criteria: ["AC-1"] };
  assert.equal(stepState(demo, "story"), "example");
  assert.equal(stepState(demo, "criteria"), "example");
  // Still nothing there is still nothing there.
  assert.equal(stepState(demo, "ship"), "not_started");
});

test("a story edited after it was checked needs an update", () => {
  const run = QAGRun.stampRun({
    story: "As a shopper I want a discount code.",
    story_analysis: { ambiguity_score: 12 }
  });
  run.story_analysis_built_from = { story: { hash: "old-hash" } };
  assert.equal(stepState(run, "story"), "needs_update");
});

test("an unknown step is never claimed to be done", () => {
  assert.equal(stepState({ anything: true }, "not-a-step"), "not_started");
});
