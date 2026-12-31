import { and, eq, gte } from "drizzle-orm";

import { getDb, type DatabaseOrTransaction } from "@/platform/db/client";
import { account } from "./schema";
import type { CurrentSession } from "./session";

const RECENTLY_SAVED_MS = 60 * 60 * 1000;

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

// The sign-in address after a reset names nobody, and the reset ended every
// session of that sign-up: a session found there afterwards is told apart only
// by how old its own password is.
export async function sessionSavedPasswordRecently(
  session: Pick<CurrentSession, "userId">,
): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: account.id })
    .from(account)
    .where(
      and(
        eq(account.userId, session.userId),
        eq(account.providerId, "credential"),
        gte(account.updatedAt, new Date(Date.now() - RECENTLY_SAVED_MS)),
      ),
    )
    .limit(1);
  return row !== undefined;
}
