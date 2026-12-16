/* QA-Genius v2: the smart test matrix.
 * The AI proposes factors; every row, count and coverage number on this page
 * is computed by the server from qagenius/pairwise.py. Editing a factor, a
 * value, a rule or a pin re-posts to /build only -- no AI runs on an edit.
 * Only server HTML is inserted; everything this file writes goes in through
 * textContent. */
(function () {
  "use strict";

  var RUN_KEY = "qag.run";
  var DEBOUNCE_MS = 300;
  var pinned = [];
  var timer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function readRun() {
    try {
      var raw = sessionStorage.getItem(RUN_KEY);
      var run = raw ? JSON.parse(raw) : null;
      return run && typeof run === "object" ? run : null;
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

  function criteriaTexts(run) {
    if (run && run.test_cases && run.test_cases.criteria) {
      return run.test_cases.criteria;
    }
    return ((run && run.criteria) || []).map(function (one) {
      return typeof one === "string" ? one : (one && one.text) || "";
    });
  }

  function currentCases(run) {
    if (run && run.test_cases && run.test_cases.result) {
      return run.test_cases.result.test_cases || [];
    }
    return [];
  }

  /* ---------- reading the editor back out of the page ---------- */

  function readFactors() {
    var factors = [];
    var blocks = document.querySelectorAll(".matrix-factor");
    Array.prototype.forEach.call(blocks, function (block) {
      var name = block.querySelector(".matrix-factor-name");
      var values = [];
      var chips = block.querySelectorAll(".chip-value");
      Array.prototype.forEach.call(chips, function (chip) {
        values.push(chip.getAttribute("data-value") || chipText(chip));
      });
      factors.push({ name: name ? name.value : "", values: values });
    });
    return factors;
  }

  /* Why each factor is worth varying, read straight off the editor. It
   * travels with every rebuild and every reopen, so the line under a factor
   * is still there after an edit and after a reload. */
  function readReasons() {
    var reasons = {};
    var blocks = document.querySelectorAll(".matrix-factor");
    Array.prototype.forEach.call(blocks, function (block) {
      var name = block.querySelector(".matrix-factor-name");
      var why = block.querySelector(".matrix-reason");
      if (!name || !why) return;
      var key = String(name.value || "").trim().toLowerCase();
      var words = String(why.textContent || "").trim();
      if (key && words) reasons[key] = words;
    });
    return reasons;
  }

  /* The chip holds its value plus a × button, so the button's text is cut. */
  function chipText(chip) {
    var text = "";
    Array.prototype.forEach.call(chip.childNodes, function (node) {
      if (node.nodeType === 3) text += node.nodeValue;
    });
    return text.trim();
  }

  function readRules() {
    var rules = [];
    var items = document.querySelectorAll(".matrix-rule");
    Array.prototype.forEach.call(items, function (item) {
      rules.push({
        if_factor: item.getAttribute("data-if-factor") || "",
        if_value: item.getAttribute("data-if-value") || "",
        then_factor: item.getAttribute("data-then-factor") || "",
        then_value: item.getAttribute("data-then-value") || "",
        reason: item.getAttribute("data-reason") || "",
        source: item.getAttribute("data-source") || "standard"
      });
    });
    return rules;
  }

  /* The rules the AI guessed that nobody has said yes to yet. They travel
   * with every edit so a rebuild, and then a reload, still shows them. */
  function readSuggested() {
    var found = [];
    var items = document.querySelectorAll(".matrix-suggested-rule");
    Array.prototype.forEach.call(items, function (item) {
      found.push({
        if_factor: item.getAttribute("data-if-factor") || "",
        if_value: item.getAttribute("data-if-value") || "",
        then_factor: item.getAttribute("data-then-factor") || "",
        then_value: item.getAttribute("data-then-value") || "",
        reason: item.getAttribute("data-reason") || "",
        source: "ai"
      });
    });
    return found;
  }

  function editorBody() {
    return {
      factors: readFactors(),
      rules: readRules(),
      pinned: pinned,
      reasons: readReasons(),
      from_ai: fromAi(),
      suggested: readSuggested()
    };
  }

  /* Whether a model proposed what is on screen, kept across edits so the
   * footer does not change its mind when a value is typed. */
  function fromAi() {
    var data = readMatrixData();
    return Boolean(data && data.from_ai);
  }

  /* ---------- talking to the server ---------- */

  /* Suggesting factors is an AI call, so it needs the browser's keys the
   * same way every HTMX request gets them. Without this the server saw no
   * key and quietly handed back the standard factors. */
  function keyHeader(headers) {
    var into = headers || {};
    if (window.QAG && window.QAG.headerKeys) {
      into["X-QAG-Keys"] = JSON.stringify(window.QAG.headerKeys());
    }
    return into;
  }

  function post(path, payload) {
    return fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (response) {
      return response.text();
    });
  }

  function showMatrix(html) {
    var output = byId("matrix-output");
    if (!output) return;
    output.innerHTML = html;
    rememberMatrix();
    paintPagePill();
    if (window.QAGRun) window.QAGRun.announceResult();
  }

  /* "9 runs · 35 of 35 pairs", read off the matrix that is on screen. */
  function paintPagePill() {
    if (!window.QAG || !window.QAG.setPagePill) return;
    var data = readMatrixData();
    if (!data || !data.runs) {
      window.QAG.setPagePill("");
      return;
    }
    window.QAG.setPagePill(
      data.runs + " runs · " + data.covered_pairs + " of " + data.valid_pairs + " pairs"
    );
  }

  function rebuild() {
    post("/requirements/matrix/build", editorBody())
      .then(showMatrix)
      .catch(function () {
        var output = byId("matrix-output");
        if (!output) return;
        output.textContent = "";
        var card = el("div", "card error-card");
        card.appendChild(el("p", null, "Could not rebuild the matrix. Try again."));
        output.appendChild(card);
      });
  }

  function queueRebuild() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(rebuild, DEBOUNCE_MS);
  }

  function showEditor(html) {
    var root = byId("matrix-root");
    if (!root) return;
    root.innerHTML = html;
    markRules();
    if (window.QAG && window.QAG.initFields) window.QAG.initFields(root);
    rememberMatrix();
    paintPagePill();
  }

  /* The rule rows carry their parts as data so readRules never parses text. */
  function markRules() {
    var items = document.querySelectorAll(".matrix-rule");
    Array.prototype.forEach.call(items, function (item) {
      if (item.getAttribute("data-if-factor")) return;
      var strong = item.querySelectorAll("strong");
      if (strong.length < 2) return;
      var left = strong[0].textContent.split("=");
      var right = strong[1].textContent.split("=");
      item.setAttribute("data-if-factor", left[0] || "");
      item.setAttribute("data-if-value", left.slice(1).join("=") || "");
      item.setAttribute("data-then-factor", right[0] || "");
      item.setAttribute("data-then-value", right.slice(1).join("=") || "");
    });
    var chips = document.querySelectorAll(".chip-value");
    Array.prototype.forEach.call(chips, function (chip) {
      if (!chip.getAttribute("data-value")) {
        chip.setAttribute("data-value", chipText(chip));
      }
    });
  }

  /* The editor as it stands, drawn by the server with no AI call: what the
   * browser saved, or the standard set with Suggest from my story beside
   * it. Opening this desk used to POST to /suggest every single time, which
   * spent the reader's quota on a page they had only looked at. */
  function draw(saved) {
    var form = new FormData();
    if (saved) {
      form.append("saved_json", JSON.stringify(saved));
      pinned = saved.pinned || [];
    } else {
      pinned = [];
    }
    return fetch("/requirements/matrix/editor", { method: "POST", body: form })
      .then(function (response) {
        return response.text();
      })
      .then(showEditor)
      .catch(function () {
        drawFailed(byId("matrix-root"));
      });
  }

  function drawFailed(root) {
    if (!root) return;
    root.textContent = "";
    var card = el("div", "card error-card");
    card.appendChild(
      el("p", null, "Could not open the test matrix. Reload the page and try again.")
    );
    root.appendChild(card);
  }

  /* The AI call, and the only one on this desk. It happens when somebody
   * presses Suggest from my story, never on a page load. */
  function suggest(button) {
    /* The one AI call that does not go through htmx, so it asks for the
     * key itself rather than sending a request that cannot work. */
    var where = byId("matrix-suggest");
    if (window.QAGKeys && !window.QAGKeys.ask(button || where)) return;
    var run = readRun() || {};
    var form = new FormData();
    form.append("user_story", String(run.story || ""));
    form.append("criteria_json", JSON.stringify(criteriaTexts(run)));
    form.append("cases_json", JSON.stringify(currentCases(run)));
    pinned = [];
    where = button || where;
    if (window.QAGAiError) window.QAGAiError.clear(where);
    if (window.QAGBusy) window.QAGBusy.noteUnder(byId("matrix-root"));
    var failed = null;
    fetch("/requirements/matrix/suggest", {
      method: "POST",
      headers: keyHeader(),
      body: form
    })
      .then(function (response) {
        if (
          !response.ok ||
          (response.headers.get && response.headers.get("X-QAG-Error"))
        ) {
          failed = response;
          return "";
        }
        return response.text();
      })
      .then(function (html) {
        /* An answer the AI could not give leaves the matrix exactly where
         * it was, on screen and in storage, and says so under the button. */
        if (failed) {
          if (window.QAGAiError) window.QAGAiError.fromFetch(where, failed, suggest);
          return;
        }
        showEditor(html);
      })
      .catch(function () {
        if (window.QAGAiError) window.QAGAiError.fromFetch(where, null, suggest);
        else drawFailed(byId("matrix-root"));
      })
      // The answer replaces the editor, button and all; an error leaves it
      // where it was. Either way nothing is working any more.
      .then(function () {
        if (!window.QAGBusy) return;
        window.QAGBusy.stopAll();
        window.QAGBusy.clearNote(byId("matrix-root"));
      });
  }

  function loadExample() {
    pinned = [];
    fetch("/requirements/matrix/example", { method: "POST" })
      .then(function (response) {
        return response.text();
      })
      .then(showEditor)
      .catch(function () {});
  }

  /* ---------- what Ship check reads ---------- */

  function readMatrixData() {
    var holder = byId("matrix-data");
    if (!holder) return null;
    try {
      return JSON.parse(holder.textContent);
    } catch (e) {
      return null;
    }
  }

  function rememberMatrix() {
    var data = readMatrixData();
    if (!data || !data.runs) return;
    var run = readRun();
    if (!run) return;
    run.matrix = data;
    /* A loaded sample keeps working, but is never your latest work. */
    if (byId("matrix-root").querySelector("[data-is-example]")) {
      run.matrix_is_example = true;
    } else {
      delete run.matrix_is_example;
    }
    writeRun(run);
  }

  function download(path, filename) {
    var status = byId("matrix-download-status");
    if (status) status.textContent = "Building the file…";
    fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editorBody())
    })
      .then(function (response) {
        if (!response.ok) throw new Error("bad matrix");
        return response.blob();
      })
      .then(function (blob) {
        var link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
        if (status) status.textContent = "";
      })
      .catch(function () {
        if (status) status.textContent = "Could not build the file. Check what you are varying first.";
      });
  }

  /* ---------- editing ---------- */

  function addFactor() {
    var list = byId("matrix-factor-list");
    if (!list) return;
    var block = el("div", "matrix-factor");
    var head = el("div", "row matrix-factor-head");
    var name = el("input", "ctl matrix-factor-name");
    name.setAttribute("aria-label", "Name of the thing to vary");
    name.setAttribute("maxlength", "40");
    name.value = "Something new";
    head.appendChild(name);
    var remove = el("button", "btn btn-small btn-danger matrix-remove-factor", "Remove this");
    remove.type = "button";
    head.appendChild(remove);
    block.appendChild(head);
    var values = el("div", "matrix-values");
    ["A", "B"].forEach(function (value) {
      values.appendChild(valueChip(value));
    });
    var add = el("input", "ctl matrix-add-value");
    add.setAttribute("placeholder", "add value");
    add.setAttribute("maxlength", "40");
    add.setAttribute("aria-label", "Add a value");
    values.appendChild(add);
    block.appendChild(values);
    list.appendChild(block);
    name.focus();
    name.select();
    queueRebuild();
  }

  function valueChip(value) {
    var chip = el("span", "chip-value", value);
    chip.setAttribute("data-value", value);
    var remove = el("button", "btn btn-icon-tiny matrix-remove-value", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", "Remove " + value);
    chip.appendChild(remove);
    return chip;
  }

  function addRule() {
    var factors = readFactors().filter(function (one) {
      return one.values.length > 0;
    });
    if (factors.length < 2) return;
    var list = byId("matrix-rule-list");
    if (!list) return;

    var item = el("li", "matrix-rule matrix-rule-new");
    var left = pickers(factors, "if");
    var right = pickers(factors, "then");
    item.appendChild(left.factor);
    item.appendChild(left.value);
    item.appendChild(el("span", "muted small", "never with"));
    item.appendChild(right.factor);
    item.appendChild(right.value);
    var save = el("button", "btn btn-small matrix-save-rule", "Add");
    save.type = "button";
    item.appendChild(save);
    var cancel = el("button", "btn btn-small btn-danger matrix-remove-rule", "Cancel");
    cancel.type = "button";
    item.appendChild(cancel);
    list.appendChild(item);
    var empty = byId("matrix-no-rules");
    if (empty) empty.hidden = true;
  }

  function pickers(factors, side) {
    var factor = el("select", "ctl matrix-rule-" + side + "-factor");
    factor.setAttribute("aria-label", side === "if" ? "The first one" : "The second one");
    var value = el("select", "ctl matrix-rule-" + side + "-value");
    value.setAttribute("aria-label", side === "if" ? "First value" : "Second value");
    factors.forEach(function (one) {
      var option = el("option", null, one.name);
      option.value = one.name;
      factor.appendChild(option);
    });
    if (side === "then" && factors.length > 1) factor.selectedIndex = 1;

    function fillValues() {
      value.textContent = "";
      var chosen = factors.filter(function (one) {
        return one.name === factor.value;
      })[0];
      ((chosen && chosen.values) || []).forEach(function (one) {
        var option = el("option", null, one);
        option.value = one;
        value.appendChild(option);
      });
    }
    factor.addEventListener("change", fillValues);
    fillValues();
    return { factor: factor, value: value };
  }

  function saveRule(item) {
    var ifFactor = item.querySelector(".matrix-rule-if-factor");
    var ifValue = item.querySelector(".matrix-rule-if-value");
    var thenFactor = item.querySelector(".matrix-rule-then-factor");
    var thenValue = item.querySelector(".matrix-rule-then-value");
    if (!ifFactor || !thenFactor) return;
    if (ifFactor.value === thenFactor.value) return;

    var row = el("li", "matrix-rule");
    // A rule somebody typed is theirs, not a guess from the model.
    row.setAttribute("data-source", "standard");
    row.setAttribute("data-if-factor", ifFactor.value);
    row.setAttribute("data-if-value", ifValue.value);
    row.setAttribute("data-then-factor", thenFactor.value);
    row.setAttribute("data-then-value", thenValue.value);
    var line = el("span");
    line.appendChild(el("strong", null, ifFactor.value + "=" + ifValue.value));
    line.appendChild(document.createTextNode(" never with "));
    line.appendChild(el("strong", null, thenFactor.value + "=" + thenValue.value));
    row.appendChild(line);
    row.appendChild(el("span", "spacer"));
    var remove = el("button", "btn btn-small btn-danger matrix-remove-rule", "Remove");
    remove.type = "button";
    row.appendChild(remove);
    item.parentNode.replaceChild(row, item);
    queueRebuild();
  }

  /* A suggested rule moves into the applied list only when somebody says
   * so. Nothing about it changes on the way: it keeps its words, its reason
   * and its "suggested by AI" label, so the row still says where it is from. */
  function useRule(item) {
    var list = byId("matrix-rule-list");
    if (!list || !item) return;
    var row = el("li", "matrix-rule");
    ["if-factor", "if-value", "then-factor", "then-value", "reason"].forEach(
      function (name) {
        row.setAttribute("data-" + name, item.getAttribute("data-" + name) || "");
      }
    );
    row.setAttribute("data-source", "ai");
    var line = el("span");
    line.appendChild(
      el(
        "strong",
        null,
        row.getAttribute("data-if-factor") + "=" + row.getAttribute("data-if-value")
      )
    );
    line.appendChild(document.createTextNode(" never with "));
    line.appendChild(
      el(
        "strong",
        null,
        row.getAttribute("data-then-factor") + "=" + row.getAttribute("data-then-value")
      )
    );
    row.appendChild(line);
    row.appendChild(
      el("span", "pill warn plain small rule-source", "Suggested by AI — check it")
    );
    var reason = row.getAttribute("data-reason");
    if (reason) row.appendChild(el("span", "muted small", reason));
    row.appendChild(el("span", "spacer"));
    var remove = el("button", "btn btn-small btn-danger matrix-remove-rule", "Remove");
    remove.type = "button";
    row.appendChild(remove);
    list.appendChild(row);
    item.parentNode.removeChild(item);
    var empty = byId("matrix-no-rules");
    if (empty) empty.hidden = true;
    var card = byId("matrix-suggested-card");
    var left = document.querySelectorAll(".matrix-suggested-rule");
    if (card && !left.length) card.hidden = true;
    queueRebuild();
  }

  function togglePin(button) {
    var row = parseInt(button.getAttribute("data-run"), 10);
    var table = document.querySelectorAll(".matrix-table tr");
    if (isNaN(row) || !table.length) return;
    var cells = table[row + 1] ? table[row + 1].querySelectorAll("td") : [];
    var names = [];
    var headers = table[0].querySelectorAll("th");
    Array.prototype.forEach.call(headers, function (header) {
      names.push(header.textContent.trim());
    });
    var entry = {};
    for (var i = 1; i < cells.length - 2; i++) {
      entry[names[i]] = cells[i].textContent.trim();
    }
    var key = JSON.stringify(entry);
    var at = -1;
    pinned.forEach(function (one, index) {
      if (JSON.stringify(one) === key) at = index;
    });
    if (at === -1) pinned.push(entry);
    else pinned.splice(at, 1);
    rebuild();
  }

  /* ---------- wiring ---------- */

  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || !target.closest) return;

    var ask = target.closest("#matrix-suggest");
    if (ask) {
      // An explicit click is the one time the model is asked. The button says
      // so while it runs, and a second click on it does nothing.
      if (window.QAGBusy && !window.QAGBusy.start(ask, "Thinking…")) return;
      suggest(ask);
      return;
    }
    if (target.closest("#matrix-example")) {
      loadExample();
      return;
    }
    if (target.closest("#matrix-add-factor")) {
      addFactor();
      return;
    }
    if (target.closest("#matrix-add-rule")) {
      addRule();
      return;
    }
    if (target.closest("#download-matrix-config")) {
      download("/requirements/matrix/export/playwright", "playwright.matrix.config.ts");
      return;
    }
    if (target.closest("#download-matrix-csv")) {
      download("/requirements/matrix/export/csv", "test-matrix.csv");
      return;
    }
    var save = target.closest(".matrix-save-rule");
    if (save) {
      saveRule(save.closest(".matrix-rule"));
      return;
    }
    var use = target.closest(".matrix-use-rule");
    if (use) {
      useRule(use.closest(".matrix-suggested-rule"));
      return;
    }
    var pin = target.closest(".matrix-pin");
    if (pin) {
      togglePin(pin);
      return;
    }
    var removeFactor = target.closest(".matrix-remove-factor");
    if (removeFactor) {
      var block = removeFactor.closest(".matrix-factor");
      if (block) block.parentNode.removeChild(block);
      queueRebuild();
      return;
    }
    var removeValue = target.closest(".matrix-remove-value");
    if (removeValue) {
      var chip = removeValue.closest(".chip-value");
      if (chip) chip.parentNode.removeChild(chip);
      queueRebuild();
      return;
    }
    var removeRule = target.closest(".matrix-remove-rule");
    if (removeRule) {
      var item = removeRule.closest(".matrix-rule");
      var wasNew = item && item.classList.contains("matrix-rule-new");
      if (item) item.parentNode.removeChild(item);
      if (!wasNew) queueRebuild();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    var box = event.target;
    if (!box || !box.classList || !box.classList.contains("matrix-add-value")) return;
    event.preventDefault();
    var value = box.value.trim();
    if (!value) return;
    box.parentNode.insertBefore(valueChip(value), box);
    box.value = "";
    queueRebuild();
  });

  document.addEventListener("input", function (event) {
    var box = event.target;
    if (box && box.classList && box.classList.contains("matrix-factor-name")) {
      queueRebuild();
    }
  });

  /* The source card borrows this desk's Load example. Its own button only
   * exists once the editor has rendered, so the card calls the function
   * instead and the first press works. */
  if (typeof window !== "undefined") {
    window.QAGMatrix = { loadExample: loadExample, draw: draw, suggest: suggest };
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!byId("matrix-root")) return;
    var run = readRun() || {};
    var saved = run.matrix;
    // No AI on a page load, ever. What the browser saved, or the standard
    // set with Suggest from my story beside it.
    if (saved && saved.factors && saved.factors.length >= 2) draw(saved);
    else draw(null);
  });
})();
