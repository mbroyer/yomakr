import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db";
import { createKid, deleteKid, ensureKidFromEnv, findKidByPin, listKids, pinTaken, updateKid } from "@/lib/kids";

beforeEach(() => {
  resetDbForTests();
});

describe("Kinderprofile", () => {
  it("erkennt jedes Kind an seiner PIN", () => {
    const max = createKid({ name: "Max", pin: "1111", alter: "11" });
    const lena = createKid({ name: "Lena", pin: "2222" });
    expect(findKidByPin("1111")?.id).toBe(max.id);
    expect(findKidByPin("2222")?.id).toBe(lena.id);
    expect(findKidByPin("3333")).toBeNull();
    expect(findKidByPin("abc")).toBeNull();
  });

  it("speichert die PIN nicht im Klartext", () => {
    createKid({ name: "Max", pin: "1111" });
    const row = getDb().prepare("SELECT pin_hash FROM kids").get() as { pin_hash: string };
    expect(row.pin_hash).not.toContain("1111");
  });

  it("erkennt doppelte PINs", () => {
    const max = createKid({ name: "Max", pin: "1111" });
    expect(pinTaken("1111")).toBe(true);
    expect(pinTaken("1111", max.id)).toBe(false);
    expect(pinTaken("2222")).toBe(false);
  });

  it("ändert Angaben und PIN", () => {
    const max = createKid({ name: "Max", pin: "1111" });
    const next = updateKid(max.id, { klasse: "6", dailyMessageLimit: 30, pin: "4444" });
    expect(next).toMatchObject({ klasse: "6", dailyMessageLimit: 30 });
    expect(findKidByPin("1111")).toBeNull();
    expect(findKidByPin("4444")?.id).toBe(max.id);
  });

  it("entfernt ein Kind mit seinen Chats", () => {
    const max = createKid({ name: "Max", pin: "1111" });
    getDb().prepare("INSERT INTO conversations (kid_id, mode, title) VALUES (?, 'fragen', 'x')").run(max.id);
    deleteKid(max.id);
    expect(listKids()).toEqual([]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM conversations").get()).toEqual({ n: 0 });
  });

  it("übernimmt die alte Einrichtung aus der .env als erstes Kind", () => {
    getDb().prepare("INSERT INTO conversations (mode, title) VALUES ('fragen', 'alter Chat')").run();
    ensureKidFromEnv({ KID_PIN: "4711", KID_NAME: "Max", KID_ALTER: "11", KID_KLASSE: "6" });
    const [kid] = listKids();
    expect(kid).toMatchObject({ name: "Max", alter: "11", klasse: "6" });
    expect(findKidByPin("4711")?.id).toBe(kid.id);
    expect(getDb().prepare("SELECT kid_id FROM conversations").get()).toEqual({ kid_id: kid.id });
    // Kein zweites Mal, sobald es Kinder gibt.
    ensureKidFromEnv({ KID_PIN: "9999" });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM kids").get()).toEqual({ n: 1 });
  });
});
