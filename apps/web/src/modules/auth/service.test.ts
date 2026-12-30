import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

const handlerMock = vi.fn();
const signOutMock = vi.fn();
const getSessionMock = vi.fn();
const verifyEmailMock = vi.fn();
const signInEmailMock = vi.fn();
const readTokenMock = vi.hoisted(() => vi.fn());

vi.mock("./confirmation-token", () => ({ readConfirmationToken: readTokenMock }));

vi.mock("./auth", () => ({
  getAuth: () => ({
    handler: handlerMock,
    api: {
      signOut: signOutMock,
      getSession: getSessionMock,
      verifyEmail: verifyEmailMock,
      signInEmail: signInEmailMock,
    },
  }),
}));

const { confirmEmail, resendVerification, signIn, signOut, signUp } = await import("./service");

beforeEach(() => {
  handlerMock.mockReset();
  signOutMock.mockReset();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue(null);
  verifyEmailMock.mockReset().mockResolvedValue({ status: true });
  signInEmailMock.mockReset().mockResolvedValue({});
  readTokenMock.mockReset().mockResolvedValue({ email: "ana@example.com", userId: "user-1" });
  process.env.REGISTRATION_MODE = "open";
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
});

describe("service boundary error handling", () => {
  it("signUp returns sign_up_failed and logs only the error name when the handler rejects with a non-Error value", async () => {
    handlerMock.mockRejectedValueOnce("boom");
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const outcome = await signUp(
      { name: "A", email: "a@example.com", password: "correct-horse", termsAccepted: true },
      new Headers(),
    );

    expect(outcome).toEqual({ status: "sign_up_failed" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.any(String), "UnknownError");
    consoleErrorSpy.mockRestore();
  });

  it("signIn returns failed and logs only the error name when the handler rejects with an Error", async () => {
    handlerMock.mockRejectedValueOnce(new Error("boom"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const outcome = await signIn({ email: "a@example.com", password: "x" }, new Headers());

    expect(outcome).toEqual({ status: "failed" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.any(String), "Error");
    consoleErrorSpy.mockRestore();
  });

  it("resendVerification returns failed and logs only the error name when the handler rejects", async () => {
    handlerMock.mockRejectedValueOnce(new Error("boom"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const outcome = await resendVerification("a@example.com", new Headers());

    expect(outcome).toEqual({ status: "failed" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.any(String), "Error");
    consoleErrorSpy.mockRestore();
  });

  it("resendVerification drops whoever is signed in from the request, keeping the other headers", async () => {
    handlerMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));

    await resendVerification(
      "a@example.com",
      new Headers({
        cookie: "better-auth.session_token=someone-else",
        authorization: "Bearer someone-else",
        "x-real-ip": "10.0.0.1",
        origin: "http://localhost:3000",
      }),
    );

    const [request] = handlerMock.mock.calls[0] as [Request];
    expect(request.headers.get("cookie")).toBeNull();
    expect(request.headers.get("authorization")).toBeNull();
    expect(request.headers.get("x-real-ip")).toBe("10.0.0.1");
    expect(request.headers.get("origin")).toBe("http://localhost:3000");
  });

  it("signUp maps a 429 response to rate_limited", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 429 }));

    const outcome = await signUp(
      { name: "A", email: "a@example.com", password: "correct-horse", termsAccepted: true },
      new Headers(),
    );

    expect(outcome).toEqual({ status: "rate_limited" });
  });

  it("signIn maps a 429 response to rate_limited", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 429 }));

    const outcome = await signIn({ email: "a@example.com", password: "x" }, new Headers());

    expect(outcome).toEqual({ status: "rate_limited" });
  });

  it("resendVerification maps a 429 response to rate_limited", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 429 }));

    const outcome = await resendVerification("a@example.com", new Headers());

    expect(outcome).toEqual({ status: "rate_limited" });
  });

  it("signUp maps the hook's registration_closed response to registration_closed", async () => {
    handlerMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "registration_closed" }), { status: 403 }),
    );

    const outcome = await signUp(
      { name: "A", email: "a@example.com", password: "correct-horse", termsAccepted: true },
      new Headers(),
    );

    expect(outcome).toEqual({ status: "registration_closed" });
  });

  it("signUp maps the hook's terms_not_accepted response to terms_not_accepted", async () => {
    handlerMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "terms_not_accepted" }), { status: 400 }),
    );

    const outcome = await signUp(
      { name: "A", email: "a@example.com", password: "correct-horse", termsAccepted: true },
      new Headers(),
    );

    expect(outcome).toEqual({ status: "terms_not_accepted" });
  });

  it("signOut returns failed and logs only the error name when the handler rejects", async () => {
    handlerMock.mockRejectedValueOnce(new Error("boom"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const outcome = await signOut(new Headers());

    expect(outcome).toEqual({ status: "failed" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.any(String), "Error");
    consoleErrorSpy.mockRestore();
  });

  it("signOut returns failed when the handler responds with a non-ok status", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const outcome = await signOut(new Headers());

    expect(outcome).toEqual({ status: "failed" });
  });

  it("signOut returns ok when the handler responds ok and no session resolves afterwards", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    getSessionMock.mockResolvedValueOnce(null);

    const outcome = await signOut(new Headers());

    expect(outcome).toEqual({ status: "ok" });
  });

  it("signOut returns failed when the handler responds ok but a session still resolves (deleteSession failed silently)", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    getSessionMock.mockResolvedValueOnce({
      session: { id: "s1" },
      user: { id: "u1" },
    });

    const outcome = await signOut(new Headers());

    expect(outcome).toEqual({ status: "failed" });
  });

  it("signOut returns failed when the post-sign-out session re-check rejects", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    getSessionMock.mockRejectedValueOnce(new Error("db unavailable"));

    const outcome = await signOut(new Headers());

    expect(outcome).toEqual({ status: "failed" });
  });

  it("signOut re-checks the session with disableRefresh so it cannot re-issue the cleared cookie", async () => {
    handlerMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    getSessionMock.mockResolvedValueOnce(null);
    const requestHeaders = new Headers();

    await signOut(requestHeaders);

    expect(getSessionMock).toHaveBeenCalledWith({
      headers: requestHeaders,
      query: { disableRefresh: true },
    });
  });
});

