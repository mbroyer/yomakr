import { NextResponse } from "next/server";
import { currentRole } from "@/lib/auth";
import { getKid } from "@/lib/kids";
import { createReport } from "@/lib/report";

export async function POST(request: Request) {
  if ((await currentRole()) !== "parent") return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { kidId?: number };
  const kid = getKid(Number(body.kidId));
  if (!kid) return NextResponse.json({ error: "Dieses Kind gibt es nicht." }, { status: 404 });
  try {
    const report = await createReport(kid);
    if (!report) {
      return NextResponse.json({ error: `${kid.name} hatte in den letzten 7 Tagen noch keine Gespräche.` }, { status: 404 });
    }
    return NextResponse.json({ report });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Der Bericht konnte gerade nicht erstellt werden." }, { status: 502 });
  }
}
