import { beforeEach, describe, expect, it } from "vitest";
import { parseSetCookieHeader } from "better-auth/cookies";
import { eq } from "drizzle-orm";

import { getDb, type Database } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";
import { account, user, verification } from "@/modules/auth/schema.ts";

import { getAuth } from "./auth";
import { sessionSavedPasswordRecently } from "./password-sign-in";
import { extractTokenFromEmail } from "./test/extract-token-from-email";
import { waitForLastFakeSentEmail } from "./test/wait-for-last-fake-sent-email";
import { confirmEmail, requestPasswordReset, resetPassword, signIn, signUp } from "./service";
import { t } from "./strings";

function cookieHeaderFrom(headers: Headers): string {
  const pairs: string[] = [];
  for (const setCookie of headers.getSetCookie()) {
    for (const [name, attributes] of parseSetCookieHeader(setCookie)) {
      pairs.push(`${name}=${attributes.value}`);
    }
  }
  return pairs.join("; ");
}

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

async function lastVerificationEmailTextFor(email: string): Promise<string> {
  const sentEmail = await waitForLastFakeSentEmail(getDb(), email, {
    subject: t.verificationEmail.subject,
  });
  return sentEmail.text;
}

async function lastResetPasswordEmailTextFor(email: string): Promise<string> {
  const sentEmail = await waitForLastFakeSentEmail(getDb(), email, {
    subject: t.resetPasswordEmail.subject,
  });
  return sentEmail.text;
}

const RESET_TOKEN_CHANGE_TIMEOUT_MS = 3000;
const RESET_TOKEN_CHANGE_POLL_INTERVAL_MS = 25;

// A second reset request re-uses the same subject as the first, so waiting
// on subject alone would happily return the first send's still-fresh row
// before the second insert lands. Polling until the token itself changes is
// what actually proves the second send arrived, not just that some email did.
async function waitForNewResetPasswordToken(email: string, previousToken: string): Promise<string> {
  const deadline = Date.now() + RESET_TOKEN_CHANGE_TIMEOUT_MS;
  for (;;) {
    const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));
    if (token !== previousToken) {
      return token;
    }
    if (Date.now() >= deadline) {
      throw new Error(`timed out waiting for a new reset-password token for ${email}`);
    }
    await new Promise((resolve) => setTimeout(resolve, RESET_TOKEN_CHANGE_POLL_INTERVAL_MS));
  }
}

async function userIdFor(db: Database, email: string): Promise<string> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (!row) throw new Error("user missing in test setup");
  return row.id;
}

async function resetByEmail(email: string, newPassword: string): Promise<void> {
  await requestPasswordReset(email, new Headers());
  const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));
  const outcome = await resetPassword({ token, newPassword }, new Headers());
  expect(outcome.status).toBe("ok");
}

async function userRow(db: Database, email: string) {
  const [row] = await db
    .select({ emailVerified: user.emailVerified, updatedAt: user.updatedAt })
    .from(user)
    .where(eq(user.email, email));
  if (!row) throw new Error("user missing in test setup");
  return row;
}

async function createVerifiedUser(email: string, password: string): Promise<void> {
  const signUpOutcome = await signUp(
    { name: "Password Reset User", email, password, termsAccepted: true },
    new Headers(),
  );
  if (signUpOutcome.status !== "ok") {
    throw new Error(`sign-up failed with status ${signUpOutcome.status}`);
  }
  await getAuth().api.verifyEmail({
    query: { token: extractTokenFromEmail(await lastVerificationEmailTextFor(email)) },
  });
}

