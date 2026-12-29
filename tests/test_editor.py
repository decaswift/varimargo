"""End-to-end test of the extension in Chromium (run through tests/run.sh).

Loads tests/site/fixture.html, starts the editor through the service worker
(the same function the toolbar button calls), drags the top margin of page 2
and checks the reflow, the stored state and the printed PDF.
"""
import io
import json
import os
import re
import struct
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

EXT = os.environ.get("EXT_DIR", "/ext")
OUT = os.environ.get("OUT_DIR", "/out")
URL = "http://localhost:8000/fixture.html"
MM = 96 / 25.4
failures = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def worker(ctx):
    return ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")


def start_editor(ctx, page, url=URL, consent=True):
    sw = worker(ctx)
    if consent:
        sw.evaluate("chrome.storage.local.set({ consent: true })")
    sw.evaluate(
        """async (url) => {
            const [tab] = await chrome.tabs.query({ url });
            await startEditor(tab.id);
        }""",
        url,
    )
    if consent:
        wait_rendered(page)


def wait_rendered(page):
    page.wait_for_function(
        """() => {
            const host = document.querySelector('[data-varimargo-ui=toolbar]');
            const s = host?.shadowRoot.getElementById('status')?.textContent ?? '';
            return /^\\d+ ((von|of) \\d+ )?(Seiten?|pages?)($|[,;])/.test(s);
        }""",
        timeout=60000,
    )


def status(page):
    return page.locator("#status").text_content()


def margins(page, n):
    return page.evaluate(
        """(n) => {
            const p = document.querySelectorAll('.pm-root .pagedjs_page')[n - 1];
            const a = p.querySelector('.pagedjs_area').getBoundingClientRect();
            const r = p.getBoundingClientRect();
            const mm = 96 / 25.4;
            return { top: (a.top - r.top) / mm, bottom: (r.bottom - a.bottom) / mm,
                     left: (a.left - r.left) / mm, right: (r.right - a.right) / mm };
        }""",
        n,
    )


def drag(page, n, side, dx_mm, dy_mm, shift=False, check_tip=None):
    """Drag a margin handle of page n; Shift is pressed after the button."""
    handle = page.locator(f'.pm-overlay[data-page="{n}"] .pm-{side}')
    handle.scroll_into_view_if_needed()
    box = handle.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    if shift:
        page.keyboard.down("Shift")
    for step in range(1, 11):
        page.mouse.move(x + dx_mm * MM * step / 10, y + dy_mm * MM * step / 10)
    if check_tip is not None:
        tip = page.locator(f'.pm-overlay[data-page="{n}"] .pm-tip').text_content()
        check(tip == check_tip, f"tooltip while dragging: {tip!r}")
    page.mouse.up()
    if shift:
        page.keyboard.up("Shift")
    wait_rendered(page)


def near(m, **expected):
    return all(abs(m[k] - v) < 0.6 for k, v in expected.items())


def first_text(page, n):
    return page.evaluate(
        """(n) => document.querySelectorAll('.pm-root .pagedjs_page')[n - 1]
                 .querySelector('.pagedjs_page_content').innerText.trim().slice(0, 40)""",
        n,
    )


def page_fill(page):
    """Per page: bottom of the last text line in % of the content area."""
    return page.evaluate(
        """() => [...document.querySelectorAll('.pm-root .pagedjs_page')].map(p => {
            const ar = p.querySelector('.pagedjs_area').getBoundingClientRect();
            const w = document.createTreeWalker(p.querySelector('.pagedjs_page_content'), NodeFilter.SHOW_TEXT);
            let bottom = 0;
            while (w.nextNode()) {
                if (!w.currentNode.nodeValue.trim()) continue;
                const r = document.createRange(); r.selectNodeContents(w.currentNode);
                for (const x of r.getClientRects()) if (x.height > 0) bottom = Math.max(bottom, x.bottom);
            }
            return Math.round(100 * (bottom - ar.top) / ar.height);
        })"""
    )


def test_builder(ctx):
    """Page-builder layout: flex wrappers, big bottom padding, fixed button."""
    url = "http://localhost:8000/builder.html"
    page = ctx.new_page()
    page.goto(url)
    start_editor(ctx, page, url)
    fill = page_fill(page)
    check(len(fill) >= 3 and all(f >= 85 for f in fill[:-2]), f"builder: pages filled (% of area): {fill}")
    page1 = page.evaluate("document.querySelector('.pm-root .pagedjs_page .pagedjs_page_content').innerText")
    check("Teamleitung" in page1 and "Absatz 2." in page1,
          f"builder: text in the flex wrapper starts on page 1 under the title, page 2 continues: {first_text(page, 2)!r}")
    bar = page.evaluate("(() => { const b = document.querySelector('.pm-root .bar'); return [getComputedStyle(b).display, b.hasAttribute('data-varimargo-block')]; })()")
    check(bar == ["flex", False], f"builder: short flex row keeps its layout: {bar}")
    check(page.locator(".pm-root .fab").count() == 0, "builder: fixed button left out by default")
    page.locator("#print-fixed").check()
    wait_rendered(page)
    n = len(page_fill(page))
    fabs = page.evaluate("""() => [...document.querySelectorAll('.pm-root .pagedjs_page')].map(p => {
        const a = p.querySelector('.pagedjs_area').getBoundingClientRect();
        return [...p.querySelectorAll('.fab')].map(f => { const r = f.getBoundingClientRect();
            return r.left >= a.left - 1 && r.bottom <= a.bottom + 1 && r.bottom > a.bottom - 100; }); })""")
    check(len(fabs) == n and all(f == [True] for f in fabs), f"builder: fixed button once per page, bottom left in the area: {fabs}")
    page.locator("#print-fixed").uncheck()
    wait_rendered(page)
    page.close()


