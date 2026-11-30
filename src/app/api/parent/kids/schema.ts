import { z } from "zod";
import { PIN_PATTERN } from "@/lib/kids";

const kurz = z.string().trim().regex(/^\d{0,2}$/, "Bitte nur eine Zahl.");

export const KidCreate = z.object({
  name: z.string().trim().min(1).max(30),
  pin: z.string().regex(PIN_PATTERN),
  alter: kurz.optional(),
  klasse: kurz.optional(),
  dailyMessageLimit: z.number().int().min(0).max(1000).optional(),
});

export const KidUpdate = KidCreate.partial();
