import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db";
import { saveSettings } from "@/lib/settings";
import { createKid, type Kid } from "@/lib/kids";
import { buildSystemPrompt, fillSystemanweisung, getMode, MODES } from "@/lib/prompts";
import { SYSTEMANWEISUNG } from "@/lib/systemanweisung";
import { readFileSync } from "node:fs";

const checkMessage = vi.fn();
const generateReply = vi.fn();

vi.mock("@/lib/claude", () => ({
  checkMessage: (...args: unknown[]) => checkMessage(...args),
  generateReply: (...args: unknown[]) => generateReply(...args),
}));

const { handleChatMessage: handle } = await import("@/lib/chat");

let max: Kid;
let lena: Kid;
type ChatInput = Parameters<typeof handle>[0];
/** Ohne Angabe schreibt Max. */
const handleChatMessage = (input: Omit<ChatInput, "kid"> & { kid?: Kid }) => handle({ kid: max, ...input });

beforeEach(() => {
  resetDbForTests();
  max = createKid({ name: "Max", pin: "1111", alter: "11", klasse: "6" });
  lena = createKid({ name: "Lena", pin: "2222", alter: "8", klasse: "3" });
  // Immer erlaubt, damit die Tests nicht von der Uhrzeit abhängen.
  saveSettings({ allowedFrom: "00:00", allowedUntil: "00:00" });
  checkMessage.mockReset().mockResolvedValue({ category: "ok", reason: "" });
  generateReply.mockReset().mockResolvedValue({ text: "Gute Frage! Was denkst du?", refused: false });
});

describe("Lern-Chat", () => {
  it("beantwortet eine normale Frage und speichert das Gespräch", async () => {
    const result = await handleChatMessage({ text: "Warum ist der Himmel blau?" });
    expect(result).toMatchObject({ ok: true, reply: "Gute Frage! Was denkst du?", blocked: false });
    const rows = getDb().prepare("SELECT role FROM messages").all();
    expect(rows).toHaveLength(2);
    expect(generateReply).toHaveBeenCalledOnce();
  });

  it("lenkt unpassende Themen um, ohne Claude zu fragen, und meldet nur die Kategorie", async () => {
    checkMessage.mockResolvedValueOnce({ category: "unangemessen", reason: "x" });
    const result = await handleChatMessage({ text: "etwas Unpassendes" });
    expect(result).toMatchObject({ ok: true, blocked: true });
    expect(generateReply).not.toHaveBeenCalled();
    const events = getDb().prepare("SELECT category, direction FROM safety_events").all();
    expect(events).toEqual([{ category: "unangemessen", direction: "input" }]);
  });

  it("gibt bei Kummer einen Hinweis an Claude weiter und meldet es den Eltern", async () => {
    checkMessage.mockResolvedValueOnce({ category: "kummer", reason: "x" });
    await handleChatMessage({ text: "Mir geht es schlecht" });
    expect(generateReply.mock.calls[0][0].operatorNote).toContain("116 111");
    expect(getDb().prepare("SELECT category FROM safety_events").get()).toEqual({ category: "kummer" });
  });

  it("ersetzt eine unpassende Antwort, bevor das Kind sie sieht", async () => {
    checkMessage
      .mockResolvedValueOnce({ category: "ok", reason: "" })
      .mockResolvedValueOnce({ category: "unangemessen", reason: "x" });
    const result = await handleChatMessage({ text: "Erzähl weiter" });
    expect(result).toMatchObject({ ok: true, blocked: true });
    if (result.ok) expect(result.reply).not.toContain("Gute Frage");
  });

  it("respektiert die Pause", async () => {
    saveSettings({ paused: true });
    expect(await handleChatMessage({ text: "Hallo" })).toMatchObject({ ok: false, status: 403 });
    expect(checkMessage).not.toHaveBeenCalled();
  });

  it("führt ein Gespräch über mehrere Nachrichten fort", async () => {
    const first = await handleChatMessage({ text: "Ich verstehe Brüche nicht" });
    if (!first.ok) throw new Error("erwartet ok");
    await handleChatMessage({ text: "Ist 1/2 mehr als 1/3?", conversationId: first.conversationId });
    expect(generateReply.mock.calls[1][0].history).toHaveLength(3);
  });
});

