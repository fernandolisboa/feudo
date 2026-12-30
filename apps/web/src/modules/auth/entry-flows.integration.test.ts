import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";

import { getDb } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";
import { account, user } from "@/modules/auth/schema.ts";

import { getAuth } from "./auth";
import { findLastFakeSentEmail } from "./email/fake-email-repository";
import { extractTokenFromEmail } from "./test/extract-token-from-email";
import { waitForLastFakeSentEmail } from "./test/wait-for-last-fake-sent-email";
import { hasPasswordSignIn } from "./password-sign-in";
import { requestMagicLink, requestPasswordReset, signUp } from "./service";
import { EXISTING_SIGN_UP_QUERY } from "./existing-sign-up-link";
import { t } from "./strings";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

const invitePath = "/convite/abc123";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

function linkIn(text: string): URL {
  const match = /https?:\/\/\S+/.exec(text);
  if (!match) {
    throw new Error("email did not contain a link");
  }
  return new URL(match[0]);
}

async function register(email: string, next?: string): Promise<string> {
  const outcome = await signUp(
    { name: "Entry Flow", email, password: "correct-horse", termsAccepted: true },
    new Headers(),
    next,
  );
  return outcome.status;
}

async function verify(email: string): Promise<void> {
  const sent = await waitForLastFakeSentEmail(getDb(), email, {
    subject: t.verificationEmail.subject,
  });
  await getAuth().api.verifyEmail({ query: { token: extractTokenFromEmail(sent.text) } });
}

describe("signing up with an email that already has a sign-up", () => {
  it("answers like a new sign-up and tells a confirmed owner how to get back in", async () => {
    await withTestDb(async () => {
      const email = "taken-verified@example.com";
      await register(email);
      await verify(email);

      expect(await register(email, invitePath)).toBe("ok");

      const sent = await waitForLastFakeSentEmail(getDb(), email, {
        subject: t.existingSignUpEmail.subject,
      });
      const query = `?next=${encodeURIComponent(invitePath)}`;
      expect(sent.text).toContain(
        `http://localhost:3000/entrar?${EXISTING_SIGN_UP_QUERY}&next=${encodeURIComponent(invitePath)}`,
      );
      expect(sent.text).toContain(`http://localhost:3000/esqueci-a-senha${query}`);
    });
  });

  it("sends an unconfirmed address to the email link, never a confirmation of the old password", async () => {
    await withTestDb(async () => {
      const email = "taken-unverified@example.com";
      await register(email);

      expect(await register(email, invitePath)).toBe("ok");

      const sent = await waitForLastFakeSentEmail(getDb(), email, {
        subject: t.existingSignUpEmail.subject,
      });
      expect(sent.text).toContain(
        `http://localhost:3000/entrar/link-magico?${EXISTING_SIGN_UP_QUERY}&next=${encodeURIComponent(invitePath)}`,
      );
      expect(sent.text).not.toContain("verificar-email");
    });
  });
});

describe("magic link for an unconfirmed sign-up", () => {
  it("warns that the password goes away and lands on the page that offers a new one", async () => {
    await withTestDb(async (db) => {
      const email = "link-unverified@example.com";
      await register(email);

      await requestMagicLink(email, new Headers(), invitePath);

      const sent = await waitForLastFakeSentEmail(db, email, {
        subject: t.magicLinkEmail.subject,
      });
      expect(sent.text).toContain(t.magicLinkEmail.passwordRemovalWarning);
      expect(linkIn(sent.text).searchParams.get("callbackURL")).toBe(
        `/entrar/senha-removida?next=${encodeURIComponent(invitePath)}`,
      );

      const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
      const userId = row?.id ?? "";
      expect(await hasPasswordSignIn(db, userId)).toBe(true);
      await getAuth().api.magicLinkVerify({
        query: { token: extractTokenFromEmail(sent.text) },
        headers: new Headers(),
      });
      expect(await hasPasswordSignIn(db, userId)).toBe(false);
      expect(
        await db
          .select()
          .from(account)
          .where(and(eq(account.userId, userId), eq(account.providerId, "credential"))),
      ).toHaveLength(0);
    });
  });

  it("changes nothing for a confirmed sign-up", async () => {
    await withTestDb(async (db) => {
      const email = "link-verified@example.com";
      await register(email);
      await verify(email);

      await requestMagicLink(email, new Headers(), invitePath);

      const sent = await waitForLastFakeSentEmail(db, email, {
        subject: t.magicLinkEmail.subject,
      });
      expect(sent.text).not.toContain(t.magicLinkEmail.passwordRemovalWarning);
      expect(linkIn(sent.text).searchParams.get("callbackURL")).toBe(invitePath);
    });
  });
});

describe("password reset asked from an invite", () => {
  it("keeps the way back to the invite in the emailed link", async () => {
    await withTestDb(async (db) => {
      const email = "reset-next@example.com";
      await register(email);
      await verify(email);

      expect((await requestPasswordReset(email, new Headers(), invitePath)).status).toBe("ok");

      const sent = await waitForLastFakeSentEmail(db, email, {
        subject: t.resetPasswordEmail.subject,
      });
      const link = linkIn(sent.text);
      expect(link.searchParams.get("callbackURL")).toBe(
        `/redefinir-senha?next=${encodeURIComponent(invitePath)}`,
      );

      const response = await getAuth().handler(new Request(link));
      const target = new URL(response.headers.get("location") ?? "");
      expect(target.pathname).toBe("/redefinir-senha");
      expect(target.searchParams.get("next")).toBe(invitePath);
      expect(target.searchParams.get("token")).toBeTruthy();
      expect(await findLastFakeSentEmail(db, email)).toBeDefined();
    });
  });
});
