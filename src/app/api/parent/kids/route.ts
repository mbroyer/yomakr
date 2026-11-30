import { NextResponse } from "next/server";
import { currentRole } from "@/lib/auth";
import { createKid, pinTaken } from "@/lib/kids";
import { KidCreate } from "./schema";

export async function POST(request: Request) {
  if ((await currentRole()) !== "parent") return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = KidCreate.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte Name und eine 4-stellige PIN angeben." }, { status: 400 });
  if (pinTaken(parsed.data.pin)) {
    return NextResponse.json({ error: "Diese PIN hat schon ein anderes Kind. Bitte eine andere wählen." }, { status: 409 });
  }
  return NextResponse.json({ kid: createKid(parsed.data) });
}
