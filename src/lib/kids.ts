import crypto from "node:crypto";
import { getDb } from "./db";
import { getSettings } from "./settings";
import type { KidProfile } from "./prompts";

/** Ein Kind mit eigener PIN, eigenen Chats und eigenem Tageslimit. */
export interface Kid {
  id: number;
  name: string;
  /** Alter in Jahren, z. B. "11". Leer, wenn unbekannt. */
  alter: string;
  /** Klassenstufe, z. B. "6". Leer, wenn unbekannt. */
  klasse: string;
  dailyMessageLimit: number;
}

export const PIN_PATTERN = /^\d{4}$/;

interface KidRow {
  id: number;
  name: string;
  pin_hash: string;
  alter_jahre: string;
  klasse: string;
  daily_message_limit: number;
}

function toKid(row: KidRow): Kid {
  return {
    id: row.id,
    name: row.name,
    alter: row.alter_jahre,
    klasse: row.klasse,
    dailyMessageLimit: row.daily_message_limit,
  };
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pin, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

function pinMatches(pin: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(pin, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function rows(): KidRow[] {
  return getDb().prepare("SELECT * FROM kids ORDER BY id").all() as KidRow[];
}

export function listKids(): Kid[] {
  ensureKidFromEnv();
  return rows().map(toKid);
}

export function getKid(id: number): Kid | null {
  const row = getDb().prepare("SELECT * FROM kids WHERE id = ?").get(id) as KidRow | undefined;
  return row ? toKid(row) : null;
}

/** Sucht das Kind mit dieser PIN. Jede PIN gehört zu höchstens einem Kind. */
export function findKidByPin(pin: string): Kid | null {
  ensureKidFromEnv();
  if (!PIN_PATTERN.test(pin)) return null;
  const row = rows().find((r) => pinMatches(pin, r.pin_hash));
  return row ? toKid(row) : null;
}

/** true, wenn ein anderes Kind schon diese PIN hat. */
export function pinTaken(pin: string, exceptKidId?: number): boolean {
  return rows().some((r) => r.id !== exceptKidId && pinMatches(pin, r.pin_hash));
}

export type KidInput = {
  name: string;
  pin: string;
  alter?: string;
  klasse?: string;
  dailyMessageLimit?: number;
};

export function createKid(input: KidInput): Kid {
  const info = getDb()
    .prepare("INSERT INTO kids (name, pin_hash, alter_jahre, klasse, daily_message_limit) VALUES (?, ?, ?, ?, ?)")
    .run(
      input.name.trim(),
      hashPin(input.pin),
      input.alter?.trim() ?? "",
      input.klasse?.trim() ?? "",
      input.dailyMessageLimit ?? getSettings().dailyMessageLimit,
    );
  return getKid(Number(info.lastInsertRowid))!;
}

export function updateKid(id: number, update: Partial<KidInput>): Kid | null {
  const db = getDb();
  const sets: string[] = [];
  const values: (string | number)[] = [];
  if (update.name !== undefined) sets.push("name = ?"), values.push(update.name.trim());
  if (update.pin !== undefined) sets.push("pin_hash = ?"), values.push(hashPin(update.pin));
  if (update.alter !== undefined) sets.push("alter_jahre = ?"), values.push(update.alter.trim());
  if (update.klasse !== undefined) sets.push("klasse = ?"), values.push(update.klasse.trim());
  if (update.dailyMessageLimit !== undefined) sets.push("daily_message_limit = ?"), values.push(update.dailyMessageLimit);
  if (sets.length) db.prepare(`UPDATE kids SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
  return getKid(id);
}

/** Entfernt das Kind mit allen Chats, Hinweisen und Berichten. */
export function deleteKid(id: number): void {
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM conversations WHERE kid_id = ?").run(id);
    db.prepare("DELETE FROM safety_events WHERE kid_id = ?").run(id);
    db.prepare("DELETE FROM reports WHERE kid_id = ?").run(id);
    db.prepare("DELETE FROM kid_usage WHERE kid_id = ?").run(id);
    db.prepare("DELETE FROM kids WHERE id = ?").run(id);
  })();
}

export function kidProfile(kid: Kid): KidProfile {
  return { name: kid.name, alter: kid.alter || undefined, klasse: kid.klasse || undefined };
}

/**
 * Übergang von der alten Einrichtung mit einer PIN in der .env:
 * Gibt es noch kein Kind, aber KID_PIN, wird daraus das erste Kind
 * (mit KID_NAME, KID_ALTER, KID_KLASSE). Bisherige Chats gehören dann diesem Kind.
 */
export function ensureKidFromEnv(env: Record<string, string | undefined> = process.env): void {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) AS n FROM kids").get() as { n: number }).n;
  const pin = env.KID_PIN?.trim();
  if (count > 0 || !pin || !PIN_PATTERN.test(pin)) return;
  const kid = createKid({
    name: env.KID_NAME?.trim() || "Kind",
    pin,
    alter: env.KID_ALTER?.trim() || "11",
    klasse: env.KID_KLASSE?.trim() || "",
  });
  for (const table of ["conversations", "safety_events", "reports"]) {
    db.prepare(`UPDATE ${table} SET kid_id = ? WHERE kid_id IS NULL`).run(kid.id);
  }
}
