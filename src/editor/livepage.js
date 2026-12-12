"use strict";
/**
 * The web page behind the print preview. It stays in the document, hidden,
 * with its stylesheets off and its videos paused, so that the user can go
 * back to it ("Back to the page"): play a video to a frame, turn a gallery,
 * open a section. "Back to print" then takes the page again as it is.
 *
 * The page is not moved out of the document: an iframe that moves loads
 * anew, and the user's place in a video or a map would be lost.
 */
(() => {
  const { UI_ATTR } = varimargo.core;

  /** Videos and sounds that were playing when the preview came up. */
  const paused = new Set();
  /** Where each view was scrolled to. */
  const scrolled = { page: 0, print: 0 };
  /** The page's own stylesheets that Varimargo switched off. */
  let switchedOff = [];
  let adopted = [];

  const ours = (el) => el.closest(`.pm-root, [${UI_ATTR}]`);

  /** Switch the page's own stylesheets off: they are in the preview's copies. */
  function stylesOff() {
    const sheets = /** @type {(HTMLLinkElement|HTMLStyleElement)[]} */ ([...document.querySelectorAll("link[rel~='stylesheet'], style")]);
    switchedOff = sheets.filter((el) => !ours(el) && !el.disabled);
    switchedOff.forEach((el) => { el.disabled = true; });
    adopted = [...document.adoptedStyleSheets];
    document.adoptedStyleSheets = [];
  }

  function stylesOn() {
    switchedOff.forEach((el) => { el.disabled = false; });
    document.adoptedStyleSheets = adopted;
    switchedOff = [];
  }

  /** The preview's styles (Paged.js's and the copies') must not touch the page. */
  function previewStyles(on) {
    document.querySelectorAll(`style[${UI_ATTR}="paged"]`).forEach((el) => { /** @type {HTMLStyleElement} */ (el).disabled = !on; });
  }

  /** Hide the page behind the preview. */
  function hide() {
    scrolled.page = window.scrollY;
    for (const media of /** @type {NodeListOf<HTMLMediaElement>} */ (document.querySelectorAll("video, audio"))) {
      if (!media.paused && !ours(media)) {
        paused.add(media);
        media.pause();
      }
    }
    stylesOff();
    previewStyles(true);
    document.documentElement.classList.add("pm-editing");
    window.scrollTo(0, scrolled.print);
  }

  /** Show the page again, as the user left it. */
  function show() {
    scrolled.print = window.scrollY;
    document.documentElement.classList.remove("pm-editing");
    previewStyles(false);
    stylesOn();
    window.scrollTo(0, scrolled.page);
    for (const media of paused) media.play().catch(() => {}); // a sound may need a click again
    paused.clear();
  }

  varimargo.livepage = { hide, show };
})();
