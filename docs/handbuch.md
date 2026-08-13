# Raute Chat — Handbuch

Bedienungsanleitung für den Client. Bauen/Verteilen steht in
[betrieb.md](betrieb.md), Interna in [architektur.md](architektur.md).

## Anmelden

Zwei Felder, kein Server-Feld:

- **user**: `konsi:matrix.example.org` (auch `@konsi:matrix.example.org`).
  Der Homeserver wird aus dem Domain-Teil ermittelt — erst per
  `.well-known`-Discovery, sonst direkt `https://<domain>`.
- **password**: das Matrix-Passwort.

**keep me logged in** (an by default) legt die Session in den
`localStorage` — sie überlebt Browser-Neustarts, kein erneuter Login beim
nächsten Start. Aus geschaltet endet die Anmeldung mit dem Browserfenster.
`logout` in der Statusleiste beendet die Session serverseitig.

## Die Oberfläche

```
┌──────────────────────────────────────────────────────────────┐
│ [#] [server] [user]              settings logout             │ ← Statusleiste
│ #raum  wa  [+e] | topic …                  [i] [42]          │ ← Topicleiste
│ ┌──────────┬──────────────────────────────────┬───────────┐  │
│ │ Sidebar  │  12:34 <alice> hallo   [👍 2] [+] │ users (42)│  │
│ │ (Räume)  │  12:35 * bob winkt                │ @alice    │  │
│ │          │  12:35 <bob> [Bild] Caption       │ +bob      │  │
│ ├──────────┴──────────────────────────────────┴───────────┤  │
│ │ * carol is typing …                                      │  │
│ │ [#raum] <nick>  nachricht…                    [+file]    │  │
└──────────────────────────────────────────────────────────────┘
```

### Statusleiste (oben, irssi-blau)

Server + eigene Matrix-ID (auf dem iPhone ausgeblendet), Sync-Status
bei Problemen, Meldungen (`-!- …`), `settings`, `logout`. Auf Mobilgeräten
öffnet **`[#]`** links die Raumliste als Drawer.

### Sidebar (Raumliste)

- **group:** bestimmt, wonach die Sektionen gebildet werden — Klick auf
  den Knopf schaltet durch:
  - `network` (Standard): eine Sektion pro erkanntem Messenger
    (`matrix` zuerst, dann whatsapp, telegram, … a–z)
  - `spaces`: die klassische Space-Ansicht — eine Sektion pro Space,
    `channels` für Räume ohne Space
  - `none`: alles flach in einer Liste
  Direktnachrichten sammeln sich (außer bei `none`) unter `queries`.
  `+`/`−` klappt eine Sektion, **collapse all** alle auf einmal; der
  Zustand bleibt gespeichert.
- **sort:** `activity` (neueste zuerst) ↔ `a–z`, umschaltbar.
- **Netzwerk-Tags**: farbiges Kürzel vor dem Raumnamen zeigt die
  Herkunft — `wa` WhatsApp, `tg` Telegram, `sig` Signal, `dc` Discord,
  `sl` Slack, `ig` Instagram, `fb` Messenger, `irc` IRC; bei Räumen
  fremder Matrix-Server die Server-Kurzform. Spaces fremder Server
  tragen `@domain` am Sektions-Header. Sitzt ein Raum in der falschen
  Schublade, lässt sich sein Netzwerk in der Rauminfo (`/info`) von Hand
  setzen.
- **Badges**: Zahl = ungelesene Nachrichten, rot = Mention/Highlight,
  grüner Raumname = ungelesen, `[m]` kursiv/gedimmt = stummgeschaltet.
- **invites**: Einladungen erscheinen unten; Klick nimmt an.
- `[…]` am Space-Header öffnet den **Space-Browser** (ganze Hierarchie
  erkunden, Räumen direkt beitreten — auch restricted Rooms).

### Topicleiste

Raumname, Netzwerk-Tag, **`[+e]` = Raum ist Ende-zu-Ende-verschlüsselt**,
Topic. Rechts: **`[i]`** öffnet die Rauminfo, **`[Zahl]`** (Mitgliederzahl)
klappt die Nickliste auf/zu.

