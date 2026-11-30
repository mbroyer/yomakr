import { redirect } from "next/navigation";
import { currentKid } from "@/lib/auth";
import { KidLab } from "@/components/KidLab";

export const dynamic = "force-dynamic";

export default async function LabPage() {
  const kid = await currentKid();
  if (!kid) redirect("/");
  return <KidLab kidName={kid.name} />;
}
