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
        out += `${rule.cssText}\n`;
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