### Nachrichten (IRC-Zeilen)

| Darstellung           | Bedeutung                          |
| --------------------- | ---------------------------------- |
| `<nick> text`         | normale Nachricht                  |
| `* nick text`         | Action (`/me`)                     |
| `-nick- text`         | Notice (Bots)                      |
| `--> nick has joined` | Join (abschaltbar in den Settings) |
| `<-- nick has left`   | Leave/Kick/Ban                     |
| `*** …`               | Status: Topic, Umbenennung, Invite |
| `(edited)`            | Nachricht wurde bearbeitet — angezeigt wird der finale Text |

- **Reaktionen**: Pills wie `👍 2` hinter der Nachricht; die eigene ist
  grün umrandet. Klick auf eine Pill togglet die eigene Reaktion, das
  dezente `[+]` öffnet eine Schnellauswahl (👍 ❤️ 😂 😮 😢 🎉).
  Hover über eine Pill zeigt, wer reagiert hat.
- **Bilder** erscheinen als Thumbnail (Caption darunter, wenn die
  Bridge eine mitschickt). Klick öffnet die **Lightbox**: Vollbild,
  `←`/`→` blättert durch alle Bilder des Raums, `Esc` schließt.
  In den Settings lassen sich Inline-Bilder abschalten (nur Links).
- **Dateien/Audio/Video** sind Download-Links mit Dateinamen.
- **Links** (http/https) in Nachrichten, Notices und Captions sind
  anklickbar und öffnen im Standard-Browser.
- **`— load older messages —`** lädt Historie nach (Scrollback).
  Auto-Scroll gilt nur, solange man unten ist.
- **`new messages`**: eine Trennlinie markiert beim Öffnen des Raums die
  Stelle, an der du zuletzt gelesen hast. Sie bleibt stehen, während du
  liest, und wird beim nächsten Raumwechsel neu gesetzt.

### Nickliste (`/names`)

Rechte Spalte im mIRC-Stil: `@` = Op (Power-Level ≥ 100), `+` = Voice
(PL ≥ 50), sortiert nach Power-Level, Nicks in ihren Farben. Tooltip
zeigt Matrix-ID und PL. Bei sehr großen Räumen werden 400 gezeigt.
Auf dem iPhone schiebt sich die Liste von rechts über den Chat.

### Eingabezeile

Prompt `[#raum] <nick>` (auf Mobil ausgeblendet), dann das Eingabefeld.
**Senden** mit Enter. **`[+file]`** lädt Dateien hoch — genauso gehen
**Einfügen aus der Zwischenablage** (Bilder) und **Drag & Drop** ins
Fenster. Während des Tippens sehen andere `is typing …` (gedrosselt);
Slash-Kommandos lösen keine Tipp-Anzeige aus.

## Slash-Kommandos

| Kommando            | Wirkung                                                      |
| ------------------- | ------------------------------------------------------------ |
| `/join #raum:server`| Raum oder Space beitreten                                    |
| `/msg @user:server [text]` | Privatchat öffnen (und optional direkt schreiben); Alias `/query` |
| `/leave`            | aktuellen Raum verlassen                                     |
| `/me text`          | Action-Nachricht (`* nick text`)                             |
| `/topic text`       | Topic setzen                                                 |
| `/nick name`        | Anzeigenamen ändern                                          |
| `/space [name]`     | Space-Browser öffnen (ohne Name: Auswahl)                    |
| `/names`, `/users`  | Nickliste ein-/ausblenden                                    |
| `/info`             | Rauminfo-Overlay (Verschlüsselung, Alias, Netzwerk, …)       |
| `/mute`, `/unmute`  | Raum stummschalten / wieder laut (wirkt auf allen Geräten)   |
| `/verify`           | Geräte-Verifikation mit den eigenen anderen Geräten starten  |
| `/verify <key>`     | diese Sitzung mit Wiederherstellungsschlüssel oder Sicherheitsphrase verifizieren — ohne zweites Gerät |
| `/settings`         | Einstellungen öffnen                                         |
| `/shrug [text]`     | ¯\\\_(ツ)\_/¯                                                |
| `/help`             | Kommandoliste in der Statusleiste                            |
| `//text`            | schickt einen Text, der mit `/` beginnt                      |

