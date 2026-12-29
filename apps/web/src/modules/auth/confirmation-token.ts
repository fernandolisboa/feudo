import { verifyJWT } from "better-auth/crypto";
import { z } from "zod";

import { readAuthSecret, type AuthEnv } from "./env";

const confirmationClaimsSchema = z.object({
  email: z.email(),
  userId: z.string().min(1),
  updateTo: z.undefined().optional(),
  requestType: z.undefined().optional(),
});

export type ConfirmationClaims = Pick<z.infer<typeof confirmationClaimsSchema>, "email" | "userId">;

export async function readConfirmationToken(
  token: string,
  env: AuthEnv = process.env,
): Promise<ConfirmationClaims | null> {
  const secret = readAuthSecret(env);
  if (!secret) {
    return null;
  }
  const parsed = confirmationClaimsSchema.safeParse(await verifyJWT(token, secret));
  return parsed.success ? { email: parsed.data.email, userId: parsed.data.userId } : null;
}
