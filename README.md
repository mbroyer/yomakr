# Yomakr

Yomakr (YOung MAKeR) ist eine kindgerechte Lern-App mit Claude für Kinder (gebaut für ein 11-jähriges Kind, mehrere Geschwister möglich). Der Lernbegleiter heißt **YoMa**.

Phase 1 enthält den **Lern-Chat** und den **Eltern-Bereich**. Die Bau-Werkstatt folgt in Phase 2.

## Was die App kann

**Für jedes Kind** (eigene 4-stellige PIN, für das iPad gebaut): Das Kind tippt nur seine PIN, Yomakr erkennt daran, wer da ist. Jedes Kind hat eigene Chats, ein eigenes Tageslimit, und YoMa erklärt passend zu seinem Alter und seiner Klasse. Geschwister sehen die Chats der anderen nicht. Zum Wechseln tippt man auf „Tschüss“.

| Modus | Wie YoMa hilft |
| --- | --- |
| 🧭 Hausaufgaben-Coach | Sokratisch: Fragen und gestufte Tipps, nie die fertige Lösung |
| 🔭 Frag mich alles | Kurze, anschauliche Erklärungen mit Gegenfrage |
| 🐉 Geschichten & Ideen | Gemeinsam schreiben, das Kind bleibt Autor |
| 🤖 Programmieren lernen | Konzepte einzeln, kurze JavaScript-Beispiele, jede Zeile erklärt |

Unter jeder Antwort gibt es Knöpfe wie „Erklär's mir einfacher“ oder „Stell mir eine Quizfrage“. Statt zu tippen kann das Kind das Mikrofon der iPad-Tastatur nutzen.

**Für die Eltern** (eigenes Passwort):

- Kinder: anlegen, Vorname, PIN, Alter, Klasse und Nachrichten pro Tag ändern, entfernen (löscht auch die Chats). Jede PIN darf nur einmal vergeben werden.
- Wochenbericht pro Kind: Themen, Gelerntes, Stärken und Anregungen. Die Chats selbst sind bewusst nicht einsehbar.
- Hinweise: nur Kind, Art und Zeitpunkt (z. B. „Max · Kummer-Signal“), ohne Inhalt. Bei Kummer-Signalen erscheint oben ein deutlicher Hinweis.
- Einstellungen für alle Kinder: erlaubte Uhrzeiten, Monatsbudget, Modi an/aus, zusätzliche Regeln für YoMa, Pause-Knopf.

## Wie der Schutz funktioniert

1. **Schutz-Prompt** (`src/lib/prompts.ts`): fester Rahmen für jede Antwort, das Kind kann ihn nicht ändern.
2. **Prüfschritt vorher**: Claude Haiku 5.5 ordnet jede Nachricht des Kindes ein (`ok`, `unangemessen`, `kummer`, `persoenliche_daten`, `umgehung`). Unpassendes wird freundlich umgelenkt, ohne dass das Chat-Modell es sieht.
3. **Prüfschritt nachher**: Auch YoMas Antwort wird geprüft, bevor das Kind sie sieht.
4. **Kummer**: YoMa antwortet einfühlsam, nennt die Nummer gegen Kummer (116 111), die Eltern sehen einen Hinweis.
5. **Kein Internet** für YoMa, API-Key nur auf dem Server, PIN-Sperre nach 5 Fehlversuchen.

Fällt der Prüfschritt aus (z. B. API nicht erreichbar), wird keine ungeprüfte Antwort angezeigt.

## Modelle und Kosten

- Chat und Wochenbericht: **Claude Sonnet 5.5** (`CHAT_MODEL`)
- Prüfschritt: **Claude Haiku 5.5** (`CHECK_MODEL`)

Die App zählt die Kosten pro Tag mit und sperrt, wenn das Monatsbudget erreicht ist. Zusätzlich solltest du in der [Claude Console](https://platform.claude.com) für den API-Key ein festes Monatslimit setzen. Bei normaler Nutzung kostet das etwa 4 bis 9 $ im Monat. Wer mehr Tiefe möchte, kann `CHAT_MODEL=claude-opus-5-5` setzen (etwa doppelt so teuer).

## Lokal starten

Voraussetzung: Node.js 22.

```bash
cp .env.example .env    # Werte eintragen
npm install
npm run dev             # http://localhost:3000
```

Tests und Typprüfung:

```bash
npm test
npm run lint
```

## Testbetrieb auf dem Mac im WLAN

Für eine Probephase ohne Server: `.env` anlegen, dann

```bash
npm ci
npm run heimnetz
```

Das iPad öffnet die App unter `http://<Mac-Name>.local:3000`. Ohne HTTPS, darum nur im eigenen WLAN nutzen. Die Warnung „next start does not work with output: standalone“ kann man hier ignorieren.

## Auf dem Server (Hetzner, Docker)

Auf einem frischen Ubuntu-24.04-Server mit geklontem Repo unter `/opt/yomakr`:

```bash
bash /opt/yomakr/deploy/setup.sh
```

Das Skript installiert Docker, schaltet Firewall und automatische Sicherheitsupdates ein, fragt API-Key und Eltern-Passwort ab, schreibt sie in `.env` und startet die App. Die Kinder legst du danach im Eltern-Bereich an. Es bietet zwei Varianten:

1. **Privat mit Tailscale (empfohlen).** Keine offenen Web-Ports, keine Domain. Nur Geräte in deinem Tailscale-Netz erreichen Yomakr unter `https://<servername>.<tailnet>.ts.net`, mit HTTPS über `tailscale serve`. Auf Wunsch ist auch SSH nur noch über Tailscale erreichbar (Notzugang: Konsole bei Hetzner).
2. **Öffentlich mit Domain.** **Caddy** holt ein HTTPS-Zertifikat (`deploy/Caddyfile`), die Domain braucht einen A-Record auf die IP des Servers. Gesteuert über `COMPOSE_PROFILES=oeffentlich` in `.env`.

Die App selbst lauscht in beiden Fällen nur auf `127.0.0.1:3000`.

- Updates einspielen: `bash /opt/yomakr/deploy/update.sh`
- Backup: täglich per Cron nach `/data/backups` im Volume `yomakr-data`, 14 Tage aufbewahrt (`deploy/backup.sh`)

## Aufs iPad

Bei der privaten Variante zuerst die Tailscale-App installieren und mit deinem Konto anmelden. Dann die Seite in Safari öffnen, „Teilen“ → „Zum Home-Bildschirm“. Yomakr startet dann wie eine eigene App.

## Aufbau

```
src/app/            Seiten und API-Routen (Next.js App Router)
src/components/     Oberfläche (Login, Lab, Eltern-Bereich, YoMa)
src/lib/prompts.ts  Schutz-Prompt und Chat-Verhalten
src/lib/claude.ts   Aufrufe an die Claude API (Chat, Prüfschritt, Bericht)
src/lib/chat.ts     Ablauf einer Chat-Nachricht inkl. Prüfungen
src/lib/limits.ts   Zeiten, Tageslimit, Budget, Kosten
tests/              Vitest-Tests
```
