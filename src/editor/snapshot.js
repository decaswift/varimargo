"use strict";
/**
 * Snapshot of the page's content as HTML, ready for Paged.js.
 *
 * Page builders (Elementor, JetEngine) wrap whole texts in flexboxes and give
 * sections large paddings. Paged.js cannot break inside a flex or grid item
 * and repeats bottom padding on every page, so such pages come out half empty.
 * Many sites also wrap their content in `overflow: hidden`, which Paged.js
 * cannot break at all. The copy is adjusted for that; the live page is only
 * measured.
 */
(() => {
  /** Items up to this height fit on a page anyway and keep their layout. */
  const TALL_ITEM_PX = 150;
  /** Smaller bottom paddings do no harm on every page. */
  const SPACER_MIN_PX = 24;

  /** Children that take part in the layout of a flexbox or grid. */
  const layoutItems = (el) => [...el.children].filter((child) => {
    const style = getComputedStyle(child);
    return style.display !== "none" && style.position !== "absolute" && style.position !== "fixed";
  });

  /**
   * Keep the look of a column flexbox that becomes a block: its gap turns into
   * top margins, centred or end-aligned items stay where they were.
   */
  function keepColumnLayout(container, items, copyOf) {
    const gap = parseFloat(container.rowGap) || 0;
    const centred = container.alignItems === "center";
    const atEnd = ["end", "flex-end"].includes(container.alignItems);
    items.forEach((item, n) => {
      const copy = copyOf.get(item);
      if (n > 0 && gap) copy.style.setProperty("margin-top", `${gap}px`);
      if ((centred || atEnd) && getComputedStyle(item).alignSelf === "auto") {
        copy.style.setProperty("width", "fit-content");
        copy.style.setProperty("margin-left", "auto");
        copy.style.setProperty("margin-right", centred ? "auto" : "0");
      }
    });
  }

  /**
   * A flexbox or grid shows its items by their `order`, a block in source
   * order: put the copies in the order they were shown (a site may move its
   * logo to the top this way).
   * @returns {Element[]} the items in that order
   */
  function keepOrder(items, copyOf) {
    const shown = items.map((item, i) => ({ item, i, order: Number(getComputedStyle(item).order) || 0 }))
      .sort((a, b) => a.order - b.order || a.i - b.i);
    if (shown.some(({ i }, k) => i !== k)) {
      for (const { item } of shown) copyOf.get(item).parentElement.appendChild(copyOf.get(item));
    }
    return shown.map(({ item }) => item);
  }

  /**
   * Turn flexboxes and grids that add no layout of their own into blocks, so
   * that text inside can break across pages: those with a single item, and
   * column flexboxes. Inline styles, so the page's CSS cannot undo it.
   * @param {Map<Element, HTMLElement>} copyOf live element -> its copy
   * @returns {Set<Element>} the converted live elements
   */
  function unwrapFlexboxes(copyOf) {
    const converted = new Set();
    for (const [el, copy] of copyOf) {
      const style = getComputedStyle(el);
      const flex = style.display === "flex";
      if (!flex && style.display !== "grid") continue;
      const items = layoutItems(el);
      const column = flex && style.flexDirection === "column" && style.flexWrap === "nowrap";
      const tall = items.some((item) => item.getBoundingClientRect().height > TALL_ITEM_PX);
      if (!tall || (items.length !== 1 && !column)) continue;
      converted.add(el);
      copy.style.setProperty("display", "block", "important");
      const shown = keepOrder(items, copyOf);
      if (column) keepColumnLayout(style, shown, copyOf);
    }
    return converted;
  }

  /**
   * A container's bottom padding belongs after its last line only. Turn larger
   * ones into an empty block at the end, which is placed like any content.
   */
  function movePaddingsToEnd(copyOf, converted) {
    for (const [el, copy] of copyOf) {
      const style = getComputedStyle(el);
      const padding = parseFloat(style.paddingBottom) || 0;
      if (padding < SPACER_MIN_PX || !(style.display === "block" || converted.has(el))) continue;
      copy.style.setProperty("padding-bottom", "0", "important");
      const spacer = document.createElement("div");
      spacer.style.cssText = `display:block;height:${padding}px;margin:0;padding:0;border:0`;
      copy.appendChild(spacer);
    }
  }

  /** Overflow values that make an element a scroll container. */
  const SCROLLING = new Set(["hidden", "auto", "scroll"]);

  /**
   * Paged.js measures whether content fits by the scroll height of its
   * container. In a scroll container (`overflow: hidden`, `auto`, `scroll`)
   * that is all of its content, so no break is ever found, and Paged.js drops
   * everything after it ("Unable to layout item"; found on 2026-12-12 on a job
   * advertisement). `clip` clips the same without being a scroll container;
   * `flow-root` keeps the block formatting context, so floats stay inside.
   * Small ones fit on a page anyway, and scrolled ones keep where they are.
   */
  function unscroll(copyOf) {
    for (const [el, copy] of copyOf) {
      if (el.scrollTop || el.scrollLeft || el.getBoundingClientRect().height <= TALL_ITEM_PX) continue;
      const style = getComputedStyle(el);
      const axes = ["overflow-x", "overflow-y"].filter((axis) => SCROLLING.has(style.getPropertyValue(axis)));
      if (!axes.length) continue;
      for (const axis of axes) copy.style.setProperty(axis, "clip", "important");
      if (style.display === "block") copy.style.setProperty("display", "flow-root", "important");
    }
  }

  /** A canvas as an image of what it shows; one with foreign content stays empty. */
  function freezeCanvas(canvas, copy) {
    let src;
    try { src = canvas.toDataURL(); } catch { return; }
    const img = document.createElement("img");
    img.src = src;
    img.className = canvas.className;
    img.style.width = `${canvas.offsetWidth}px`;
    img.style.height = `${canvas.offsetHeight}px`;
    copy.replaceWith(img);
  }

  /** Carry over what the user entered; cloneNode copies only the markup. */
  function copyFormState(field, copy) {
    if (field instanceof HTMLTextAreaElement) {
      copy.textContent = field.value;
    } else if (field instanceof HTMLSelectElement) {
      [...copy.options].forEach((option, i) => option.toggleAttribute("selected", Boolean(field.options[i]?.selected)));
    } else if (field.type === "checkbox" || field.type === "radio") {
      copy.toggleAttribute("checked", field.checked);
    } else if (field.type !== "file" && field.type !== "password") {
      copy.setAttribute("value", field.value);
    }
  }

  /** @returns {string} HTML of <body>'s content, without scripts and styles */
  function take() {
    // In a document of its own, custom elements stay plain markup. Their
    // constructors may change their children, and then the trees would differ.
    const inert = document.implementation.createHTMLDocument();
    const clone = /** @type {HTMLElement} */ (inert.importNode(document.body, true));
    const copies = /** @type {NodeListOf<HTMLElement>} */ (clone.querySelectorAll("*"));
    // Both trees are equal here, so elements pair up by position.
    const copyOf = new Map([...document.body.querySelectorAll("*")].map((el, i) => [el, copies[i]]));
    movePaddingsToEnd(copyOf, unwrapFlexboxes(copyOf));
    unscroll(copyOf);
    for (const [el, copy] of copyOf) {
      if (el instanceof HTMLCanvasElement) freezeCanvas(el, copy);
      else if (el.matches("input, textarea, select")) copyFormState(el, copy);
    }
    // Styles go to Paged.js separately (styles.js); scripts must not run again.
    clone.querySelectorAll("script, noscript, style, link[rel~='stylesheet']").forEach((el) => el.remove());
    clone.querySelectorAll("img[loading='lazy']").forEach((img) => img.setAttribute("loading", "eager"));
    return clone.innerHTML;
  }

  varimargo.snapshot = { take };
})();