def test_edge(ctx):
    """Traps found in review: each of these once lost or changed margins."""
    page = ctx.new_page()
    url = URL.replace("fixture", "edge")
    page.goto(url)
    start_editor(ctx, page, url)
    pages = lambda: int(re.match(r"\d+", status(page)).group())
    settled = lambda: (page.wait_for_timeout(250), wait_rendered(page))
    check(pages() >= 3, f"edge: custom elements that change their children do no harm ({pages()} pages)")
    check(near(margins(page, 1), top=15) and near(margins(page, 2), left=15), "edge: @page rules of the site do not count")

    top, right = page.locator("#sel-top"), page.locator("#sel-right")
    top.click(click_count=3)
    page.keyboard.type("40")
    page.locator('.pm-overlay[data-page="1"]').click(position={"x": 300, "y": 500})
    settled()
    check(near(margins(page, 1), top=40), f"edge: a typed value counts when the user clicks on the page: {margins(page, 1)['top']:.1f}")

    top.click(click_count=3)
    page.keyboard.type("30")
    page.keyboard.press("Tab")
    page.keyboard.type("25")
    page.keyboard.press("Tab")
    settled()
    check(near(margins(page, 1), top=30, right=25), f"edge: two values typed in a row both count: {margins(page, 1)}")

    right.click(click_count=3)
    page.keyboard.press("Delete")
    page.keyboard.press("Tab")
    check(right.input_value() == "25", f"edge: an emptied field goes back to its value: {right.input_value()!r}")

    line = page.locator('.pm-overlay[data-page="2"] .pm-top')
    line.scroll_into_view_if_needed()
    line.click(position={"x": 100, "y": 11})
    settled()
    check(near(margins(page, 2), top=15) and page.locator('.pm-overlay[data-page="2"].pm-custom').count() == 0, "edge: a click on a line moves nothing")

    before = pages()
    page.locator('.pm-overlay[data-page="1"]').click(position={"x": 300, "y": 500})
    top.click(click_count=3)
    page.keyboard.type("120")
    page.keyboard.press("Enter")
    settled()
    page.locator("#sel-follow").click()
    settled()
    tops = [round(margins(page, n)["top"]) for n in range(1, pages() + 1)]
    check(pages() > before and set(tops) == {120}, f"edge: 'apply from here' reaches pages that come into being: {tops}")

    page.evaluate("() => { const d = document.createElement('div'); d.className = 'pm-root pm-rendering'; d.id = 'half'; document.body.append(d); }")
    page.emulate_media(media="print")
    check(page.evaluate("getComputedStyle(document.getElementById('half')).display") == "none", "edge: an unfinished layout does not print")
    page.emulate_media(media="screen")
    page.close()


def test_clipped(ctx):
    """Content inside `overflow: hidden` breaks across pages and is not lost."""
    url = URL.replace("fixture", "clipped")
    page = ctx.new_page()
    warnings = []
    page.on("console", lambda m: "Unable to layout" in m.text and warnings.append(m.text))
    page.goto(url)
    start_editor(ctx, page, url)
    text = page.evaluate("[...document.querySelectorAll('.pm-root .pagedjs_page_content')].map((c) => c.innerText).join(' ')")
    check(not warnings and "Aufgabe 60:" in text and "Nach dem Kasten." in text,
          f"clipped: a list in an overflow: hidden box is complete on {status(page)} ({len(warnings)} layout warnings)")
    check(first_text(page, 1).startswith("Logo oben"), f"clipped: items of a flexbox keep their order: {first_text(page, 1)!r}")
    style = page.evaluate("(([d, o]) => [d, o])([getComputedStyle(document.querySelector('.pm-root #frame')).display, getComputedStyle(document.querySelector('.pm-root #frame')).overflowY])")
    check(style == ["flow-root", "clip"], f"clipped: the box still clips and holds its floats: {style}")
    page.close()


def beyond_margin(page):
    """Texts that run beyond the right margin of their page."""
    return page.evaluate(
        """() => [...document.querySelectorAll('.pm-root .pagedjs_area')].flatMap((area) => {
            const edge = area.getBoundingClientRect().right + 1;
            return [...area.querySelectorAll('h1, p, .side, .footer')]
              .filter((el) => el.getBoundingClientRect().right > edge).map((el) => el.textContent.slice(0, 20));
        })"""
    )


def test_wide(ctx):
    """A page with a fixed width gets its layout for narrow screens; floats that reach out of their container stay."""
    page = ctx.new_page()
    url = URL.replace("fixture", "wide")
    page.goto(url)
    start_editor(ctx, page, url)
    check(beyond_margin(page) == [], f"wide: nothing runs beyond the margin on {status(page)}: {beyond_margin(page)[:3]}")
    text = page.evaluate("[...document.querySelectorAll('.pm-root .pagedjs_page_content')].map((c) => c.innerText).join(' ')")
    expected = [*(f"Absatz {i}." for i in range(1, 13)), *(f"Siegel {i}." for i in range(1, 9)), "Fußzeile"]
    missing = [s for s in expected if text.count(s) != 1]
    check(not missing, f"wide: every text is there once: {missing}")
    check("Nicht auf dem Telefon" in text, "wide: the layout for phones is not used")
    colour = page.evaluate("getComputedStyle(document.querySelector('.pm-root h1')).color")
    check(colour == "rgb(0, 0, 0)", f"wide: rules for any screen stay out of the print: {colour}")
    drag(page, 1, "left", 10, 0)
    wait_rendered(page)
    check(margins(page, 1)["left"] > 20 and beyond_margin(page) == [], "wide: still fits after a change of the margins")
    page.close()

    page = ctx.new_page()
    url += "?plain"
    page.goto(url)
    start_editor(ctx, page, url)
    side = page.evaluate("getComputedStyle(document.querySelector('.pm-root .side')).color")
    check(side == "rgb(0, 0, 0)", f"wide: layouts for narrow screens that do not help are not used: {side}")
    page.close()


