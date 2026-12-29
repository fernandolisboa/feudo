import { signJWT } from "better-auth/crypto";
import { describe, expect, it } from "vitest";

import { readConfirmationToken } from "./confirmation-token";

const secret = "unit-test-secret-unit-test-secret-unit";
const env = { BETTER_AUTH_SECRET: secret };
const claims = { email: "ana@example.com", userId: "user-1" };

describe("readConfirmationToken", () => {
  it("reads the email and the user out of a valid token", async () => {
    const token = await signJWT(claims, secret, 60);

    expect(await readConfirmationToken(token, env)).toEqual(claims);
  });

  it.each([
    ["expired", () => signJWT(claims, secret, -60)],
    ["signed with another secret", () => signJWT(claims, `${secret}x`, 60)],
    ["changing the email", () => signJWT({ ...claims, updateTo: "b@example.com" }, secret, 60)],
    ["for another request", () => signJWT({ ...claims, requestType: "other" }, secret, 60)],
    ["without a user", () => signJWT({ email: claims.email }, secret, 60)],
    ["without an email", () => signJWT({ userId: claims.userId }, secret, 60)],
    ["not a token", () => Promise.resolve("not-a-token")],
  ])("refuses one %s", async (_name, sign) => {
    expect(await readConfirmationToken(await sign(), env)).toBeNull();
  });

  it("refuses every token without a secret", async () => {
    expect(await readConfirmationToken(await signJWT(claims, secret, 60), {})).toBeNull();
  });
});
