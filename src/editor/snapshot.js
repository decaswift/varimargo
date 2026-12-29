"use strict";
/**
 * Snapshot of the page's content as HTML, ready for Paged.js.
 *
 * Page builders (Elementor, JetEngine) wrap whole texts in flexboxes and give
 * sections large paddings. Paged.js cannot break inside a flex or grid item
 * and repeats bottom padding on every page, so such pages come out half empty.
 * Many sites also wrap their content in `overflow: hidden`, which Paged.js
 * cannot break at all. Videos and animations would start over in the copy;
 * it keeps them as they are at the moment of the snapshot. The copy is adjusted for that; the live page is only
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

  /** Does anything after `box`, within the block that holds the float, start beside the float? */
  function hasNeighbour(box, floatBottom) {
    for (let el = box; el !== document.body && el.getBoundingClientRect().bottom < floatBottom - 1; el = el.parentElement) {
      for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
        const rect = next.getBoundingClientRect();
        if (rect.width && rect.height && rect.top < floatBottom - 1) return true;
      }
    }
    return false;
  }

  /**
   * A float may reach out of the bottom of its container (one without a
   * clearfix). Paged.js takes such a container for one that fits on the page,
   * finds no break in it, and the rest of the float is lost without a message
   * (found on 2026-12-29 on a job advertisement). With `flow-root` the
   * container holds its floats. That looks the same as long as nothing stands
   * beside the float after the container.
   */
  function holdFloats(copyOf) {
    for (const [el] of copyOf) {
      const parent = el.parentElement;
      const rect = el.getBoundingClientRect();
      if (rect.height <= TALL_ITEM_PX || !copyOf.has(parent) || getComputedStyle(el).float === "none") continue;
      const sticksOut = parent.getBoundingClientRect().bottom < rect.bottom - 1;
      if (!sticksOut || getComputedStyle(parent).display !== "block" || hasNeighbour(parent, rect.bottom)) continue;
      copyOf.get(parent).style.setProperty("display", "flow-root", "important");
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

  /** JPEG quality of a frozen video frame: sharp enough for print, small. */
  const FRAME_QUALITY = 0.9;

  /**
   * A video as an image of the frame it shows, so that the print shows what
   * the user saw and the preview does not play. A video from another server
   * cannot be read (the canvas is tainted): it keeps its poster, and stops.
   */
  function freezeVideo(video, copy) {
    copy.removeAttribute("autoplay");
    copy.removeAttribute("loop");
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return;
    const canvas = Object.assign(document.createElement("canvas"), { width: video.videoWidth, height: video.videoHeight });
    let src;
    try {
      canvas.getContext("2d").drawImage(video, 0, 0);
      src = canvas.toDataURL("image/jpeg", FRAME_QUALITY);
    } catch {
      return;
    }
    const img = document.createElement("img");
    img.src = src;
    for (const name of ["id", "class", "style", "title"]) if (copy.hasAttribute(name)) img.setAttribute(name, copy.getAttribute(name));
    img.style.width = `${video.offsetWidth}px`;
    img.style.height = `${video.offsetHeight}px`;
    img.style.objectFit = getComputedStyle(video).objectFit; // a video letterboxes by default, an image stretches
    copy.replaceWith(img);
  }

  /** Not CSS properties, in keyframes. */
  const KEYFRAME_FIELDS = new Set(["offset", "computedOffset", "easing", "composite"]);
  const cssName = (property) => (property === "cssFloat" ? "float" : property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));

  /**
   * Running animations and transitions as they stand: their values become
   * fixed in the copy, where they would start over or, if a script started
   * them, not run at all (a text faded in by a script would stay invisible).
   */
  function freezeAnimations(copyOf) {
    const frozen = new Map();
    for (const animation of document.getAnimations()) {
      const { effect } = animation;
      if (!(effect instanceof KeyframeEffect) || !(effect.target instanceof Element) || !copyOf.has(effect.target)) continue;
      const properties = frozen.get(effect.target) ?? new Set();
      for (const keyframe of effect.getKeyframes()) {
        for (const property of Object.keys(keyframe)) if (!KEYFRAME_FIELDS.has(property)) properties.add(cssName(property));
      }
      frozen.set(effect.target, properties);
    }
    for (const [el, properties] of frozen) {
      const style = getComputedStyle(el);
      const copy = copyOf.get(el);
      for (const property of properties) copy.style.setProperty(property, style.getPropertyValue(property), "important");
      copy.style.setProperty("animation", "none", "important");
      copy.style.setProperty("transition", "none", "important");
    }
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
    // The preview lives in <body> too: its copies go, its elements are left out.
    const pairs = /** @type {[Element, HTMLElement][]} */ ([...document.body.querySelectorAll("*")].map((el, i) => [el, copies[i]]));
    const copyOf = new Map(pairs.filter(([el]) => !el.closest(".pm-root")));
    clone.querySelectorAll(".pm-root").forEach((el) => el.remove());
    movePaddingsToEnd(copyOf, unwrapFlexboxes(copyOf));
    unscroll(copyOf);
    holdFloats(copyOf);
    freezeAnimations(copyOf);
    for (const [el, copy] of copyOf) {
      if (el instanceof HTMLCanvasElement) freezeCanvas(el, copy);
      else if (el instanceof HTMLVideoElement) freezeVideo(el, copy);
      else if (el.matches("input, textarea, select")) copyFormState(el, copy);
    }
    // Styles go to Paged.js separately (styles.js); scripts must not run again.
    clone.querySelectorAll("script, noscript, style, link[rel~='stylesheet']").forEach((el) => el.remove());
    clone.querySelectorAll("img[loading='lazy']").forEach((img) => img.setAttribute("loading", "eager"));
    return clone.innerHTML;
  }

  varimargo.snapshot = { take };
})();