const answer = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });
const unconfirmed = () => answer(403, { code: "EMAIL_NOT_VERIFIED" });
const confirmation = { token: "tok", password: "correct-horse" };

async function sentEmail(call: number): Promise<unknown> {
  const request = handlerMock.mock.calls[call]?.[0] as Request;
  return ((await request.json()) as { email: unknown }).email;
}

describe("signIn refusals", () => {
  it("says email_not_verified only for that refusal, not for any other 403", async () => {
    handlerMock.mockResolvedValueOnce(unconfirmed());
    handlerMock.mockResolvedValueOnce(answer(403, { code: "INVALID_ORIGIN" }));
    const input = { email: "ana@example.com", password: "x" };

    expect(await signIn(input, new Headers())).toEqual({ status: "email_not_verified" });
    expect(await signIn(input, new Headers())).toEqual({ status: "failed" });
  });
});

describe("confirmEmail", () => {
  it("confirms only after the password passed, then signs in with the token's email", async () => {
    handlerMock.mockResolvedValueOnce(unconfirmed());
    const headers = new Headers({ "x-real-ip": "10.0.0.1" });

    expect(await confirmEmail(confirmation, headers)).toEqual({ status: "signed_in" });
    expect(verifyEmailMock).toHaveBeenCalledExactlyOnceWith({ query: { token: "tok" } });
    expect(await sentEmail(0)).toBe("ana@example.com");
    expect(handlerMock).toHaveBeenCalledOnce();
    expect(signInEmailMock).toHaveBeenCalledExactlyOnceWith({
      body: { email: "ana@example.com", password: "correct-horse" },
      headers,
    });
  });

  it("just signs in a sign-up already confirmed", async () => {
    handlerMock.mockResolvedValueOnce(answer(200));

    expect(await confirmEmail(confirmation, new Headers())).toEqual({ status: "signed_in" });
    expect(verifyEmailMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, {}, "invalid_credentials"],
    [403, { code: "INVALID_ORIGIN" }, "failed"],
    [429, {}, "rate_limited"],
    [500, {}, "failed"],
  ])("confirms nothing when sign-in answers %i %j", async (status, body, outcome) => {
    handlerMock.mockResolvedValueOnce(answer(status, body));

    expect(await confirmEmail(confirmation, new Headers())).toEqual({ status: outcome });
    expect(verifyEmailMock).not.toHaveBeenCalled();
  });

  it("sends to sign-in when the confirmation worked and the sign-in after it did not", async () => {
    handlerMock.mockResolvedValueOnce(unconfirmed());
    signInEmailMock.mockRejectedValueOnce(new Error("ana@example.com is not to be logged"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await confirmEmail(confirmation, new Headers())).toEqual({
      status: "confirmed_without_session",
    });
    expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith(expect.any(String), "Error");
    consoleErrorSpy.mockRestore();
  });

  it("never tries a password for a token it cannot read", async () => {
    readTokenMock.mockResolvedValue(null);

    expect(await confirmEmail(confirmation, new Headers())).toEqual({ status: "invalid_token" });
    expect(handlerMock).not.toHaveBeenCalled();
  });

  it.each([
    [new APIError("UNAUTHORIZED"), "invalid_token"],
    [new Error("database down"), "failed"],
  ])("reports a confirmation that threw %s", async (error, outcome) => {
    handlerMock.mockResolvedValueOnce(unconfirmed());
    verifyEmailMock.mockRejectedValueOnce(error);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await confirmEmail(confirmation, new Headers())).toEqual({ status: outcome });
    consoleErrorSpy.mockRestore();
  });
});
