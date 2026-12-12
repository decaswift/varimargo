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

  /** One run of Paged.js over the whole content. */
  async function paginate() {
    const anchor = scrollAnchor();
    // The old pages watch their size and reflow on change. The styles of the
    // new run resize them too, and that reflow then fails on content that is
    // gone ("reading 'getAttribute'"). Stop watching.
    previewer?.chunker.pages.forEach((page) => page.removeListeners());

    const next = document.createElement("div");
    next.className = "pm-root pm-rendering";
    document.body.appendChild(next);
    const template = document.createElement("template");
    template.innerHTML = contentHtml;
    const before = new Set(document.head.children);
    const added = () => [...document.head.children].filter((el) => !before.has(el));

    const run = new varimargo.Paged.Previewer();
    run.on("page", (page) => varimargo.toolbar.setStatus(msg("statusPaginatingPage", page.position + 1)));
    try {
      const styles = [...varimargo.styles.forPrint(), { [location.href]: varimargo.settings.pageCss() }];
      await run.preview(template.content, styles, next);
    } catch (err) {
      next.remove();
      added().forEach((el) => el.remove());
      throw err;
    }

    await varimargo.overlay.dragEnd(); // do not pull the page from under the pointer
    runStyles.forEach((el) => el.remove());
    runStyles = added();
    runStyles.forEach((el) => el.setAttribute(UI_ATTR, "paged")); // not the page's own (styles.js, livepage.js)
    root?.remove();
    root = next;
    previewer = run;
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
