import { getCurrentSession } from "@/modules/auth";

import type { CurrentHouseholdAnswer } from "./current-household-answer";

export async function handleCurrentHouseholdRequest(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const session = await getCurrentSession();
  if (!session) {
    return new Response(null, { status: 401, headers });
  }
  const answer: CurrentHouseholdAnswer = {
    householdId: session.householdId,
    userId: session.userId,
  };
  return Response.json(answer, { headers });
}
