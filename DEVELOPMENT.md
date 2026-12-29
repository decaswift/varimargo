# Developing Varimargo

Structure, tools and the reasons behind decisions. How to use Varimargo is in the [manual](manual/en/README.md), rules for AI agents are in [AGENTS.md](AGENTS.md).

## How it works

| File | Purpose |
|---|---|
| `src/background.js` | service worker: starts the editor, loads stylesheets from other servers, manages access, deletes everything |
| `src/permission.html`, `.js` | the “Allow access” button, as a frame of the extension |
| `src/editor/core.js` | shared namespace `varimargo`, constants, texts and numbers |
| `src/editor/settings.js` | settings per address and all rules for margins |
| `src/editor/fonts.js`, `look.js` | fonts; styling and markup of the interface |
| `src/editor/consent.js` | consent before the first use |
| `src/editor/paged-patches.js` | Paged.js and the corrections to it |
| `src/editor/snapshot.js`, `styles.js` | the page's content and stylesheets |
| `src/editor/pagination.js` | pagination |
| `src/editor/livepage.js` | the web page behind the preview: hidden, back and forth |
| `src/editor/skip.js` | pages left out of the print: button, folded strip |
| `src/editor/overlay.js` | margins, values and page numbers on the pages, dragging |
| `src/editor/toolbar.js` | toolbar and proof sheet |
| `src/editor/main.js` | start |

These are classic scripts, not ES modules: web pages would have to be able to fetch modules, and then any page could detect Varimargo. The head of every file explains what it does and why; parameters and types are JSDoc on the functions and are checked.

- **Web pages count as hostile.** Their scripts keep running. Varimargo's controls therefore sit in closed shadow roots, the editor runs in the extension's isolated world, and the service worker believes nothing the page says (servers to be accessed, type of the loaded files).
- **Incognito:** store nothing, do not cache stylesheets from other servers, do not offer lasting access.
- **Texts:** All texts of the interface, the description and the icon's tooltip are in `_locales/de/messages.json` and `_locales/en/messages.json` (Chrome's `chrome.i18n`, `default_locale` is `en`). The editor gets them with `msg(key, …)`; `$1`, `$2` are substitutions. Where a text contains HTML (`hint`, `titlePage`), the English file says so under `description`. Singular and plural are separate keys (`statusPagesOne`, `statusPages`). `tools/package.py` stops if a language lacks keys, the substitutions differ, a key named in the code is missing or a key is unused.
- **Permissions:** only `activeTab`, `scripting` and `storage`. The click on the icon gives Varimargo access to that one tab; the extension does not ask for access to all addresses. The optional permission (`optional_host_permissions`) does name `<all_urls>`, but only single servers are ever requested; whether the store takes longer to review because of it is open.
- `src/background.js` (service worker): The click on the icon injects `vendor/paged.min.js` (Paged.js 0.4.3 minified, 503 instead of 921 KB) and the editor's files (`src/editor/`) into the tab. The service worker hands the editor its fonts and loads stylesheets from other origins that the page itself may not read, without cookies (`credentials: "omit"`).
- **Stylesheets on other servers:** If their server allows it (CORS), the editor reads them itself. Otherwise the service worker fetches them, but only with access to that server (`optional_host_permissions`). If it is missing, the toolbar shows a notice with the servers and the button “Allow access”. The button sits in a page of the extension (`src/permission.html`) as an iframe, because Chrome grants optional permissions only after a click in a page of the extension. A web page can embed this iframe too, so it accepts nothing from its address or from the page. The service worker remembers per tab which servers may be asked for and allows single servers only (no `<all_urls>`). It also hands out only responses of type `text/css`, because the page determines the address. Once access is allowed, the editor loads the stylesheets and paginates again; without it, Varimargo prints without that styling. The permission for the server is permanent and can be withdrawn in `chrome://extensions`.
- The **editor** takes a snapshot of the page at the start (`snapshot.js`, `styles.js`):
  - the content of `<body>` without scripts, with the current state of form fields; canvas becomes an image.
  - all stylesheets in document order, `@import` resolved.

  Then the editor replaces the page with the preview.
- **At every pagination:**
  - The editor evaluates the `@media` rules as Chrome would for printing: media type `print`, width of the type area. It checks this in an invisible iframe of that size. Paged.js would otherwise discard all `@media` rules except `print`, and pages with `min-width` rules would appear in their phone layout.
  - It appends `@page { size; margin }` and, with “Each page separately”, `@page :nth(n) { margin }` for each page.
  - It lets Paged.js paginate into an invisible container and only then swaps that for the old preview, so nothing jumps. Before that it disconnects the size observers of the old pages; the new styles change the old pages too, and their re-pagination would otherwise fail on content that no longer exists.
