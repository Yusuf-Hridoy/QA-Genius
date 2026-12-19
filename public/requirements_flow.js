/* QA-Genius v2: the Requirements flow (story -> criteria -> test cases -> automation).
 * The run lives in sessionStorage under "qag.run" and never reaches the
 * server as stored state. Criterion ids are always recomputed from position,
 * so AC-1..AC-n follow the order on screen. */
(function () {
  "use strict";

  var RUN_KEY = "qag.run";
  var FOCUS_OPTIONS = ["Functional", "Negative", "Boundary", "Edge Case"];
  /* What the boxes say. The value posted stays the standard name, because
   * the server checks it and the CSV and Excel exports keep it too. */
  var FOCUS_WORDS = {
    Functional: "Normal path",
    Negative: "Wrong input",
    Boundary: "At the limit",
    "Edge Case": "Unusual case"
  };
  var HISTORY_MAX = 5;
  var MAX_SELECTED = 12;
  /* These must match FRAMEWORK_OPTIONS, STRUCTURE_OPTIONS and BROWSER_OPTIONS
   * in qagenius/automation.py; the server refuses anything else. */
  var FRAMEWORK_CHOICES = [
    "Playwright · TypeScript",
    "Playwright · JavaScript",
    "Playwright · Python",
    "Cypress · JavaScript",
    "Selenium · Python"
  ];
  var STRUCTURE_CHOICES = ["Page Object Model", "Flat scripts"];
  var BROWSER_CHOICES = ["chromium", "firefox", "webkit"];

  function readRun() {
    try {
      var raw = sessionStorage.getItem(RUN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  /* One writer for the whole app: run_state.js stamps the fingerprints and
   * tells every card and the sidebar that the run moved on. */
  function writeRun(run) {
    if (typeof window !== "undefined" && window.QAGRun) {
      window.QAGRun.write(run);
      return;
    }
    try {
      sessionStorage.setItem(RUN_KEY, JSON.stringify(run));
    } catch (e) {
      /* storage blocked: the page still works, the run just will not survive */
    }
  }

  /* Ids follow position, always. Accepts plain strings or {id, text}. */
  function renumber(items) {
    var out = [];
    (items || []).forEach(function (item) {
      var text = typeof item === "string" ? item : (item && item.text) || "";
      out.push({ id: "AC-" + (out.length + 1), text: text });
    });
    return out;
  }

  /* A criterion is {id, text} once it has been through renumber(), and a
   * plain string before that. Both are read here, and anything else reads
   * as empty: `c.text.trim()` on a string threw before the Test cases page
   * had drawn a single row, and the page stayed blank. */
  function criteriaTexts(run) {
    return (run && run.criteria ? run.criteria : []).map(function (one) {
      return typeof one === "string" ? one : String((one && one.text) || "");
    });
  }

  function nonEmpty(run) {
    return criteriaTexts(run).filter(function (text) {
      return String(text || "").trim() !== "";
    });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  /* The shape _form_fields.html writes, built with DOM methods so no user
   * text ever goes near innerHTML: label, hint, control, then the help and
   * counter line. The server forms and these JS forms must not drift. */
  function fieldBox(id, labelText, options) {
    var opts = options || {};
    var box = el("div", "field");
    var label = el("label", null, labelText);
    label.setAttribute("for", id);
    if (opts.optional) {
      label.appendChild(document.createTextNode(" "));
      label.appendChild(el("span", "opt", "(optional)"));
    }
    box.appendChild(label);
    if (opts.hint) {
      var hint = el("p", "hint", opts.hint);
      hint.id = id + "-hint";
      box.appendChild(hint);
    }
    return box;
  }

  function fieldUnder(id, help, max) {
    var under = el("div", "field-under");
    var left = el("span", null, help || "");
    left.id = id + "-help";
    under.appendChild(left);
    if (max) {
      var counter = el("span", "counter", "0 / " + max);
      counter.setAttribute("data-for", id);
      counter.setAttribute("data-max", String(max));
      counter.setAttribute("aria-live", "polite");
      under.appendChild(counter);
    }
    return under;
  }

  function groupBox(labelText, options) {
    var opts = options || {};
    var box = el("fieldset", "field");
    var legend = el("legend", "label", labelText);
    if (opts.optional) {
      legend.appendChild(document.createTextNode(" "));
      legend.appendChild(el("span", "opt", "(optional)"));
    }
    box.appendChild(legend);
    if (opts.hint) box.appendChild(el("p", "hint", opts.hint));
    return box;
  }

  /* Counters and descriptions for a form this file just built. */
  function fieldsReady(scope) {
    if (window.QAG && window.QAG.initFields) window.QAG.initFields(scope);
  }

  function closest(target, selector) {
    if (!target || !target.closest) return null;
    return target.closest(selector);
  }

  /* ---------- step 1: carry the story and its criteria to step 2 ---------- */

  function fieldValue(name) {
    var node = document.querySelector('#story-form [name="' + name + '"]');
    return node ? node.value : "";
  }

  function setField(name, value) {
    var node = document.querySelector('#story-form [name="' + name + '"]');
    if (node) node.value = value;
  }

  /* ---------- the story's own id and status ---------- */

  var LABEL_CHARS = /^[A-Za-z0-9_-]+$/;
  var LABEL_MAX = 24;
  var LABEL_RULE = "Use letters, numbers, - or _ (max 24).";
  var LABEL_TOO_LONG = "That is too long. Use 24 characters or fewer.";

  function labelBox() {
    return document.getElementById("story-label");
  }

  function store() {
    return window.QAGStories || null;
  }

  function openStory() {
    var kept = store();
    return kept ? kept.active() : null;
  }

  /* The line under the Story ID field. It says the rule when the id is not
   * one, and names the story already using it when it is taken. An id that
   * is wrong is never quietly fixed or quietly dropped: it is not saved at
   * all until it is right. */
  function sayAboutLabel(words) {
    var line = document.getElementById("story-label-help");
    if (!line) return;
    /* With nothing wrong the line goes back to saying the rule, so the rule
     * is beside the field before anyone gets it wrong, not only after. */
    line.textContent = words || LABEL_RULE;
    line.classList.toggle("field-error", Boolean(words));
  }

  /* "" when the id may be saved, or why it may not. A long id is told it
   * is long rather than cut to 24 characters behind the reader's back. */
  function labelProblem(wanted) {
    if (!wanted) return "";
    if (wanted.length > LABEL_MAX) return LABEL_TOO_LONG;
    if (!LABEL_CHARS.test(wanted)) return LABEL_RULE;
    var kept = store();
    if (!kept) return "";
    var open = kept.tabStory();
    if (kept.labelTaken(kept.list(), wanted, open)) return kept.takenMessage(wanted);
    return "";
  }

  /* While the id is being typed: say whether it is one, and save nothing.
   *
   * "AUTH-100" is typed one character at a time, and "AUTH-10" is a
   * perfectly good id on the way there. Saving every keystroke stored
   * "AUTH-10", and then "cart" on the way to "cart-items". The id is
   * written when the field is left, not while it is being filled in. */
  function checkStoryLabel() {
    var box = labelBox();
    if (!box) return "";
    var wrong = labelProblem(box.value.trim());
    sayAboutLabel(wrong);
    if (wrong) box.setAttribute("aria-invalid", "true");
    else box.removeAttribute("aria-invalid");
    return wrong;
  }

  /* The id in the form, written into the run so every desk can quote it.
   * A wrong or taken id is not written at all: the last good one stays. */
  function saveStoryLabel() {
    var box = labelBox();
    if (!box) return;
    if (checkStoryLabel()) return;
    var wanted = box.value.trim();
    var run = readRun() || {};
    if (wanted) run.story_label = wanted;
    else delete run.story_label;
    writeRun(run);
  }

  /* The form shows whatever the run already holds.
   *
   * A brand new story shows nothing: the field is empty with its faded
   * hint, and the number we would give it (S-003) turns up as the chip
   * after the first save, not as something the reader has to delete. */
  function fillStoryLabel() {
    var box = labelBox();
    if (!box) return;
    var run = readRun() || {};
    var open = openStory();
    var saved = run.story_label || "";
    if (!saved && open && !isAutoLabel(open.label)) saved = open.label;
    if (saved && !box.value) box.value = saved;
  }

  /* S-001, S-002…: the id we made up because nobody typed one. */
  function isAutoLabel(label) {
    return /^S-\d{3,}$/.test(String(label || ""));
  }

  /* ---------- nothing typed is lost ---------- */

  /* The story, its type, the context and the id are saved into this tab's
   * story while you type, long before Check story is pressed. A reader who
   * typed a story, walked to another desk and came back used to find an
   * empty box. */
  var TYPE_DELAY = 600;
  var typeTimer = null;

  function saveTyping() {
    var form = document.getElementById("story-form");
    if (!form) return;
    var run = readRun() || {};
    var typed = fieldValue("user_story");
    var type = fieldValue("story_type") || "User story";
    var context = fieldValue("context");
    if (
      String(run.story || "") === typed &&
      String(run.story_type || "") === type &&
      String(run.context || "") === context
    ) {
      return;
    }
    run.story = typed;
    run.story_type = type;
    run.context = context;
    /* Typing your own words over a sample makes it yours, not a sample. */
    if (typed.trim()) delete run.story_is_example;
    writeRun(run);
  }

  function saveTypingSoon() {
    if (typeTimer) window.clearTimeout(typeTimer);
    typeTimer = window.setTimeout(function () {
      typeTimer = null;
      saveTyping();
    }, TYPE_DELAY);
  }

  function draftPop(open) {
    var pop = document.getElementById("draft-pop");
    if (!pop) return;
    if (open) {
      var run = readRun() || {};
      var label = document.getElementById("draft-label");
      var status = document.getElementById("draft-status");
      var box = labelBox();
      if (label) label.value = (box && box.value.trim()) || run.story_label || "";
      if (status) status.value = run.story_status || "draft";
    }
    pop.hidden = !open;
  }

  /* Save draft: the id, the status, and the run as it stands. */
  function saveDraft() {
    var label = document.getElementById("draft-label");
    var status = document.getElementById("draft-status");
    var line = document.getElementById("draft-status-line");
    var wanted = label ? label.value.trim() : "";
    /* The same rule the field on the form follows, in the same words: a
     * long id is told it is long rather than cut to 24 characters. */
    var wrong = labelProblem(wanted);
    /* The message goes under the field it is about, and the cursor goes
     * into it: a line beside the Save button left the reader guessing. */
    var said = document.getElementById("draft-label-error");
    if (said) {
      said.textContent = wrong;
      said.hidden = !wrong;
    }
    if (wrong) {
      if (line) line.textContent = "";
      if (label) {
        label.setAttribute("aria-invalid", "true");
        label.focus();
      }
      return;
    }
    var kept = store();
    if (label) label.removeAttribute("aria-invalid");
    /* A draft is what is on screen right now, not only what has been
     * checked: the words in the box go into the run first. */
    var run = readRun() || {};
    var typed = fieldValue("user_story");
    if (typed.trim()) {
      run.story = typed;
      run.story_type = fieldValue("story_type") || "User story";
      run.context = fieldValue("context");
    }
    if (wanted) run.story_label = wanted;
    run.story_status = status ? status.value : "draft";
    delete run.story_is_example;
    writeRun(run);

    var problem = "";
    var open = kept ? kept.active() : null;
    if (kept) {
      if (!open) {
        var made = kept.create({ run: run, label: wanted || "" });
        problem = made.error;
        if (!problem && made.story) writeRun(kept.bound(made.story));
      } else {
        /* Saved into the story this tab is on, named by its own id. */
        problem = kept.saveStory(open.id, run);
        if (problem === "same") problem = "";
      }
    }
    var box = labelBox();
    if (box && wanted) box.value = wanted;
    var nowOpen = kept ? kept.active() : null;
    var shown = (nowOpen ? nowOpen.label : wanted) || wanted;
    var word =
      window.QAGStoriesUI && status
        ? window.QAGStoriesUI.statusWord(status.value)
        : "Draft";
    if (line) {
      line.textContent = problem
        ? DRAFT_TROUBLE[problem] || "Couldn't save — browser storage is full."
        : "Saved as " + shown + " · " + word;
    }
    if (!problem) {
      draftPop(false);
      if (window.QAGStoriesUI) window.QAGStoriesUI.paint();
      toast("Saved as " + shown + " · " + word);
    }
  }

  var DRAFT_TROUBLE = {
    deleted: "This story was deleted. Start a new story or open another.",
    stale: "This story changed in another tab. Reload before saving.",
    "full-count": "You already have 25 stories. Delete one first."
  };

  /* One line that says what just happened, and then goes away. */
  function toast(words) {
    var holder = document.getElementById("qag-toast");
    if (!holder) {
      holder = el("div", "toast");
      holder.id = "qag-toast";
      holder.setAttribute("role", "status");
      document.body.appendChild(holder);
    }
    holder.textContent = words;
    holder.classList.add("toast-on");
    window.setTimeout(function () {
      holder.classList.remove("toast-on");
    }, 3000);
  }

  /* The criteria the story check drafted, as plain strings. */
  function storyCriteriaTexts() {
    var holder = document.getElementById("story-criteria");
    if (!holder) return [];
    try {
      return JSON.parse(holder.textContent) || [];
    } catch (e) {
      return [];
    }
  }

  /* The checked story becomes the run as soon as its result is on screen, so
   * the other desks - Risk radar above all - can see it without the user
   * having to press "Use these criteria" first.
   *
   * A different story replaces the run outright: the test cases, risks and
   * automation selection in it belong to the old story. The same story is
   * left alone, because the criteria may have been edited on step 2 since. */
  function saveStoryResultToRun() {
    /* Only a real result counts. "Add an API key" and the error card carry no
     * #story-criteria block, and clearing a run over a call that never ran
     * would throw away the test cases the old story earned. */
    if (!document.getElementById("story-criteria")) return null;
    var story = fieldValue("user_story").trim();
    if (!story) return null;
    var texts = storyCriteriaTexts();
    var run = readRun();
    if (run && String(run.story || "").trim() === story) {
      if (!nonEmpty(run).length && texts.length) {
        run.criteria = renumber(texts);
        writeRun(run);
      }
      return run;
    }
    /* A new story used to throw the whole run away. It is kept now, and the
     * freshness cards say which parts were built from the older story -- the
     * user decides what to rebuild and what still stands. */
    var fresh = {};
    Object.keys(run || {}).forEach(function (key) {
      fresh[key] = run[key];
    });
    fresh.story = fieldValue("user_story");
    fresh.story_type = fieldValue("story_type") || "User story";
    fresh.context = fieldValue("context");
    fresh.criteria = renumber(texts);
    fresh.autorun_test_cases = false;
    writeRun(fresh);
    return fresh;
  }

  /* ---------- step 1: the story page remembers what you were doing ----------
   *
   * A reader who came back from the test-cases desk found an empty box and
   * no result, and had to spend a key again to see what they had just read.
   * The story, its type, the context and the two result cards are put back
   * from what the browser already holds. Nothing here calls the AI. */

  /* The cards as the server drew them travel with the story now, not with
   * the tab. They used to live in sessionStorage, so a reload, a switch to
   * another story and back, or a second tab all lost the result and the
   * reader had to spend a key again to read what they had just read.
   *
   * A card above this size is not kept: a story is worth saving, a very
   * large piece of HTML is not worth filling the browser's storage with. */
  var VIEW_MAX = 200000;

  function readView() {
    var run = readRun() || {};
    var view = run.story_view;
    return view && typeof view === "object" ? view : null;
  }

  function writeView(view) {
    var run = readRun() || {};
    if (view) run.story_view = view;
    else delete run.story_view;
    writeRun(run);
  }

  function keepable(html) {
    return Boolean(html) && html.length <= VIEW_MAX;
  }

  /* The faded sample of what a result looks like. It fills the right half
   * of the Story step before anything has been checked, and it is not a
   * result: it is never saved, never restored and never counted as one. */
  var previewHtml = "";

  function keepPreview() {
    var preview = document.getElementById("story-preview");
    if (preview && !previewHtml) previewHtml = preview.outerHTML;
  }

  /* True when this box holds nothing but the sample (or nothing at all). */
  function onlyPreview(box) {
    if (!box) return true;
    return !box.querySelector(":scope > *:not(.result-preview)");
  }

  function dropPreview(box) {
    if (!box) return;
    var preview = box.querySelector(".result-preview");
    if (preview && preview.parentNode) preview.parentNode.removeChild(preview);
  }

  function showPreview() {
    var box = document.getElementById("story-output");
    if (!box || !previewHtml || box.querySelector(".result-preview")) return;
    if (box.innerHTML.trim()) return;
    box.innerHTML = previewHtml;
  }

  /* Every box the story result fills. The score card and the unclear words
   * land in one, the criteria drafts and the senior-tester notes in
   * another, both by an out-of-band swap, so keeping only #story-output
   * kept a third of the answer and lost the rest on the next reload. */
  var RESULT_BOXES = [
    { id: "story-top", key: "top" },
    { id: "story-output", key: "result" },
    { id: "story-extra", key: "extra" },
    { id: "duel-output", key: "duel" }
  ];

  /* The cards as the server drew them, kept against the story they describe
   * so a saved card can never turn up under a different story. */
  function rememberStoryView() {
    var story = fieldValue("user_story").trim();
    if (!story) return;
    var view = readView() || {};
    if (view.story !== story) view = { story: story };
    RESULT_BOXES.forEach(function (box) {
      var node = document.getElementById(box.id);
      if (!node || onlyPreview(node)) return;
      if (keepable(node.innerHTML.trim())) view[box.key] = node.innerHTML;
    });
    writeView(view);
  }

  /* The generated project, the files and the checks beside them. Saved the
   * same way and for the same reason: reading it again must not cost a
   * second AI call. */
  function rememberAutomationView() {
    var output = document.getElementById("automation-output");
    if (!output) return;
    var html = output.innerHTML.trim();
    var run = readRun() || {};
    if (keepable(html)) run.automation_view = html;
    else delete run.automation_view;
    writeRun(run);
  }

  function restoreAutomationView() {
    var run = readRun() || {};
    if (!run.automation_view) return;
    putBack("automation-output", run.automation_view);
    showManualNote();
  }

  function putBack(id, html) {
    var box = document.getElementById(id);
    if (!box || !html) return;
    dropPreview(box);
    if (box.innerHTML.trim()) return;
    box.innerHTML = html;
    /* The card carries hx-post buttons, which htmx only knows about once
     * it has been told to look at the new nodes. */
    if (window.htmx && window.htmx.process) window.htmx.process(box);
  }

  function restoreStoryPage() {
    var form = document.getElementById("story-form");
    if (!form) return;
    var run = readRun() || {};
    setField("user_story", run.story || "");
    setField("story_type", run.story_type || "User story");
    setField("context", run.context || "");
    var story = String(run.story || "").trim();
    var view = readView();
    if (view && story && view.story === story) {
      RESULT_BOXES.forEach(function (box) {
        putBack(box.id, view[box.key]);
      });
      /* The result card turns Check story into Check again. A restored
       * result must come back with the button it was drawn with. */
      if (view.result || view.top) secondaryCheckButton();
    }
    showStartFresh(Boolean(story));
    /* app.js counted the characters before these boxes had any in them, so
     * a restored story read "0 / 3000". Count them again now. */
    fieldsReady(form);
  }

  /* A new story is an empty page. Every box the last result filled is
   * emptied and the main button goes back to Check story, all at once:
   * the reader used to be left looking at the last story's criteria card
   * with "Use these criteria" under it until they navigated away. */
  function clearStoryResults() {
    RESULT_BOXES.forEach(function (box) {
      var node = document.getElementById(box.id);
      if (node) node.innerHTML = "";
    });
    showPreview();
    primaryCheckButton();
    if (window.QAGAiError) window.QAGAiError.clearAll();
    var run = readRun() || {};
    delete run.story_view;
    delete run.story_analysis;
    delete run.story_notes;
    delete run.duel_summary;
    writeRun(run);
  }

  function checkButton() {
    return document.getElementById("check-btn");
  }

  function labelOn(button, words) {
    if (!button) return;
    var label = button.querySelector(".btn-label");
    if (label) label.textContent = words;
    else button.textContent = words;
  }

  function primaryCheckButton() {
    var button = checkButton();
    if (!button) return;
    button.className = "btn btn-primary";
    labelOn(button, "Check story");
  }

  function secondaryCheckButton() {
    var button = checkButton();
    if (!button) return;
    button.className = "btn";
    labelOn(button, "Check again");
  }

  /* One link, and only when there is something to clear. */
  function showStartFresh(wanted) {
    var existing = document.getElementById("story-start-fresh");
    if (!wanted) {
      if (existing) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing) return;
    /* It belongs with Load example, under More: a page with one main
     * button does not grow a fifth one in the same row. */
    var holder =
      document.getElementById("story-more-list") ||
      document.querySelector("#story-form .form-actions");
    if (!holder) return;
    var link = el("button", "btn btn-ghost", "Start a new story");
    link.type = "button";
    link.id = "story-start-fresh";
    link.addEventListener("click", startFreshStory);
    holder.appendChild(link);
  }

  function toggleMore(open) {
    var button = document.getElementById("story-more");
    var list = document.getElementById("story-more-list");
    if (!button || !list) return;
    var wanted = open === undefined ? list.hidden : open;
    list.hidden = !wanted;
    button.setAttribute("aria-expanded", wanted ? "true" : "false");
  }

  /* "Start a new story" makes one. It used to empty the boxes and leave the
   * reader on the same saved story, so the words they had just written were
   * gone from the only place they existed. The story on screen is saved
   * into its own id, a second story is created beside it, and this tab
   * moves to that. Nothing the old story held is touched. */
  function startFreshStory() {
    var kept = store();
    if (!kept) return;
    /* The box may hold words the 600ms timer has not written yet. */
    saveTyping();
    kept.saveLive();
    var made = kept.create({ run: {} });
    if (made.error) {
      toast(
        made.error === "full-count"
          ? "You already have 25 stories. Delete one first."
          : "Couldn't save — browser storage is full."
      );
      return;
    }
    writeRun(kept.bound(made.story));
    setField("user_story", "");
    setField("story_type", "User story");
    setField("context", "");
    var idBox = labelBox();
    if (idBox) idBox.value = "";
    sayAboutLabel("");
    clearStoryResults();
    showStartFresh(false);
    if (window.QAGStoriesUI) window.QAGStoriesUI.paint();
    fieldsReady(document);
    toast("Started " + made.story.label + ". Your other story is safe.");
    var box = document.getElementById("story-user-story");
    if (box) box.focus();
  }

  /* ---------- what Ship check reads back ---------- */

  function readJsonBlock(id) {
    var holder = document.getElementById(id);
    if (!holder) return null;
    try {
      return JSON.parse(holder.textContent);
    } catch (e) {
      return null;
    }
  }

  /* A result only belongs to the run when it was made from the run's story.
   * Check the example while a real story sits in the run and the two must
   * not mix. */
  function sameStory(run) {
    var shown = fieldValue("user_story").trim();
    return !!run && !!shown && String(run.story || "").trim() === shown;
  }

  function saveStoryAnalysis() {
    var analysis = readJsonBlock("story-analysis-data");
    if (!analysis) return;
    var run = readRun();
    if (!sameStory(run)) return;
    run.story_analysis = analysis;
    writeRun(run);
  }

  /* The Overview asks "what is the one thing to answer next?". The answer
   * comes from what the senior tester already found, so it travels with the
   * story rather than being worked out again. */
  function saveStoryNotes() {
    var notes = readJsonBlock("story-notes-data");
    if (!notes) return;
    var run = readRun();
    if (!sameStory(run)) return;
    run.story_notes = notes;
    writeRun(run);
  }

  function saveDuelSummary() {
    var duel = readJsonBlock("duel-data");
    if (!duel) return;
    var run = readRun();
    if (!sameStory(run)) return;
    run.duel_summary = duel;
    writeRun(run);
  }

  function saveAutomationToRun() {
    var data = readJsonBlock("automation-data");
    if (!data || !data.script) return;
    var run = readRun();
    if (!run) return;
    run.automation = {
      script: data.script,
      selected_ids: data.selected_ids || []
    };
    writeRun(run);
  }

  function useCriteria() {
    saveStoryResultToRun();
    window.location.href = "/requirements/criteria";
  }

  /* Straight from the story result to Risk radar, which runs on arrival. */
  function findRisks() {
    var run = saveStoryResultToRun();
    if (!run) return;
    run.autorun_risks = true;
    writeRun(run);
    window.location.href = "/risks";
  }

  /* ---------- shared empty state ---------- */

  function emptyState(root, onSaved) {
    var card = el("div", "card card-form");
    var onTestCases = !!document.getElementById("test-cases-root");
    card.appendChild(
      el("h2", null, onTestCases ? "Turn criteria into test cases" : "No story yet")
    );
    card.appendChild(
      el(
        "p",
        "muted",
        onTestCases
          ? "Each test names the criteria it covers, so you can see what is " +
            "still untested. Check a story first, or paste one here."
          : "Check a story first, or paste one here to carry on."
      )
    );
    /* One greyed row, so a reader who has written nothing can still see
       what a test case from this tool looks like. The page used to be a
       title over an empty form. */
    if (onTestCases) {
      card.appendChild(
        el("p", "sample-row muted mono", "TC-001 · $20.01 order gets 10% off · AC-1")
      );
      var tryIt = el("button", "btn", "Try the demo");
      tryIt.setAttribute("type", "button");
      tryIt.setAttribute("data-try-demo", "");
      card.appendChild(tryIt);
    }

    var link = el("a", "btn", "Check a story first");
    link.setAttribute("href", "/requirements/story");

    var body = el("div", "form-body");

    var storyField = fieldBox("paste-story", "Story");
    var storyBox = el("textarea", "short");
    storyBox.id = "paste-story";
    storyBox.setAttribute("rows", "4");
    storyBox.setAttribute("maxlength", "3000");
    storyBox.setAttribute("placeholder", "As a shopper, I want…");
    storyField.appendChild(storyBox);
    storyField.appendChild(fieldUnder("paste-story", "", 3000));

    var acField = fieldBox("paste-criteria", "Acceptance criteria", {
      hint: "One criterion per block, separated by a blank line."
    });
    var acBox = el("textarea");
    acBox.id = "paste-criteria";
    acBox.setAttribute("rows", "6");
    acBox.setAttribute("placeholder", "One criterion per block, separated by a blank line.");
    acField.appendChild(acBox);

    var save = el("button", "btn btn-primary", "Save and continue");
    save.setAttribute("type", "button");
    save.addEventListener("click", function () {
      var story = storyBox.value.trim();
      if (!story) {
        storyBox.focus();
        return;
      }
      var blocks = acBox.value.split(/\n\s*\n/).filter(function (block) {
        return block.trim() !== "";
      });
      writeRun({
        story: story,
        story_type: "User story",
        context: "",
        criteria: renumber(blocks),
        autorun_test_cases: false
      });
      onSaved();
    });

    card.appendChild(el("h3", null, "Paste a story and criteria"));
    body.appendChild(storyField);
    body.appendChild(acField);
    var pasteActions = el("div", "form-actions");
    pasteActions.appendChild(save);
    pasteActions.appendChild(link);
    body.appendChild(pasteActions);
    card.appendChild(body);
    root.appendChild(card);
    fieldsReady(root);
  }

  function storyDetails(run) {
    var details = document.createElement("details");
    details.appendChild(el("summary", null, "Story"));
    details.appendChild(el("p", null, run.story || ""));
    var edit = el("a", null, "Edit story");
    edit.setAttribute("href", "/requirements/story");
    details.appendChild(edit);
    return details;
  }

  /* ---------- step 2: the acceptance criteria editor ---------- */

  function growTextarea(box) {
    box.style.height = "auto";
    box.style.height = box.scrollHeight + "px";
  }

  /* Open the last criterion for editing, the way clicking it would. */
  function openLastCriterion() {
    var rows = document.querySelectorAll("#criteria-root .ac-row .ac-text");
    if (!rows.length) return;
    var last = rows[rows.length - 1];
    last.click();
    var boxes = document.querySelectorAll("#criteria-root .ac-row textarea");
    var box = boxes[boxes.length - 1];
    if (box && !box.hidden) box.focus();
  }

  function renderCriteria() {
    var root = document.getElementById("criteria-root");
    if (!root) return;
    root.textContent = "";
    var run = readRun();
    if (!run || !run.story) {
      emptyState(root, renderCriteria);
      return;
    }
    run.criteria = renumber(run.criteria);

    var split = el("div", "req-split");

    /* ---- left: the criteria themselves ---- */
    var card = el("div", "card req-main");
    var head = el("div", "row card-head");
    head.appendChild(el("h2", "card-title", "Acceptance criteria"));
    head.appendChild(el("span", "spacer"));
    var add = el("button", "btn btn-sm", "+ Add criterion");
    add.setAttribute("type", "button");
    add.addEventListener("click", function () {
      run.criteria.push({ id: "", text: "" });
      run.criteria = renumber(run.criteria);
      writeRun(run);
      renderCriteria();
      /* The new row opens as an editor with the cursor in it. Focusing a
       * textarea that is still hidden does nothing, which is why the new
       * criterion used to look like a row you could not type in. */
      openLastCriterion();
    });
    head.appendChild(add);
    card.appendChild(head);
    card.appendChild(
      el("p", "muted small", "From your story. Edit freely — ids follow the order.")
    );

    var list = el("div", "ac-list");
    run.criteria.forEach(function (criterion, index) {
      list.appendChild(criterionRow(run, criterion, index));
    });
    card.appendChild(list);
    card.appendChild(storyDetails(run));
    split.appendChild(card);

    /* ---- right: what each criterion is linked to ---- */
    split.appendChild(linkedCard(run));
    root.appendChild(split);
    syncGenerate(run);
    fieldsReady(root);
  }

  /* ---------- what a criterion is linked to ---------- */

  var AC_ID = /\bAC-\d+\b/gi;
  /* How many test ids a trace row names before it starts counting. */
  var TRACE_IDS = 3;

  function caseList(run) {
    if (run && run.test_cases && run.test_cases.result) {
      return run.test_cases.result.test_cases || [];
    }
    return [];
  }

  /* The test cases that name this criterion in their "Linked to" line. */
  function casesFor(run, id) {
    var wanted = String(id || "").toUpperCase();
    var found = [];
    caseList(run).forEach(function (one) {
      var said = String((one && one.traceability) || "").toUpperCase();
      var ids = said.match(AC_ID) || [];
      if (ids.indexOf(wanted) !== -1 && found.indexOf(one.id) === -1) {
        found.push(one.id);
      }
    });
    return found;
  }

  /* A note from the senior tester that names this criterion by id. */
  function decisionNotes(run, id) {
    var notes = ((run && run.story_notes) || {}).limit_notes || [];
    var wanted = String(id || "").toUpperCase();
    return notes.filter(function (note) {
      var ids = String(note || "").toUpperCase().match(AC_ID) || [];
      return ids.indexOf(wanted) !== -1;
    });
  }

  function squashed(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  /* Edited since the test cases were written: the suite keeps the list it
   * was built from, so the two can be compared line for line. */
  function changedSinceTests(run, index, criterion) {
    var built = run && run.test_cases ? run.test_cases.criteria : null;
    if (!built || index >= built.length) return false;
    return squashed(built[index]) !== squashed(criterion.text);
  }

  var STATUS = {
    decision: { words: "Needs a decision", chip: "chip-warn", tile: "warn", icon: "alert" },
    changed: { words: "Changed", chip: "chip-info", tile: "info", icon: "refresh" },
    tested: { words: "Tested", chip: "chip-ok", tile: "ok", icon: "check" },
    none: { words: "No tests yet", chip: "", tile: "quiet", icon: "dot" }
  };

  function statusOfCriterion(run, criterion, index) {
    if (decisionNotes(run, criterion.id).length) return "decision";
    if (changedSinceTests(run, index, criterion)) return "changed";
    if (casesFor(run, criterion.id).length) return "tested";
    return "none";
  }

  var ICON_PATHS = {
    alert: [
      "M10.3 3.9 2.6 17.1a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
      "M12 9v4M12 17h.01"
    ],
    check: ["M20 6 9 17l-5-5"],
    refresh: [
      "M20 11a8 8 0 0 0-13.7-5.3L4 8",
      "M4 4v4h4",
      "M4 13a8 8 0 0 0 13.7 5.3L20 16",
      "M20 20v-4h-4"
    ],
    dot: ["M12 8v8M8 12h8"]
  };

  function iconTile(name, tone) {
    var tile = el("span", "icon-tile tile-" + tone);
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.5");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    (ICON_PATHS[name] || ICON_PATHS.dot).forEach(function (d) {
      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    tile.appendChild(svg);
    return tile;
  }

  /* Given / When / Then, one to a line.
   *
   * The card squashed every criterion into one paragraph, so three steps
   * read as one sentence, and above it printed the first eight of those
   * same words as a title. The steps keep their own lines here, and the
   * title is a name or an id rather than the words again. */
  function stepLines(text) {
    var whole = squashed(text);
    if (!whole) return [];
    return whole
      .split(/(?=\b(?:Given|When|Then|And|But)\b)/)
      .map(squashed)
      .filter(Boolean);
  }

  /* "Scenario: …" is a name somebody wrote for this criterion. Anything
   * else is only its first words, and printing those above the same words
   * again is the card saying everything twice. The id goes there instead,
   * which is what a reader quotes anyway. */
  function scenarioLine(text) {
    var first = stepLines(text)[0] || "";
    return /^Scenario:/i.test(first) ? first : "";
  }

  function cardTitle(criterion) {
    return scenarioLine(criterion.text) || criterion.id;
  }

  function bodyText(text) {
    var lines = stepLines(text);
    if (scenarioLine(text)) lines = lines.slice(1);
    return lines.join("\n");
  }

  function arrowMark() {
    var mark = el("span", "arrow", "→");
    mark.setAttribute("aria-hidden", "true");
    return mark;
  }

  /* A trace starts at the story's own id, from the run or from the saved
   * story behind it. "STORY" is only for a story that has no id at all. */
  function storyLabel(run) {
    var label = run && run.story_label ? String(run.story_label).trim() : "";
    if (!label) {
      var open = openStory();
      label = open ? String(open.label || "").trim() : "";
    }
    return label || "STORY";
  }

  function traceRow(run, criterion) {
    var row = el("div", "trace");
    row.appendChild(el("span", "chip chip-id", storyLabel(run)));
    row.appendChild(arrowMark());
    row.appendChild(el("span", "chip chip-id", criterion.id));
    var cases = casesFor(run, criterion.id);
    if (cases.length) {
      row.appendChild(arrowMark());
      /* Nineteen ids in one chip is a single unbreakable word 692px wide,
       * which on a phone pushed the whole desk off the side of the screen.
       * Three, then a count: the list itself is on the test-cases desk. */
      var shown = cases.slice(0, TRACE_IDS);
      var words = shown.join(", ");
      if (cases.length > shown.length) {
        words += " +" + (cases.length - shown.length) + " more";
      }
      var chip = el("span", "chip chip-id", words);
      chip.setAttribute("title", cases.join(", "));
      row.appendChild(chip);
    } else {
      row.appendChild(el("span", "muted small", "no test yet"));
    }
    return row;
  }

  function linkedCard(run) {
    var card = el("div", "card req-side");
    var head = el("div", "row card-head");
    head.appendChild(el("h2", "card-title", "What's linked"));
    head.appendChild(el("span", "spacer"));
    var all = run.criteria.filter(function (one) {
      return one.text.trim() !== "";
    });
    var linked = all.filter(function (one) {
      return casesFor(run, one.id).length > 0;
    });
    head.appendChild(
      el(
        "span",
        "chip " + (all.length && linked.length === all.length ? "chip-ok" : ""),
        linked.length + " / " + all.length + " linked"
      )
    );
    card.appendChild(head);

    var rows = el("div", "trace-rows");
    all.slice(0, 6).forEach(function (one) {
      rows.appendChild(traceRow(run, one));
    });
    if (all.length > 6) {
      rows.appendChild(el("p", "muted small", "and " + (all.length - 6) + " more"));
    }
    if (!all.length) {
      rows.appendChild(el("p", "muted", "Nothing to link yet. Add a criterion first."));
    }
    card.appendChild(rows);

    all.forEach(function (one) {
      decisionNotes(run, one.id).forEach(function (note) {
        card.appendChild(el("p", "note note-warn", note));
      });
    });

    var actions = el("div", "form-actions");
    var back = el("a", "btn", "Back to story");
    back.setAttribute("href", "/requirements/story");
    actions.appendChild(back);
    var stale =
      !!window.QAGRun && window.QAGRun.statusOf("test_cases", run).state === "stale";
    var generate = el(
      "button",
      "btn btn-primary",
      stale ? "Update test cases" : "Generate test cases"
    );
    generate.setAttribute("type", "button");
    generate.id = "generate-test-cases";
    generate.addEventListener("click", function () {
      var current = readRun() || run;
      current.autorun_test_cases = true;
      writeRun(current);
      window.location.href = "/requirements/test-cases";
    });
    actions.appendChild(generate);
    card.appendChild(actions);
    /* A disabled button says why, and not only in a title attribute. The
     * line is always here so typing can show and hide it without a redraw
     * that would take the caret out of the box being typed in. */
    var why = el("p", "form-note", "Add at least one criterion to generate test cases.");
    why.id = "generate-why";
    card.appendChild(why);
    return card;
  }

  /* Is there anything to generate test cases from? */
  function canGenerate(run) {
    return nonEmpty(run).length > 0;
  }

  /* The enable rule, run again on every keystroke. A reader who typed their
   * first criterion and found the button still grey had to add a second one
   * and delete it to wake it up. */
  function syncGenerate(run) {
    var button = document.getElementById("generate-test-cases");
    if (!button) {
      return;
    }
    var ready = canGenerate(run);
    button.disabled = !ready;
    button.setAttribute("aria-disabled", ready ? "false" : "true");
    var why = document.getElementById("generate-why");
    if (why) {
      why.hidden = ready;
    }
  }

  function criterionRow(run, criterion, index) {
    var row = el("div", "ac-row");
    var state = statusOfCriterion(run, criterion, index);
    var look = STATUS[state];
    row.setAttribute("data-state", state);
    row.appendChild(iconTile(look.icon, look.tile));

    var words = el("div", "ac-words");
    words.appendChild(el("p", "ac-title", cardTitle(criterion)));

    /* A criterion with nothing in it yet had an empty paragraph here: no
     * words, no height, nothing to click and nothing for a screen reader
     * to read out. It says what to do instead, and it is still tall
     * enough to press. */
    var words_said = bodyText(criterion.text);
    var shown = el("p", "ac-text", words_said || "Write the criterion…");
    if (!words_said) shown.classList.add("ac-text-empty");
    shown.setAttribute("tabindex", "0");
    shown.setAttribute("role", "button");
    shown.setAttribute("aria-label", "Edit " + (criterion.id || "this criterion"));

    var box = el("textarea");
    box.setAttribute("rows", "3");
    box.setAttribute("aria-label", "Text of " + criterion.id);
    box.value = criterion.text;
    box.hidden = true;
    box.addEventListener("input", function () {
      run.criteria[index].text = box.value;
      run.criteria = renumber(run.criteria);
      writeRun(run);
      growTextarea(box);
      syncGenerate(run);
    });
    /* Leaving the box puts the words back, so the row reads as a sentence
     * again rather than as a form that never closes.
     *
     * This used to redraw every row. Clicking "Generate test cases" after
     * typing fired blur first, the button the mouse was over was thrown
     * away and rebuilt, and the click landed on nothing: the first press
     * did nothing and the second one worked. Only this row is redrawn now,
     * so every button outside it survives the blur and one click is enough. */
    box.addEventListener("blur", function () {
      closeEditor(run, criterion, index, row, shown, box);
    });

    function openEditor() {
      shown.hidden = true;
      box.hidden = false;
      growTextarea(box);
      box.focus();
    }
    shown.addEventListener("click", openEditor);
    shown.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openEditor();
      }
    });
    words.appendChild(shown);
    words.appendChild(box);
    row.appendChild(words);

    var side = el("div", "ac-side");
    side.appendChild(el("span", "chip " + look.chip, look.words));
    var buttons = el("div", "row ac-actions");
    buttons.appendChild(
      moveButton(run, index, -1, "↑", "Move " + criterion.id + " up")
    );
    buttons.appendChild(
      moveButton(run, index, 1, "↓", "Move " + criterion.id + " down")
    );

    var remove = el("button", "btn btn-small btn-danger", "Delete");
    remove.setAttribute("type", "button");
    remove.setAttribute("aria-label", "Delete " + criterion.id);
    remove.addEventListener("click", function () {
      buttons.textContent = "";
      buttons.appendChild(el("span", "small", "Remove " + criterion.id + "?"));
      var yes = el("button", "btn btn-small btn-danger", "Yes");
      yes.setAttribute("type", "button");
      yes.addEventListener("click", function () {
        run.criteria.splice(index, 1);
        run.criteria = renumber(run.criteria);
        writeRun(run);
        renderCriteria();
      });
      var no = el("button", "btn btn-small", "No");
      no.setAttribute("type", "button");
      no.addEventListener("click", renderCriteria);
      buttons.appendChild(yes);
      buttons.appendChild(no);
      yes.focus();
    });
    buttons.appendChild(remove);
    side.appendChild(buttons);
    row.appendChild(side);
    return row;
  }

  /* Put one row back into its reading state, in place. Everything it can
   * say about itself - the headline, the words, the status chip - comes
   * from the run, so this is the same answer a full redraw would give. */
  function closeEditor(run, criterion, index, row, shown, box) {
    if (box.hidden) return;
    box.hidden = true;
    shown.hidden = false;
    var latest = readRun() || run;
    var text = ((latest.criteria || [])[index] || criterion).text || "";
    criterion.text = text;
    shown.textContent = bodyText(text);
    var title = row.querySelector(".ac-title");
    if (title) title.textContent = cardTitle(criterion);
    var state = statusOfCriterion(latest, criterion, index);
    var look = STATUS[state];
    row.setAttribute("data-state", state);
    var chip = row.querySelector(".ac-side > .chip");
    if (chip) {
      chip.className = "chip " + look.chip;
      chip.textContent = look.words;
    }
    syncGenerate(latest);
  }

  function moveButton(run, index, step, label, aria) {
    var button = el("button", "btn btn-small", label);
    button.setAttribute("type", "button");
    button.setAttribute("aria-label", aria);
    var target = index + step;
    if (target < 0 || target >= run.criteria.length) {
      button.disabled = true;
      button.setAttribute("aria-disabled", "true");
      return button;
    }
    button.addEventListener("click", function () {
      var moved = run.criteria.splice(index, 1)[0];
      run.criteria.splice(target, 0, moved);
      run.criteria = renumber(run.criteria);
      writeRun(run);
      renderCriteria();
    });
    return button;
  }


  /* ---------- step 3: the test cases page ---------- */

  function renderTestCases() {
    var root = document.getElementById("test-cases-root");
    if (!root) return;
    root.textContent = "";
    var run = readRun();
    if (!run || !run.story) {
      emptyState(root, renderTestCases);
      root.appendChild(exampleOnlyCard());
      return;
    }
    var criteria = nonEmpty(run);

    var card = el("div", "card");
    card.setAttribute("data-input-card", "Your criteria");
    card.appendChild(el("h2", null, "Test cases"));
    var preview = (run.story || "").slice(0, 120);
    card.appendChild(el("p", "muted", preview));
    var line = el("p", "muted small");
    line.appendChild(
      document.createTextNode(criteria.length + " acceptance criteria · ")
    );
    var edit = el("a", null, "Edit criteria");
    edit.setAttribute("href", "/requirements/criteria");
    line.appendChild(edit);
    card.appendChild(line);

    var form = el("form", "tc-form");
    form.id = "tc-form";
    form.setAttribute("hx-post", "/requirements/test-cases/run");
    /* An AI call: app.js stops it before it leaves if there is no key. */
    form.setAttribute("data-needs-key", "");
    form.setAttribute("data-error-title", "Could not write test cases");
    form.setAttribute("hx-target", "#test-cases-output");
    form.setAttribute("hx-swap", "innerHTML");
    form.setAttribute("hx-indicator", "#tc-progress");

    var storyInput = el("input");
    storyInput.type = "hidden";
    storyInput.name = "user_story";
    storyInput.value = run.story || "";
    form.appendChild(storyInput);

    var criteriaInput = el("input");
    criteriaInput.type = "hidden";
    criteriaInput.name = "criteria_json";
    criteriaInput.value = JSON.stringify(criteria);
    form.appendChild(criteriaInput);

    var focus = groupBox("Coverage focus", {
      hint: "The kinds of case this run should write."
    });
    FOCUS_OPTIONS.forEach(function (option, i) {
      var wrap = el("label", "choice");
      var input = el("input");
      input.type = "checkbox";
      input.name = "coverage_focus";
      input.value = option;
      input.checked = true;
      input.id = "focus-" + i;
      wrap.appendChild(input);
      wrap.appendChild(document.createTextNode(" " + (FOCUS_WORDS[option] || option)));
      focus.appendChild(wrap);
    });
    form.appendChild(focus);

    var actions = el("div", "form-actions");
    var generate = el("button", "btn btn-primary");
    generate.id = "tc-generate";
    generate.type = "submit";
    generate.setAttribute("data-busy-label", "Writing tests…");
    generate.appendChild(el("span", "btn-label", "Generate test cases"));
    actions.appendChild(generate);

    var example = el("button", "btn", "Load example");
    example.setAttribute("type", "button");
    example.setAttribute("hx-post", "/requirements/test-cases/example");
    example.setAttribute("hx-target", "#test-cases-output");
    example.setAttribute("hx-swap", "innerHTML");
    actions.appendChild(example);
    form.appendChild(actions);

    var progress = el(
      "p",
      "htmx-indicator working",
      "Writing test cases for " + criteria.length + " criteria…"
    );
    progress.insertBefore(el("span", "spin"), progress.firstChild);
    progress.id = "tc-progress";
    form.appendChild(progress);

    card.appendChild(form);
    root.appendChild(card);
    fieldsReady(root);

    if (window.htmx) window.htmx.process(root);
    if (window.QAG && window.QAG.initInputCards) window.QAG.initInputCards(root);

    /* Always send what sessionStorage holds right now. */
    form.addEventListener("htmx:configRequest", function (event) {
      var latest = readRun() || run;
      event.detail.parameters.user_story = latest.story || "";
      event.detail.parameters.criteria_json = JSON.stringify(nonEmpty(latest));
      /* The limits often live in the context, not in a criterion. */
      event.detail.parameters.context = latest.context || "";
    });

    if (run.autorun_test_cases) {
      run.autorun_test_cases = false;
      writeRun(run);
      if (window.htmx) window.htmx.trigger(form, "submit");
    } else if (run.test_cases && run.test_cases.result) {
      /* A refresh keeps whatever list the user last accepted. */
      renderList(run.test_cases);
    }
  }

  function exampleOnlyCard() {
    var card = el("div", "card");
    card.appendChild(
      el("p", "muted", "You can still look at a saved example.")
    );
    var example = el("button", "btn", "Load example");
    example.setAttribute("type", "button");
    example.setAttribute("hx-post", "/requirements/test-cases/example");
    example.setAttribute("hx-target", "#test-cases-output");
    example.setAttribute("hx-swap", "innerHTML");
    card.appendChild(example);
    if (window.htmx) window.htmx.process(card);
    return card;
  }

  /* ---------- result card: filters and downloads ---------- */

  function applyFilter(chip) {
    var filter = chip.getAttribute("data-filter");
    var chips = document.querySelectorAll("#tc-filters .chip");
    Array.prototype.forEach.call(chips, function (other) {
      var on = other === chip;
      other.classList.toggle("now", on);
      other.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var cards = document.querySelectorAll("#tc-list .tc-card");
    Array.prototype.forEach.call(cards, function (card) {
      var category = card.getAttribute("data-category");
      card.hidden = !(filter === "all" || category === filter);
    });
  }

  function download(kind, filename) {
    var holder = document.getElementById("tc-data");
    var status = document.getElementById("download-status");
    if (!holder) return;
    if (status) status.textContent = "Building the file…";
    var payload;
    try {
      payload = JSON.parse(holder.textContent);
    } catch (e) {
      if (status) status.textContent = "Could not read the test cases.";
      return;
    }
    fetch("/requirements/test-cases/export." + kind, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (response) {
        if (!response.ok) throw new Error("export failed");
        return response.blob();
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        if (status) status.textContent = "";
      })
      .catch(function () {
        if (status) status.textContent = "Could not build the file. Try again.";
      });
  }

  /* ---------- step 4: settings, the generated project, the ZIP ---------- */

  function selectEl(name, options, value) {
    var box = el("select");
    box.name = name;
    box.id = name;
    options.forEach(function (option) {
      var item = el("option", null, option);
      item.value = option;
      if (option === value) item.selected = true;
      box.appendChild(item);
    });
    return box;
  }

  function labelled(text, control, options) {
    var field = fieldBox(control.id, text, options);
    field.appendChild(control);
    return field;
  }

  function selectedCasesCard(cases) {
    var card = el("div", "card");
    var head = el("div", "row card-head");
    head.appendChild(el("h2", "card-title", "Selected test cases"));
    head.appendChild(el("span", "spacer"));
    var change = el("a", "btn btn-sm", "Change selection");
    change.setAttribute("href", "/requirements/test-cases");
    head.appendChild(change);
    card.appendChild(head);
    /* One chip per case: the id people quote, then what it is about. */
    var list = el("div", "picked-chips");
    cases.forEach(function (one) {
      var chip = el("span", "chip picked-chip");
      chip.appendChild(el("span", "picked-id", one.id));
      chip.appendChild(document.createTextNode(" · " + one.title));
      list.appendChild(chip);
    });
    card.appendChild(list);
    card.appendChild(
      el("p", "muted small", cases.length + " test case" + (cases.length === 1 ? "" : "s"))
    );
    return card;
  }

  /* Browsers only mean something for Playwright. */
  function toggleBrowsers(form) {
    var choice = form.querySelector('[name="framework_choice"]');
    var box = form.querySelector("#browser-field");
    if (!choice || !box) return;
    box.hidden = choice.value.indexOf("Playwright") !== 0;
  }

  function settingsCard() {
    var card = el("div", "card");
    card.appendChild(el("h2", null, "Settings"));
    card.appendChild(
      labelled(
        "Framework & language",
        selectEl("framework_choice", FRAMEWORK_CHOICES, FRAMEWORK_CHOICES[0])
      )
    );
    card.appendChild(
      labelled(
        "Structure",
        selectEl("structure_choice", STRUCTURE_CHOICES, STRUCTURE_CHOICES[0])
      )
    );

    var browsers = groupBox("Browsers");
    browsers.id = "browser-field";
    BROWSER_CHOICES.forEach(function (name, index) {
      var wrap = el("label", "choice");
      var input = el("input");
      input.type = "checkbox";
      input.name = "browsers";
      input.value = name;
      input.checked = index === 0;
      wrap.appendChild(input);
      wrap.appendChild(document.createTextNode(" " + name));
      browsers.appendChild(wrap);
    });
    card.appendChild(browsers);

    var url = el("input");
    url.type = "url";
    url.name = "base_url";
    url.id = "base_url";
    url.maxLength = 200;
    url.placeholder = "https://staging.aurora-shop.dev";
    card.appendChild(
      labelled("Base URL", url, {
        optional: true,
        hint: "Where the generated tests should start."
      })
    );
    return card;
  }

  function exampleButton() {
    var example = el("button", "btn", "Load example");
    example.setAttribute("type", "button");
    example.setAttribute("hx-post", "/requirements/automation/example");
    example.setAttribute("hx-target", "#automation-output");
    example.setAttribute("hx-swap", "innerHTML");
    return example;
  }

  function renderAutomation() {
    var root = document.getElementById("automation-root");
    if (!root) return;
    root.textContent = "";
    var run = readRun() || {};
    var cases = run.automation_cases || [];

    if (!cases.length) {
      var empty = el("div", "card card-form");
      empty.appendChild(el("h2", null, "No test cases selected"));
      empty.appendChild(
        el("p", "muted", "Pick the cases you want automated on step 3.")
      );
      var pick = el("a", "btn", "Pick test cases");
      pick.setAttribute("href", "/requirements/test-cases");
      var actions = el("div", "empty-actions");
      actions.appendChild(pick);
      actions.appendChild(exampleButton());
      empty.appendChild(actions);
      root.appendChild(empty);
      if (window.htmx) window.htmx.process(root);
      if (window.QAG && window.QAG.initInputCards) window.QAG.initInputCards(root);
      /* The selection may be gone while the project it produced is not.
       * Reading it again must not cost a second AI call either way. */
      restoreAutomationView();
      return;
    }

    root.appendChild(selectedCasesCard(cases));

    var form = el("form", "tc-form");
    form.id = "automation-form";
    form.setAttribute("hx-post", "/requirements/automation/run");
    /* An AI call: app.js stops it before it leaves if there is no key. */
    form.setAttribute("data-needs-key", "");
    form.setAttribute("data-error-title", "Could not write the code");
    form.setAttribute("hx-target", "#automation-output");
    form.setAttribute("hx-swap", "innerHTML");
    form.setAttribute("hx-indicator", "#automation-progress");

    var selected = el("input");
    selected.type = "hidden";
    selected.name = "selected_json";
    selected.value = JSON.stringify(cases);
    form.appendChild(selected);

    form.appendChild(settingsCard());

    var actions = el("div", "form-actions");
    var generate = el("button", "btn btn-primary");
    generate.id = "automation-generate";
    generate.type = "submit";
    generate.setAttribute("data-busy-label", "Writing code…");
    generate.appendChild(el("span", "btn-label", "Generate automation"));
    actions.appendChild(generate);
    actions.appendChild(exampleButton());
    form.appendChild(actions);

    var progress = el(
      "p",
      "htmx-indicator working",
      "Writing tests for " + cases.length + " test case" +
        (cases.length === 1 ? "" : "s") + "…"
    );
    progress.insertBefore(el("span", "spin"), progress.firstChild);
    progress.id = "automation-progress";
    form.appendChild(progress);

    root.appendChild(form);
    fieldsReady(root);
    if (window.htmx) window.htmx.process(root);
    if (window.QAG && window.QAG.initInputCards) window.QAG.initInputCards(root);
    toggleBrowsers(form);
    restoreAutomationView();

    /* Always send what sessionStorage holds right now. */
    form.addEventListener("htmx:configRequest", function (event) {
      var latest = readRun() || run;
      event.detail.parameters.selected_json = JSON.stringify(
        latest.automation_cases || cases
      );
    });
  }

  /* Show one file of the generated project. */
  function showFile(tab) {
    var wanted = tab.getAttribute("data-file");
    var tabs = document.querySelectorAll(".file-tab");
    Array.prototype.forEach.call(tabs, function (other) {
      other.classList.toggle("now", other === tab);
    });
    var bodies = document.querySelectorAll(".file-body");
    Array.prototype.forEach.call(bodies, function (body) {
      body.hidden = body.getAttribute("data-file") !== wanted;
    });
  }

  function copyText(text, statusId) {
    var status = document.getElementById(statusId);
    function done(message) {
      if (status) status.textContent = message;
    }
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          done("Copied");
        },
        function () {
          done("Could not copy");
        }
      );
      return;
    }
    done("Could not copy");
  }

  /* Long lines across, or long lines wrapped. The switch says which it is
   * doing, so nobody has to guess from the shape of the code. */
  function toggleWrap() {
    var box = document.querySelector(".file-code");
    var button = document.getElementById("wrap-code");
    if (!box || !button) return;
    var wrapped = box.classList.toggle("wrap");
    button.setAttribute("aria-pressed", wrapped ? "true" : "false");
    button.textContent = wrapped ? "Don't wrap" : "Wrap lines";
  }

  function visibleCode() {
    var bodies = document.querySelectorAll(".file-body");
    for (var i = 0; i < bodies.length; i += 1) {
      if (bodies[i].hidden) continue;
      /* The line-number gutter lives in the <pre> beside the <code>, so
       * the code itself is what Copy reads. */
      var code = bodies[i].querySelector("code");
      return (code || bodies[i]).textContent;
    }
    return "";
  }

  function downloadZip() {
    var holder = document.getElementById("automation-data");
    var status = document.getElementById("automation-status");
    if (!holder) return;
    if (status) status.textContent = "Building the ZIP…";
    var payload;
    try {
      payload = JSON.parse(holder.textContent);
    } catch (e) {
      if (status) status.textContent = "Could not read the project.";
      return;
    }
    fetch("/requirements/automation/export.zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (response) {
        if (!response.ok) throw new Error("export failed");
        return response.blob();
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = "qa-genius-automation.zip";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        if (status) status.textContent = "";
      })
      .catch(function () {
        if (status) status.textContent = "Could not build the ZIP. Try again.";
      });
  }

  /* ---------- choosing test cases to automate (step 3 -> step 4) ---------- */

  function caseBoxes() {
    return document.querySelectorAll("#tc-list .tc-select");
  }

  /* The ids ticked on screen right now, in list order. */
  function readSelection() {
    var ids = [];
    Array.prototype.forEach.call(caseBoxes(), function (box) {
      if (box.checked) ids.push(box.getAttribute("data-case-id"));
    });
    return ids;
  }

  function saveSelection(ids) {
    var run = readRun() || {};
    run.automation_selection = ids;
    writeRun(run);
  }

  function updateSelectionUi() {
    var ids = readSelection();
    var count = document.getElementById("selected-count");
    var button = document.getElementById("automate-selected");
    var hint = document.getElementById("select-hint");
    if (count) count.textContent = ids.length + " selected";
    if (button) button.disabled = ids.length === 0 || ids.length > MAX_SELECTED;
    if (hint) {
      if (ids.length > MAX_SELECTED) {
        hint.textContent = "Select up to " + MAX_SELECTED + " test cases.";
      } else if (ids.length === 0) {
        hint.textContent = "Tick at least one test case to automate it.";
      } else {
        hint.textContent = "";
      }
    }
    var bar = document.getElementById("tc-select-bar");
    // The hint line comes and goes, so the bar is not always one height.
    if (bar) barHeight(bar);
  }

  /* ---------- the selection bar while it is stuck ---------- */

  /* The bar is sticky, so "is it stuck?" is not a scroll position: the list
   * it belongs to starts somewhere down the page. One pixel of nothing above
   * it answers the question — when that leaves the top of the window, the
   * bar is holding the top of the list. */
  function barHeight(bar) {
    var height = Math.ceil(bar.getBoundingClientRect().height);
    if (height) {
      document.documentElement.style.setProperty("--tc-bar-h", height + "px");
    }
  }

  function watchSelectBar() {
    var bar = document.getElementById("tc-select-bar");
    if (!bar || bar.getAttribute("data-watched") === "yes") return;
    barHeight(bar);
    if (!window.IntersectionObserver || !bar.parentNode) return;
    bar.setAttribute("data-watched", "yes");
    var sentinel = document.createElement("div");
    sentinel.className = "tc-stick-sentinel";
    sentinel.setAttribute("aria-hidden", "true");
    bar.parentNode.insertBefore(sentinel, bar);
    // The same number the CSS sticks the bar at, read from the bar itself.
    var top = parseInt(window.getComputedStyle(bar).top, 10) || 0;
    new IntersectionObserver(
      function (entries) {
        bar.classList.toggle("is-stuck", !entries[0].isIntersecting);
      },
      { rootMargin: "-" + (top + 1) + "px 0px 0px 0px", threshold: 0 }
    ).observe(sentinel);
  }

  /* Tick what the run remembers, and forget ids this list no longer has. */
  function restoreSelection() {
    var boxes = caseBoxes();
    if (!boxes.length) return;
    var run = readRun() || {};
    var wanted = run.automation_selection || [];
    Array.prototype.forEach.call(boxes, function (box) {
      box.checked = wanted.indexOf(box.getAttribute("data-case-id")) !== -1;
    });
    saveSelection(readSelection());
    updateSelectionUi();
  }

  function setAllSelected(on) {
    Array.prototype.forEach.call(caseBoxes(), function (box) {
      box.checked = on;
    });
    saveSelection(readSelection());
    updateSelectionUi();
  }

  /* Hand the chosen cases to step 4. They travel in sessionStorage, never the server. */
  function automateSelected() {
    var ids = readSelection();
    if (!ids.length || ids.length > MAX_SELECTED) return;
    var shown = displayedList();
    var all = shown && shown.result ? shown.result.test_cases || [] : [];
    var chosen = all.filter(function (one) {
      return ids.indexOf(one.id) !== -1;
    });
    if (!chosen.length) return;
    var run = readRun() || {};
    run.automation_selection = ids;
    run.automation_cases = chosen;
    writeRun(run);
    window.location.href = "/requirements/automation";
  }

  /* ---------- the displayed list, its history, and proposals ---------- */

  /* Read the list the result card is showing right now. */
  function displayedList() {
    var holder = document.getElementById("tc-data");
    if (!holder) return null;
    try {
      return JSON.parse(holder.textContent);
    } catch (e) {
      return null;
    }
  }

  function proposedList() {
    var holder = document.getElementById("tc-proposed");
    if (!holder) return null;
    try {
      return JSON.parse(holder.textContent);
    } catch (e) {
      return null;
    }
  }

  /* Remember what is on screen. A fresh list starts its history over. */
  function rememberDisplayed(fresh) {
    var shown = displayedList();
    if (!shown) return;
    var run = readRun() || {};
    run.test_cases = shown;
    if (fresh) run.test_cases_history = [];
    writeRun(run);
    showUndo();
  }

  function showUndo() {
    var button = document.getElementById("undo-btn");
    if (!button) return;
    var run = readRun() || {};
    var history = run.test_cases_history || [];
    button.hidden = history.length === 0;
  }

  /* Draw a list the browser already holds. The HTML comes from the server. */
  function renderList(payload, after) {
    var target = document.getElementById("test-cases-output");
    if (!target || !payload) return;
    fetch("/requirements/test-cases/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (response) {
        if (!response.ok) throw new Error("render failed");
        return response.text();
      })
      .then(function (html) {
        target.innerHTML = html;
        if (window.htmx) window.htmx.process(target);
        showUndo();
        restoreSelection();
        if (after) after();
        runPendingRisks();
      })
      .catch(function () {
        /* Leave what is on screen alone; the saved run is still intact. */
      });
  }

  function acceptChanges() {
    var proposal = proposedList();
    if (!proposal) return;
    var run = readRun() || {};
    var history = run.test_cases_history || [];
    if (run.test_cases) {
      history.push(run.test_cases);
      while (history.length > HISTORY_MAX) history.shift();
    }
    run.test_cases_history = history;
    run.test_cases = proposal;
    writeRun(run);
    clearProposal();
    /* The new list replaces the panel, so the way back is added after it. */
    renderList(proposal, backToRiskRadar);
  }

  /* Drop one case from a saved {result, criteria} payload. Returns a new
   * payload, or null when the id is not in it. Pure: the caller stores it. */
  function withoutCase(payload, caseId) {
    if (!payload || !payload.result || !payload.result.test_cases) return null;
    var cases = payload.result.test_cases;
    var kept = [];
    for (var i = 0; i < cases.length; i++) {
      if (cases[i] && cases[i].id === caseId) continue;
      kept.push(cases[i]);
    }
    if (kept.length === cases.length) return null;
    return {
      result: { test_cases: kept, summary: payload.result.summary },
      criteria: payload.criteria
    };
  }

  /* Remove a case the senior tester added. The list before the removal goes on the undo
   * stack, so the Undo button brings it straight back. */
  function removePrincipalCase(caseId) {
    var run = readRun() || {};
    var current = run.test_cases || displayedList();
    var next = withoutCase(current, caseId);
    if (!next) return;
    var history = run.test_cases_history || [];
    history.push(current);
    while (history.length > HISTORY_MAX) history.shift();
    run.test_cases_history = history;
    run.test_cases = next;
    writeRun(run);
    clearProposal();
    renderList(next);
  }

  /* A matrix run no tool can do is not the automation's fault, but whoever
   * reads the checks column should know somebody still has to run it. */
  function showManualNote() {
    var note = document.getElementById("automation-manual-note");
    if (!note) return;
    var run = readRun() || {};
    var manual = run.matrix && run.matrix.manual_only ? run.matrix.manual_only : 0;
    note.hidden = !manual;
  }

  /* A sample on screen is nobody's story, so it is never saved over one. */
  function markExampleStory(isExample) {
    var run = readRun() || {};
    if (isExample) run.story_is_example = true;
    else delete run.story_is_example;
    writeRun(run);
  }

  function undoLastChange() {
    var run = readRun() || {};
    var history = run.test_cases_history || [];
    if (!history.length) return;
    var previous = history.pop();
    run.test_cases_history = history;
    run.test_cases = previous;
    writeRun(run);
    clearProposal();
    renderList(previous);
  }

  /* The Risk radar page saved the risks it wants tests for and sent the user
   * here. Ask for those cases once, then forget the request. */
  function runPendingRisks() {
    var run = readRun();
    if (!run || !run.pending_risks || !run.pending_risks.length) return;
    if (!document.getElementById("tc-proposal") || !window.htmx) return;
    var risks = run.pending_risks;
    delete run.pending_risks;
    run.came_from_risks = true;
    writeRun(run);
    window.htmx.ajax("POST", "/requirements/test-cases/refine", {
      target: "#tc-proposal",
      swap: "innerHTML",
      values: { mode: "risks", risks_json: JSON.stringify(risks) }
    });
  }

  /* After accepting cases written for risks, offer the way back. */
  function backToRiskRadar() {
    var run = readRun() || {};
    var panel = document.getElementById("tc-proposal");
    if (!panel || !run.came_from_risks) return;
    var card = el("div", "card");
    var link = el("a", null, "← Back to Risk radar");
    link.setAttribute("href", "/risks");
    link.id = "back-to-risks";
    card.appendChild(link);
    panel.appendChild(card);
    run.came_from_risks = false;
    writeRun(run);
  }

  function clearProposal() {
    var panel = document.getElementById("tc-proposal");
    if (panel) panel.textContent = "";
  }

  function toggleRefinePanel(open) {
    var panel = document.getElementById("refine-panel");
    if (!panel) return;
    panel.hidden = !open;
    if (open) {
      var box = document.getElementById("refine-instruction");
      if (box) box.focus();
    }
  }

  document.addEventListener("click", function (event) {
    if (closest(event.target, "#use-criteria")) {
      useCriteria();
      return;
    }
    if (closest(event.target, "#find-risks")) {
      findRisks();
      return;
    }
    var chip = closest(event.target, "#tc-filters .chip");
    if (chip) {
      applyFilter(chip);
      return;
    }
    if (closest(event.target, "#download-csv")) {
      download("csv", "qa-genius-test-cases.csv");
      return;
    }
    if (closest(event.target, "#download-xlsx")) {
      download("xlsx", "qa-genius-test-cases.xlsx");
      return;
    }
    var tab = closest(event.target, ".file-tab");
    if (tab) {
      showFile(tab);
      return;
    }
    if (closest(event.target, "#copy-code")) {
      copyText(visibleCode(), "copy-status");
      return;
    }
    if (closest(event.target, "#wrap-code")) {
      toggleWrap();
      return;
    }
    if (closest(event.target, "#copy-command")) {
      var command = document.getElementById("run-command");
      copyText(command ? command.textContent : "", "command-status");
      return;
    }
    if (closest(event.target, "#download-zip")) {
      downloadZip();
      return;
    }
    if (closest(event.target, "#select-all-cases")) {
      setAllSelected(true);
      return;
    }
    if (closest(event.target, "#clear-selected-cases")) {
      setAllSelected(false);
      return;
    }
    if (closest(event.target, "#automate-selected")) {
      automateSelected();
      return;
    }
    if (closest(event.target, "#refine-open")) {
      toggleRefinePanel(true);
      return;
    }
    if (closest(event.target, "#refine-cancel")) {
      toggleRefinePanel(false);
      return;
    }
    if (closest(event.target, "#accept-changes")) {
      acceptChanges();
      return;
    }
    if (closest(event.target, "#keep-current")) {
      clearProposal();
      return;
    }
    if (closest(event.target, "#undo-btn")) {
      undoLastChange();
      return;
    }
    var remove = closest(event.target, ".pq-remove");
    if (remove) {
      removePrincipalCase(remove.getAttribute("data-case-id"));
      return;
    }
    /* A row in the test-cases table opens in place. The row is the button,
     * so it works from the keyboard without a second control. */
    var row = closest(event.target, ".tc-row-main");
    if (row) {
      toggleRow(row);
      return;
    }
    if (closest(event.target, "#story-more")) {
      toggleMore();
      return;
    }
    if (!closest(event.target, ".more-menu")) toggleMore(false);
    if (closest(event.target, "#save-draft")) {
      draftPop(true);
      return;
    }
    if (closest(event.target, "#draft-save")) {
      saveDraft();
      return;
    }
    if (closest(event.target, "#draft-cancel")) {
      draftPop(false);
    }
  });

  document.addEventListener("input", function (event) {
    if (closest(event.target, "#story-label")) {
      checkStoryLabel();
      return;
    }
    /* The story, its type and the context save themselves 600ms after the
     * last keystroke, so nothing typed is lost by walking to another desk
     * before pressing Check story. */
    if (closest(event.target, "#story-form")) saveTypingSoon();
  });

  document.addEventListener("change", function (event) {
    if (closest(event.target, "#story-label")) {
      saveStoryLabel();
      return;
    }
    if (closest(event.target, "#story-form")) saveTyping();
  });

  /* Leaving the field is the reader saying they have finished typing it. */
  document.addEventListener(
    "blur",
    function (event) {
      if (closest(event.target, "#story-label")) saveStoryLabel();
    },
    true
  );

  /* A tab closed or a page left mid-sentence still keeps the sentence. */
  if (window.addEventListener) {
    window.addEventListener("beforeunload", function () {
      if (document.getElementById("story-form")) saveTyping();
    });
  }

  function toggleRow(row) {
    var card = closest(row, ".tc-card");
    var body = card ? card.querySelector(".tc-body") : null;
    if (!body) return;
    var open = row.getAttribute("aria-expanded") === "true";
    row.setAttribute("aria-expanded", open ? "false" : "true");
    body.hidden = open;
  }

  document.addEventListener("change", function (event) {
    var form = document.getElementById("automation-form");
    if (form && closest(event.target, '[name="framework_choice"]')) {
      toggleBrowsers(form);
      return;
    }
    if (!closest(event.target, "#tc-list .tc-select")) return;
    saveSelection(readSelection());
    updateSelectionUi();
  });

  /* Strengthen and Refine post the list the browser holds, never the server. */
  document.addEventListener("htmx:configRequest", function (event) {
    var detail = event.detail;
    if (!detail || !detail.path) return;
    if (detail.path.indexOf("/requirements/test-cases/refine") === -1) return;
    var run = readRun() || {};
    var current = run.test_cases || displayedList() || {};
    var source = detail.elt ? detail.elt.id : "";
    var instruction = "";
    var box = document.getElementById("refine-instruction");
    if (source === "refine-submit" && box) instruction = box.value;
    detail.parameters.user_story = run.story || "";
    detail.parameters.context = run.context || "";
    detail.parameters.criteria_json = JSON.stringify(
      current.criteria || nonEmpty(run)
    );
    detail.parameters.current_json = JSON.stringify(current.result || {});
    if (detail.parameters.mode !== "risks") {
      detail.parameters.mode =
        source === "refine-submit" ? "instruction" : "strengthen";
    }
    detail.parameters.instruction = instruction;
    detail.parameters.coverage_focus = checkedFocus();
  });

  function checkedFocus() {
    var boxes = document.querySelectorAll(
      '#tc-form input[name="coverage_focus"]:checked'
    );
    var values = [];
    Array.prototype.forEach.call(boxes, function (box) {
      values.push(box.value);
    });
    return values.length ? values : FOCUS_OPTIONS.slice();
  }

  document.addEventListener("htmx:afterSwap", function (event) {
    var detail = event.detail;
    var path = detail && detail.pathInfo ? detail.pathInfo.requestPath : "";
    if (!path && detail && detail.xhr) path = detail.xhr.responseURL || "";
    if (path.indexOf("/requirements/story/run") !== -1 ||
        path.indexOf("/requirements/story/example") !== -1) {
      saveStoryResultToRun();
      markExampleStory(path.indexOf("/requirements/story/example") !== -1);
      saveStoryAnalysis();
      saveStoryNotes();
      /* Load example swaps in a duel result alongside the story one. */
      saveDuelSummary();
    }
    if (path.indexOf("/requirements/story/duel") !== -1) {
      saveDuelSummary();
    }
    if (path.indexOf("/requirements/story/") !== -1) {
      rememberStoryView();
      showStartFresh(Boolean(fieldValue("user_story").trim()));
    }
    if (path.indexOf("/requirements/automation/") !== -1) {
      saveAutomationToRun();
      showManualNote();
      rememberAutomationView();
    }
    if (path.indexOf("/requirements/test-cases/run") !== -1) {
      rememberDisplayed(true);
    } else if (path.indexOf("/requirements/test-cases/example-strengthen") !== -1) {
      /* A proposal, not a list: nothing to remember. */
    } else if (path.indexOf("/requirements/test-cases/example") !== -1) {
      rememberDisplayed(true);
    } else if (path.indexOf("/requirements/test-cases/render") !== -1) {
      rememberDisplayed(false);
    }
    restoreSelection();
    watchSelectBar();
    runPendingRisks();
  });

  document.addEventListener("DOMContentLoaded", function () {
    keepPreview();
    restoreStoryPage();
    fillStoryLabel();
    renderCriteria();
    renderTestCases();
    renderAutomation();
    watchSelectBar();
  });

  /* The pure helpers the unit tests in tests/js reach for. The page itself
   * never goes through here. */
  if (typeof window !== "undefined") {
    window.QAGFlow = {
      withoutCase: withoutCase,
      renumber: renumber,
      restoreStoryPage: restoreStoryPage,
      startFreshStory: startFreshStory,
      clearStoryResults: clearStoryResults,
      rememberStoryView: rememberStoryView,
      RESULT_BOXES: RESULT_BOXES,
      canGenerate: canGenerate,
      syncGenerate: syncGenerate,
      cardTitle: cardTitle,
      bodyText: bodyText,
      labelProblem: labelProblem,
      isAutoLabel: isAutoLabel,
      openLastCriterion: openLastCriterion,
    };
  }
})();