def test_selectors(ctx):
    """Selector lists inside :is(), :where() and :not() neither break the layout nor change what they match."""
    url = URL.replace("fixture", "selectors")
    page = ctx.new_page()
    page.goto(url)
    start_editor(ctx, page, url)
    colour = lambda el: page.evaluate("(id) => getComputedStyle(document.querySelector('.pm-root #' + id)).color", el)
    got = {el: colour(el) for el in ("after", "first", "second", "spared", "quoted")}
    want = {"after": "rgb(1, 2, 3)", "first": "rgb(4, 5, 6)", "second": "rgb(0, 0, 0)", "spared": "rgb(0, 0, 0)", "quoted": "rgb(7, 8, 9)"}
    check(got == want, f"selectors: rules with lists in parentheses match as on the page: {got}")
    check(status(page).startswith("2 Seiten") and first_text(page, 2).startswith("Auf der zweiten Seite"),
          f"selectors: a page break from such a rule works: {status(page)!r}")
    page.close()


def test_frozen(ctx):
    """Videos and animations print as they were when Varimargo started."""
    url = URL.replace("fixture", "frozen")
    page = ctx.new_page()
    page.goto(url)
    at = page.evaluate("""() => new Promise((done) => { const v = document.getElementById('paused');
        v.addEventListener('timeupdate', function stop() { if (v.currentTime > 1.3) { v.pause(); v.removeEventListener('timeupdate', stop); done(v.currentTime); } });
        v.play(); })""")
    page.wait_for_timeout(300)
    start_editor(ctx, page, url)

    def colour(selector):
        return page.evaluate("""(sel) => { const img = document.querySelector('.pm-root ' + sel); if (!img || img.tagName !== 'IMG') return null;
            const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
            const g = c.getContext('2d'); g.drawImage(img, 0, 0); return [...g.getImageData(10, 10, 1, 1).data.slice(0, 3)]; }""", selector)

    green = colour("#paused")
    check(green is not None and green[1] > 120 and green[0] < 80, f"frozen: a video shows the frame it was at (green after {at:.1f} s): {green}")
    playing = page.evaluate("document.querySelector('.pm-root #playing')?.tagName")
    check(playing == "IMG", f"frozen: a playing video becomes a still image: {playing}")
    slow = page.evaluate("getComputedStyle(document.querySelector('.pm-root #slow')).backgroundColor")
    red = [int(v) for v in re.findall(r"\d+", slow)[:3]]
    check(red[0] > 200 and red[2] < 50, f"frozen: a transition stays where it was, not at its end: {slow}")
    faded = page.evaluate("getComputedStyle(document.querySelector('.pm-root #faded')).opacity")
    check(faded == "1", f"frozen: text faded in by a script stays visible: opacity {faded}")
    page.close()


def test_back_to_page(ctx):
    """Back to the web page and to print again: the page is as the user left it, the settings stay."""
    url = URL.replace("fixture", "frozen")
    page = ctx.new_page()
    page.goto(url)
    start_editor(ctx, page, url)
    hidden = page.evaluate("[getComputedStyle(document.querySelector('body > h1')).display, document.getElementById('playing').paused]")
    check(hidden == ["none", True], f"back: the page waits hidden behind the preview, its videos paused: {hidden}")
    top = page.locator("#sel-top")
    top.fill("30")
    top.press("Enter")
    wait_rendered(page)

    page.locator("#to-page").click()
    shown = page.evaluate("""() => [getComputedStyle(document.querySelector('.pm-root')).display, document.getElementById('paused').offsetWidth,
        document.getElementById('playing').paused, document.querySelector('style[data-varimargo-ui=paged]').disabled]""")
    check(shown == ["none", 160, False, True], f"back: the page as it was, with its own styles, playing again, without the preview's: {shown}")
    check(page.locator("#to-print").is_visible() and not page.locator("#card").is_visible(), "back: only the small bar is left")
    page.screenshot(path=f"{OUT}/back.png")
    page.evaluate("""() => new Promise((done) => { const v = document.getElementById('paused');
        v.addEventListener('timeupdate', function stop() { if (v.currentTime > 2.3) { v.pause(); v.removeEventListener('timeupdate', stop); done(); } });
        v.play(); })""")

    page.locator("#to-print").click()
    wait_rendered(page)
    blue = page.evaluate("""() => { const img = document.querySelector('.pm-root #paused'); const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return [...g.getImageData(10, 10, 1, 1).data.slice(0, 3)]; }""")
    check(blue[2] > 150 and blue[0] < 80, f"back: print takes the page again, the video at its new frame (blue): {blue}")
    check(near(margins(page, 1), top=30), f"back: the margins stay: {margins(page, 1)['top']:.1f} mm")
    texts = [p.extract_text() for p in PdfReader(io.BytesIO(page.pdf(prefer_css_page_size=True))).pages]
    check(len(texts) == 1 and texts[0].count("Festgehalten") == 1, f"back: the hidden page does not print: {len(texts)} pages")
    page.close()