## Verschlüsselung & Verifikation

Verschlüsselte Räume zeigen `[+e]` in der Topicleiste; Details (auch den
Algorithmus) nennt `/info`. Senden/Empfangen funktioniert transparent.

**Neues Gerät einrichten:**

1. Auf dem neuen Gerät einloggen und dort `/verify` tippen — oder von
   einem bereits verifizierten Client (auch Element) eine Verifikation
   anstoßen.
2. Auf dem anderen Gerät erscheint ein gelbes Banner → `[accept]`.
   Danach startet die Emoji-Verifikation automatisch.
3. Auf **beiden** Geräten die Emojis vergleichen und `[they match]`
   bestätigen.
4. Nach der Verifikation holt sich der Client den Schlüssel fürs
   **Key-Backup** und entschlüsselt die Historie automatisch
   (Meldung `key backup restored: n/m keys`).

**Ohne zweites Gerät** — mit dem Wiederherstellungsschlüssel oder der
Sicherheitsphrase deines Accounts:

```
/verify EsTx aBcD 1234 …          (Wiederherstellungsschlüssel)
/verify meine geheime phrase       (Sicherheitsphrase)
```

Beides geht durch dasselbe Kommando; der Client probiert automatisch,
was passt. Danach ist die Sitzung verifiziert und das Key-Backup
entsperrt (`session verified ✔ — key backup: n/m keys`). Voraussetzung:
Auf dem Account ist ein Wiederherstellungsschlüssel eingerichtet (in
Element: Einstellungen → Sicherheit → Sicherung).

Dasselbe Feld gibt es auch in `/settings → sessions`.

Der Verifikationsstatus aller Geräte steht ebenfalls dort
(✔/✘, Verifikationen lassen sich von dort anstoßen und Sessions
umbenennen).

## Stummschalten

`/mute` legt eine serverseitige Push-Regel an: keine Benachrichtigungen,
keine Badges — auf **allen** Geräten (auch Element). Der Raum bleibt
normal lesbar, in der Sidebar steht `[m]`. `/unmute` hebt es auf.
In Element gemutete Räume erscheinen auch hier als gemutet.

## Einstellungen (`/settings`)

- **account**: Anzeigename, Avatar
- **appearance**: Theme (`dark` = irssi-Look, `light` = Papier,
  `system` = folgt dem OS), Schriftgröße, Inline-Bilder an/aus,
  Join/Leave-Zeilen an/aus (gegen Bridge-Spam)
- **notifications**: Desktop-Benachrichtigungen nach den eigenen
  Matrix-Push-Regeln (Mentions, DMs, …). Ein Klick auf die Meldung
  springt in den betreffenden Raum. Darunter zeigt **sync cache** als
  Diagnose, ob der schnelle Start aus der IndexedDB geklappt hat.
- **sessions**: Geräteliste mit Verifikationsstatus, Key-Backup-Status,
  Verifikation per Wiederherstellungsschlüssel

Einstellungen gelten **pro Gerät** (localStorage) — Mac dunkel,
iPhone hell ist also kein Problem.

## Bedienung auf dem iPhone

- **`[#]`** in der Statusleiste öffnet die Raumliste (Drawer);
  Raum antippen oder daneben tippen schließt sie.
- Die Nickliste (`[Zahl]` in der Topicleiste) kommt als Overlay von
  rechts.
- Statusleiste und Eingabezeile respektieren Dynamic Island und
  Home-Indicator; die Tastatur schiebt das Layout zusammen, statt es
  zu verschieben.
- Als PWA installierbar (Teilen → „Zum Home-Bildschirm") — eigenes
  Icon, Standalone-Modus ohne Browser-Leiste.
