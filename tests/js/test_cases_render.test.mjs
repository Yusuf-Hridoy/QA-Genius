/* The Test cases page draws whatever shape the run holds.
 *
 * The demo sent its criteria as plain strings, the page expected
 * {id, text}, and `c.text.trim()` threw before a single row was drawn: the
 * whole of step 3 was blank in the demo, with the header above it happily
 * saying "8 criteria and 17 test cases".
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(
  join(here, "..", "..", "public", "requirements_flow.js"),
  "utf8"
);

/* The two readers, pulled out of the module and run on their own: the file
   wires itself to a document on load, which a unit test has no use for. */
function readers() {
  const body = source.slice(
    source.indexOf("  function criteriaTexts(run) {"),
    source.indexOf("  function el(tag, className, text) {")
  );
  return new Function(body + "\nreturn { criteriaTexts, nonEmpty };")();
}

const { criteriaTexts, nonEmpty } = readers();

test("criteria stored as objects read as their text", () => {
  const run = { criteria: [{ id: "AC-1", text: "A" }, { id: "AC-2", text: "B" }] };
  assert.deepEqual(criteriaTexts(run), ["A", "B"]);
  assert.deepEqual(nonEmpty(run), ["A", "B"]);
});

test("criteria stored as plain strings read the same way", () => {
  const run = { criteria: ["A", "B"] };
  assert.deepEqual(criteriaTexts(run), ["A", "B"]);
  assert.deepEqual(nonEmpty(run), ["A", "B"]);
});

test("a criterion with no text at all is empty, never a crash", () => {
  const run = { criteria: [{ id: "AC-1" }, null, { text: "   " }, "B"] };
  assert.doesNotThrow(() => nonEmpty(run));
  assert.deepEqual(nonEmpty(run), ["B"]);
});

test("a run with no criteria reads as none", () => {
  assert.deepEqual(criteriaTexts({}), []);
  assert.deepEqual(nonEmpty({}), []);
});