def test_access(ctx, page):
    """The permission frame asks for the blocked server only, whatever the page does,
    and after the grant the stylesheet applies. Chrome's own prompt cannot be
    operated here, so chrome.permissions.request is replaced in the frame."""
    sw = ctx.service_workers[0]
    stub = "() => { chrome.permissions.request = async (a) => { window.__asked = a.origins; return GRANT; }; }"
    ok = sw.evaluate("chrome.permissions.contains({ origins: ['http://127.0.0.1:8002/*'] })")
    check(ok is False, "server pattern with port is valid and not granted yet")
    bad = sw.evaluate("""() => ['<all_urls>', 'https://*/*', 'http://*.example.com/x', 'file:///etc/passwd',
        'chrome-extension://abc/x', 'nonsense'].map(serverPattern)""")
    check(bad == [None] * 6, f"only single http(s) servers can be offered: {bad}")
    res = sw.evaluate("Promise.all(['note.txt', 'blocked.css'].map((f) => fetchStylesheet('http://localhost:8002/' + f)))")
    check("text" not in res[0] and "text" in res[1], f"service worker hands out stylesheets only: {res[0]}")

    # A hostile page embeds the frame itself and asks for every website.
    page.evaluate("""() => { const src = document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.getElementById('perm-frame').src;
        const f = document.createElement('iframe'); f.name = 'hostile'; f.style.cssText = 'position:fixed;left:0;top:200px;z-index:2147483647';
        f.src = src + '#' + encodeURIComponent(JSON.stringify({ origins: ['<all_urls>'], nonce: 'x' })); document.documentElement.appendChild(f); }""")
    hostile = page.frame_locator("iframe[name=hostile]").locator("#allow:enabled")
    hostile.wait_for(timeout=10000)
    frame = next(f for f in page.frames if f.name == "hostile")
    frame.evaluate(stub.replace("GRANT", "false"))
    hostile.click()
    asked = frame.evaluate("window.__asked")
    check(asked == ["http://127.0.0.1:8002/*"], f"embedded by a page, the frame still asks for the blocked server only: {asked}")
    page.evaluate("document.querySelector('iframe[name=hostile]').remove()")

    # The real notice, granted: the worker may now read the server.
    sw.evaluate("""() => { const real = globalThis.fetch; globalThis.fetch = (url, o) => String(url).includes('127.0.0.1:8002')
        ? Promise.resolve(new Response('.blocked-check { color: rgb(1, 2, 3); }', { headers: { 'content-type': 'text/css' } })) : real(url, o); }""")
    frame = next(f for f in page.frames if f.url.endswith("/src/permission.html"))
    frame.evaluate(stub.replace("GRANT", "true"))
    frame.locator("#allow").click()
    page.wait_for_function("() => getComputedStyle(document.querySelector('.pm-root .blocked-check')).color === 'rgb(1, 2, 3)'", timeout=30000)
    wait_rendered(page)
    check(not page.locator("#perm").is_visible(), "after the grant the stylesheet applies and the notice is gone")


def check_icons():
    """Every icon the manifest names exists as a PNG of that size."""
    man = json.loads(Path(EXT, "manifest.json").read_text(encoding="utf-8"))
    named = dict(man.get("icons", {}), **man.get("action", {}).get("default_icon", {}))
    ok = bool(named)
    for size, path in named.items():
        with open(os.path.join(EXT, path), "rb") as fh:
            head = fh.read(24)
        w, h = struct.unpack(">II", head[16:24])
        ok = ok and head[:8] == b"\x89PNG\r\n\x1a\n" and w == h == int(size)
    check(ok, f"manifest icons exist with the right sizes: {sorted(named, key=int)}")


def launch(p, profile, lang):
    """Chromium with the extension, UI language `lang` (e.g. de-DE): on Linux
    Chrome takes it from the environment, the switch covers the rest."""
    env = dict(os.environ, LANGUAGE=lang.split("-")[0], LANG=lang.replace("-", "_") + ".UTF-8")
    return p.chromium.launch_persistent_context(
        profile,
        channel="chromium",
        headless=True,
        locale=lang,
        env=env,
        viewport={"width": 1400, "height": 1000},
        args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", f"--lang={lang}"],
    )


def test_consent(ctx, page, lang, title, agree):
    """First use: nothing happens to the page until the user agrees."""
    body = "document.body.innerHTML.length"
    before = page.evaluate(body)
    start_editor(ctx, page, consent=False)
    accept = page.get_by_role("button", name=agree)
    accept.wait_for(timeout=10000)
    check(page.evaluate(body) == before, "consent: page untouched while the dialog is open")
    check(page.locator("[data-varimargo-ui=consent] h2").text_content() == title, f"consent: dialog in the browser's language ({lang})")
    page.screenshot(path=f"{OUT}/consent-{lang}.png")
    page.evaluate("document.querySelector('[data-varimargo-ui=consent]').shadowRoot.getElementById('accept').click()")
    page.wait_for_timeout(300)
    check(accept.is_visible(), "consent: a script of the page cannot agree")
    page.keyboard.press("Escape")
    accept.wait_for(state="detached", timeout=5000)
    check(page.evaluate(body) == before and page.locator("[data-varimargo-ui=toolbar]").count() == 0, "consent: Esc leaves the page as it was")
    start_editor(ctx, page, consent=False)
    accept.click()
    wait_rendered(page)
    check(worker(ctx).evaluate("chrome.storage.local.get('consent')") == {"consent": True}, "consent: agreed once, remembered")


