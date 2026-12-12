"use strict";
/**
 * How Varimargo looks ("Marginalie"): the styles of the page view and the markup
 * of toolbar, proof sheet and consent dialog. No behaviour in here.
 *
 * EDITOR_CSS applies to the document, because the pages live there. Toolbar
 * and dialog sit in shadow roots and bring their own <style>, so the page's
 * CSS cannot reach them. Texts come from _locales/ through `msg`; a text used
 * inside an attribute goes through `attr`.
 */
(() => {
  const { SIDES, LABELS, UI_ATTR, msg, attr } = varimargo.core;
  const { SERIF, SANS } = varimargo.fonts;

  const ACCENT = "#e4007c"; // Varimargo's process magenta
  const EDITOR_CSS = `
:root {
  --varimargo-canvas: #d9d7dd; --varimargo-ink: #1d1b20; --varimargo-muted: #6f6a77; --varimargo-folio: #8f8a97;
  --varimargo-accent-text: #d4006f; --varimargo-sel-tint: rgba(228,0,124,.045);
}
@media (prefers-color-scheme: dark) {
  :root { --varimargo-canvas: #1b1a1e; --varimargo-ink: #eeedf1; --varimargo-muted: #a39fab; --varimargo-folio: #77727f;
    --varimargo-accent-text: #ff4aa5; --varimargo-sel-tint: rgba(228,0,124,.06); }
}
html.pm-editing body > :not(.pm-root) { display: none !important; } /* the page itself, behind the preview (livepage.js) */
html:not(.pm-editing) .pm-root { display: none !important; }
@media screen {
  html.pm-editing, html.pm-editing body {
    margin: 0 !important; padding: 0 !important; background: var(--varimargo-canvas) !important;
    width: auto !important; min-width: 0 !important; max-width: none !important;
    height: auto !important; overflow: auto !important;
  }
  .pm-root { padding: calc(var(--pm-bar, 68px) + 36px) var(--pm-card, 400px) 72px 0; }
  .pm-root .pagedjs_pages { display: flex; flex-direction: column; align-items: center; gap: 48px; }
  .pm-root .pagedjs_page { background: #fff; position: relative; flex: none;
    box-shadow: 0 1px 2px rgba(0,0,0,.15), 0 18px 40px -18px rgba(0,0,0,.45); }
  /* fixed: Paged.js measures against the window, so the result must not depend on how far the user has scrolled */
  .pm-root.pm-rendering { position: fixed; top: 0; left: 0; right: 0; visibility: hidden; pointer-events: none; }
}
.pm-root .pagedjs_area { position: relative; }
.pm-overlay { position: absolute; inset: 0; z-index: 2147483000; overflow: hidden; cursor: pointer; }
.pm-overlay.pm-selected { cursor: default; box-shadow: inset 0 0 0 2px ${ACCENT}; }
.pm-overlay.pm-selected::before { content: ""; position: absolute; inset: 0; background: var(--varimargo-sel-tint); pointer-events: none; }
.pm-box { position: absolute; outline: 1px dashed rgba(29,27,32,.3); pointer-events: none; }
.pm-custom .pm-box { outline: 1px dashed rgba(228,0,124,.8); }
.pm-handle { position: absolute; pointer-events: auto; touch-action: none; }
.pm-handle::after { content: ""; position: absolute; background: ${ACCENT}; opacity: 0; transition: opacity .12s; }
.pm-handle:hover::after, .pm-dragging .pm-handle::after { opacity: .9; }
.pm-top, .pm-bottom { left: 0; right: 0; height: 13px; cursor: ns-resize; }
.pm-top { top: -7px; } .pm-bottom { bottom: -7px; }
.pm-left, .pm-right { top: 0; bottom: 0; width: 13px; cursor: ew-resize; }
.pm-left { left: -7px; } .pm-right { right: -7px; }
.pm-top::after, .pm-bottom::after { left: 0; right: 0; top: 5px; height: 3px; border-radius: 2px; }
.pm-left::after, .pm-right::after { top: 0; bottom: 0; left: 5px; width: 3px; border-radius: 2px; }
/* margin values: small Plex figures between hairlines, magenta where the page deviates */
.pm-value { position: absolute; transform: translate(-50%, -50%); pointer-events: none; white-space: nowrap;
  display: flex; align-items: center; gap: 6px; padding: 2px 4px; border-radius: 3px;
  font: 500 10.5px/1 ${SANS}; font-variant-numeric: tabular-nums lining-nums; letter-spacing: .02em; color: #6c6774; }
.pm-value::before, .pm-value::after { content: ""; width: 10px; height: 1px; background: currentColor; opacity: .5; }
.pm-value-left { transform: translate(-50%, -50%) rotate(-90deg); }
.pm-value-right { transform: translate(-50%, -50%) rotate(90deg); }
.pm-custom .pm-value { color: ${ACCENT}; }
.pm-value.pm-active { color: #fff; background: ${ACCENT}; }
/* folio: the page number left of the page, level with its top edge */
.pm-pagelabel { position: absolute; top: 2px; right: calc(100% + 22px); display: flex; flex-direction: column; align-items: flex-end;
  pointer-events: none; text-align: right; font: 12px/1 ${SANS}; }
.pm-pagelabel b { font: 400 72px/.82 ${SERIF}; font-variant-numeric: lining-nums tabular-nums; color: var(--varimargo-folio); }
.pm-pagelabel.pm-selected b { color: var(--varimargo-accent-text); font-weight: 500; }
.pm-pagelabel small { font: 600 10px/1 ${SANS}; letter-spacing: .16em; text-transform: uppercase; color: var(--varimargo-muted); margin-top: 10px; }
.pm-pagelabel em { font: italic 500 15px/1.15 ${SERIF}; color: var(--varimargo-accent-text); margin-top: 7px; max-width: 76px; }
.pm-pagelabel .pm-skip { margin-top: 14px; pointer-events: auto; }
/* a page left out: folded to a strip, its number struck through (a faint line announces it) */
.pm-pagelabel b { position: relative; }
.pm-pagelabel b::after { content: ""; position: absolute; left: 50%; top: 50%; width: max(130%, .9em); height: max(.055em, 2px); border-radius: 2px;
  background: ${ACCENT}; transform: translate(-50%, -50%) rotate(-34deg) scaleX(0); transition: transform .25s cubic-bezier(.2,.8,.2,1); }
.pm-pagelabel:has(.pm-skip:hover) b::after { transform: translate(-50%, -50%) rotate(-34deg); opacity: .4; }
.pm-skipped .pm-pagelabel b::after { transform: translate(-50%, -50%) rotate(-34deg); }
.pm-skipped .pm-pagelabel b { pointer-events: auto; cursor: pointer; }
.pm-skipped:has(.pm-pagelabel b:hover, .pm-strip:hover) .pm-pagelabel b::after { opacity: .35; }
.pm-skipped .pm-pagelabel.pm-selected b { color: var(--varimargo-folio); font-weight: 400; }
@media screen {
  .pm-root { overflow-y: clip; } /* what is folded away at the end must not scroll */
  .pm-root .pagedjs_page.pm-skipped { height: 72px; box-shadow: 0 2px 0 #f4f2f6, 0 3px 0 #c6c2cc, 0 5px 0 #f4f2f6, 0 6px 0 #c6c2cc, 0 16px 24px -12px rgba(0,0,0,.45); }
  .pm-skipped > .pagedjs_sheet { clip-path: inset(50%); } /* keeps its size: Paged.js watches it */
  .pm-skipped .pm-overlay, .pm-skipped .pm-pagelabel small, .pm-skipped .pm-pagelabel em { display: none; }
  .pm-skipped .pm-pagelabel { top: 13px; }
  .pm-skipped .pm-pagelabel b { font-size: 54px; }
}
.pm-strip { position: absolute; inset: 0; z-index: 2147483000; }
@media screen {
  /* no room beside the page (placeFolios): the folio sits above it */
  .pm-folio-top .pm-root .pagedjs_pages { gap: 64px; }
  .pm-folio-top .pm-pagelabel { top: auto; right: 0; left: 0; bottom: calc(100% + 8px); flex-direction: row; align-items: baseline; gap: 8px; }
  .pm-folio-top .pm-pagelabel small { margin-top: 0; order: -1; }
  .pm-folio-top .pm-pagelabel b { font-size: 24px; }
  .pm-folio-top .pm-pagelabel em { margin-top: 0; max-width: none; white-space: nowrap; }
  .pm-folio-top .pm-pagelabel .pm-skip { margin: 0 0 0 auto; align-self: center; }
}
.pm-tip { display: none; position: absolute; padding: 6px 10px; border-radius: 6px; background: #1d1b20; color: #fff;
  font: 500 12px/1 ${SANS}; font-variant-numeric: tabular-nums; pointer-events: none; white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,.3); }
/* .pm-rendering: a layout still being made, next to the finished one */
@media print { [${UI_ATTR}], .pm-overlay, .pm-pagelabel, .pm-strip, .pm-skipped, .pm-rendering { display: none !important; } }
`;

  const LOGO = `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <path fill="#e4007c" d="M5.6 2.5h8.9l5 5v12.9a1.1 1.1 0 0 1-1.1 1.1H5.6a1.1 1.1 0 0 1-1.1-1.1V3.6a1.1 1.1 0 0 1 1.1-1.1z"/>
    <path fill="#a30059" d="M14.5 7.5h5v2.6z"/>
    <path fill="#ff8ac4" d="M14.5 2.5v5h5z"/>
    <path fill="#fff" d="M6.4 5.9H9.7L13.3 18H10.6z"/>
    <path fill="#ff9acd" d="M14.6 10H17.7L13.3 18L12 13.8z"/></svg>`;

  // A box model: four margin fields around a miniature page, two chain
  // buttons in the middle couple opposite margins.
  const BOX_HTML = (prefix) => `
    <div class="mini" aria-hidden="true"></div>
    ${SIDES.map((side) => `<label class="num num-${side}"><span class="sr">${msg("sideInMm", LABELS[side])}</span><input type="number" min="0" step="0.5" id="${prefix}-${side}"><i>mm</i></label>`).join("")}
    <button class="chain chain-tb" data-link="tb" title="${attr(msg("chainTb"))}" aria-label="${attr(msg("chainTb"))}">⇅</button>
    <button class="chain chain-lr" data-link="lr" title="${attr(msg("chainLr"))}" aria-label="${attr(msg("chainLr"))}">⇄</button>`;

  const TOOLBAR_HTML = `
<style>
  :host { all: initial; }
  [hidden] { display: none !important; }
  .ui {
    --accent: #e4007c; --accent-text: #d4006f; --accent-ink: #fff; --focus: rgba(228,0,124,.22);
    --bar: #fbfafc; --card: #ffffff; --ink: #1d1b20; --muted: #6f6a77; --line: #dcd8e1; --field: #ffffff;
    --soft: #f1eff3; --mini: #f6f4f7; --mini-lines: #efecf1; --primary-ink: #fff; --shadow: 0 1px 2px rgba(0,0,0,.08), 0 24px 60px -20px rgba(0,0,0,.35);
    --serif: ${SERIF}; --sans: ${SANS};
    color: var(--ink); font: 13.5px/1.35 var(--sans); -webkit-font-smoothing: antialiased;
  }
  @media (prefers-color-scheme: dark) {
    .ui { --accent-text: #ff4aa5; --bar: #232127; --card: #26242a; --ink: #eeedf1; --muted: #a39fab; --line: #38353e; --field: #1e1c22;
      --soft: #2f2c34; --mini: #2e2b33; --mini-lines: #38343f; --shadow: 0 30px 60px -20px rgba(0,0,0,.7); }
  }
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  /* top bar */
  .bar { position: fixed; top: 0; left: 0; right: 0; z-index: 2147483647; height: 64px; box-sizing: border-box;
    background: var(--bar); border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 22px; padding: 0 22px; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand b { font: 600 23px/1 var(--sans); color: var(--accent-text); letter-spacing: -.025em; }
  .brand span { font: 600 10px/1 var(--sans); letter-spacing: .16em; text-transform: uppercase; color: var(--muted); padding-top: 4px; }
  .seg { display: flex; background: var(--soft); border-radius: 999px; padding: 4px; }
  .seg label { position: relative; padding: 9px 15px; border-radius: 999px; color: var(--muted); font-weight: 600; font-size: 13px; cursor: pointer; white-space: nowrap; }
  .seg input { position: absolute; opacity: 0; pointer-events: none; }
  .seg label:has(input:checked) { background: var(--ink); color: var(--card); }
  .seg label:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  .end { margin-left: auto; display: flex; align-items: center; gap: 16px; }
  .info { text-align: right; font-size: 12.5px; color: var(--muted); line-height: 1.35; font-variant-numeric: tabular-nums; }
  .info b { color: var(--ink); font-weight: 600; }
  .primary { border: 0; background: var(--accent); color: var(--accent-ink); font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 999px;
    box-shadow: 0 8px 18px -8px rgba(228,0,124,.75); white-space: nowrap; }
  .primary:hover { filter: brightness(1.06); }
  .primary:disabled { background: var(--line); color: var(--muted); box-shadow: none; filter: none; cursor: default; }
  .ghost { border: 0; background: transparent; color: var(--muted); font-weight: 500; padding: 8px 6px; }
  .ghost:hover { color: var(--ink); }
  /* "Back to the page": the bar shrinks to a pill at the bottom, the page is usable */
  .web-hint, .web { display: none; }
  .ui.on-page .web-hint, .ui.on-page .web { display: inline-block; }
  .ui.on-page .edit, .ui.on-page .seg, .ui.on-page .info, .ui.on-page .brand span, .ui.on-page .card { display: none; }
  .ui.on-page .bar { top: auto; bottom: 20px; left: 50%; right: auto; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px);
    height: 60px; gap: 16px; padding: 0 10px 0 18px; border: 1px solid var(--line); border-radius: 999px; box-shadow: var(--shadow); }
  .ui.on-page .end { gap: 12px; }
  .web-hint { color: var(--muted); font-size: 13px; }

  /* the proof sheet */
  .card { position: fixed; z-index: 2147483646; top: 82px; right: 24px; width: 344px; max-height: calc(100vh - 106px); overflow: auto;
    box-sizing: border-box; background: var(--card); border-radius: 18px; box-shadow: var(--shadow); padding: 22px 22px 18px; }
  .card.collapsed .body { display: none; }
  .head { display: grid; grid-template-columns: 1fr auto; align-items: start; gap: 4px 8px; }
  .head h2 { margin: 0; font: 600 32px/1 var(--serif); font-variant-numeric: lining-nums tabular-nums; }
  .head h2 span { font: 500 14px/1 var(--sans); color: var(--muted); margin-left: 2px; }
  .tag { grid-column: 1; display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-size: 12px; color: var(--accent-text); }
  .tag::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .tag.std { color: var(--muted); } .tag.std::before { background: var(--line); }
  .fold { grid-column: 2; grid-row: 1; border: 0; background: var(--soft); color: var(--muted); width: 30px; height: 30px; border-radius: 50%; font-size: 13px; }
  .notice { margin: 16px 0 0; padding: 12px 14px 8px; border-radius: 12px; background: var(--soft); border-left: 3px solid var(--accent); }
  .notice p { margin: 0 0 6px; font-size: 12.5px; line-height: 1.45; }
  .notice b { font-weight: 600; overflow-wrap: anywhere; }
  .notice iframe { display: block; width: 100%; height: 48px; border: 0; background: transparent; }
  .box { position: relative; height: 236px; margin: 18px 0 8px; }
  .box .mini { position: absolute; left: 50%; top: 46px; width: 112px; height: 144px; transform: translateX(-50%); background: var(--mini); border: 1px solid var(--line); border-radius: 3px; }
  .box .mini::after { content: ""; position: absolute; left: 12px; right: 10px; top: 17px; bottom: 13px; border: 1.5px dashed var(--accent); border-radius: 2px;
    background: repeating-linear-gradient(var(--card) 0 4px, var(--mini-lines) 4px 7px); }
  .num { position: absolute; display: flex; align-items: baseline; gap: 2px; border: 1px solid var(--line); border-radius: 10px; background: var(--field); padding: 5px 8px 5px 6px; }
  .num:focus-within { border-color: var(--accent); box-shadow: 0 0 0 4px var(--focus); }
  .num input { width: 52px; border: 0; background: transparent; text-align: right; font: 500 25px/1 var(--serif); font-variant-numeric: lining-nums tabular-nums; padding: 0; -moz-appearance: textfield; }
  .num input:focus { outline: none; }
  .num input::-webkit-outer-spin-button, .num input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
  .num i { font-style: normal; font-size: 11px; color: var(--muted); }
  .num-top { left: 50%; top: 0; transform: translateX(-50%); }
  .num-bottom { left: 50%; bottom: 0; transform: translateX(-50%); }
  .num-left { left: 0; top: 50%; transform: translateY(-50%); }
  .num-right { right: 0; top: 50%; transform: translateY(-50%); }
  .chain { position: absolute; left: 50%; width: 28px; height: 28px; margin-left: -14px; border-radius: 50%; border: 1px solid var(--line); background: var(--field); color: var(--muted); font-size: 13px; font-weight: 700; line-height: 1; padding: 0; }
  .chain-tb { top: calc(50% - 32px); } .chain-lr { top: calc(50% + 4px); }
  .chain[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); box-shadow: 0 4px 10px -3px rgba(228,0,124,.6); }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; border-top: 1px solid var(--line); font-weight: 500; }
  .row em { font-style: normal; color: var(--muted); font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .switch { cursor: pointer; }
  .switch input { appearance: none; -webkit-appearance: none; flex: none; width: 32px; height: 18px; border-radius: 999px; background: var(--line); position: relative; margin: 0; cursor: pointer; transition: background .15s; }
  .switch input::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: left .15s; }
  .switch input:checked { background: var(--accent); }
  .switch input:checked::after { left: 16px; }
  .btns { display: flex; gap: 8px; margin-top: 12px; }
  .btns button { flex: 1; border: 0; border-radius: 10px; padding: 11px 0; font-weight: 600; font-size: 13px; background: var(--soft); }
  .btns button.dark { background: var(--ink); color: var(--card); }
  .btns button:disabled { opacity: .45; cursor: default; }
  .sec { margin-top: 18px; }
  .sec > summary, .sec > h3 { list-style: none; display: flex; justify-content: space-between; align-items: baseline; margin: 0; padding: 12px 0 0; border-top: 1px solid var(--line); cursor: pointer;
    font: 600 10.5px/1 var(--sans); letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
  .sec:not([open]) > summary { padding-bottom: 12px; }
  .sec > summary::-webkit-details-marker { display: none; }
  .sec > summary em { font: 500 12.5px/1 var(--sans); letter-spacing: 0; text-transform: none; font-style: normal; color: var(--ink); }
  .sec > summary em::after { content: " ▾"; color: var(--muted); }
  .sec[open] > summary em::after { content: " ▴"; }
  .main-def > summary { display: none; }
  .plain { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0 0; }
  select { border: 1px solid var(--line); border-radius: 8px; background: var(--field); padding: 6px 8px; }
  .link { display: block; border: 0; background: none; padding: 10px 0 0; text-align: left; color: var(--accent-text); font-weight: 500; }
  .hint { margin: 16px 0 0; font-size: 12px; line-height: 1.5; color: var(--muted); }
  kbd { font: 600 11px/1 var(--sans); border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 1px 4px; color: var(--ink); }
  @media (max-width: 1180px) { .card { width: 312px; } }
</style>
<div class="ui">
  <header class="bar">
    <div class="brand">${LOGO}<b>Varimargo</b><span>${msg("tagline")}</span></div>
    <div class="seg" role="radiogroup" aria-label="${attr(msg("modeGroup"))}">
      <label><input type="radio" name="mode" value="fixed" id="mode-fixed">${msg("modeFixed")}</label>
      <label><input type="radio" name="mode" value="individual" id="mode-individual">${msg("modeIndividual")}</label>
    </div>
    <div class="end">
      <div class="info"><b id="status"></b><br><span id="paper"></span></div>
      <button class="ghost edit" id="to-page" title="${attr(msg("toPageTitle"))}">${msg("toPage")}</button>
      <span class="web-hint">${msg("webHint")}</span>
      <button class="primary web" id="to-print" title="${attr(msg("toPrintTitle"))}">${msg("toPrint")}</button>
      <button class="primary edit" id="print" title="${attr(msg("printTitle"))}">${msg("print")}</button>
      <button class="ghost" id="close" title="${attr(msg("closeTitle"))}">${msg("close")}</button>
    </div>
  </header>
  <aside class="card" id="card" aria-label="${attr(msg("proofSheet"))}">
    <div class="head"><h2 id="sel-title"></h2><button class="fold" id="card-toggle" title="${attr(msg("foldTitle"))}" aria-expanded="true">–</button><div class="tag" id="sel-tag"></div></div>
    <div class="body">
      <div class="notice" id="perm" hidden>
        <p>${msg("permNotice", '<b id="perm-hosts"></b>')}</p>
        <iframe id="perm-frame" title="${attr(msg("permFrameTitle"))}"></iframe>
      </div>
      <div class="box" id="sel-inputs">${BOX_HTML("sel")}</div>
      <details class="sec" id="defaults"><summary>${msg("defaultsAll")} <em id="def-sum"></em></summary>
        <div class="box" id="def-inputs">${BOX_HTML("def")}</div></details>
      <label class="row switch">${msg("linkTb")}<input type="checkbox" id="link-tb"></label>
      <label class="row switch">${msg("linkLr")}<input type="checkbox" id="link-lr"></label>
      <div class="btns" id="page-btns"><button id="sel-reset" title="${attr(msg("resetTitle"))}">${msg("reset")}</button><button class="dark" id="sel-follow" title="${attr(msg("followTitle"))}">${msg("follow")}</button></div>
      <div class="sec"><h3>${msg("paperSection")}</h3>
        <div class="plain"><span>${msg("size")}</span><select id="size" aria-label="${attr(msg("sizeLabel"))}"></select></div>
        <label class="plain switch">${msg("landscape")}<input type="checkbox" id="landscape"></label>
        <label class="plain switch" title="${attr(msg("printFixedTitle"))}">${msg("printFixed")}<input type="checkbox" id="print-fixed"></label>
        <button class="link" id="all-reset">${msg("resetAll")}</button>
        <button class="link" id="forget">${msg("forgetAll")}</button>
      </div>
      <p class="hint">${msg("hint")}</p>
    </div>
  </aside>
</div>`;

  /** Dialog before the first use, see consent.js. */
  const CONSENT_HTML = `
<style>
  dialog { width: min(440px, calc(100vw - 32px)); box-sizing: border-box; border: 0; border-radius: 18px; padding: 26px 28px 22px;
    background: #fff; color: #1d1b20; font: 15px/1.5 ${SANS}; box-shadow: 0 30px 80px -20px rgba(0,0,0,.5); }
  dialog::backdrop { background: rgba(29,27,32,.45); }
  h2 { margin: 0 0 10px; font: 600 22px/1.2 ${SANS}; letter-spacing: -.02em; }
  p { margin: 0 0 14px; }
  a { color: #c4006a; }
  div { display: flex; gap: 10px; justify-content: flex-end; margin-top: 20px; }
  button { font: 600 14px/1 ${SANS}; border: 0; border-radius: 999px; padding: 12px 20px; cursor: pointer; background: #f1eff3; color: inherit; }
  #accept { background: #e4007c; color: #fff; }
  :focus-visible { outline: 2px solid #e4007c; outline-offset: 2px; }
  @media (prefers-color-scheme: dark) {
    dialog { background: #26242a; color: #eeedf1; } a { color: #ff4aa5; } button { background: #38353e; }
  }
</style>
<dialog aria-labelledby="title">
  <h2 id="title">${msg("consentTitle")}</h2>
  <p>${msg("consentText")}</p>
  <a href="${attr(msg("privacyUrl"))}" target="_blank" rel="noopener">${msg("consentPrivacy")}</a>
  <div><button type="button" id="cancel">${msg("consentCancel")}</button><button type="button" id="accept" autofocus>${msg("consentAccept")}</button></div>
</dialog>`;


  /** The round button beside a page (skip.js): a sheet with a magenta line. */
  const skipHtml = (title) => `
<style>
  :host { all: initial; }
  button { display: grid; place-items: center; width: 42px; height: 42px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
    background: #fbfafc; color: #1d1b20; box-shadow: 0 1px 2px rgba(0,0,0,.16); transition: background .15s, color .15s; }
  button:hover { background: #1d1b20; color: #fff; }
  :focus-visible { outline: 2px solid ${ACCENT}; outline-offset: 2px; }
  @media (prefers-color-scheme: dark) { button { background: #38353e; color: #eeedf1; } button:hover { background: #eeedf1; color: #1d1b20; } }
</style>
<button type="button" title="${title}" aria-label="${title}">
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6 3h8l4 4v14H6zM14 3v4h4"/><path stroke="${ACCENT}" stroke-width="2.6" d="M2.5 18.5l19-12"/></svg></button>`;

  /** The strip a page left out folds into; its title goes into <b>. */
  const STRIP_HTML = `
<style>
  :host { all: initial; }
  button { display: flex; align-items: center; justify-content: space-between; gap: 24px; width: 100%; height: 100%; padding: 0 28px; border: 0;
    background: #fff; color: #1d1b20; font: 14px/1.3 ${SANS}; text-align: left; cursor: pointer; }
  span { display: flex; flex-direction: column; min-width: 0; }
  b { font: 500 21px/1.3 ${SERIF}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  small { font: 500 12.5px/1.3 ${SANS}; color: #625d6a; }
  i { display: flex; align-items: center; gap: 8px; font-style: normal; font-weight: 600; color: #c4006a; white-space: nowrap; }
  button:hover i { text-decoration: underline; text-underline-offset: 3px; }
  :focus-visible { outline: 2px solid ${ACCENT}; outline-offset: 2px; }
</style>
<button type="button"><span><b></b><small>${msg("notPrinted")}</small></span>
  <i><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 8V3.5h10V8M7 17H4V9.5C4 8.7 4.7 8 5.5 8h13c.8 0 1.5.7 1.5 1.5V17h-3M7 14h10v6.5H7z"/></svg>${msg("printAfterAll")}</i></button>`;

  varimargo.look = { EDITOR_CSS, TOOLBAR_HTML, CONSENT_HTML, STRIP_HTML, skipHtml };
})();