- **Page builders** (Elementor, JetEngine and others) need adjustments to the copy, otherwise Paged.js keeps long texts together as one block and leaves pages half empty. Found on 2026-12-02 on a job advertisement:
  - Paged.js moves an item of a flexbox or grid only as a whole and cannot split it. If an item is taller than 150 px and is the container's only one, or the container stacks its items (column flexbox), the container becomes a normal block; `gap` and centring are kept as spacing. Shorter containers (headers, menus) keep their layout.
  - Paged.js counts a container's bottom padding (225 px there) on every page the container reaches across. From 24 px it therefore becomes an empty block at the end of the container.
  - Videos and animations would start over in the copy, and animations started by a script would not run at all (a text faded in stayed invisible). A video becomes a JPEG of its current frame (unless it comes from another server, then it keeps its poster and stops); running animations and transitions are fixed at their current values (found on 2026-12-12).
  - Content in `overflow: hidden` (or `auto`, `scroll`): Paged.js measures by the container's scroll height, finds no break and drops the rest. Taller containers get `overflow: clip` and `display: flow-root` in the copy, which look the same (found on 2026-12-12 on a job advertisement).
  - A float that reaches out of the bottom of its container (no clearfix): Paged.js takes the container for one that fits, finds no break in it and loses the rest of the float. In the copy the container becomes `flow-root` and holds the float, unless something stands beside the float after it (found on 2026-12-29 on a job advertisement).
  - Paged.js puts elements with `position: fixed` on every page without a frame of reference, so they end up in the top left corner. Varimargo leaves them out or places them (checkbox “Fixed elements”) in the type area of every page.