def test_forget(ctx, page):
    """Delete everything: two real clicks, then no stored data and default margins."""
    stored = lambda: sorted(worker(ctx).evaluate("chrome.storage.local.get(null).then(Object.keys)"))
    check(len(stored()) == 2, f"forget: settings and consent stored before: {stored()}")
    forget = page.locator("#forget")
    page.evaluate("() => { const b = document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.getElementById('forget'); b.click(); b.click(); }")
    forget.click()
    check(len(stored()) == 2 and forget.text_content() == "Really delete everything?", "forget: the first click only asks, scripts do not count")
    forget.click()
    page.wait_for_function("() => document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.getElementById('forget').textContent === 'Everything deleted'")
    page.wait_for_function("() => !document.querySelector('.pm-custom')", timeout=30000)
    wait_rendered(page)
    check(stored() == [], f"forget: nothing stored any more: {stored()}")
    check(near(margins(page, 2), top=15, left=15), "forget: page 2 is back on the default margins")
    page.locator("#landscape").check()
    page.wait_for_timeout(250)
    wait_rendered(page)
    check(stored() == [], f"forget: later changes are not stored without consent: {stored()}")


def test_incognito(ctx):
    """In an incognito window Varimargo works but stores nothing. Playwright does not
    see that window, so a page of the extension drives it."""
    ext_id = worker(ctx).url.split("/")[2]
    settings = ctx.new_page()
    settings.goto("chrome://extensions")
    # Without developer mode Chrome disables an unpacked extension when it reloads.
    settings.evaluate("chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })")
    settings.evaluate("(id) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, incognitoAccess: true })", ext_id)
    settings.wait_for_timeout(1500)  # Chrome reloads the extension
    settings.goto(f"chrome-extension://{ext_id}/src/permission.html")
    files = re.findall(r'"((?:src|vendor)/[^"]+)"', Path(EXT, "src/background.js").read_text(encoding="utf-8"))
    result = settings.evaluate("""async ([url, files]) => {
        const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
        await chrome.storage.local.clear();
        await chrome.storage.local.set({ consent: true });
        const win = await chrome.windows.create({ url, incognito: true });
        const tabId = win.tabs[0].id;
        await wait(2000);
        await chrome.scripting.executeScript({ target: { tabId }, files });
        const run = async (func) => (await chrome.scripting.executeScript({ target: { tabId }, func }))[0].result;
        let status = "";
        for (let i = 0; i < 60 && !/^\\d+ /.test(status); i++) {
            await wait(500);
            status = await run(() => document.querySelector('[data-varimargo-ui=toolbar]')?.shadowRoot.getElementById('status')?.textContent ?? '');
        }
        await run(() => { const s = document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.getElementById('size');
            s.value = 'A5'; s.dispatchEvent(new Event('change')); });
        await wait(1500);
        const size = await run(() => document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.getElementById('paper').textContent);
        const asks = await run(() => !document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.getElementById('perm').hidden);
        const incognito = await run(() => chrome.extension.inIncognitoContext);
        await chrome.windows.remove(win.id);
        return { incognito, asks, status, size, stored: Object.keys(await chrome.storage.local.get(null)) };
    }""", [URL, files])
    settings.close()
    check(result["incognito"] and re.match(r"\d+ ", result["status"]) is not None and result["size"].startswith("A5"),
          f"incognito: the editor works there: {result}")
    check(result["asks"] is False, "incognito: no lasting access to other servers is offered")
    check(result["stored"] == ["consent"], f"incognito: nothing stored: {result['stored']}")


def test_english(p):
    """English UI: texts from _locales/en, English number format."""
    with tempfile.TemporaryDirectory() as profile:
        ctx = launch(p, profile, "en-US")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        test_consent(ctx, page, "en", "Before you start", "I agree")
        check(re.fullmatch(r"\d+ pages", status(page) or "") is not None, f"en: status {status(page)!r}")
        check(page.locator("#sel-title").text_content().startswith("Page 1 of "), f"en: title {page.locator('#sel-title').text_content()!r}")
        check(page.locator("#sel-tag").text_content() == "default margins", "en: tag")
        check(page.locator("label:has(#mode-fixed)").text_content() == "All pages alike", "en: mode switch")
        allow = page.frame_locator("#perm-frame").get_by_role("button", name="Allow access")
        allow.wait_for(timeout=10000)
        check(allow.is_visible(), "en: permission button in English")
        drag(page, 2, "top", 0, 2.5, check_tip="Top: 17.5 mm")
        ui_text = page.evaluate("document.querySelector('[data-varimargo-ui=toolbar]').shadowRoot.textContent + [...document.querySelectorAll('.pm-pagelabel, .pm-value')].map(e => e.textContent).join(' ')")
        german = [w for w in ("Seite", "Ränder", "Drucken", "Oben", "Prüfbogen", "17,5") if w in ui_text]
        check(not german, f"en: no German left in the UI: {german}")
        check(re.search(r"__MSG_|\b(statusPages|titlePage|sideTop)\b", ui_text) is None, "en: no raw message keys")
        page.screenshot(path=f"{OUT}/editor-en.png")
        check(not errors, f"en: no page errors: {errors}")
        test_forget(ctx, page)
        test_incognito(ctx)
        ctx.close()


