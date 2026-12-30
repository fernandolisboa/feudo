import type { CurrentSession } from "@/modules/auth";

import { errorName } from "@/lib/error-name";

import { getDeletedHouseholdNotices } from "../page-props";
import { DeletedHouseholdNotices } from "./deleted-household-notices";

export async function DeletedHouseholdsSlot({
  session,
  currentName,
}: {
  session: CurrentSession;
  currentName: string;
}) {
  const notices = await getDeletedHouseholdNotices(session).catch((error: unknown) => {
    console.error("Deleted household notices failed", { errorName: errorName(error) });
    return null;
  });
  return notices ? <DeletedHouseholdNotices notices={notices} currentName={currentName} /> : null;
}
