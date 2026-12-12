"use strict";
/**
 * Starts the editor: take the page's content and styles, hide the page behind
 * Varimargo's interface (livepage.js), lay out the pages. "Close" reloads the page, so nothing
 * has to be restored.
 */
(() => {
  async function start() {
    try {
      await varimargo.fonts.load();
      if (!(await varimargo.consent.given())) {
        window.__varimargo = false; // the next click on the icon starts over
        return;
      }
      await varimargo.settings.load();
      varimargo.pagination.setContent(varimargo.snapshot.take());
      await varimargo.styles.collect();
      varimargo.toolbar.build();
      varimargo.livepage.hide();
      varimargo.settings.events.changed = () => {
        varimargo.toolbar.update();
        varimargo.pagination.refresh();
      };
      await varimargo.toolbar.offerAccess();
      await varimargo.pagination.refresh();
    } catch (err) {
      console.error("varimargo:", err);
      const text = varimargo.core.msg("error", err.message);
      if (varimargo.toolbar.setStatus(text)) return;
      window.__varimargo = false; // no interface yet: say so, and let the icon try again
      alert(`Varimargo: ${text}`);
    }
  }

  // Not the last expression of the file: executeScript would wait for the
  // promise, that is until the user has answered the consent dialog.
  start();
})();
