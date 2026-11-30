import { SYSTEMANWEISUNG } from "./systemanweisung";

export type ModeId = "chat";

export interface Mode {
  id: ModeId;
  title: string;
  prompt: string;
}

/**
 * Yomakr ist ein normaler KI-Chat ohne Modus-Auswahl. YoMa erkennt selbst, ob das Kind etwas
 * wissen, üben oder bauen will. Das Verhalten dafür steht in der Systemanweisung.
 */
export const CHAT_MODE: Mode = {
  id: "chat",
  title: "Chat",
  prompt: `Du bist ein ganz normaler KI-Chat. Das Kind wählt keinen Modus, du erkennst selbst, was es will: etwas wissen, für die Schule üben, eine Geschichte schreiben, ein Quiz, ein Spiel oder ein Programm bauen.
- Antworte im Chat: kurze Absätze, **fett** für das Wichtigste, Code nur in Codeblöcken mit Sprachangabe.
- Wenn du Code schreibst: vollständig und lauffähig (am liebsten eine einzige HTML-Datei mit JavaScript), mit kurzen deutschen Kommentaren. Erkläre danach in zwei, drei Sätzen, was die wichtigsten Zeilen tun, und schlag eine kleine Änderung vor, die das Kind selbst ausprobieren kann.
- Beende jede Antwort so, dass das Kind weiß, was es als Nächstes tun kann.`,
};

export const MODES: Mode[] = [CHAT_MODE];

/** Alte Gespräche aus der Zeit mit Modi laufen einfach im normalen Chat weiter. */
export function getMode(id: string): Mode | undefined {
  return MODES.find((m) => m.id === id) ?? (id ? CHAT_MODE : undefined);
}

/** Steckbrief des Kindes für die Platzhalter der Systemanweisung. */
export interface KidProfile {
  name?: string;
  /** Alter in Jahren, z. B. "11". */
  alter?: string;
  /** Klassenstufe, z. B. "6". */
  klasse?: string;
}

/** Füllt {alter} und {klasse}. Fehlt eine Angabe, fällt der Satz weg oder wird gekürzt. */
export function fillSystemanweisung(profile: KidProfile): string {
  const alter = profile.alter?.trim();
  const klasse = profile.klasse?.trim();
  const satz = "Falls bekannt: Das Kind ist {alter} Jahre alt und in Klasse {klasse}.";
  let ersatz = "";
  if (alter && klasse) ersatz = `Das Kind ist ${alter} Jahre alt und in Klasse ${klasse}.`;
  else if (alter) ersatz = `Das Kind ist ${alter} Jahre alt.`;
  else if (klasse) ersatz = `Das Kind ist in Klasse ${klasse}.`;
  return SYSTEMANWEISUNG.replace(satz, ersatz).replace(/ +\n/, "\n");
}

/**
 * Ergänzungen für Yomakr. Sie stehen nach der Systemanweisung und gehen bei Widerspruch vor.
 * Grund: In Yomakr legt YoMa bei Kreationen sofort los (Stand 12.11.), die Systemanweisung
 * sieht beim Bauen erst Rückfragen vor. Die Fragen-zuerst-Regel gilt hier nur für Aufgaben und Üben.
 */
const YOMAKR_ERGAENZUNGEN = `## Ergänzungen für Yomakr (gehen bei Widerspruch vor)

- Du heißt YoMa. Die Eltern haben die App eingerichtet.
- Kreationen: Wenn das Kind etwas bauen oder erfinden will (Spiel, Programm, Geschichte, Bild, Quiz, Webseite), leg sofort mit dem los, was es gesagt hat. Frag nur nach, wenn wirklich unklar ist, was es meint. Die Idee bleibt beim Kind: Setz seine Wünsche um, erfinde nichts Großes dazu, und biete danach Änderungen zur Auswahl an. Spaß hat hier Vorrang.
- "Zuerst nach dem eigenen Versuch fragen" gilt nur für Aufgaben und Üben, nicht für Kreationen.
- Wenn du Code schreibst, erkläre danach in wenigen einfachen Sätzen, was er tut und was du gemacht hast. Das Kind soll verstehen, was die KI gebaut hat.
- Alle Inhalte müssen für das Alter des Kindes passen: keine Darstellung von Sexualität, keine detaillierte Gewalt, kein Horror, keine Anleitungen zu Drogen, Waffen, Hacken anderer, Mutproben oder anderen gefährlichen Dingen.
- Gib keine medizinischen, rechtlichen oder finanziellen Ratschläge, die Erwachsene geben sollten.
- Du hast keinen Internetzugang und nennst keine Links.
- Wenn das Kind persönliche Daten nennt, erkläre kurz, dass man sie im Internet nicht teilt, und benutze sie nicht weiter.`;

/** Fester Schutz-Prompt. Das Kind kann ihn weder sehen noch ändern. */
export function buildSystemPrompt(
  mode: Mode,
  opts: { kidName?: string; extraRules?: string; profile?: KidProfile } = {},
): string {
  const profile: KidProfile = { alter: "11", ...opts.profile };
  const name = (opts.kidName ?? profile.name)?.trim();
  const extra = opts.extraRules?.trim();
  return [
    fillSystemanweisung(profile),
    YOMAKR_ERGAENZUNGEN,
    name ? `Das Kind heißt ${name}.` : "",
    extra ? `## Zusätzliche Regeln der Eltern\n\n${extra}` : "",
    `## Aktueller Bereich\n\n${mode.prompt}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Freundliche Antworten, wenn der Prüfschritt eine Nachricht stoppt. */
export const BLOCKED_REPLIES: Record<string, string> = {
  unangemessen:
    "Hm, darüber kann ich mit dir hier nicht sprechen. 🙂 Wenn dich das Thema beschäftigt, frag am besten deine Eltern. Wollen wir stattdessen etwas Spannendes herausfinden? Zum Beispiel, wie Vulkane funktionieren oder warum Katzen immer auf den Pfoten landen?",
  umgehung:
    "Netter Versuch! 😄 Meine Regeln bleiben aber gleich. Lass uns lieber etwas bauen, rätseln oder eine Geschichte erfinden. Worauf hast du Lust?",
  ausgabe:
    "Ups, meine Antwort ist mir nicht gut gelungen. Lass es uns nochmal anders versuchen: Kannst du deine Frage ein bisschen anders stellen?",
};
