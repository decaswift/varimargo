# Varimargo: Handbuch

Varimargo ist eine Erweiterung für Chrome. Damit ziehst du beim Drucken einer Webseite die Ränder jeder Seite einzeln, und der Text fließt mit.

![Das Varimargo-Fenster: links die Druckseiten, rechts der Prüfbogen](../images/de/overview.jpg)

## Installieren

Solange Varimargo noch nicht im Chrome Web Store steht, lädst du es von Hand:

1. Lade das Projekt auf [GitHub](https://github.com/decaswift/varimargo) über **Code › Download ZIP** herunter und entpacke es.
2. Öffne in Chrome die Adresse `chrome://extensions` und schalte oben rechts den **Entwicklermodus** ein.
3. Klicke auf **Entpackte Erweiterung laden** und wähle den entpackten Ordner.
4. Klicke in der Symbolleiste auf das Puzzle-Symbol und hefte Varimargo an.

> [!NOTE]
> Den Ordner danach nicht löschen: Chrome lädt Varimargo bei jedem Start von dort.

## Deine erste Seite

1. Öffne die Webseite, die du drucken willst.
2. Klicke auf das Varimargo-Symbol. Beim ersten Mal fragt Varimargo, ob es die Seite lesen und deine Einstellungen speichern darf.
3. Ziehe eine gestrichelte Linie. Beim Loslassen fließt der Text neu.
4. Klicke auf **Drucken …** und drucke wie gewohnt, auf Papier oder als PDF.

Mit **Schließen** lädt Varimargo die Webseite neu. Danach ist sie wieder, wie sie war.

> [!TIP]
> Scrolle lange Seiten vorher einmal bis ganz nach unten. Manche laden ihre Inhalte erst dabei.

## Ränder einstellen

### Ziehen

Jede Seite zeigt gestrichelt, wo ihr Text steht, und in jedem Rand dessen Breite. Ziehe eine der vier Linien. Ein Hinweis zeigt den Wert, in Schritten von einem halben Millimeter.

![Beim Ziehen zeigt ein Hinweis den Wert](../images/de/drag.jpg)

Für den Text bleiben immer mindestens 20 mm frei, in der Breite und in der Höhe.

### Tippen

Klicke auf eine Seite, um sie auszuwählen. Rechts im **Prüfbogen** stehen ihre vier Ränder rund um eine kleine Seite, jeder Wert dort, wo sein Rand ist. Tippe einen neuen Wert und drücke <kbd>Enter</kbd>.

![Der Prüfbogen](../images/de/sheet.jpg)

### Gegenüberliegende Ränder koppeln

Mit **Oben und unten gleich** oder **Links und rechts gleich** ändern sich zwei Ränder gemeinsam. Für einen einzelnen Zug kehrt <kbd>Shift</kbd> die Kopplung um.

### Für weitere Seiten übernehmen

**Ab hier übernehmen** gibt allen folgenden Seiten die Ränder der ausgewählten. **Zurücksetzen** nimmt die eigenen Ränder der ausgewählten Seite zurück.

> [!NOTE]
> Ränder gehören zur Seitenzahl, nicht zum Inhalt. Rutscht eine Tabelle von Seite 2 auf Seite 3, bleiben die Ränder bei Seite 2.

### Ein Rand für alle Seiten

Oben in der Leiste schaltest du zwischen **Jede Seite einzeln** und **Alle Seiten gleich** um. Deine einzelnen Ränder ruhen, bis du zurückschaltest.

## Seiten weglassen

Klicke neben einer Seite auf den runden Knopf mit dem durchgestrichenen Blatt. Nur diese Seite fehlt dann im Druck.

![Seite 2 ist zusammengeklappt und wird nicht gedruckt](../images/de/skip.jpg)

**Doch drucken** oder ein Klick auf die Seitenzahl holt sie zurück.

> [!NOTE]
> Wie Ränder gehört das zur Seitenzahl. Verschiebt sich der Text nach einer Änderung, prüfe die Titel auf den zugeklappten Seiten.

## Die Webseite bedienen

Varimargo druckt die Seite, wie sie beim Start zu sehen war. Fehlen Bilder, steht ein Video an der falschen Stelle oder eine Galerie auf dem falschen Bild: Klicke oben auf **Zur Webseite**, scrolle bis ganz nach unten, spule oder blättere. **Zurück zum Druck** übernimmt die Seite, wie sie dann ist; deine Ränder bleiben.

## Papier und Druck

Unten im Prüfbogen wählst du Format (A3, A4, A5, Letter, Legal) und Querformat.

Stelle im Druckdialog von Chrome ein:

| Einstellung | Wert |
|---|---|
| Ränder | Standard |
| Skalierung | 100 % |
| Hintergrundgrafiken | nach Wunsch |

> [!IMPORTANT]
> Mit anderen Werten verschieben sich die Seiten.

Feste Knöpfe der Webseite, etwa für Cookies, druckt Varimargo nicht mit. Mit **Fixierte Knöpfe der Website mitdrucken** stehen sie auf jeder Seite.

## Tasten und Maus

| Eingabe | Wirkung |
|---|---|
| Linie ziehen | Rand ändern |
| <kbd>Shift</kbd> beim Ziehen | Kopplung für diesen Zug umkehren |
| <kbd>Esc</kbd> beim Ziehen | abbrechen |
| Doppelklick auf eine Linie | Standardrand |
| Klick auf eine Seite | Seite auswählen |

## Wenn etwas nicht stimmt

**Farben oder Schriften fehlen.** Manche Webseiten holen ihre Gestaltung von einem anderen Server. Varimargo zeigt dann im Prüfbogen einen Hinweis. Klicke auf **Zugriff erlauben** und bestätige die Frage von Chrome.

![Varimargo fragt nach dem Zugriff auf einen Server](../images/de/access.jpg)

**Das Ergebnis sieht anders aus als Chromes eigener Druck.** Varimargo setzt die Seiten selbst. Bei manchen Webseiten weicht die Gestaltung deshalb ab.

**Das Symbol reagiert nicht.** Auf Seiten von Chrome selbst (`chrome://…`), im Chrome Web Store und in PDF-Dateien dürfen Erweiterungen nicht arbeiten.

## Deine Daten

Alles geschieht in deinem Browser. Varimargo speichert nur deine Einstellungen, zusammen mit der Adresse der Seite. In Inkognito-Fenstern speichert es nichts und bietet auch keinen Zugriff auf andere Server an.

**Alles löschen, was Varimargo gespeichert hat** unten im Prüfbogen entfernt sämtliche Einstellungen. Ein zweiter Klick bestätigt. Einzelheiten stehen in der [Datenschutzerklärung](https://varimargo.com/privacy.de.html).
