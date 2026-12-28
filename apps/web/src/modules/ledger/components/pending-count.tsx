import type { HouseholdSession } from "@/modules/households";

import { countUncategorizedTransactions } from "../guided-categorization";
import { countLinkSuggestions } from "../link-suggestions";

const READS = {
  uncategorized: countUncategorizedTransactions,
  links: countLinkSuggestions,
};

// What is still waiting for a member, as the suffix of a link's label. A count
// that cannot be read is left out: the page the link opens reports the failure.
export async function PendingCount({
  of,
  session,
  now,
}: {
  of: keyof typeof READS;
  session: HouseholdSession;
  now: Date;
}) {
  let count: number;
  try {
    count = await READS[of](session, now);
  } catch {
    return null;
  }
  return count > 0 ? ` (${String(count)})` : null;
}