describe("password reset", () => {
  it("requests a link by email, and using it once sets a new password that signs in", async () => {
    await withTestDb(async () => {
      const email = "reset@example.com";
      await createVerifiedUser(email, "old-password");

      const requestOutcome = await requestPasswordReset(email, new Headers());
      expect(requestOutcome.status).toBe("ok");

      const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));

      const resetOutcome = await resetPassword(
        { token, newPassword: "new-password" },
        new Headers(),
      );
      expect(resetOutcome.status).toBe("ok");

      const oldPasswordOutcome = await signIn({ email, password: "old-password" }, new Headers());
      expect(oldPasswordOutcome.status).toBe("invalid_credentials");

      const newPasswordOutcome = await signIn({ email, password: "new-password" }, new Headers());
      expect(newPasswordOutcome.status).toBe("ok");
    });
  });

  it("never stores the reset token in clear, so a read of the verification table cannot reset a password", async () => {
    await withTestDb(async (db) => {
      const email = "hashed-reset@example.com";
      await createVerifiedUser(email, "old-password");

      await requestPasswordReset(email, new Headers());
      const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));

      const rows = await db.select().from(verification);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.identifier).not.toContain(token);
        expect(row.value).not.toContain(token);
      }
      const resetRows = rows.filter((row) => row.identifier.startsWith("reset-password-sha256:"));
      expect(resetRows).toHaveLength(1);
      expect(rows.some((row) => row.identifier.startsWith("reset-password:"))).toBe(false);

      const resetOutcome = await resetPassword(
        { token, newPassword: "new-password" },
        new Headers(),
      );
      expect(resetOutcome.status).toBe("ok");
    });
  });

  it("refuses the stored identifier's digest submitted as a token, on the link and on the submission", async () => {
    await withTestDb(async (db) => {
      const email = "replayed-digest@example.com";
      await createVerifiedUser(email, "old-password");

      await requestPasswordReset(email, new Headers());
      await lastResetPasswordEmailTextFor(email);
      const [row] = await db
        .select()
        .from(verification)
        .where(eq(verification.value, await userIdFor(db, email)));
      if (!row) throw new Error("reset row missing in test setup");
      const digest = row.identifier.slice(row.identifier.indexOf(":") + 1);

      const link = await getAuth().handler(
        new Request(
          `http://localhost:3000/api/auth/reset-password/${digest}?callbackURL=/redefinir-senha`,
        ),
      );
      expect(link.headers.get("location") ?? "").toContain("INVALID_TOKEN");

      const outcome = await resetPassword(
        { token: digest, newPassword: "attacker-password" },
        new Headers(),
      );
      expect(outcome.status).toBe("invalid_token");

      const stillOld = await signIn({ email, password: "old-password" }, new Headers());
      expect(stillOld.status).toBe("ok");
    });
  });

  it("still accepts a reset link stored in clear before hashing shipped, until it expires", async () => {
    await withTestDb(async (db) => {
      const email = "legacy-plain-reset@example.com";
      await createVerifiedUser(email, "old-password");
      const [account] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
      if (!account) throw new Error("user missing in test setup");

      const legacyToken = "legacy-plain-reset-token-0001";
      await db.insert(verification).values({
        id: crypto.randomUUID(),
        identifier: `reset-password:${legacyToken}`,
        value: account.id,
        expiresAt: new Date(Date.now() + 60 * 60_000),
      });

      const outcome = await resetPassword(
        { token: legacyToken, newPassword: "new-password" },
        new Headers(),
      );
      expect(outcome.status).toBe("ok");
    });
  });

  it("consumes the link on first use: reusing the same token fails", async () => {
    await withTestDb(async () => {
      const email = "single-use-reset@example.com";
      await createVerifiedUser(email, "old-password");

      await requestPasswordReset(email, new Headers());
      const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));

      const first = await resetPassword({ token, newPassword: "new-password-1" }, new Headers());
      expect(first.status).toBe("ok");

      const second = await resetPassword({ token, newPassword: "new-password-2" }, new Headers());
      expect(second.status).toBe("invalid_token");
    });
  });

  it("rejects an unknown or malformed token without changing any password", async () => {
    await withTestDb(async () => {
      const outcome = await resetPassword(
        { token: "not-a-real-token", newPassword: "new-password" },
        new Headers(),
      );
      expect(outcome.status).toBe("invalid_token");
    });
  });

  it("knows whose password was just saved, and only for a while", async () => {
    await withTestDb(async (db) => {
      const anHourAndMore = new Date(Date.now() - 2 * 60 * 60 * 1000);
      await createVerifiedUser("saved@example.com", "old-password");
      await createVerifiedUser("bystander@example.com", "old-password");
      await db.update(account).set({ updatedAt: anHourAndMore });
      const saved = { userId: await userIdFor(db, "saved@example.com") };
      const bystander = { userId: await userIdFor(db, "bystander@example.com") };
      expect(await sessionSavedPasswordRecently(saved)).toBe(false);

      await resetByEmail("saved@example.com", "new-password");

      expect(await sessionSavedPasswordRecently(saved)).toBe(true);
      expect(await sessionSavedPasswordRecently(bystander)).toBe(false);

      await db.update(account).set({ updatedAt: anHourAndMore });
      expect(await sessionSavedPasswordRecently(saved)).toBe(false);
    });
  });

  it("revokes the user's existing sessions when the password is reset", async () => {
    await withTestDb(async () => {
      const email = "revoke-sessions@example.com";
      const oldPassword = "old-password";
      await createVerifiedUser(email, oldPassword);

      const { headers: signInHeaders } = await getAuth().api.signInEmail({
        body: { email, password: oldPassword },
        returnHeaders: true,
      });
      const cookieHeader = cookieHeaderFrom(signInHeaders);
      expect(cookieHeader).not.toBe("");

      const sessionBeforeReset = await getAuth().api.getSession({
        headers: new Headers({ cookie: cookieHeader }),
      });
      expect(sessionBeforeReset).not.toBeNull();

      await requestPasswordReset(email, new Headers());
      const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));
      const resetOutcome = await resetPassword(
        { token, newPassword: "new-password" },
        new Headers(),
      );
      expect(resetOutcome.status).toBe("ok");

      const sessionAfterReset = await getAuth().api.getSession({
        headers: new Headers({ cookie: cookieHeader }),
      });
      expect(sessionAfterReset).toBeNull();
    });
  });

  it("responds identically for a known and an unknown email, so requesting a reset never confirms a sign-up exists", async () => {
    await withTestDb(async () => {
      const knownEmail = "known-for-reset@example.com";
      await createVerifiedUser(knownEmail, "correct-horse");

      const knownOutcome = await requestPasswordReset(knownEmail, new Headers());
      const unknownOutcome = await requestPasswordReset(
        "unknown-for-reset@example.com",
        new Headers(),
      );

      expect(knownOutcome).toEqual({ status: "ok" });
      expect(unknownOutcome).toEqual(knownOutcome);
    });
  });

  it("takes at least the same floor time for a known and an unknown email, so response timing can't reveal which accounts exist", async () => {
    await withTestDb(async () => {
      const knownEmail = "timing-known-for-reset@example.com";
      await createVerifiedUser(knownEmail, "correct-horse");

      const knownStart = Date.now();
      await requestPasswordReset(knownEmail, new Headers());
      const knownElapsed = Date.now() - knownStart;

      const unknownStart = Date.now();
      await requestPasswordReset("timing-unknown-for-reset@example.com", new Headers());
      const unknownElapsed = Date.now() - unknownStart;

      expect(knownElapsed).toBeGreaterThanOrEqual(450);
      expect(unknownElapsed).toBeGreaterThanOrEqual(450);
    });
  });

  it("invalidates the user's other outstanding reset links once one of them is used", async () => {
    await withTestDb(async () => {
      const email = "reset-invalidates-others@example.com";
      await createVerifiedUser(email, "old-password");

      await requestPasswordReset(email, new Headers());
      const firstToken = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));

      await requestPasswordReset(email, new Headers());
      const secondToken = await waitForNewResetPasswordToken(email, firstToken);
      expect(secondToken).not.toBe(firstToken);

      const resetOutcome = await resetPassword(
        { token: secondToken, newPassword: "new-password" },
        new Headers(),
      );
      expect(resetOutcome.status).toBe("ok");

      const staleOutcome = await resetPassword(
        { token: firstToken, newPassword: "another-password" },
        new Headers(),
      );
      expect(staleOutcome.status).toBe("invalid_token");
    });
  });

  it("confirms an email never confirmed, so the new password signs in and the sign-up's does not", async () => {
    await withTestDb(async (db) => {
      const email = "reset-unconfirmed@example.com";
      await signUp(
        { name: "Unconfirmed", email, password: "sign-up-password", termsAccepted: true },
        new Headers(),
      );

      await resetByEmail(email, "new-password");

      expect((await userRow(db, email)).emailVerified).toBe(true);
      expect((await signIn({ email, password: "new-password" }, new Headers())).status).toBe("ok");
      expect((await signIn({ email, password: "sign-up-password" }, new Headers())).status).toBe(
        "invalid_credentials",
      );
    });
  });

  it("leaves out whoever else signed up with the owner's email", async () => {
    await withTestDb(async () => {
      const email = "taken-first@example.com";
      await signUp(
        { name: "Someone Else", email, password: "stranger-password", termsAccepted: true },
        new Headers(),
      );
      const strangerToken = extractTokenFromEmail(await lastVerificationEmailTextFor(email));

      await resetByEmail(email, "owner-password");

      expect(
        await confirmEmail({ token: strangerToken, password: "stranger-password" }, new Headers()),
      ).toEqual({ status: "invalid_credentials" });
      expect((await signIn({ email, password: "stranger-password" }, new Headers())).status).toBe(
        "invalid_credentials",
      );
    });
  });

  it("confirms nothing when the reset link is only opened", async () => {
    await withTestDb(async (db) => {
      const email = "opened-reset@example.com";
      await signUp(
        { name: "Unconfirmed", email, password: "sign-up-password", termsAccepted: true },
        new Headers(),
      );
      await requestPasswordReset(email, new Headers());
      const token = extractTokenFromEmail(await lastResetPasswordEmailTextFor(email));

      const link = await getAuth().handler(
        new Request(
          `http://localhost:3000/api/auth/reset-password/${token}?callbackURL=/redefinir-senha`,
        ),
      );

      expect(link.headers.get("location")).toContain(`token=${token}`);
      expect((await userRow(db, email)).emailVerified).toBe(false);
    });
  });

  it("does not rewrite a user whose email was already confirmed", async () => {
    await withTestDb(async (db) => {
      const email = "already-confirmed@example.com";
      await createVerifiedUser(email, "old-password");
      const before = await userRow(db, email);

      await resetByEmail(email, "new-password");

      expect(await userRow(db, email)).toEqual(before);
    });
  });
});
