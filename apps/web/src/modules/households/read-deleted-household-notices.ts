import type { CurrentSession } from "@/modules/auth";

import { errorName } from "@/lib/error-name";

import type { DeletedHouseholdNotice } from "./components/deleted-household-notices";
import { getDeletedHouseholdNotices } from "./page-props";

// The notices are on every signed-in screen: a failed read must not take the
// page down with it.
export async function readDeletedHouseholdNotices(
  session: CurrentSession,
): Promise<DeletedHouseholdNotice[] | null> {
  return getDeletedHouseholdNotices(session).catch((error: unknown) => {
    console.error("Deleted household notices failed", { errorName: errorName(error) });
    return null;
  });
}
