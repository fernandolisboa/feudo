import { getCurrentSession } from "@/modules/auth";

import type { CurrentHouseholdAnswer } from "./current-household-answer";
import { readDeletedHouseholdNotices } from "./read-deleted-household-notices";

export async function handleCurrentHouseholdRequest(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const session = await getCurrentSession();
  if (!session) {
    return new Response(null, { status: 401, headers });
  }
  const notices = await readDeletedHouseholdNotices(session);
  const answer: CurrentHouseholdAnswer = {
    householdId: session.householdId,
    userId: session.userId,
    noticeKeys: notices?.map(({ key }) => key) ?? null,
  };
  return Response.json(answer, { headers });
}
