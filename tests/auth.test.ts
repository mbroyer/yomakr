import { beforeAll, describe, expect, it } from "vitest";
import { checkParentPassword, createSessionToken, verifySessionToken } from "@/lib/auth";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-1234567890";
  process.env.PARENT_PASSWORD = "geheimes-eltern-passwort";
});

describe("Sitzungen", () => {
  it("akzeptiert ein gültiges Token mit Rolle und Kind", () => {
    expect(verifySessionToken(createSessionToken({ role: "kid", kidId: 2 }))).toEqual({ role: "kid", kidId: 2 });
    expect(verifySessionToken(createSessionToken({ role: "parent" }))).toEqual({ role: "parent" });
  });

  it("lehnt ein manipuliertes Token ab (Kind macht sich zum Elternteil)", () => {
    const [, expires, signature] = createSessionToken({ role: "kid", kidId: 1 }).split(".");
    expect(verifySessionToken(`parent.${expires}.${signature}`)).toBeNull();
  });

  it("lehnt ein manipuliertes Token ab (Kind gibt sich als Geschwister aus)", () => {
    const [, expires, signature] = createSessionToken({ role: "kid", kidId: 1 }).split(".");
    expect(verifySessionToken(`kid-2.${expires}.${signature}`)).toBeNull();
  });

  it("lehnt alte Tokens ohne Kind ab", () => {
    expect(verifySessionToken("kid.9999999999999.abc")).toBeNull();
  });

  it("lehnt abgelaufene Tokens ab", () => {
    const token = createSessionToken({ role: "kid", kidId: 1 }, Date.now() - 1000 * 60 * 60 * 24 * 31);
    expect(verifySessionToken(token)).toBeNull();
  });

  it("prüft das Eltern-Passwort", () => {
    expect(checkParentPassword("4711")).toBe(false);
    expect(checkParentPassword("geheimes-eltern-passwort")).toBe(true);
  });
});
