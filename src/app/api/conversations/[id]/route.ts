import { NextResponse } from "next/server";
import { currentKid } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { loadHistory } from "@/lib/chat";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const kid = await currentKid();
  if (!kid) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const id = Number((await params).id);
  // Nur eigene Gespräche: Geschwister können sich nicht gegenseitig lesen.
  const conversation = getDb()
    .prepare("SELECT id, mode, title FROM conversations WHERE id = ? AND kid_id = ?")
    .get(id, kid.id);
  if (!conversation) return NextResponse.json({ error: "Nicht gefunden." }, { status: 404 });
  return NextResponse.json({ conversation, messages: loadHistory(id) });
}