def test_layout(ctx, page):
    """The first layout: margins, styles of the page and of other servers, folios."""
    n0 = int(re.match(r"(\d+)", status(page)).group(1))
    check(n0 >= 3, f"paginated into {n0} pages")
    folio = """() => [document.documentElement.classList.contains('pm-folio-top'),
        Math.min(...[...document.querySelectorAll('.pm-pagelabel')].map(l => l.getBoundingClientRect().left))]"""
    top, left = page.evaluate(folio)
    check(not top and left >= 0, f"1400 px: folio beside the page, fully visible ({left:.0f} px)")
    page.set_viewport_size({"width": 1280, "height": 1000})
    page.wait_for_function("() => document.documentElement.classList.contains('pm-folio-top')", timeout=5000)
    top, left = page.evaluate(folio)
    check(top and left >= 0, f"1280 px: folio above the page, fully visible ({left:.0f} px)")
    lab = page.evaluate("""() => { const l = document.querySelectorAll('.pm-pagelabel')[1];
        const e = document.createElement('em'); e.textContent = 'eigene Ränder'; l.appendChild(e);
        const [s, b, r] = ['small', 'b', 'em'].map(t => l.querySelector(t).getBoundingClientRect());
        e.remove(); return [s.right <= b.left, b.right <= r.left, r.height < 24]; }""")
    check(lab == [True, True, True], f"1280 px: folio reads 'Seite 2 eigene Ränder' in one line: {lab}")
    page.set_viewport_size({"width": 1400, "height": 1000})
    page.wait_for_function("() => !document.documentElement.classList.contains('pm-folio-top')", timeout=5000)
    m1 = margins(page, 1)
    check(all(abs(m1[s] - 15) < 0.6 for s in m1), f"default margins 15 mm on page 1: {m1}")
    nav = page.evaluate("getComputedStyle(document.querySelector('.pm-root nav')).display")
    check(nav == "none", f"@media print rule applied (nav display: {nav})")
    h2 = page.evaluate("getComputedStyle(document.querySelector('.pm-root h2')).color")
    check(h2 == "rgb(0, 128, 0)", f"stylesheet of another server with CORS applied without asking ({h2})")
    blocked = page.evaluate("getComputedStyle(document.querySelector('.pm-root .blocked-check')).color")
    check(blocked != "rgb(1, 2, 3)", f"stylesheet of a server without CORS not read without permission ({blocked})")
    check(page.locator("#perm").is_visible() and page.locator("#perm-hosts").text_content() == "127.0.0.1:8002",
          f"proof sheet asks for that server only: {page.locator('#perm-hosts').text_content()!r}")
    allow = page.frame_locator("#perm-frame").get_by_role("button", name="Zugriff erlauben")
    allow.wait_for(timeout=10000)
    check(allow.is_visible(), "permission button loads in its extension frame")
    test_access(ctx, page)
    h1 = page.evaluate("getComputedStyle(document.querySelector('.pm-root h1')).color")
    check(h1 == "rgb(26, 61, 109)", f"same-origin stylesheet applied ({h1})")
    h1s = page.evaluate("(() => { const c = getComputedStyle(document.querySelector('.pm-root h1')); return [c.letterSpacing, c.fontStyle, c.textDecorationLine]; })()")
    check(h1s == ["1px", "normal", "none"], f"@media evaluated for print at content width: {h1s}")
    zebra = page.evaluate("getComputedStyle(document.querySelector('.pm-root td')).backgroundColor")
    check(zebra == "rgb(230, 240, 255)", f"rule matched by two Paged.js rewrites applied ({zebra})")
    check(page.evaluate("document.body.dataset.scriptRan") == "yes", "page script ran once before")
    check(page.locator(".pm-root script").count() == 0, "no scripts in the pagination")


def test_drag(page):
    """Drag the top margin of page 2: the text reflows, the proof sheet follows."""
    before3 = first_text(page, 3)
    # Drag the top margin of page 2 down by 40 mm.
    handle = page.locator('.pm-overlay[data-page="2"] .pm-top')
    handle.scroll_into_view_if_needed()
    box = handle.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    for step in range(1, 11):
        page.mouse.move(x, y + 40 * MM * step / 10)
    tip = page.locator('.pm-overlay[data-page="2"] .pm-tip').text_content()
    check(tip == "Oben: 55 mm", f"tooltip while dragging: {tip!r}")
    page.mouse.up()
    page.wait_for_function("() => document.querySelector('.pm-overlay[data-page=\"2\"].pm-custom')")
    wait_rendered(page)

    m2 = margins(page, 2)
    check(abs(m2["top"] - 55) < 0.6, f"page 2 top margin now 55 mm: {m2['top']:.1f}")
    check(abs(margins(page, 1)["top"] - 15) < 0.6, "page 1 unchanged")
    check(abs(margins(page, 3)["top"] - 15) < 0.6, "page 3 keeps the default")
    after3 = first_text(page, 3)
    check(after3 != before3, f"text reflowed onto page 3: {before3!r} -> {after3!r}")
    check(page.locator("#sel-title").text_content().startswith("Seite 2 "), "page 2 selected")
    check(page.locator("#sel-top").input_value() == "55", "toolbar shows 55 for page 2")
    page.screenshot(path=f"{OUT}/editor.png")


def test_typing(page):
    """Typed margins apply, and keep 20 mm for the text like dragging does."""
    # Typing a value for the selected page.
    page.locator("#sel-left").fill("40")
    page.locator("#sel-left").dispatch_event("change")
    page.wait_for_function(
        """() => { const p = document.querySelectorAll('.pm-root .pagedjs_page')[1];
                   const a = p.querySelector('.pagedjs_area').getBoundingClientRect();
                   return Math.abs((a.left - p.getBoundingClientRect().left) * 25.4 / 96 - 40) < 0.6; }""",
        timeout=60000,
    )
    wait_rendered(page)
    check(True, "left margin typed for page 2 applied")

    # Typed values keep 20 mm for the text, like dragging does.
    page.locator("#sel-bottom").fill("500")
    page.locator("#sel-bottom").dispatch_event("change")
    check(page.locator("#sel-bottom").input_value() == "222", f"typed 500 mm is limited: {page.locator('#sel-bottom').input_value()}")
    page.wait_for_function("() => [...document.querySelectorAll('.pm-value-bottom')].some(e => e.textContent === '222 mm')", timeout=60000)
    wait_rendered(page)
    page.locator("#sel-bottom").fill("15")
    page.locator("#sel-bottom").dispatch_event("change")
    page.wait_for_function("() => ![...document.querySelectorAll('.pm-value-bottom')].some(e => e.textContent === '222 mm')", timeout=60000)
    wait_rendered(page)


