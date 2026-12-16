/* The numbers on the page, and the one place they come from.
 *
 * The same story said "2 high risks have no test" on Risks and "1" on My
 * stories, "0 test cases" in a header above eight of them, and "4 unclear
 * words" over three. Every page counted for itself, and each one counted a
 * different list. The server works the numbers out now and the pages hand
 * them on.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "..", "..", "public");
const read = (name) => readFileSync(join(publicDir, name), "utf8");

function loadStore() {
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
    },
    console
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("run_state.js"), sandbox);
  vm.runInContext(read("story_store.js"), sandbox);
  return sandbox;
}

test("every count a page can show comes back, and nothing else", () => {
  const { QAGStories } = loadStore();
  const found = QAGStories.storyCounts({
    counts: { criteria: 8, test_cases: 17, risks: 10 }
  });
  assert.equal(found.criteria, 8);
  assert.equal(found.test_cases, 17);
  assert.equal(found.risks, 10);
  assert.deepEqual(Object.keys(found).sort(), Object.keys(QAGStories.NO_COUNTS).sort());
});

test("a run with no counts shows zeroes, never undefined", () => {
  const { QAGStories } = loadStore();
  const found = QAGStories.storyCounts({});
  Object.keys(found).forEach((name) => assert.equal(found[name], 0));
  assert.deepEqual(QAGStories.storyCounts(null), found);
});

test("a count that is not a number is a zero, not NaN", () => {
  const { QAGStories } = loadStore();
  const found = QAGStories.storyCounts({ counts: { risks: "lots", criteria: -3 } });
  assert.equal(found.risks, 0);
  assert.equal(found.criteria, 0);
});

test("the server's counts are merged into the run, never replaced", () => {
  const sandbox = loadStore();
  const { QAGRun } = sandbox;
  QAGRun.write({ counts: { unclear_words: 4 } });
  sandbox.document = {
    querySelector: (what) =>
      what === "#run-counts" ? { textContent: '{"risks": 10}' } : null
  };
  assert.equal(QAGRun.absorbCounts(sandbox.document), true);
  const run = QAGRun.read();
  assert.equal(run.counts.unclear_words, 4);
  assert.equal(run.counts.risks, 10);
});

/* The rule, not just the helper: no page script counts a list for itself. */
test("no page script counts a list of its own", () => {
  /* story_store.js and run_state.js are where the counter lives.
     report.js is not a page of a run: a shared report is one document that
     carries its own criteria and tests and no run behind it, so counting
     what it holds is the only honest thing it can do. */
  const allowed = new Set(["story_store.js", "run_state.js", "report.js"]);
  const counting = /\.(?:criteria|test_cases|risks|failure_modes)\b[^\n]*\.length/;
  const offenders = [];
  readdirSync(publicDir)
    .filter((name) => name.endsWith(".js") && !allowed.has(name))
    .forEach((name) => {
      read(name)
        .split("\n")
        .forEach((line, at) => {
          /* A guard ("is there anything here at all?") is not a count
             somebody reads, so only lines that use the number are read. */
          var guard = /^\s*(?:if|while)\s*\(|!/.test(line);
          if (counting.test(line) && !guard && !/storyCounts|NO_COUNTS/.test(line)) {
            offenders.push(`${name}:${at + 1}: ${line.trim()}`);
          }
        });
    });
  assert.deepEqual(offenders, []);
});
