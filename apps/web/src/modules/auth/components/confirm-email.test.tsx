// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  confirmEmailAction: vi.fn(),
  requestMagicLinkAction: vi.fn(),
  resendVerificationAction: vi.fn(),
  signInAction: vi.fn(),
}));

vi.mock("../actions", () => actions);

import { t } from "../strings";
import { ConfirmEmailForm } from "./confirm-email-form";
import { EmailLinkInsteadForm } from "./email-link-instead-form";
import { SignInForm } from "./sign-in-form";

const email = "ana@example.com";
const next = "/convite/abc123";

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset().mockResolvedValue({ status: "error", message: "falhou" });
  }
});

afterEach(cleanup);

async function submit(button: string): Promise<void> {
  await act(async () => {
    screen.getByRole("button", { name: button }).click();
    await Promise.resolve();
  });
}

function sentTo(action: ReturnType<typeof vi.fn>): Record<string, unknown> {
  return Object.fromEntries(action.mock.calls.at(-1)?.[1] as FormData);
}

const password = () => screen.getByLabelText<HTMLInputElement>(t.confirmEmail.passwordLabel);

describe("the confirmation form", () => {
  it("shows the email, names it for password managers and asks for the current password", () => {
    const { container } = render(<ConfirmEmailForm email={email} token="tok" next={next} />);

    expect(screen.getByText(email)).not.toBeNull();
    const username = container.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    expect(username?.value).toBe(email);
    expect(username?.readOnly).toBe(true);
    expect(username?.className).toContain("sr-only");
    expect(password().getAttribute("autocomplete")).toBe("current-password");
    expect(password().type).toBe("password");
  });

  it("labels the email as a term and its value, wrapping a long address", () => {
    render(<ConfirmEmailForm email={email} token="tok" />);

    expect(screen.getByRole("term").textContent).toBe(t.confirmEmail.emailLabel);
    const value = screen.getByRole("definition");
    expect(value.textContent).toBe(email);
    expect(value.className).toContain("break-all");
  });

  it("sends the token, the destination and the password, and clears a refused password", async () => {
    render(<ConfirmEmailForm email={email} token="tok" next={next} />);
    fireEvent.change(password(), { target: { value: "wrong-password" } });

    await submit(t.confirmEmail.submit);

    expect(sentTo(actions.confirmEmailAction)).toMatchObject({
      token: "tok",
      next,
      password: "wrong-password",
    });
    expect(screen.getByRole("alert").textContent).toBe("falhou");
    expect(password().value).toBe("");
  });

  it("offers an email link for the same email and destination", async () => {
    actions.requestMagicLinkAction.mockResolvedValue({ status: "success", message: "enviado" });
    render(<EmailLinkInsteadForm email={email} next={next} />);
    expect(screen.getByText(t.confirmEmail.linkInstead)).not.toBeNull();

    await submit(t.confirmEmail.sendLink);

    expect(sentTo(actions.requestMagicLinkAction)).toEqual({ email, next });
    expect(screen.getByRole("alert").textContent).toBe("enviado");
  });
});

describe("signing in to an unconfirmed sign-up", () => {
  async function signIn(): Promise<void> {
    fireEvent.change(screen.getByLabelText(t.signIn.emailLabel), { target: { value: email } });
    fireEvent.change(screen.getByLabelText(t.signIn.passwordLabel), {
      target: { value: "correct-horse" },
    });
    await submit(t.signIn.submit);
  }

  it("offers to resend right under the error, outside the sign-in form", async () => {
    actions.signInAction.mockResolvedValue({
      status: "error",
      message: t.errors.emailNotVerified,
      unconfirmedEmail: email,
    });
    render(<SignInForm next={next} />);

    await signIn();

    const resend = screen.getByRole("button", { name: t.verifyEmail.resend });
    const signInForm = screen.getByRole("button", { name: t.signIn.submit }).closest("form");
    expect(signInForm?.contains(resend)).toBe(false);
    const error = screen.getByRole("alert");
    expect(error.nextElementSibling).toBe(resend.closest("form"));

    await submit(t.verifyEmail.resend);

    expect(sentTo(actions.resendVerificationAction)).toEqual({ email, next });
  });

  it("offers nothing for another refusal", async () => {
    render(<SignInForm />);

    await signIn();

    expect(screen.queryByRole("button", { name: t.verifyEmail.resend })).toBeNull();
  });
});