def test_shift(page):
    """Shift moves the opposite margin too."""
    # Shift: the opposite margin follows (right 15 -> 30 mm, left too).
    drag(page, 2, "right", -15, 0, shift=True, check_tip="Rechts = Links: 30 mm")
    m2 = margins(page, 2)
    check(near(m2, right=30, left=30, top=55), f"Shift-drag sets left = right on page 2: {m2}")
    check(near(margins(page, 3), left=15, right=15), "Shift-drag leaves page 3 alone")
    drag(page, 2, "bottom", 0, -10)
    m2 = margins(page, 2)
    check(near(m2, bottom=25, top=55), f"drag without Shift changes one side only: {m2}")


def test_modes(page):
    """All pages alike and back: own margins rest, then apply again."""
    # Fixed: one set of margins for all pages, page 2's own margins rest.
    page.locator("label:has(#mode-fixed)").click()
    wait_rendered(page)
    check(near(margins(page, 2), top=15, left=15, right=15, bottom=15), "Fixed: page 2 uses the defaults")
    check("ruhen" in status(page), f"Fixed: status mentions resting margins: {status(page)!r}")
    check(not page.locator("#sel-inputs").is_visible(), "Fixed: per-page inputs hidden")
    page.screenshot(path=f"{OUT}/fixed.png", clip={"x": 0, "y": 0, "width": 1100, "height": 140})
    drag(page, 3, "top", 0, 10, shift=True)
    last = int(re.match(r"(\d+)", status(page)).group(1))
    for n in (1, 2, last):
        check(near(margins(page, n), top=25, bottom=25, left=15), f"Fixed: drag on page 3 set page {n}")
    check(page.locator("#def-top").input_value() == "25", "Fixed: defaults updated in the toolbar")
    page.locator("#def-top").fill("15")
    page.locator("#def-top").dispatch_event("change")
    wait_rendered(page)
    page.locator("#def-bottom").fill("15")
    page.locator("#def-bottom").dispatch_event("change")
    wait_rendered(page)

    # Back to Individual: page 2's own margins apply again.
    page.locator("label:has(#mode-individual)").click()
    wait_rendered(page)
    m2 = margins(page, 2)
    check(near(m2, top=55, left=30, right=30, bottom=25), f"Individual: page 2 restored: {m2}")
    check(near(margins(page, 1), top=15, bottom=15), "Individual: page 1 back on defaults")


def test_coupling(ctx, page):
    """Coupled sides change together when typing; fonts are Varimargo's own."""
    # Coupling: with left and right coupled, a typed left margin sets the right one too.
    page.locator('.pm-overlay[data-page="2"]').click(position={"x": 200, "y": 300})
    page.locator("#link-lr").check()
    page.locator("#sel-left").fill("22")
    page.locator("#sel-left").dispatch_event("change")
    page.wait_for_function("""() => { const p = document.querySelectorAll('.pm-root .pagedjs_page')[1];
        const a = p.querySelector('.pagedjs_area').getBoundingClientRect(), r = p.getBoundingClientRect();
        return Math.abs((r.right - a.right) * 25.4 / 96 - 22) < 0.6; }""", timeout=60000)
    wait_rendered(page)
    check(near(margins(page, 2), left=22, right=22), f"coupled left and right: {margins(page, 2)}")
    check(page.locator(".chain-lr").first.get_attribute("aria-pressed") == "true", "chain button shows the coupling")
    page.locator("#link-lr").uncheck()
    fonts = page.evaluate("() => ['Varimargo Garamond', 'Varimargo Plex'].map(f => document.fonts.check(`16px '${f}'`))")
    check(fonts == [True, True], f"bundled fonts loaded: {fonts}")
    ext_id = (ctx.service_workers[0].url.split("/")[2])
    probe = ctx.new_page()  # own tab: the refused fetch logs a console error
    probe.goto(URL)
    hidden = probe.evaluate("""async (id) => { try { await fetch(`chrome-extension://${id}/fonts/ebgaramond-normal-latin.woff2`); return false; } catch { return true; } }""", ext_id)
    probe.close()
    check(hidden, "web page cannot fetch Varimargo's font files (not web accessible)")


def test_printing(page):
    """Printing: page count, sizes and position match the pagination."""
    # Printing: page count and sizes of the PDF match the pagination.
    n1 = int(re.match(r"(\d+)", status(page)).group(1))
    pdf = PdfReader(io.BytesIO(page.pdf(prefer_css_page_size=True, print_background=True)))
    check(len(pdf.pages) == n1, f"PDF has {len(pdf.pages)} pages, editor shows {n1}")
    w, h = (float(v) / 72 * 25.4 for v in pdf.pages[0].mediabox[2:])
    check(abs(w - 210) < 1 and abs(h - 297) < 1, f"PDF page size {w:.0f} x {h:.0f} mm")
    ys = []

    def visitor(text, cm, tm, *_):
        if text.strip():
            ys.append(tm[5] * cm[3] + cm[5])

    pdf.pages[1].extract_text(visitor_text=visitor)
    top_mm = (float(pdf.pages[1].mediabox[3]) - max(ys)) / 72 * 25.4 if ys else 0
    check(55 < top_mm < 70, f"first line of PDF page 2 starts {top_mm:.1f} mm from the top")
    check("Navigation" not in pdf.pages[0].extract_text(), "UI and print-hidden nav not printed")
    check("Seite 1" not in pdf.pages[0].extract_text(), "page labels not printed")


