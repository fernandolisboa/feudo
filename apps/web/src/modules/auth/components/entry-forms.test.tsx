// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  signInAction: vi.fn(),
  signUpAction: vi.fn(),
  signOutAction: vi.fn(),
  requestMagicLinkAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  resendVerificationAction: vi.fn(),
}));

vi.mock("../actions", () => actions);

import { t } from "../strings";
import { ForgotPasswordForm } from "./forgot-password-form";
import { MagicLinkForm } from "./magic-link-form";
import { ResendVerificationByEmailForm } from "./resend-verification-by-email-form";
import { SignInForm } from "./sign-in-form";
import { SignUpForm } from "./sign-up-form";

const next = "/convite/abc123";
const failure = { status: "error", message: "falhou" };

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset().mockResolvedValue(failure);
  }
});

afterEach(cleanup);

function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function field(label: string): HTMLInputElement {
  return screen.getByLabelText(label);
}

async function submit(button: string): Promise<void> {
  await act(async () => {
    screen.getByRole("button", { name: button }).click();
    await Promise.resolve();
  });
}

function hrefOf(name: string): string | null {
  return screen.getByRole("link", { name }).getAttribute("href");
}

describe("a form that failed", () => {
  it("keeps the name, the email and the accepted terms of a sign-up, never the password", async () => {
    render(<SignUpForm />);
    type(t.signUp.nameLabel, "Ana");
    type(t.signUp.emailLabel, "ana@example.com");
    type(t.signUp.passwordLabel, "correct-horse");
    fireEvent.click(screen.getByRole("checkbox"));

    await submit(t.signUp.submit);

    expect(screen.getByRole("alert").textContent).toBe("falhou");
    expect(field(t.signUp.nameLabel).value).toBe("Ana");
    expect(field(t.signUp.emailLabel).value).toBe("ana@example.com");
    expect(field(t.signUp.passwordLabel).value).toBe("");
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
    expect(actions.signUpAction).toHaveBeenCalledOnce();
  });

  it("keeps the email of a sign-in", async () => {
    render(<SignInForm />);
    type(t.signIn.emailLabel, "ana@example.com");
    type(t.signIn.passwordLabel, "wrong-password");

    await submit(t.signIn.submit);

    expect(field(t.signIn.emailLabel).value).toBe("ana@example.com");
    expect(field(t.signIn.passwordLabel).value).toBe("");
  });

  it.each([
    ["magic link", <MagicLinkForm key="m" />, t.magicLink.emailLabel, t.magicLink.submit],
    [
      "forgotten password",
      <ForgotPasswordForm key="f" />,
      t.forgotPassword.emailLabel,
      t.forgotPassword.submit,
    ],
    [
      "resend confirmation",
      <ResendVerificationByEmailForm key="r" />,
      t.verifyEmail.emailLabel,
      t.verifyEmail.sendNewLink,
    ],
  ])("keeps the email typed in the %s form", async (_name, form, label, button) => {
    render(form);
    type(label, "ana@example.com");

    await submit(button);

    expect(field(label).value).toBe("ana@example.com");
  });
});

describe("the way back to an invite", () => {
  it("survives sign-in, sign-up and a forgotten password", () => {
    const query = `?next=${encodeURIComponent(next)}`;

    render(<SignInForm next={next} />);
    expect(hrefOf(t.signIn.forgotPasswordLink)).toBe(`/esqueci-a-senha${query}`);
    cleanup();

    render(<SignUpForm next={next} />);
    expect(hrefOf(t.signUp.signInLink)).toBe(`/entrar${query}`);
    cleanup();

    const { container } = render(<ForgotPasswordForm next={next} />);
    expect(hrefOf(t.forgotPassword.backToSignIn)).toBe(`/entrar${query}`);
    expect(container.querySelector<HTMLInputElement>('input[name="next"]')?.value).toBe(next);
  });
});