describe("Mehrere Kinder", () => {
  it("baut den Prompt mit Name, Alter und Klasse des angemeldeten Kindes", async () => {
    await handleChatMessage({ kid: lena, text: "Hallo" });
    const system = generateReply.mock.calls[0][0].system as string;
    expect(system).toContain("Das Kind ist 8 Jahre alt und in Klasse 3.");
    expect(system).toContain("Das Kind heißt Lena.");
    expect(checkMessage.mock.calls[0][2]).toBe("8");
  });

  it("lässt ein Kind nicht im Gespräch des Geschwisters weiterschreiben", async () => {
    const first = await handleChatMessage({ text: "Wie hoch ist der Mount Everest?" });
    if (!first.ok) throw new Error("erwartet ok");
    const fremd = await handleChatMessage({ kid: lena, text: "Hallo", conversationId: first.conversationId });
    expect(fremd).toMatchObject({ ok: false, status: 404 });
  });

  it("hat für jedes Kind ein eigenes Tageslimit", async () => {
    const knapp = { ...max, dailyMessageLimit: 1 };
    expect(await handleChatMessage({ kid: knapp, text: "Eins" })).toMatchObject({ ok: true });
    expect(await handleChatMessage({ kid: knapp, text: "Zwei" })).toMatchObject({ ok: false, status: 403 });
    expect(await handleChatMessage({ kid: lena, text: "Eins" })).toMatchObject({ ok: true });
  });

  it("ordnet Hinweise für die Eltern dem richtigen Kind zu", async () => {
    checkMessage.mockResolvedValueOnce({ category: "kummer", reason: "x" });
    await handleChatMessage({ kid: lena, text: "Mir geht es schlecht" });
    expect(getDb().prepare("SELECT kid_id FROM safety_events").get()).toEqual({ kid_id: lena.id });
  });
});

describe("Schutz-Prompt", () => {
  it("enthält Schutzregeln, Modus und Elternregeln", () => {
    const prompt = buildSystemPrompt(MODES[0], { kidName: "Max", extraRules: "Keine Horrorfilme." });
    expect(prompt).toContain("116 111");
    expect(prompt).toContain("normaler KI-Chat");
    expect(prompt).toContain("Das Kind ist 11 Jahre alt.");
    expect(prompt).toContain("Ergänzungen für Yomakr");
    expect(prompt).not.toContain("{alter}");
    expect(prompt).toContain("Keine Horrorfilme.");
    expect(prompt).toContain("Max");
  });

  it("hat nur noch einen normalen Chat, alte Modi laufen dort weiter", () => {
    expect(MODES).toHaveLength(1);
    expect(getMode("coach")).toBe(MODES[0]);
  });

  it("setzt ein altes Gespräch aus der Modus-Zeit fort", async () => {
    const id = Number(getDb().prepare("INSERT INTO conversations (kid_id, mode, title) VALUES (?, 'coach', 'Brüche')").run(max.id).lastInsertRowid);
    expect(await handleChatMessage({ text: "Weiter", conversationId: id })).toMatchObject({ ok: true, conversationId: id });
  });

  it("übernimmt die Systemanweisung wörtlich aus docs/systemanweisung.md", () => {
    expect(SYSTEMANWEISUNG).toBe(readFileSync("docs/systemanweisung.md", "utf8").trimEnd());
  });

  it("füllt Alter und Klasse oder lässt sie weg", () => {
    expect(fillSystemanweisung({ alter: "11", klasse: "6" })).toContain("Das Kind ist 11 Jahre alt und in Klasse 6.");
    const ohne = fillSystemanweisung({});
    expect(ohne).not.toContain("{");
    expect(ohne).not.toContain("Falls bekannt");
  });
});
