import { redirect } from "next/navigation";
import { currentRole } from "@/lib/auth";
import { listKids } from "@/lib/kids";
import { LoginScreen } from "@/components/LoginScreen";

export const dynamic = "force-dynamic";

export default async function Home() {
  const role = await currentRole();
  if (role === "kid") redirect("/lab");
  if (role === "parent") redirect("/eltern");
  return <LoginScreen hasKids={listKids().length > 0} />;
}
