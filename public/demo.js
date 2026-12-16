/* QA-Genius: the demo story, and the fact that it is never saved.
 *
 * One story runs through all six steps. "Try the demo" loads the whole set
 * in one request and opens step 1; every step then shows the same work,
 * which is the point. A reader used to press "Load example" on two desks
 * and get two different products.
 *
 * The run carries `_is_example`, and the store refuses to write a run that
 * does, so nothing here ever lands in My stories. "Keep this as my story"
 * is the one way out: it copies the demo into a story of your own, with a
 * new id, and the flag comes off.
 */
(function (global) {
  "use strict";

  var DEMO_URL = "/demo/run";
  var FIRST_STEP = "/requirements/story";
  var BANNER_ID = "demo-banner";
  var WORDS = "You're looking at the demo. Nothing is saved.";

  function doc() {
    return global.document || null;
  }

  function byId(id) {
    return doc() ? doc().getElementById(id) : null;
  }

  function run() {
    return global.QAGRun ? global.QAGRun.read() : {};
  }

  /* Is the run on screen the demo? */
  function isDemo(given) {
    var found = given || run();
    return !!(found && found._is_example);
  }

  /* ---------- loading it ---------- */

  function start(after) {
    var store = global.QAGStories;
    if (store && store.clearTabStory) store.clearTabStory();
    return global
      .fetch(DEMO_URL, { headers: { Accept: "application/json" } })
      .then(function (answer) {
        if (!answer.ok) throw new Error("demo");
        return answer.json();
      })
      .then(function (loaded) {
        if (!global.QAGRun) throw new Error("no run");
        loaded._is_example = true;
        global.QAGRun.write(global.QAGRun.stampRun(loaded));
        if (typeof after === "function") after();
        else global.location.href = FIRST_STEP + "?demo=1";
      });
  }

  /* ---------- the banner ---------- */

  function banner() {
    var where = doc() && doc().querySelector("main.content");
    if (!where) return null;
    var found = byId(BANNER_ID);
    if (found) return found;
    var box = doc().createElement("div");
    box.id = BANNER_ID;
    box.className = "demo-banner";
    box.setAttribute("role", "status");
    var words = doc().createElement("span");
    words.className = "demo-banner-words";
    words.textContent = WORDS;
    var keep = doc().createElement("button");
    keep.type = "button";
    keep.className = "btn btn-sm";
    keep.id = "demo-keep";
    keep.textContent = "Keep this as my story";
    box.appendChild(words);
    box.appendChild(keep);
    where.insertBefore(box, where.firstChild);
    return box;
  }

  function paint() {
    if (!doc()) return;
    var found = byId(BANNER_ID);
    if (isDemo()) {
      banner();
      return;
    }
    if (found && found.parentNode) found.parentNode.removeChild(found);
  }

  /* ---------- keeping it ---------- */

  /* The demo's work, with every mark that said it was the demo taken off.
   * Each desk leaves its own flag ("test_cases_is_example" and the rest),
   * and one of those left behind would stop the store saving the story. */
  function ownCopy(run) {
    var mine = {};
    Object.keys(run || {}).forEach(function (name) {
      if (name === "_is_example") return;
      if (name.slice(-11) === "_is_example") return;
      if (name === "story_label") return;
      mine[name] = run[name];
    });
    return mine;
  }

  /* The demo becomes a story of your own: a new one, with its own id, so
   * nothing you already had is written over and AUR-14 stays the demo. */
  function keep() {
    var store = global.QAGStories;
    if (!store || !global.QAGRun) return "no-store";
    var mine = ownCopy(global.QAGRun.read());
    var made = store.create({ run: mine });
    if (made.error) return made.error;
    global.QAGRun.write(store.bound(made.story));
    paint();
    var button = byId("demo-keep");
    if (button) {
      button.disabled = true;
      button.textContent = "Saved as " + made.story.label;
    }
    if (global.QAGStoriesUI && global.QAGStoriesUI.paint) {
      global.QAGStoriesUI.paint();
    }
    return "";
  }

  /* ---------- wiring ---------- */

  function ready() {
    if (!doc()) return;
    paint();
    doc().addEventListener("click", function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      if (target.closest("#demo-keep")) {
        event.preventDefault();
        keep();
        return;
      }
      var starter = target.closest("[data-try-demo]");
      if (starter) {
        event.preventDefault();
        start();
      }
    });
    if (global.QAGRun) {
      global.addEventListener(global.QAGRun.CHANGED_EVENT, paint);
    }
    doc().body.addEventListener("htmx:afterSwap", paint);
  }

  if (doc()) {
    if (doc().readyState === "loading") {
      doc().addEventListener("DOMContentLoaded", ready);
    } else {
      ready();
    }
  }

  global.QAGDemo = {
    DEMO_URL: DEMO_URL,
    BANNER_ID: BANNER_ID,
    WORDS: WORDS,
    isDemo: isDemo,
    ownCopy: ownCopy,
    start: start,
    paint: paint,
    keep: keep
  };
})(typeof window !== "undefined" ? window : globalThis);
