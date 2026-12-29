import { GuideView } from "@/modules/guide";
import { requireHouseholdSession } from "@/modules/households";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("guide");

export default async function GuidePage() {
  await requireHouseholdSession();

  return <GuideView />;
}
