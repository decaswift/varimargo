# Varimargo: Manual

Varimargo is an extension for Chrome. When you print a web page, it lets you drag the margins of every page separately, and the text flows along.

![The Varimargo window: print pages on the left, the proof sheet on the right](../images/en/overview.jpg)

## Install

Until Varimargo is in the Chrome Web Store, load it by hand:

1. Download the project from [GitHub](https://github.com/decaswift/varimargo) with **Code › Download ZIP** and unpack it.
2. Open `chrome://extensions` in Chrome and switch on **Developer mode** at the top right.
3. Click **Load unpacked** and choose the unpacked folder.
4. Click the puzzle icon in the toolbar and pin Varimargo.

> [!NOTE]
> Keep the folder: Chrome loads Varimargo from there at every start.

## Your first page

1. Open the web page you want to print.
2. Click the Varimargo icon. The first time, Varimargo asks whether it may read the page and store your settings.
3. Drag a dashed line. When you let go, the text reflows.
4. Click **Print …** and print as usual, on paper or as a PDF.

**Close** reloads the web page. It is then back as it was.

> [!TIP]
> Scroll long pages to the very end first. Some load their content only then.

## Set the margins

### Drag

Every page shows where its text stands as a dashed frame, and the width of each margin. Drag one of the four lines. A tip shows the value, in steps of half a millimetre.

![While you drag, a tip shows the value](../images/en/drag.jpg)

At least 20 mm always stay free for the text, in width and in height.

### Type

Click a page to select it. The **proof sheet** on the right shows its four margins around a small page, each value where its margin is. Type a new value and press <kbd>Enter</kbd>.

![The proof sheet](../images/en/sheet.jpg)

### Couple opposite margins

With **Top and bottom equal** or **Left and right equal**, two margins change together. For a single drag, <kbd>Shift</kbd> inverts the coupling.

### Use them for more pages

**Apply from here on** gives all following pages the margins of the selected one. **Reset** takes back the selected page's own margins.

> [!NOTE]
> Margins belong to the page number, not to the content. If a table moves from page 2 to page 3, the margins stay with page 2.

### One set of margins for all pages

In the bar at the top you switch between **Each page separately** and **All pages alike**. Your separate margins are not lost. They rest until you switch back.

## Leave out pages

Click the round button with the struck-through sheet beside a page. Only this page is then missing in print.

![Page 2 is folded up and will not be printed](../images/en/skip.jpg)

**Print after all** or a click on the page number brings it back.

> [!NOTE]
> Like margins, this belongs to the page number. If the text moves after a change, check the titles on the folded pages.

## Use the web page

Varimargo prints the page as it was on screen at the start. If images are missing, a video stands at the wrong moment or a gallery at the wrong picture: click **Back to the page** at the top, scroll to the very end, play or turn. **Back to print** takes the page as it is then; your margins stay.

## Paper and printing

At the bottom of the proof sheet you choose the size (A3, A4, A5, Letter, Legal) and landscape.

In Chrome's print dialog, set:

| Setting | Value |
|---|---|
| Margins | Default |
| Scale | 100% |
| Background graphics | as you like |

> [!IMPORTANT]
> With other values the pages shift.

Varimargo leaves out buttons that stay in sight on the web page, such as those for cookies or chat. With **Print the site's fixed buttons** they appear on every page.

## Keys and mouse

| Input | Effect |
|---|---|
| Drag a line | change the margin |
| <kbd>Shift</kbd> while dragging | invert the coupling for this drag |
| <kbd>Esc</kbd> while dragging | cancel |
| Double click on a line | default margin |
| Click on a page | select the page |

## When something is wrong

**Colours or fonts are missing.** Some web pages get their styling from another server. Varimargo then shows a notice in the proof sheet. Click **Allow access** and confirm Chrome's question.

![Varimargo asks for access to a server](../images/en/access.jpg)

**The result differs from Chrome's own print.** Varimargo lays out the pages itself. On some web pages the styling therefore differs.

**The icon does nothing.** Extensions may not work on Chrome's own pages (`chrome://…`), in the Chrome Web Store and in PDF files.

## Your data

Everything happens in your browser. Varimargo stores only your settings, together with the page's address. In incognito windows it stores nothing and does not offer access to other servers either.

**Delete everything Varimargo has stored** at the bottom of the proof sheet removes all settings. A second click confirms. Details are in the [privacy policy](https://varimargo.com/privacy.html).
