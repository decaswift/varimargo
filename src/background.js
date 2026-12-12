// Service worker: starts the editor in the active tab (activeTab: the click
// on the toolbar icon grants access to that tab), fetches stylesheets of
// other servers the page itself may not read, knows which servers the user
// may be asked about, and hands the editor its fonts.

// The editor's files in the order they need each other (see core.js).
const EDITOR_FILES = [
  "vendor/paged.min.js",
  "src/editor/core.js",
  "src/editor/settings.js",
  "src/editor/fonts.js",
  "src/editor/look.js",
  "src/editor/consent.js",
  "src/editor/paged-patches.js",
  "src/editor/snapshot.js",
  "src/editor/styles.js",
  "src/editor/pagination.js",
  "src/editor/livepage.js",
  "src/editor/skip.js",
  "src/editor/overlay.js",
  "src/editor/toolbar.js",
  "src/editor/main.js",
];

async function startEditor(tabId) {
  const [{ result: running }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => { // read and set at once: a double click starts one editor
      const before = Boolean(window.__varimargo);
      window.__varimargo = true;
      return before;
    },
  });
  if (!running) await chrome.scripting.executeScript({ target: { tabId }, files: EDITOR_FILES });
}

chrome.action.onClicked.addListener((tab) => {
  startEditor(tab.id).catch((err) => console.error("varimargo:", err));
});

// The editor's fonts, read here and handed over as base64: the content
// script could fetch them only if they were web accessible, and then every
// web page could fetch them too and so detect Varimargo.
const FONT_FILE = /^fonts\/[a-z0-9-]+\.woff2$/;
async function fontData(file) {
  if (!FONT_FILE.test(file)) throw new Error("not a font: " + file);
  const bytes = new Uint8Array(await (await fetch(chrome.runtime.getURL(file))).arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Match pattern for exactly one server ("https://cdn.example.com/*"), or null
// for anything else: no wildcards, no file: or extension addresses.
function serverPattern(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const plainHost = /^([a-z0-9_.-]+|\[[0-9a-f:.]+\])$/i.test(u.hostname); // name, IPv4 or [IPv6]
  if (!/^https?:$/.test(u.protocol) || !plainHost) return null;
  return u.origin + "/*";
}

// Text of a stylesheet. Without a host permission this is a CORS request and
// succeeds only where the server allows it; with the user's permission for
// that server, always. For incognito windows nothing goes to the disk cache,
// which belongs to the normal profile. Only text/css counts: the page chooses the address, so
// anything else could be a file the page must not see. `needsAccess` says
// that the user's permission for the server might help.
async function fetchStylesheet(url, incognito = false) {
  let res;
  try {
    res = await fetch(url, { credentials: "omit", cache: incognito ? "no-store" : "default" });
  } catch (err) {
    const server = serverPattern(url);
    const needsAccess = server !== null && !(await chrome.permissions.contains({ origins: [server] }));
    return { error: String(err), needsAccess };
  }
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "text/css") return { error: `not a stylesheet: ${type || "no type"}` };
  return { text: await res.text() };
}

// Which servers the user may be asked about, per tab. The list lives here and
// not in the address of the permission frame: a page can read and copy that
// address, and could otherwise have Varimargo ask for access to every website.
const accessKey = (tabId) => `access:${tabId}`;
async function offerAccess(tab, urls) {
  // A permission stays after the window is closed: none from incognito windows.
  const origins = tab.incognito ? [] : [...new Set(urls.map(serverPattern).filter(Boolean))];
  await chrome.storage.session.set({ [accessKey(tab.id)]: origins });
  return { origins };
}
async function offeredAccess(tabId) {
  const key = accessKey(tabId);
  return { origins: (await chrome.storage.session.get(key))[key] ?? [] };
}

// Everything Varimargo keeps: settings per page, the consent, access to servers.
async function forgetEverything() {
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
  const required = chrome.runtime.getManifest().host_permissions ?? []; // none in the store package
  const origins = (await chrome.permissions.getAll()).origins.filter((o) => !required.includes(o));
  if (origins.length) await chrome.permissions.remove({ origins });
  return {};
}

// Messages of the editor (content script) and the permission frame.
const HANDLERS = {
  "font": async (msg) => ({ data: await fontData(msg.file) }),
  "fetch-css": (msg, tab) => fetchStylesheet(msg.url, tab.incognito),
  "forget-everything": () => forgetEverything(),
  "offer-access": (msg, tab) => offerAccess(tab, msg.urls),
  "offered-access": (msg, tab) => offeredAccess(tab.id),
  // The frame cannot reach the editor without the page listening in.
  "access-granted": async (msg, tab) => { await chrome.tabs.sendMessage(tab.id, { type: "access-granted" }); return {}; },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handler = Object.hasOwn(HANDLERS, msg?.type) ? HANDLERS[msg.type] : null;
  if (sender.id !== chrome.runtime.id || !sender.tab || !handler) return false;
  handler(msg, sender.tab).then(sendResponse, (err) => sendResponse({ error: String(err) }));
  return true; // answer asynchronously
});
