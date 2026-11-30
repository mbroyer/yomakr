import { getDb } from "./db";
import { generateWeeklyReport, type WeeklyReport } from "./claude";
import { getMode } from "./prompts";
import type { Kid } from "./kids";

export interface StoredReport {
  id: number;
  kidId: number | null;
  weekStart: string;
  createdAt: string;
  report: WeeklyReport;
}

export interface KidWeekStats {
  conversations: number;
  messages: number;
}

function sevenDaysAgo(): string {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Kosten gelten für die ganze Familie, Nachrichten und Gespräche pro Kind. */
export function weekCostUsd(): number {
  const row = getDb()
    .prepare("SELECT COALESCE(SUM(cost_usd), 0) AS cost FROM usage WHERE day >= ?")
    .get(sevenDaysAgo()) as { cost: number };
  return row.cost;
}

export function kidWeekStats(kidId: number): KidWeekStats {
  const db = getDb();
  const since = sevenDaysAgo();
  const usage = db
    .prepare("SELECT COALESCE(SUM(messages), 0) AS messages FROM kid_usage WHERE kid_id = ? AND day >= ?")
    .get(kidId, since) as { messages: number };
  const conversations = db
    .prepare("SELECT COUNT(*) AS n FROM conversations WHERE kid_id = ? AND date(created_at) >= ?")
    .get(kidId, since) as { n: number };
  return { conversations: conversations.n, messages: usage.messages };
}

export function buildTranscript(kidId: number): string {
  const rows = getDb()
    .prepare(
      `SELECT c.id, c.mode, m.role, m.content, m.created_at
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.kid_id = ? AND date(m.created_at) >= ?
       ORDER BY c.id, m.id`,
    )
    .all(kidId, sevenDaysAgo()) as { id: number; mode: string; role: string; content: string; created_at: string }[];

  const parts: string[] = [];
  let current = -1;
  for (const row of rows) {
    if (row.id !== current) {
      current = row.id;
      parts.push(`\n=== Gespräch (${getMode(row.mode)?.title ?? row.mode}), ${row.created_at.slice(0, 10)} ===`);
    }
    parts.push(`${row.role === "user" ? "Kind" : "YoMa"}: ${row.content}`);
  }
  return parts.join("\n").trim();
}

export async function createReport(kid: Kid): Promise<StoredReport | null> {
  const transcript = buildTranscript(kid.id);
  if (!transcript) return null;
  const beschreibung = [kid.name, kid.alter && `${kid.alter} Jahre`, kid.klasse && `Klasse ${kid.klasse}`].filter(Boolean).join(", ");
  const report = await generateWeeklyReport(transcript, beschreibung);
  const weekStart = sevenDaysAgo();
  const info = getDb()
    .prepare("INSERT INTO reports (kid_id, week_start, content) VALUES (?, ?, ?)")
    .run(kid.id, weekStart, JSON.stringify(report));
  return { id: Number(info.lastInsertRowid), kidId: kid.id, weekStart, createdAt: new Date().toISOString(), report };
}

/** Der neueste Bericht je Kind. */
export function latestReports(): StoredReport[] {
  const rows = getDb()
    .prepare(
      `SELECT id, kid_id, week_start, content, created_at FROM reports
       WHERE id IN (SELECT MAX(id) FROM reports GROUP BY kid_id) ORDER BY id DESC`,
    )
    .all() as { id: number; kid_id: number | null; week_start: string; content: string; created_at: string }[];
  return rows.map((r) => ({
    id: r.id,
    kidId: r.kid_id,
    weekStart: r.week_start,
    createdAt: r.created_at,
    report: JSON.parse(r.content),
  }));
}
