import { and, eq } from "drizzle-orm";

import { getDb, type DatabaseOrTransaction } from "@/platform/db/client";
import { account } from "./schema";
import type { CurrentSession } from "./session";

export async function hasPasswordSignIn(
  db: DatabaseOrTransaction,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);
  return row !== undefined;
}

export function sessionHasPasswordSignIn(
  session: Pick<CurrentSession, "userId">,
): Promise<boolean> {
  return hasPasswordSignIn(getDb(), session.userId);
}
