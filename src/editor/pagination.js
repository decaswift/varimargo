"use strict";
/**
 * Lays the snapshot out as print pages with Paged.js, again after every
 * change. A run happens in a hidden container and replaces the old pages only
 * when it is finished, so nothing flickers or jumps.
 */
(() => {
  const { msg, UI_ATTR } = varimargo.core;

  /**
   * What the rest of the editor needs to know about the current pages.
   * @type {{selected: number, pageCount: number}} selected page number and
   *   number of pages, 0 before the first layout
   */
  const view = { selected: 1, pageCount: 0 };

  let contentHtml = "";
  /** @type {HTMLElement|null} container of the current pages */
  let root = null;
  /** The Paged.js run that produced `root`, and the <style>s it added. */
  let previewer = null;
  let runStyles = [];
  /** @type {Promise<void>|null} the layout being made */
  let current = null;
  let again = false;

  const pageElements = () => [...(root?.querySelectorAll(".pagedjs_page") ?? [])];

  /** The first page in sight and where it is, to keep it there. */
  function scrollAnchor() {
    const pages = pageElements().map((page) => page.getBoundingClientRect());
    const index = pages.findIndex((rect) => rect.bottom > varimargo.toolbar.height());
    return index < 0 ? null : { index, offset: pages[index].top };
  }

  function restoreScroll(anchor, pages) {
    if (!anchor || !pages.length) return;
    const page = pages[Math.min(anchor.index, pages.length - 1)];
    window.scrollBy(0, page.getBoundingClientRect().top - anchor.offset);
  }

  /**
   * One run of Paged.js over the whole content, in a hidden container.
   * @param {Record<string, string>[]} styles the page's stylesheets
   */
  async function render(styles) {
    const container = document.createElement("div");
    container.className = "pm-root pm-rendering";
    document.body.appendChild(container);
    const template = document.createElement("template");
    template.innerHTML = contentHtml;
    const before = new Set(document.head.children);
    const run = new varimargo.Paged.Previewer();
    run.on("page", (page) => varimargo.toolbar.setStatus(msg("statusPaginatingPage", page.position + 1)));
    const result = () => ({ container, run, styles: [...document.head.children].filter((el) => !before.has(el)) });
    try {
      await run.preview(template.content, [...styles, { [location.href]: varimargo.settings.pageCss() }], container);
    } catch (err) {
      discard(result());
      throw err;
    }
    return result();
  }

  /** Remove a run that is not shown. */
  function discard({ container, run, styles }) {
    run.chunker?.pages.forEach((page) => page.removeListeners());
    container.remove();
    styles.forEach((el) => el.remove());
  }

  // ---------- pages wider than the paper ----------

  /** From this share of the text beyond the right margin on, the page does not fit the paper; less may be a wide table. */
  const CUT_SHARE = 0.1;

  /** Does a box within the type area clip this text (a carousel, for example)? */
  function isClipped(text, area, edge) {
    for (let el = text.parentElement; el && el !== area; el = el.parentElement) {
      if (getComputedStyle(el).overflowX !== "visible" && el.getBoundingClientRect().right <= edge) return true;
    }
    return false;
  }

  /** @returns {number} share of the text, 0 to 1, in lines that run beyond the right margin */
  function cutShare(container) {
    const range = document.createRange();
    let all = 0;
    let cut = 0;
    for (const area of container.querySelectorAll(".pagedjs_area")) {
      const edge = area.getBoundingClientRect().right + 1;
      const texts = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = /** @type {Text} */ (texts.currentNode);
        const { length } = text.data.trim();
        if (!length) continue;
        range.selectNodeContents(text);
        const rect = range.getBoundingClientRect();
        if (!rect.width) continue;
        all += length;
        if (rect.right > edge && !isClipped(text, area, edge)) cut += length;
      }
    }
    return all ? cut / all : 0;
  }

  /** The site's layouts for narrow screens are in use (styles.js); stays so once they fit better. */
  let narrow = false;
  /** Stylesheets for narrow screens that did not fit better, not to be tried again. */
  let rejected = "";

  /**
   * Lay out the content. If much of it runs off the paper, try the site's
   * layouts for narrow screens and keep them if they fit better.
   */
  async function renderToFit() {
    const styles = varimargo.styles.forPrint(narrow);
    const first = await render(styles);
    if (narrow) return first;
    const share = cutShare(first.container);
    if (share < CUT_SHARE) return first;
    const narrowStyles = varimargo.styles.forPrint(true);
    const key = JSON.stringify(narrowStyles);
    if (key === rejected || key === JSON.stringify(styles)) return first;

    discard(first); // its styles would apply to the next run too
    const second = await render(narrowStyles);
    narrow = cutShare(second.container) < share;
    if (narrow) return second;
    rejected = key;
    discard(second);
    return render(styles);
  }

  /** Lay out the content and show it in place of the old pages. */
  async function paginate() {
    const anchor = scrollAnchor();
    // The old pages watch their size and reflow on change. The styles of the
    // new run resize them too, and that reflow then fails on content that is
    // gone ("reading 'getAttribute'"). Stop watching.
    previewer?.chunker.pages.forEach((page) => page.removeListeners());

    const next = await renderToFit();

    await varimargo.overlay.dragEnd(); // do not pull the page from under the pointer
    runStyles.forEach((el) => el.remove());
    runStyles = next.styles;
    runStyles.forEach((el) => el.setAttribute(UI_ATTR, "paged")); // not the page's own (styles.js, livepage.js)
    root?.remove();
    root = next.container;
    previewer = next.run;
    root.classList.remove("pm-rendering");

    const pages = pageElements();
    view.selected = Math.min(view.selected, pages.length);
    view.pageCount = pages.length;
    pages.forEach((page, i) => varimargo.overlay.add(page, i + 1));
    varimargo.overlay.placeFolios();
    restoreScroll(anchor, pages);
    varimargo.toolbar.update();
    varimargo.toolbar.setStatus(varimargo.toolbar.summary(pages.length));
  }

  async function layOut() {
    while (again) {
      again = false;
      varimargo.toolbar.setStatus(msg("statusPaginating"));
      try {
        await paginate();
      } catch (err) {
        console.error("varimargo:", err);
        varimargo.toolbar.setStatus(msg("errorPaginate", err.message));
      }
    }
    current = null;
  }

  /**
   * Lay out the pages again. Changes during a run lead to one more run after
   * it, however many there were. Failures show in the toolbar.
   * @returns {Promise<void>} settles when the pages are up to date
   */
  function refresh() {
    again = true;
    current ??= layOut();
    return current;
  }

  /** Settles when no layout is being made. */
  const done = () => current ?? Promise.resolve();

  /** @param {string} html the content, from snapshot.js */
  const setContent = (html) => { contentHtml = html; };

  varimargo.pagination = { view, setContent, refresh, done };
})();
