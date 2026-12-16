/* The demo is never saved, and keeping it makes a story of your own.
 *
 * Every desk had its own "Load example" and they loaded different products,
 * so a reader comparing two steps was comparing two stories. One demo runs
 * the whole path now, and the only way it reaches My stories is by being
 * asked for.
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
  const store = {};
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
    localStorage: {
      getItem: (key) => (key in store ? store[key] : null),
      setItem: (key, value) => {
        store[key] = String(value);
      },
      removeItem: (key) => {
        delete store[key];
      }
    },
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
    createElement: () => ({ setAttribute() {}, appendChild() {} }),
    addEventListener() {},
    body: { addEventListener() {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(read("run_state.js"), sandbox);
  vm.runInContext(read("story_store.js"), sandbox);
  vm.runInContext(read("demo.js"), sandbox);
  return sandbox;
}

test("a run that is the demo is never written to My stories", () => {
  const { QAGStories } = load();
  const made = QAGStories.create({ run: { story: "A story." } });
  const answer = QAGStories.saveStory(made.story.id, {
    _is_example: true,
    story: "The demo story."
  });
  assert.equal(answer, "example");
  // The story that was there is untouched: the demo wrote nothing over it.
  assert.equal(QAGStories.list()[0].run.story, "A story.");
});

test("keeping it takes off every mark that said it was the demo", () => {
  const { QAGDemo } = load();
  const mine = QAGDemo.ownCopy({
    _is_example: true,
    story_is_example: true,
    test_cases_is_example: true,
    matrix_is_example: true,
    story_label: "AUR-14",
    story: "As a shopper on Aurora Storefront, I want a discount code.",
    criteria: ["AC-1"]
  });
  assert.deepEqual(Object.keys(mine).sort(), ["criteria", "story"]);
});

test("the copy keeps the work, which is the whole point of keeping it", () => {
  const { QAGDemo } = load();
  const mine = QAGDemo.ownCopy({
    _is_example: true,
    criteria: ["AC-1", "AC-2"],
    test_cases: { result: { test_cases: [{ id: "TC-001" }] } },
    counts: { criteria: 2, test_cases: 1 }
  });
  assert.equal(mine.criteria.length, 2);
  assert.equal(mine.counts.criteria, 2);
  assert.equal(QAGDemo.isDemo(mine), false);
});

test("a run with no demo flag is not the demo", () => {
  const { QAGDemo } = load();
  assert.equal(QAGDemo.isDemo({ story: "A story." }), false);
  assert.equal(QAGDemo.isDemo({ _is_example: true }), true);
});