- **Pages wider than the paper:** Some sites give their content a fixed width for large windows (1632 px) and keep all narrower layouts in `@media screen and (max-width: …)`, which do not count in print. The text then ran off the paper (found on 2026-12-29 on a job advertisement). If at least a tenth of the text runs beyond the right margin, `pagination.js` lays the page out again with the queries for screens of a certain width counted too, at the width of the type area, and keeps that if less text is cut off. Plain `@media screen` still does not count, and pages that fit are not touched.
- **Selector lists inside parentheses** (`:is(A, B)`, `:where(…)`, `:not(…)`, as in Tailwind's prose styles) and commas inside quoted attribute values: several parts of Paged.js cut selectors at every comma and hand the pieces to `querySelectorAll`, which throws, and the layout stops (found on 2026-12-12 on a job board). `styles.js` hands such rules over flattened: `X :is(A, B)` → `X :is(A), X :is(B)`, `:not(A, B)` → `:not(A):not(B)`, a quoted comma → `\2c `. Same matches, and `:where` keeps its zero specificity.
- `paged-patches.js` works around **two bugs in Paged.js 0.4.3** without changing `vendor/paged.min.js` (the classes have other names there, the editor recognises them by what their methods contain):
  - Paged.js deleted selectors such as `tr:nth-of-type(2n+1)` twice and stopped.
  - Nested `@media` in CSS nesting made Paged.js crash.

- **The web page stays** in the document behind the preview (`livepage.js`): hidden by a class on `<html>`, its stylesheets off, its videos paused. "Back to the page" shows it as it was, with the preview's styles off; "Back to print" takes the snapshot and the stylesheets again. It is not moved out of the document, because a moved iframe loads anew and would lose the user's place in a video or map. Its elements have the same ids as their copies; the copies are found under `.pm-root`.
- **Pages left out** are only hidden on paper, the text does not reflow. On screen the page folds to a strip, but Paged.js's sheet inside keeps its size: Paged.js watches it and would otherwise lay out the page again.
- **Layouts happen in a container fixed to the window** (`.pm-rendering`). Paged.js measures against the window; when the container scrolled along, a layout started far down produced extra, partly empty pages (found on 2026-12-04).

## Limits

- **No live pagination while dragging:** While you drag, only the type area moves. The text reflows when you let go. Depending on the length of the page that takes about one to a few seconds (Wikipedia article with 24 pages: 2.4 s).
- **Real web pages only:** Chrome's PDF viewer, `chrome://` pages and the Chrome Web Store do not allow extensions. The tool is no use for finished PDF files.
- **Different rendering from Chrome's own print:** Paged.js lays the page out itself, so the result can differ from printing without the extension. Typical causes:
  - selectors such as `body > main`, because the content sits in Paged.js's page containers
  - `position: fixed`; Paged.js repeats such elements on every page, as Chrome does when printing
  - content that loads only on scrolling. Scroll to the very end once beforehand.
- **Fixed width without narrower layouts:** A page that is wider than the paper and has no layout for narrow screens still runs off the right margin; Varimargo does not shrink it.
- **No shadow DOM:** What a page draws in web components (shadow DOM) is missing from the snapshot.
- **Stylesheets behind a login:** Varimargo loads stylesheets from other servers without cookies; if they are behind a login, they are missing.

## Typography

**IBM Plex Sans** where Varimargo itself speaks: wordmark, controls, headings, dialogs, headlines in the store. **EB Garamond** where it is about the printed page: page numbers, values in millimetres, body text and margin notes in the manual. That puts the matter-of-fact tool next to book design. The pairing dates from 2026-12-02, the division from 2026-12-03, when the folded icon arrived.

- Both fonts are in `fonts/` as woff2 (Latin and Latin-Ext, about 370 KB together), with their licenses (SIL Open Font License, `fonts/OFL-*.txt`).
- Varimargo loads them with the FontFace interface and registers them under its own names (“Varimargo Garamond”, “Varimargo Plex”). That way neither a page's Content Security Policy can block them nor a font of the page cover them. The editor gets the bytes from the service worker; the files are not `web_accessible`, so a page cannot tell from them that Varimargo is installed. If they are missing, Georgia and the system font step in.
- Lining and tabular figures everywhere, so that values stay in place when they change.

## Name

Varimargo (*vari* + Latin *margo*, the margin) was called Margo until 2026-12-03. The new name matches the domain `varimargo.com`. It is written as one word with a capital V and a small m, also in the wordmark: that way it matches the domain and inflects normally in German. variMargo, Vari Margo and VariMargo were compared as well. A capital M stands out in the wordmark and stresses “Margo”, which other products already use. Checked were the US trademark register (identical spelling only, no hit), web search and the Chrome Web Store; not the registers of the EU and Germany.

## Icon

A sheet in process magenta (`#e4007c`, CMYK 0/100/0/0) with a folded V made of two faces and a pink dog-ear with a shadow. Chrome shows the same icon in light and dark toolbars. The medium pink (`#ff8ac4`) is the one shade that stands out from white, from the dark of the toolbar and from the magenta of the sheet; a dark dog-ear vanished in dark toolbars (contrast 1.2), a white one in light toolbars. Chosen on 2026-12-03 from 15 shapes and 12 dog-ears.

- Source: `icons/varimargo.svg`, and for 16 px a version of its own with a larger corner and without the shadow (`icons/varimargo-16.svg`), which only blurs at that size.
- `icons/render.sh` (Docker, Playwright image) creates the PNGs in 16, 32, 48 and 128 px; on the gang-hub `DOCKER_CONTEXT=rootless icons/render.sh`.
- Chosen over several rounds: in a search for similar icons among about 300,000 extensions in the store, a light M (the initial of the former name Margo) on a coloured surface was common in blue, violet and black, but rare in magenta and only used by extensions with few users.

## Design decisions

- **Leaving out pages** (chosen on 2026-12-04 from 45 drafts in three rounds): the page folds completely to a strip that names its first heading and offers "Print after all"; its number beside it is struck through in magenta, and a click on it brings the page back too. The button is a round icon of a sheet with a magenta stroke, the same stroke that then goes through the number. Rejected along the way: stamps, dog-ears, a print dialog of thumbnails, and the words "Leave out", "Remove" (sounds final) and a waste bin.
- **Using the web page from the preview** (chosen on 2026-12-12): one button for the whole page ("Back to the page"), not controls on single videos or carousels in the preview, and no unfolded carousels in print. It works for every kind of widget; controls on elements would need carousels to be recognised, which fails on some sites. Both could come later.

## Developing and testing

Everything is in English, including file names and comments. German exists only for texts that users read, next to the English version (`*.de.*`, `manual/de/`, `_locales/de/`, store texts).

```bash
tools/check.sh      # static analysis: ESLint, types, ruff, shellcheck (Docker)
```

`tools/check.sh` must end without findings. It checks for errors and overly complicated functions with ESLint (including SonarJS), the types from the JSDoc comments with TypeScript, the Python scripts with ruff and the shell scripts with shellcheck. Versions and rules are in `tools/lint/`. Checks and tests run locally only, not on GitHub (decision of 2026-12-03).

Then the test in the browser:

```bash
tests/run.sh        # needs Docker; on the gang-hub: DOCKER_CONTEXT=rootless tests/run.sh
```

The test first builds the package (as for the store) and loads its unpacked content, not the working folder; if the package lacks a file, this is where it shows. Only the test copy (`tools/package.py --test-build`) gets access to `http://localhost/*`, because a test cannot click the icon, and open shadow roots, so that Playwright reaches the controls. It runs in the Playwright image `mcr.microsoft.com/playwright/python:v1.57.0-noble` with Chromium, opens `tests/site/fixture.html` and starts the editor through the same function as the click on the icon. Stylesheets from another origin come from `127.0.0.1`: port 8001 with CORS (must apply without asking), port 8002 without (must show the notice “Allow access”). Then it

- drags the top margin of page 2 by 40 mm and checks the pagination, the toolbar and the stored result after reloading;
- opens `tests/site/builder.html` (structured like a page builder) and checks that the pages are filled, the text in the flex container breaks, the header keeps its layout and the fixed button appears only with the checkbox, then once per page at the bottom left;
- opens `tests/site/wide.html` (fixed width of 1632 px) and checks that nothing runs beyond the margin and no text is lost;
- drags with Shift (pressed after the mouse button) and without, switches to “All pages alike”, drags page 3 there and checks all pages, switches back to “Each page separately” and checks that the individual values apply again;
- couples left and right, types a value on the left and checks that the right follows, and checks that the packaged fonts are loaded and a page cannot fetch them;
- runs in German (Chrome's language `de-DE`) and then checks in a second browser with `en-US` the English texts, the English number format and that neither a German word nor a raw key is left (picture `editor-en.png`);
- leaves out pages, also the last one and all of them, and compares the PDF page by page;
- lays out again while scrolled to the end and expects the same pages;
- prints with `page.pdf()` and compares page count, format and the position of the first line.

Screenshots end up in `tests/out/` (`editor.png`, `fixed.png` in the mode “All pages alike”).

## Package for the Chrome Web Store

```bash
tools/package.py                       # dist/varimargo-<version>.zip from the version in manifest.json
tools/package.py --set-version 0.2.0   # set the version in manifest.json first
```

Only what the list in `tools/package.py` allows goes into the package (manifest, `LICENSE`, `_locales/`, `src/`, `vendor/paged.min.js` with its license, fonts with licenses, icons); every file named by the manifest or the service worker must be in it. As of 0.1.0: 33 files, about 515 KB. The file is uploaded in the store's Developer Dashboard; every new release needs a higher version.

Descriptions in both languages, justifications of the permissions and the other details for the dashboard are in [store/listing.md](store/listing.md).

## Store images

`store/images/de/` and `store/images/en/` each contain five screenshots (1280 × 800) and the small promo tile (440 × 280) as JPEG, as the store requires (no transparency). Chosen on 2026-12-03 from two rounds with 34 drafts, in this order:

1. **Fan:** three real print pages with their margins, “Every page its own margins.”
2. **Magnifier** on the notice while dragging
3. **Duotone** with a coloured magnifier on the proof sheet
4. **Magnifier** on the mode switch
5. **Fan:** printing or saving as a PDF

The tile is a gradient from magenta to dark magenta with the wordmark and the tagline. The main statement comes first because the store shows the first image largest; “Light and dark” was dropped because a fan of white print pages does not show the dark interface.

The images are not mock-ups: `store/build.sh` (Docker, on the gang-hub with `DOCKER_CONTEXT=rootless`) builds the package, opens an invented baking blog (`store/site.py`, “Krume & Kruste” / “Crumb & Crust”) in Chromium, starts Varimargo and captures the editor (`store/capture.py`, including the position of notice, proof sheet and mode switch). `store/compose.py` composes the images with the texts of both languages, `store/render.py` renders them. After a change to the interface a new run is enough; the results belong in the repo, intermediate files (`store/out/`) do not.

## Website and privacy policy

GitHub Pages serves `docs/` (branch `main`) at `https://varimargo.com`; the domain is in `docs/CNAME`. `docs/privacy.html` and `docs/privacy.de.html` are the privacy policy; the English address goes into the store's Developer Dashboard. The pages load nothing from other servers: fonts and icon are in `docs/`.

If what Varimargo reads, stores, loads or needs as permissions changes, both privacy pages change in the same branch, including the date below the heading.

## Manual

`manual/en/README.md` and `manual/de/README.md` are the manual. GitHub shows them when you open the folder, and the PDFs `docs/varimargo-manual.pdf` and `docs/varimargo-manual.de.pdf` are made from the same files.

```bash
manual/build.sh          # pictures from the packaged extension and both PDFs (Docker)
manual/build.sh --text   # only the PDFs, if only the text has changed
```

- **Process:** `capture.py` takes the pictures in the real editor, Pandoc reads the Markdown (`filter.lua`), Typst sets it (`manual.typ`). A substitute for a missing font stops the build.
- **Notes** are written in Markdown as `> [!NOTE]`, `> [!TIP]` or `> [!IMPORTANT]`. GitHub shows them as a box, the PDF as a margin note. Keep them short: the margin holds about six lines.
- **Names of controls** are bold (in the PDF in the font of the interface), keys are in `<kbd>`.
- **Typesetting:** A4, EB Garamond with old-style figures, a wide outer margin with page number and margin notes as in Varimargo itself. The title page shows its own margins in millimetres. Look at the pages after larger text changes: the picture sizes are chosen so that chapters break well.
