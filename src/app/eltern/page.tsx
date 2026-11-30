import { redirect } from "next/navigation";
import { currentRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listKids } from "@/lib/kids";
import { getSettings } from "@/lib/settings";
import { kidWeekStats, latestReports, weekCostUsd } from "@/lib/report";
import { MODES } from "@/lib/prompts";
import { ParentDashboard, type Alert } from "@/components/ParentDashboard";

export const dynamic = "force-dynamic";

export default async function ParentPage() {
  if ((await currentRole()) !== "parent") redirect("/");
  const alerts = getDb()
    .prepare(
      `SELECT e.id, e.category, e.direction, e.action, e.seen, e.created_at AS createdAt, k.name AS kidName
       FROM safety_events e LEFT JOIN kids k ON k.id = e.kid_id ORDER BY e.id DESC LIMIT 30`,
    )
    .all() as Alert[];
  const kids = listKids().map((kid) => ({ ...kid, stats: kidWeekStats(kid.id) }));
  return (
    <ParentDashboard
      initialSettings={getSettings()}
      initialKids={kids}
      alerts={alerts}
      costUsd={weekCostUsd()}
      reports={latestReports()}
      modes={MODES.map(({ id, title, icon }) => ({ id, title, icon }))}
    />
  );
}
