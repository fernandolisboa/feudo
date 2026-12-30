import { signJWT } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieJar = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      set: (name: string, value: string) => {
        cookieJar.set(name, value);
      },
    }),
}));

import type { Database } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";
import { fakeSentEmails, session, user } from "@/modules/auth/schema.ts";

import { getAuth } from "./auth";
import { readConfirmation } from "./confirmation";
import { confirmEmail, requestMagicLink, resendVerification, signIn, signUp } from "./service";
import { t } from "./strings";
import { signUpVerifiedUser } from "./test/sign-up-verified-user";
import { extractTokenFromEmail } from "./test/extract-token-from-email";
import { waitForLastFakeSentEmail } from "./test/wait-for-last-fake-sent-email";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

const password = "correct-horse";
const invitePath = "/convite/abc123";
const confirmPage = `${process.env.BETTER_AUTH_URL}/verificar-email/confirmar`;

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
  cookieJar.clear();
});

let requests = 0;

// A client address of its own per call, so the per-IP limiter never answers
// for the rule under test.
function client(): Headers {
  requests += 1;
  return new Headers({ "x-real-ip": `10.7.0.${String(requests)}` });
}

async function emailedLink(db: Database, email: string, subject: string): Promise<URL> {
  const sent = await waitForLastFakeSentEmail(db, email, { subject });
  return new URL(/https?:\/\/\S+/.exec(sent.text)?.[0] ?? "");
}

async function register(db: Database, email: string, secret = password): Promise<string> {
  await signUp(
    { name: "Confirm", email, password: secret, termsAccepted: true },
    client(),
    invitePath,
  );
  const link = await emailedLink(db, email, t.verificationEmail.subject);
  return link.searchParams.get("token") ?? "";
}

async function isVerified(db: Database, email: string): Promise<boolean | undefined> {
  const [row] = await db
    .select({ verified: user.emailVerified })
    .from(user)
    .where(eq(user.email, email));
  return row?.verified;
}

describe("confirming an email", () => {
  it("is not done by opening a link, and never redirects outside the app", async () => {
    await withTestDb(async (db) => {
      const email = "open-link@example.com";
      const token = await register(db, email);

      const link = await emailedLink(db, email, t.verificationEmail.subject);
      expect(`${link.origin}${link.pathname}`).toBe(confirmPage);
      expect(link.searchParams.get("next")).toBe(invitePath);

      for (const [callbackURL, location] of [
        [
          `/entrar?next=${encodeURIComponent(invitePath)}`,
          `${confirmPage}?token=${token}&next=${encodeURIComponent(invitePath)}`,
        ],
        ["https://evil.example/?next=//evil.example", `${confirmPage}?token=${token}`],
      ] as const) {
        const query = new URLSearchParams({ token, callbackURL });
        const response = await getAuth().handler(
          new Request(`${link.origin}/api/auth/verify-email?${query.toString()}`, {
            headers: client(),
          }),
        );

        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(location);
      }
      expect(await isVerified(db, email)).toBe(false);
    });
  });

  it("takes the sign-up's own password, and then signs in", async () => {
    await withTestDb(async (db) => {
      const email = "own-password@example.com";
      const token = await register(db, email);
      const forged = await signJWT(
        { email, userId: "anyone" },
        "another-secret-another-secret-another",
        60,
      );

      expect(await confirmEmail({ token: forged, password }, client())).toEqual({
        status: "invalid_token",
      });
      expect(await confirmEmail({ token, password: "not-that-one" }, client())).toEqual({
        status: "invalid_credentials",
      });
      expect(await isVerified(db, email)).toBe(false);
      expect(cookieJar.size).toBe(0);

      expect(await confirmEmail({ token, password }, client())).toEqual({ status: "signed_in" });

      expect(await isVerified(db, email)).toBe(true);
      expect(
        await db
          .select({ id: session.id })
          .from(session)
          .innerJoin(user, eq(user.id, session.userId))
          .where(eq(user.email, email)),
      ).toHaveLength(1);
    });
  });

  it("costs one password attempt, leaving room to mistype once and sign in again", async () => {
    await withTestDb(async (db) => {
      const email = "one-attempt@example.com";
      const token = await register(db, email);
      const sameClient = () => new Headers({ "x-real-ip": "10.8.0.1" });

      expect(await confirmEmail({ token, password: "not-that-one" }, sameClient())).toEqual({
        status: "invalid_credentials",
      });
      expect(await confirmEmail({ token, password }, sameClient())).toEqual({
        status: "signed_in",
      });
      expect(await signIn({ email, password }, sameClient())).toEqual({ status: "ok" });
    });
  });

  it("checks the password of the token's email and no other", async () => {
    await withTestDb(async (db) => {
      const token = await register(db, "token-owner@example.com");
      await register(db, "someone-else@example.com", "battery-staple");

      expect(await confirmEmail({ token, password: "battery-staple" }, client())).toEqual({
        status: "invalid_credentials",
      });
      expect(await isVerified(db, "token-owner@example.com")).toBe(false);
      expect(await isVerified(db, "someone-else@example.com")).toBe(false);
    });
  });

  it("no longer takes the old password once an email link removed it", async () => {
    await withTestDb(async (db) => {
      const email = "removed-password@example.com";
      const token = await register(db, email);
      await requestMagicLink(email, client());
      const magicLink = await emailedLink(db, email, t.magicLinkEmail.subject);
      await getAuth().api.magicLinkVerify({
        query: { token: extractTokenFromEmail(magicLink.toString()) },
        headers: client(),
      });

      expect(await confirmEmail({ token, password }, client())).toEqual({
        status: "invalid_credentials",
      });
      expect(cookieJar.size).toBe(0);
    });
  });

  it("is what a resent email asks for too", async () => {
    await withTestDb(async (db) => {
      const email = "resent@example.com";
      await register(db, email);

      await resendVerification(email, client(), invitePath);

      const sent = await db.select().from(fakeSentEmails).where(eq(fakeSentEmails.to, email));
      expect(sent).toHaveLength(2);
      const link = await emailedLink(db, email, t.verificationEmail.subject);
      expect(`${link.origin}${link.pathname}`).toBe(confirmPage);
      expect(link.searchParams.get("next")).toBe(invitePath);
    });
  });

  it("is resent to the address asked for, whoever is signed in on that browser", async () => {
    await withTestDb(async (db) => {
      const signedIn = await signUpVerifiedUser(db, {
        name: "Someone Else",
        email: "signed-in@example.com",
        password,
      });
      signedIn.set("x-real-ip", "10.7.200.1");
      const email = "unconfirmed-b@example.com";
      await register(db, email);

      expect(await resendVerification(email, signedIn, invitePath)).toEqual({ status: "ok" });

      const sent = await db.select().from(fakeSentEmails).where(eq(fakeSentEmails.to, email));
      expect(sent).toHaveLength(2);
    });
  });

  it("is asked only while that sign-up exists and is unconfirmed", async () => {
    await withTestDb(async (db) => {
      const email = "lookup@example.com";
      const token = await register(db, email);
      const someoneElse = await signJWT(
        { email, userId: "another-user" },
        process.env.BETTER_AUTH_SECRET ?? "",
        60,
      );

      expect(await readConfirmation(token)).toEqual({ status: "pending", email });
      expect(await readConfirmation(someoneElse)).toEqual({ status: "not_found" });

      await getAuth().api.verifyEmail({ query: { token } });

      expect(await readConfirmation(token)).toEqual({ status: "confirmed", email });
    });
  });
});
