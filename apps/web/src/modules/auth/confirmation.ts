import { and, eq } from "drizzle-orm";

import { getDb } from "@/platform/db/client";
import { readConfirmationToken, type ConfirmationClaims } from "./confirmation-token";
import { user } from "./schema";

export type Confirmation =
  { status: "not_found" } | { status: "confirmed" | "pending"; email: string };

async function findEmailVerified({ userId, email }: ConfirmationClaims): Promise<boolean | null> {
  const [row] = await getDb()
    .select({ emailVerified: user.emailVerified })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.email, email.toLowerCase())));
  return row?.emailVerified ?? null;
}

export async function readConfirmation(token: string): Promise<Confirmation> {
  const claims = await readConfirmationToken(token);
  if (!claims) {
    return { status: "not_found" };
  }
  const emailVerified = await findEmailVerified(claims);
  if (emailVerified === null) {
    return { status: "not_found" };
  }
  return { status: emailVerified ? "confirmed" : "pending", email: claims.email };
}
