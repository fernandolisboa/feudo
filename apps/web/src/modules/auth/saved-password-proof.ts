import { createHmac, randomBytes } from "node:crypto";

import { tokensMatch } from "@/platform/timing-safe-token";

import { readAuthSecret, type AuthEnv } from "./env";

// Travels in the sign-in address after a reset, where the browser may be signed
// in as someone else: it names nobody, and only the server can tell whether it
// was made for a given user.
function sign(secret: string, nonce: string, userId: string): string {
  return createHmac("sha256", secret)
    .update(`saved-password:${nonce}:${userId}`)
    .digest("base64url");
}

export function savedPasswordProof(userId: string, env: AuthEnv = process.env): string | null {
  const secret = readAuthSecret(env);
  if (!secret) {
    return null;
  }
  const nonce = randomBytes(16).toString("base64url");
  return `${nonce}.${sign(secret, nonce, userId)}`;
}

export function isSavedPasswordProofFor(
  userId: string,
  proof: unknown,
  env: AuthEnv = process.env,
): boolean {
  const secret = readAuthSecret(env);
  if (!secret || typeof proof !== "string") {
    return false;
  }
  const [nonce, signature] = proof.split(".");
  if (!nonce || !signature) {
    return false;
  }
  return tokensMatch(sign(secret, nonce, userId), signature);
}
