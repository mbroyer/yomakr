import { NextResponse } from "next/server";
import { currentRole } from "@/lib/auth";
import { deleteKid, getKid, pinTaken, updateKid } from "@/lib/kids";
import { KidUpdate } from "../schema";

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  if ((await currentRole()) !== "parent") return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const id = Number((await params).id);
  if (!getKid(id)) return NextResponse.json({ error: "Dieses Kind gibt es nicht." }, { status: 404 });
  const parsed = KidUpdate.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Angaben." }, { status: 400 });
  if (parsed.data.pin && pinTaken(parsed.data.pin, id)) {
    return NextResponse.json({ error: "Diese PIN hat schon ein anderes Kind. Bitte eine andere wählen." }, { status: 409 });
  }
  return NextResponse.json({ kid: updateKid(id, parsed.data) });
}

export async function DELETE(_request: Request, { params }: Params) {
  if ((await currentRole()) !== "parent") return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  deleteKid(Number((await params).id));
  return NextResponse.json({ ok: true });
}
