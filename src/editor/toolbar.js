"use strict";
/**
 * The bar at the top and the proof sheet on the right: reads the settings into
 * the controls and the controls into the settings. The markup is in look.js.
 */
(() => {
  const { SIZES, SIDES, SHADOW, UI_ATTR, msg, number, mmText, sameMargins } = varimargo.core;
  const { settings } = varimargo;
  const { state } = settings;
  const { view, refresh, done } = varimargo.pagination;

  /** @type {ShadowRoot} */
  let shadow;
  /** Margin fields of the selected page and of the defaults, by side. */
  const fields = { page: {}, defaults: {} };

  /** @returns {any} a control by its id */
  const $ = (id) => shadow.getElementById(id);

  const selectedMargins = () => settings.marginsOf(view.selected);

  // ---------- showing ----------

  /** @returns {boolean} false before the toolbar exists */
  function setStatus(text) {
    if (shadow) $("status").textContent = text;
    return Boolean(shadow);
  }
  const height = () => /** @type {HTMLElement} */ (shadow.querySelector(".bar")).offsetHeight;

  /** How many pages go to the printer. */
  const printCount = (pageCount) => pageCount - state.skipped.filter((n) => n <= pageCount).length;

  /** "6 pages, 2 with own margins" or "5 of 6 pages" */
  function summary(pageCount) {
    const plural = (one, many, n) => (n === 1 ? msg(one) : msg(many, n));
    const printed = printCount(pageCount);
    const pages = printed === pageCount
      ? plural("statusPagesOne", "statusPages", pageCount) : msg("statusPrinted", printed, pageCount);
    const own = Array.from({ length: pageCount }, (_, i) => i + 1).filter(settings.differs).length;
    if (!own) return pages;
    return pages + (settings.individual()
      ? plural("statusCustomOne", "statusCustom", own)
      : plural("statusRestingOne", "statusResting", own));
  }

  /** "15 mm all round" or "42 · 15 · 15 · 15 mm" */
  const describe = (m) => (SIDES.every((side) => m[side] === m.top)
    ? msg("allRound", mmText(m.top)) : `${SIDES.map((side) => number(m[side])).join(" · ")} mm`);

  /** Write into a field unless the user is typing there. */
  const show = (input, value) => { if (input !== shadow.activeElement) input.value = value; };

  /** Show margins in the fields, also while dragging. */
  function showValues(margins) {
    for (const side of SIDES) {
      show(fields.page[side], margins[side]);
      if (!settings.individual()) show(fields.defaults[side], margins[side]);
    }
  }

  /** Take over a value the user is typing, as if they had left the field. */
  const commitField = () => /** @type {HTMLElement|null} */ (shadow.activeElement)?.blur();

  function showHeading() {
    const own = settings.hasOwnMargins(view.selected);
    const tag = $("sel-tag");
    tag.classList.toggle("std", !own);
    if (settings.individual()) {
      $("sel-title").innerHTML = msg("titlePage", view.selected, view.pageCount || "…");
      tag.textContent = msg(own ? "ownMargins" : "defaultMargins");
    } else {
      $("sel-title").innerHTML = msg("titleAll", view.pageCount || "…");
      tag.textContent = msg("oneMarginAll");
    }
    if (settings.isSkipped(view.selected)) tag.textContent = msg("notPrinted");
    $("sel-reset").disabled = !own;
  }

  /** Bring every control in line with the settings. */
  function update() {
    const individual = settings.individual();
    showHeading();
    // With one set of margins for all pages, the defaults are the only ones.
    $("sel-inputs").hidden = !individual;
    $("page-btns").hidden = !individual;
    $("defaults").classList.toggle("main-def", !individual);
    if (!individual) $("defaults").open = true;
    $("def-sum").textContent = describe(state.defaults);
    showValues(selectedMargins());
    for (const side of SIDES) show(fields.defaults[side], state.defaults[side]);
    $(`mode-${state.mode}`).checked = true;
    for (const axis of ["tb", "lr"]) {
      $(`link-${axis}`).checked = state.link[axis];
      shadow.querySelectorAll(`.chain-${axis}`).forEach((b) => b.setAttribute("aria-pressed", String(state.link[axis])));
    }
    $("size").value = state.size;
    $("landscape").checked = state.landscape;
    $("print-fixed").checked = state.printFixed;
    $("print").disabled = view.pageCount > 0 && printCount(view.pageCount) === 0;
    $("paper").textContent = `${state.size} ${msg(state.landscape ? "landscapeShort" : "portrait")}`;
  }

  // ---------- controls ----------

  /**
   * Connect four margin fields.
   * @param {"sel"|"def"} prefix of their ids
   * @param {() => Margins} current
   * @param {(before: Margins, after: Margins) => void} commit
   */
  function connectFields(prefix, current, commit) {
    return Object.fromEntries(SIDES.map((side) => {
      const input = $(`${prefix}-${side}`);
      input.addEventListener("change", () => {
        const before = current();
        const value = input.valueAsNumber; // NaN if empty or not a number
        const after = value >= 0 ? settings.withMargin(before, side, value, settings.linked(side)) : before;
        input.value = after[side]; // too large or invalid values correct themselves
        if (!sameMargins(before, after)) commit(before, after);
      });
      return [side, input];
    }));
  }

  function connectMargins() {
    fields.page = connectFields("sel", selectedMargins, (before, after) => settings.commitMargins(view.selected, before, after));
    fields.defaults = connectFields("def", () => state.defaults, (before, after) => settings.update({ defaults: after }));

    const link = (axis, on) => { settings.setLink(axis, on); update(); };
    for (const axis of ["tb", "lr"]) {
      $(`link-${axis}`).addEventListener("change", (e) => link(axis, e.target.checked));
      shadow.querySelectorAll(`.chain-${axis}`).forEach((b) => b.addEventListener("click", () => link(axis, !state.link[axis])));
    }
    $("sel-reset").addEventListener("click", () => settings.resetPage(view.selected));
    $("sel-follow").addEventListener("click", () => settings.applyFrom(view.selected, selectedMargins()));
    $("all-reset").addEventListener("click", () => settings.resetAllPages());
  }

  function connectPaper() {
    for (const name of Object.keys(SIZES)) $("size").add(new Option(name, name));
    $("size").addEventListener("change", (e) => settings.update({ size: e.target.value }));
    $("landscape").addEventListener("change", (e) => settings.update({ landscape: e.target.checked }));
    $("print-fixed").addEventListener("change", (e) => settings.update({ printFixed: e.target.checked }));
    for (const mode of ["fixed", "individual"]) {
      $(`mode-${mode}`).addEventListener("change", () => settings.update({ mode }));
    }
  }

  /** "Delete everything": the second click confirms, leaving the button calls it off. */
  function connectForget() {
    const button = $("forget");
    let armed = false;
    const arm = (on, text) => { armed = on; button.textContent = msg(text); };
    button.addEventListener("blur", () => arm(false, "forgetAll"));
    button.addEventListener("click", async (e) => {
      if (!e.isTrusted) return; // a script of the page could press it too
      if (!armed) { arm(true, "forgetConfirm"); return; }
      try {
        await settings.forgetEverything();
        arm(false, "forgetDone");
      } catch (err) {
        arm(false, "forgetAll");
        setStatus(msg("error", err.message));
      }
    });
  }

  function connectWindow() {
    const card = $("card");
    $("card-toggle").addEventListener("click", () => {
      const collapsed = card.classList.toggle("collapsed");
      $("card-toggle").textContent = collapsed ? "+" : "–";
      $("card-toggle").setAttribute("aria-expanded", String(!collapsed));
    });
    $("print").addEventListener("click", async () => { await done(); window.print(); });
    $("to-page").addEventListener("click", async () => {
      await done();
      varimargo.livepage.show();
      shadow.querySelector(".ui").classList.add("on-page");
      $("to-print").focus();
    });
    $("to-print").addEventListener("click", async () => {
      // Taken while the page is in sight, as at the start (main.js).
      varimargo.pagination.setContent(varimargo.snapshot.take());
      await varimargo.styles.collect();
      varimargo.livepage.hide();
      shadow.querySelector(".ui").classList.remove("on-page");
      await offerAccess();
      refresh();
    });
    $("close").addEventListener("click", () => location.reload());
    window.addEventListener("resize", varimargo.overlay.placeFolios);
    // The pages keep clear of bar and proof sheet, whatever their size.
    new ResizeObserver(() => {
      const { style } = document.documentElement;
      style.setProperty("--pm-bar", `${height()}px`);
      style.setProperty("--pm-card", `${card.offsetWidth + 48}px`);
      varimargo.overlay.placeFolios();
    }).observe(card);
  }

  // ---------- permission notice ----------

  /** Offer access to the servers whose stylesheets cannot be read, if any. */
  async function offerAccess() {
    const origins = await varimargo.styles.offerAccess();
    $("perm").hidden = origins.length === 0;
    if (!origins.length) return;
    $("perm-hosts").textContent = origins.map((pattern) => new URL(pattern.slice(0, -2)).host).join(", ");
    $("perm-frame").src = chrome.runtime.getURL("src/permission.html");
  }

  /** The user allowed access (reported by the service worker). */
  async function accessGranted() {
    await varimargo.styles.loadBlocked();
    $("perm").hidden = true;
    refresh();
  }

  /** Varimargo's interface over the page. */
  function build() {
    const style = document.createElement("style");
    style.setAttribute(UI_ATTR, "style");
    style.textContent = varimargo.look.EDITOR_CSS;
    document.head.appendChild(style);

    const host = document.createElement("div");
    host.setAttribute(UI_ATTR, "toolbar");
    shadow = host.attachShadow(/** @type {ShadowRootInit} */ (SHADOW));
    shadow.innerHTML = varimargo.look.TOOLBAR_HTML;
    document.documentElement.appendChild(host);
    connectMargins();
    connectPaper();
    connectForget();
    connectWindow();
    update();
    chrome.runtime.onMessage.addListener((message) => { if (message?.type === "access-granted") accessGranted(); });
  }

  varimargo.toolbar = { build, update, commitField, showValues, setStatus, summary, height, offerAccess };
})();
