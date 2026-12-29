"use strict";
/**
 * The page's stylesheets: collected when the editor starts and when it takes
 * the page again (livepage.js), then filtered
 * for every pagination to the rules that apply in print.
 *
 * @typedef {object} Sheet
 * @property {string} href base address for url() in the text
 * @property {string[]} [medias] media queries around a sheet not read yet
 * @property {string|null} text null while the user's permission is missing
 */
(() => {
  const { MM, UI_ATTR } = varimargo.core;

  /** @type {Sheet[]} in document order */
  let sheets = [];

  // ---------- collecting ----------

  const wrapMedia = (text, medias) => medias.reduceRight((inner, media) => `@media ${media} {\n${inner}\n}`, text);

  /**
   * Text of a stylesheet the page itself may not read.
   * @returns {Promise<string|null>} null if the user's permission for its
   *   server might help, "" if nothing will
   */
  async function fetchText(url) {
    const res = await chrome.runtime.sendMessage({ type: "fetch-css", url });
    if (res.error) console.info("varimargo: stylesheet not readable", url, res.error);
    return res.text ?? (res.needsAccess ? null : "");
  }

  /**
   * A stylesheet and everything it imports.
   * @param {CSSStyleSheet} sheet
   * @param {string} href
   * @param {string[]} medias media queries it is subject to
   * @returns {Promise<Sheet[]>}
   */
  async function read(sheet, href, medias) {
    let rules = null;
    try { rules = sheet.cssRules; } catch { /* another server, not readable for the page */ }
    if (!rules) {
      const text = await fetchText(href);
      return [{ href, medias, text: text === null ? null : wrapMedia(text, medias) }];
    }
    const out = [];
    let text = "";
    for (const rule of rules) {
      if (!(rule instanceof CSSImportRule)) {
        text += `${rule.cssText}\n`;
      } else if (rule.styleSheet) {
        const inner = rule.media.mediaText ? [...medias, rule.media.mediaText] : medias;
        out.push(...await read(rule.styleSheet, rule.styleSheet.href || new URL(rule.href, href).href, inner));
      }
    }
    out.push({ href, text: wrapMedia(text, medias) });
    return out;
  }

  /** True for a <link> or <style> that currently has no effect. */
  const isOff = (el) => el.disabled || el.sheet?.disabled || /\balternate\b/i.test(el.rel ?? "");

  /** Read all stylesheets of the page, in document order. */
  async function collect() {
    sheets = [];
    const elements = /** @type {NodeListOf<HTMLLinkElement|HTMLStyleElement>} */ (document.querySelectorAll(
      `link[rel~='stylesheet']:not([${UI_ATTR}]), style:not([${UI_ATTR}])`));
    for (const el of elements) {
      if (isOff(el) || !el.sheet) continue;
      const medias = el.media && el.media.trim() !== "all" ? [el.media] : [];
      sheets.push(...await read(el.sheet, "href" in el ? el.href : document.baseURI, medias));
    }
    for (const sheet of document.adoptedStyleSheets) sheets.push(...await read(sheet, document.baseURI, []));
  }

  // ---------- stylesheets that need permission ----------
  // Varimargo asks for no host permissions up front. A stylesheet that neither the
  // page nor the service worker may read stays a gap until the user allows
  // access to its server (notice in the proof sheet, permission.html).

  const blocked = () => sheets.filter((sheet) => sheet.text === null);

  /**
   * Tell the service worker which servers the user may be asked about.
   * @returns {Promise<string[]>} their match patterns
   */
  async function offerAccess() {
    const res = await chrome.runtime.sendMessage({ type: "offer-access", urls: blocked().map((sheet) => sheet.href) });
    return res.origins ?? [];
  }

  /** After the permission: fill the gaps. */
  async function loadBlocked() {
    for (const sheet of blocked()) {
      const text = await fetchText(sheet.href);
      if (text !== null) sheet.text = wrapMedia(text, sheet.medias);
    }
  }

  // ---------- @media as Chrome applies it when printing ----------
  // Paged.js keeps `@media print` but drops every other @media, including
  // width queries, so responsive pages would come out in their mobile layout.
  // Instead, evaluate each query for media type print at the width of the
  // content box and pass on only the rules that apply.
  //
  // Some sites set a fixed width for large windows and keep every narrower
  // layout in `@media screen and (max-width: ...)`. In print only the fixed
  // width is left, wider than the paper (1632 px on a job advertisement, found
  // on 2026-12-29). For those, pagination.js asks for the `narrow` layout: the
  // queries for screens of a certain width count too. Plain `@media screen`
  // still does not.

  /** @type {HTMLIFrameElement|null} an invisible window of the content box's size */
  let frame = null;

  function windowOfSize(widthPx, heightPx) {
    if (!frame) {
      frame = document.createElement("iframe");
      frame.setAttribute(UI_ATTR, "media");
      frame.style.cssText = "position:fixed;left:-100000px;top:0;border:0;visibility:hidden;";
      document.documentElement.appendChild(frame);
    }
    frame.style.width = `${widthPx}px`;
    frame.style.height = `${heightPx}px`;
    frame.getBoundingClientRect(); // apply the size before matchMedia
    return frame.contentWindow;
  }

  /** Does a media type count in print? With `narrow`, "screen" does for queries about its width. */
  const typeCounts = (type, features, narrow) => type === "all" || type === "print"
    || (narrow && type === "screen" && /\bwidth\b/.test(features));

  /**
   * Does one media query apply in print? matchMedia would answer for the media
   * type screen, so the type is evaluated here and only the rest there.
   * @param {string} query e.g. "only screen and (min-width: 600px)"
   * @param {Window} win
   * @param {boolean} narrow queries for screens of a certain width count too
   */
  function applies(query, win, narrow) {
    const words = query.trim().toLowerCase().split(/\s+/);
    const modifier = words[0] === "not" || words[0] === "only" ? words.shift() : "";
    const type = /^[a-z]/.test(words[0] ?? "") ? words.shift() : "all";
    if (words[0] === "and") words.shift();
    const features = words.join(" ");
    const result = typeCounts(type, features, narrow) && (features === "" || win.matchMedia(features).matches);
    return modifier === "not" ? !result : result;
  }

  // ---------- selector lists inside parentheses ----------
  // Paged.js cuts selector lists at every comma, also inside :is(), :where()
  // and :not(), and hands the pieces to querySelectorAll, which throws ("is
  // not a valid selector"; Tailwind's prose styles, found on 2026-12-12). It
  // gets the same selectors without such commas instead: `X :is(A, B)` becomes
  // `X :is(A), X :is(B)`, `:not(A, B)` becomes `:not(A):not(B)`, and a comma in
  // a quoted attribute value becomes the escape `\2c `.

  /** More selectors than this from one rule: keep it as it is. */
  const MAX_EXPANDED = 64;

  /** Index of the quote that ends the string starting at `start`. */
  function endOfString(text, start) {
    for (let i = start + 1; i < text.length; i++) {
      if (text[i] === "\\") i++;
      else if (text[i] === text[start]) return i;
    }
    return text.length;
  }

  /**
   * Walk a selector and call `visit` for each character outside of strings
   * and escapes, with the depth of parentheses and brackets around it.
   * @param {string} text
   * @param {(c: string, i: number, depth: number) => boolean|void} visit returns true to stop
   */
  function scan(text, visit) {
    let depth = 0;
    let i = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (c === '"' || c === "'") {
        i = endOfString(text, i) + 1;
        continue;
      }
      if (c === "(" || c === "[") depth++;
      if (visit(c, i, depth)) return;
      if (c === ")" || c === "]") depth--;
      i++;
    }
  }

  /** Commas inside strings as escapes, which mean the same but are no comma to cut at. */
  function escapeCommas(text) {
    let out = "";
    let i = 0;
    while (i < text.length) {
      const end = text[i] === '"' || text[i] === "'" ? endOfString(text, i) : i;
      out += end === i ? text[i] : text.slice(i, end + 1).replaceAll(",", "\\2c ");
      i = end + 1;
    }
    return out;
  }

  /** Split at commas outside of parentheses, brackets and strings. */
  function splitList(text) {
    const cuts = [];
    scan(text, (c, i, depth) => { if (c === "," && depth === 0) cuts.push(i); });
    return [-1, ...cuts].map((cut, k) => text.slice(cut + 1, cuts[k] ?? text.length).trim());
  }

  /** Index of the parenthesis that closes the one at `open`, or -1. */
  function closing(text, open) {
    let end = -1;
    scan(text.slice(open), (c, i, depth) => {
      if (c === ")" && depth === 1) { end = open + i; return true; }
      return false;
    });
    return end;
  }

  const MATCHES_ANY = /^(is|where|matches|-webkit-any|-moz-any)$/i;

  /**
   * One complex selector as a list of selectors without commas in
   * :is(), :where() and :not(). Other functions keep their arguments.
   * @param {string} selector
   * @returns {string[]}
   */
  function expand(selector) {
    let results = [""];
    const pseudo = /:([-a-z]+)\(/gi;
    let at = 0;
    for (let match = pseudo.exec(selector); match; match = pseudo.exec(selector)) {
      if (selector[match.index - 1] === ":") continue; // ::part(), ::slotted()
      const open = match.index + match[0].length - 1;
      const end = closing(selector, open);
      if (end < 0) return [selector];
      const name = match[1];
      const isAny = MATCHES_ANY.test(name);
      if (!isAny && name.toLowerCase() !== "not") continue;
      const before = selector.slice(at, match.index);
      const alternatives = splitList(selector.slice(open + 1, end)).flatMap(expand);
      const options = isAny ? alternatives.map((alt) => `:${name}(${alt})`) : [alternatives.map((alt) => `:not(${alt})`).join("")];
      results = results.flatMap((start) => options.map((option) => start + before + option));
      if (results.length > MAX_EXPANDED) return [selector];
      at = end + 1;
      pseudo.lastIndex = at;
    }
    return results.map((start) => start + selector.slice(at));
  }

  /** The selector of a rule without commas inside parentheses. */
  function flatSelector(selectorText) {
    const all = splitList(selectorText).flatMap(expand);
    return escapeCommas(all.length > MAX_EXPANDED ? selectorText : all.join(", "));
  }

  /** A rule's text, with its selector flattened where Paged.js needs it. */
  function ruleText(rule) {
    const plain = !(rule instanceof CSSStyleRule) || rule.cssRules?.length || !rule.selectorText.includes(",")
      || !["(", '"', "'"].some((c) => rule.selectorText.includes(c));
    return plain ? rule.cssText : `${flatSelector(rule.selectorText)} { ${rule.style.cssText} }`;
  }

  /**
   * CSS text of the rules that apply, with @media resolved. Left out: imports,
   * which were collected separately, and @page rules of the site, which would
   * override the margins set in Varimargo.
   */
  function resolveMedia(rules, win, narrow) {
    let out = "";
    for (const rule of rules) {
      if (rule instanceof CSSImportRule || rule instanceof CSSPageRule) continue;
      if (rule instanceof CSSMediaRule) {
        const queries = [...rule.media];
        if (!queries.length || queries.some((query) => applies(query, win, narrow))) out += resolveMedia(rule.cssRules, win, narrow);
      } else if (!(rule instanceof CSSStyleRule) && rule.cssRules?.length) {
        // @supports, @layer, @container, ... may contain @media
        const prelude = rule.cssText.slice(0, rule.cssText.indexOf("{"));
        out += `${prelude}{\n${resolveMedia(rule.cssRules, win, narrow)}}\n`;
      } else {
        out += `${ruleText(rule)}\n`;
      }
    }
    return out;
  }

  /**
   * @param {boolean} narrow use the site's layouts for screens as narrow as the paper
   * @returns {Record<string, string>[]} stylesheets for Paged.js: {base address: text}
   */
  function forPrint(narrow) {
    const { state, pageSize, fit } = varimargo.settings;
    const [w, h] = pageSize();
    const m = fit(state.defaults);
    const win = windowOfSize((w - m.left - m.right) * MM, (h - m.top - m.bottom) * MM);
    return sheets.filter((sheet) => sheet.text !== null).map(({ href, text }) => {
      const sheet = new CSSStyleSheet({ baseURL: href });
      sheet.replaceSync(text);
      return { [href]: resolveMedia(sheet.cssRules, win, narrow) };
    });
  }

  varimargo.styles = { collect, offerAccess, loadBlocked, forPrint };
})();
