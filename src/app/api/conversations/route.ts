import { NextResponse } from "next/server";
import { currentKid } from "@/lib/auth";
import { getDb } from "@/lib/db";

// Jedes Kind sieht nur seine eigenen Gespräche. Der Elternbereich bekommt bewusst keinen Zugriff.
export async function GET() {
  const kid = await currentKid();
  if (!kid) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const rows = getDb()
    .prepare("SELECT id, mode, title, created_at AS createdAt FROM conversations WHERE kid_id = ? ORDER BY id DESC LIMIT 30")
    .all(kid.id);
  return NextResponse.json({ conversations: rows });
}