def test_scrolled(page):
    """A new layout gives the same pages however far the user has scrolled."""
    def lengths():
        return page.evaluate("[...document.querySelectorAll('.pm-root .pagedjs_page_content')].map((c) => c.innerText.length)")

    before = lengths()
    page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
    for _ in range(2):  # on and off: any change that lays out the pages again
        page.locator("label:has(#print-fixed)").click()
        wait_rendered(page)
    check(lengths() == before, f"layout while scrolled to the end: same {len(before)} pages")
    page.evaluate("scrollTo(0, 0)")


def pdf_texts(page):
    pdf = PdfReader(io.BytesIO(page.pdf(prefer_css_page_size=True, print_background=True)))
    return [p.extract_text() for p in pdf.pages]


def test_skip(ctx, page):
    """Leaving pages out of the print, and printing them after all."""
    count = int(re.match(r"(\d+)", status(page)).group(1))
    before = pdf_texts(page)
    button = '.pm-pagelabel[data-page="{}"] .pm-skip button'
    strip = ".pm-root .pagedjs_page:nth-of-type({}) .pm-strip button"

    def height(n):
        return page.evaluate("(n) => document.querySelectorAll('.pm-root .pagedjs_page')[n - 1].offsetHeight", n)

    heading = page.evaluate("""() => { const c = document.querySelectorAll('.pm-root .pagedjs_page')[1].querySelector('.pagedjs_page_content');
        return (c.querySelector('h1, h2, h3, h4, h5, h6')?.innerText || c.innerText).trim().replace(/\\s+/g, ' ').slice(0, 30); }""")
    page.locator(button.format(2)).click()
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/skip.png")
    check(status(page).startswith(f"{count - 1} von {count} Seiten"), f"left out: {status(page)!r}")
    check(height(2) < 100 < height(3), f"page 2 is folded: {height(2)} px high")
    text = page.locator(strip.format(2)).inner_text()
    check(text.startswith(heading) and "Doch drucken" in text, f"the strip names the page: {text!r}")
    check(page.evaluate("document.documentElement.scrollHeight - document.querySelector('.pm-root').getBoundingClientRect().bottom - scrollY < 2"),
          "nothing to scroll below the pages")
    check(pdf_texts(page) == before[:1] + before[2:], "PDF: page 2 is missing, the others are unchanged")

    # The last page: no empty sheet stays behind. A new layout keeps both out.
    page.locator(button.format(count)).click()
    check(pdf_texts(page) == before[:1] + before[2:-1], "PDF: the last page is missing too, without an empty sheet")
    page.locator("label:has(#landscape)").click()
    wait_rendered(page)
    page.locator("label:has(#landscape)").click()
    wait_rendered(page)
    check(page.locator(".pm-skipped").count() == 2 and pdf_texts(page) == before[:1] + before[2:-1], "a new layout keeps them out")
    stored = worker(ctx).evaluate("async () => Object.values(await chrome.storage.local.get()).find((v) => v.skipped)?.skipped")
    check(stored == [2, count], f"stored: {stored}")

    for n in range(1, count + 1):
        if page.locator(button.format(n)).count():
            page.locator(button.format(n)).click()
    check(page.locator("#print").is_disabled(), "no page left: nothing to print")
    page.locator('.pm-skipped .pm-pagelabel[data-page="1"] b').click()
    page.wait_for_timeout(400)
    check(height(1) > 1000 and page.locator(".pm-skipped").count() == count - 1, "a click on the struck number prints the page again")
    page.locator('.pm-pagelabel[data-page="1"] b').click(force=True)
    check(height(1) > 1000, "a click on a normal number does nothing")
    while page.locator(".pm-strip button").count():
        page.locator(".pm-strip button").first.click()
    page.wait_for_timeout(400)
    check(page.locator("#print").is_enabled() and pdf_texts(page) == before, f"all printed again: {status(page)!r}")


def main():
    check_icons()
    with tempfile.TemporaryDirectory() as profile, sync_playwright() as p:
        ctx = launch(p, profile, "de-DE")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e) + " @ " + (e.stack or "").split("\n")[1:4].__str__()))
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.goto(URL)
        test_consent(ctx, page, "de", "Bevor es losgeht", "Einverstanden")

        test_layout(ctx, page)
        test_drag(page)
        test_typing(page)
        test_shift(page)
        test_modes(page)
        test_coupling(ctx, page)
        test_printing(page)
        test_scrolled(page)
        test_skip(ctx, page)
        test_builder(ctx)
        test_edge(ctx)
        test_clipped(ctx)
        test_wide(ctx)
        test_selectors(ctx)
        test_frozen(ctx)
        test_back_to_page(ctx)

        # State survives a reload.
        page.reload()
        start_editor(ctx, page)
        check(abs(margins(page, 2)["top"] - 55) < 0.6, "margins of page 2 restored after reload")
        check(not errors, f"no page errors: {errors}")
        ctx.close()
        test_english(p)
    if failures:
        print(f"{len(failures)} failed")
        sys.exit(1)
    print("all passed")


if __name__ == "__main__":
    main()
