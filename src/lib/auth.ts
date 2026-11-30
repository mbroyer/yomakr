import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getKid, type Kid } from "./kids";

export type Role = "kid" | "parent";

export const SESSION_COOKIE = "yomakr_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new Error("SESSION_SECRET fehlt oder ist zu kurz (mindestens 16 Zeichen).");
  }
  return s;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export type Session = { role: "parent" } | { role: "kid"; kidId: number };

function subjectOf(session: Session): string {
  return session.role === "parent" ? "parent" : `kid-${session.kidId}`;
}

function sessionOf(subject: string): Session | null {
  if (subject === "parent") return { role: "parent" };
  const match = /^kid-(\d+)$/.exec(subject);
  return match ? { role: "kid", kidId: Number(match[1]) } : null;
}

export function createSessionToken(session: Session, now = Date.now()): string {
  const payload = `${subjectOf(session)}.${now + MAX_AGE_SECONDS * 1000}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined, now = Date.now()): Session | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [subject, expires, signature] = parts;
  const session = sessionOf(subject);
  if (!session) return null;
  const expected = sign(`${subject}.${expires}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(expires) < now) return null;
  return session;
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Prüft das Eltern-Passwort. Kinder melden sich mit ihrer PIN an (siehe findKidByPin). */
export function checkParentPassword(secretInput: string): boolean {
  const expected = process.env.PARENT_PASSWORD;
  if (!expected) return false;
  return safeEqual(secretInput, expected);
}

export async function currentSession(): Promise<Session | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function currentRole(): Promise<Role | null> {
  const session = await currentSession();
  if (session?.role === "kid" && !getKid(session.kidId)) return null;
  return session?.role ?? null;
}

/** Das angemeldete Kind, oder null (nicht angemeldet, Eltern oder Kind wurde entfernt). */
export async function currentKid(): Promise<Kid | null> {
  const session = await currentSession();
  return session?.role === "kid" ? getKid(session.kidId) : null;
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  // Im Heimnetz läuft die App ohne HTTPS (HEIMNETZ=1), sonst nur über HTTPS.
  secure: process.env.NODE_ENV === "production" && process.env.HEIMNETZ !== "1",
  path: "/",
  maxAge: MAX_AGE_SECONDS,
};
