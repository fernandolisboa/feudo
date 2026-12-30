import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { getDb, type Database } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";

import { getAuth } from "./auth";
import { endAppConnectionsForUser } from "./connected-apps/connection";
import { user } from "./schema";
import {
  confirmEmail,
  requestMagicLink,
  requestPasswordReset,
  resetPassword,
  signUp,
} from "./service";
import { t } from "./strings";
import { recordCurrentTermsAcceptance, TERMS_VERSION } from "./terms";
import { extractTokenFromEmail } from "./test/extract-token-from-email";
import { waitForLastFakeSentEmail } from "./test/wait-for-last-fake-sent-email";

vi.mock("./connected-apps/connection", async (importOriginal) => {
  const original = await importOriginal<typeof import("./connected-apps/connection")>();
  return { ...original, endAppConnectionsForUser: vi.fn(original.endAppConnectionsForUser) };
});

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

const PASSWORD = "correct-horse";

async function tokenFromEmail(email: string, subject: string): Promise<string> {
  const sent = await waitForLastFakeSentEmail(getDb(), email, { subject });
  return extractTokenFromEmail(sent.text);
}

async function createUnconfirmed(email: string): Promise<void> {
  const outcome = await signUp(
    { name: "Nome do Cadastro", email, password: PASSWORD, termsAccepted: true },
    new Headers(),
  );
  expect(outcome.status).toBe("ok");
  await tokenFromEmail(email, t.verificationEmail.subject);
}

async function createConfirmed(email: string): Promise<void> {
  await createUnconfirmed(email);
  const token = await tokenFromEmail(email, t.verificationEmail.subject);
  await getAuth().api.verifyEmail({ query: { token } });
}

async function signInByMagicLink(email: string): Promise<void> {
  await requestMagicLink(email, new Headers());
  const token = await tokenFromEmail(email, t.magicLinkEmail.subject);
  await getAuth().api.magicLinkVerify({ query: { token }, headers: new Headers() });
}

async function resetByEmail(email: string): Promise<void> {
  await requestPasswordReset(email, new Headers());
  const token = await tokenFromEmail(email, t.resetPasswordEmail.subject);
  const outcome = await resetPassword({ token, newPassword: "another-horse" }, new Headers());
  expect(outcome.status).toBe("ok");
}

async function readUser(db: Database, email: string) {
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      emailVerified: user.emailVerified,
      termsVersion: user.termsVersion,
    })
    .from(user)
    .where(eq(user.email, email));
  if (!row) throw new Error("user missing in test setup");
  return row;
}

describe.each([
  ["a completed password reset", resetByEmail],
  ["a magic link", signInByMagicLink],
])("terms acceptance when %s confirms the address", (_, prove) => {
  it("is asked again of whoever proved an unconfirmed sign-up's address", async () => {
    await withTestDb(async (db) => {
      await createUnconfirmed("unconfirmed@example.com");

      await prove("unconfirmed@example.com");

      expect(await readUser(db, "unconfirmed@example.com")).toMatchObject({
        emailVerified: true,
        termsVersion: "",
      });
    });
  });

  it("stays as recorded for an already confirmed person", async () => {
    await withTestDb(async (db) => {
      await createConfirmed("confirmed@example.com");

      await prove("confirmed@example.com");

      expect((await readUser(db, "confirmed@example.com")).termsVersion).toBe(TERMS_VERSION);
    });
  });
});

describe("terms acceptance", () => {
  it("is cleared even when a later step of the password reset fails", async () => {
    await withTestDb(async (db) => {
      await createUnconfirmed("failed-reset@example.com");
      await requestPasswordReset("failed-reset@example.com", new Headers());
      const token = await tokenFromEmail("failed-reset@example.com", t.resetPasswordEmail.subject);
      vi.mocked(endAppConnectionsForUser).mockRejectedValueOnce(new Error("down"));

      const outcome = await resetPassword({ token, newPassword: "another-horse" }, new Headers());

      expect(outcome.status).not.toBe("ok");
      expect(await readUser(db, "failed-reset@example.com")).toMatchObject({
        emailVerified: false,
        termsVersion: "",
      });
    });
  });

  it("is not asked twice when the sign-up's own password confirms the address", async () => {
    await withTestDb(async (db) => {
      await createUnconfirmed("own-password@example.com");
      const token = await tokenFromEmail("own-password@example.com", t.verificationEmail.subject);

      await confirmEmail({ token, password: PASSWORD }, new Headers());

      expect(await readUser(db, "own-password@example.com")).toMatchObject({
        emailVerified: true,
        termsVersion: TERMS_VERSION,
      });
    });
  });

  it("saves the corrected name together with the acceptance", async () => {
    await withTestDb(async (db) => {
      await createUnconfirmed("renamed@example.com");
      await signInByMagicLink("renamed@example.com");
      const { id } = await readUser(db, "renamed@example.com");

      await recordCurrentTermsAcceptance(db, { userId: id }, new Date(), "Bia Souza");

      expect(await readUser(db, "renamed@example.com")).toMatchObject({
        name: "Bia Souza",
        termsVersion: TERMS_VERSION,
      });
    });
  });
});
